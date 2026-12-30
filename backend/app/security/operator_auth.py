from dataclasses import dataclass
from datetime import datetime
import hashlib
import hmac
import json

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.base import utc_now
from app.db.session import get_db
from app.models.auth import (
    OperatorAccount,
    PepServiceCredential,
    RevokedOperatorToken,
)
from app.schemas.common import (
    AuditEventCategory,
    AuditOutcome,
    DeploymentEnvKey,
    OperatorRole,
    PepCredentialStatus,
)
from app.security.auth_tokens import JwtVerificationError, decode_and_verify_operator_jwt
from app.security.ed25519_identity import sha256_hex, to_canonical_utc
from app.security.rate_limiter import enforce_pep_evaluate_rate_limit
from app.services.audit_service import record_isolated_audit_event


@dataclass(frozen=True)
class OperatorPrincipal:
    """Authenticated human security operator principal resolved from verified JWT + DB state."""

    operator_id: str
    username: str
    role: OperatorRole
    jti: str
    expires_at: datetime


@dataclass(frozen=True)
class PepPrincipal:
    """Authenticated Policy Enforcement Point (gateway/runtime) service identity."""

    service_id: str
    environment: str
    credential_id: str
    auth_source: str = "db"


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_operator(
    request: Request,
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> OperatorPrincipal:
    """Verify Bearer JWT signature/expiration and enforce active DB operator + non-revoked JTI."""
    if not authorization:
        raise _unauthorized("Operator authentication required.")

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise _unauthorized("Invalid Authorization header; expected 'Bearer <token>'.")

    settings: Settings = request.app.state.settings
    secret = settings.operator_jwt_secret
    if not secret or len(secret) < 32:
        raise _unauthorized("Operator authentication is unavailable (signing key not configured).")

    try:
        claims = decode_and_verify_operator_jwt(
            token.strip(),
            secret=secret,
            issuer=settings.operator_jwt_issuer,
            audience=settings.operator_jwt_audience,
        )
    except JwtVerificationError as exc:
        raise _unauthorized(str(exc)) from exc

    revoked = db.execute(
        select(RevokedOperatorToken.jti).where(RevokedOperatorToken.jti == claims.jti)
    ).scalar_one_or_none()
    if revoked is not None:
        raise _unauthorized("Operator access token has been revoked.")

    operator = db.execute(
        select(OperatorAccount).where(OperatorAccount.id == claims.operator_id)
    ).scalar_one_or_none()
    if operator is None or not operator.is_active:
        raise _unauthorized("Operator account is inactive or does not exist.")
    if operator.token_version != claims.token_version or operator.role != claims.role.value:
        raise _unauthorized("Operator session is no longer valid; re-authentication required.")

    return OperatorPrincipal(
        operator_id=operator.id,
        username=operator.username,
        role=OperatorRole(operator.role),
        jti=claims.jti,
        expires_at=claims.expires_at,
    )


def require_roles(*allowed_roles: OperatorRole):
    """Reusable RBAC FastAPI dependency enforcing least-privilege operator roles."""
    allowed_set = frozenset(allowed_roles)

    def _role_guard(
        operator: OperatorPrincipal = Depends(get_current_operator),
    ) -> OperatorPrincipal:
        if operator.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions for role '{operator.role.value}'.",
            )
        return operator

    return _role_guard


require_operator_authenticated = require_roles(
    OperatorRole.SUPER_ADMIN,
    OperatorRole.SECURITY_ADMIN,
    OperatorRole.SECURITY_ANALYST,
    OperatorRole.AUDITOR,
)
require_operator_reader = require_roles(
    OperatorRole.SUPER_ADMIN,
    OperatorRole.SECURITY_ADMIN,
    OperatorRole.SECURITY_ANALYST,
    OperatorRole.AUDITOR,
)
require_operator_executor = require_roles(
    OperatorRole.SUPER_ADMIN,
    OperatorRole.SECURITY_ADMIN,
    OperatorRole.SECURITY_ANALYST,
)
require_operator_admin = require_roles(
    OperatorRole.SUPER_ADMIN,
    OperatorRole.SECURITY_ADMIN,
)
require_super_admin = require_roles(OperatorRole.SUPER_ADMIN)


def _verify_env_pep_credential(
    settings: Settings,
    *,
    credential_id: str,
    candidate_hash: str,
    now: datetime,
) -> PepPrincipal | None:
    raw_json = settings.pep_service_credentials_json
    if not raw_json:
        return None
    try:
        entries = json.loads(raw_json)
    except (ValueError, TypeError):
        return None
    if not isinstance(entries, list):
        return None

    for entry in entries:
        if not isinstance(entry, dict):
            continue
        if entry.get("enabled", True) is not True:
            continue
        entry_cred_id = entry.get("credentialId")
        service_id = entry.get("serviceId")
        secret_sha256 = entry.get("secretSha256")
        env_raw = entry.get("environment")
        if (
            not isinstance(entry_cred_id, str)
            or not isinstance(service_id, str)
            or not isinstance(secret_sha256, str)
            or not isinstance(env_raw, str)
        ):
            continue
        try:
            env = DeploymentEnvKey(env_raw).value
        except ValueError:
            continue

        expires_raw = entry.get("expiresAt")
        if isinstance(expires_raw, str) and expires_raw.strip():
            try:
                exp_dt = to_canonical_utc(datetime.fromisoformat(expires_raw))
                if exp_dt <= now:
                    continue
            except ValueError:
                continue

        if hmac.compare_digest(entry_cred_id, credential_id) and hmac.compare_digest(
            secret_sha256.lower(), candidate_hash
        ):
            return PepPrincipal(
                service_id=service_id,
                environment=env,
                credential_id=entry_cred_id,
                auth_source="env",
            )
    return None


def _record_pep_failure(db: Session, request: Request, *, reason: str, service_id: str | None = None, credential_id: str | None = None) -> None:
    record_isolated_audit_event(
        db,
        event_type="PEP_AUTH_FAILED",
        event_category=AuditEventCategory.PEP_SECURITY,
        outcome=AuditOutcome.FAILURE,
        actor_id=service_id or credential_id or "anonymous",
        actor_type="PEP_SERVICE" if (service_id or credential_id) else "ANONYMOUS",
        request_id=getattr(request.state, "request_id", None),
        details={"reason": reason, "credentialId": credential_id},
    )


def require_pep_service_auth(
    request: Request,
    x_pep_token: str | None = Header(default=None, alias="X-PEP-Token"),
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> PepPrincipal:
    """
    Fail-closed PEP/gateway credential verification separate from operator JWT auth.
    Accepts ONLY `X-PEP-Token: agsp_<credential_id>.<secret>` (or env credentials),
    rejects operator Bearer JWTs, validates expiry/revocation, and enforces PEP rate limiting.
    """
    if not x_pep_token:
        _record_pep_failure(
            db,
            request,
            reason="operator_jwt_misuse" if authorization else "missing_pep_token",
        )
        if authorization:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="PEP service credential (X-PEP-Token) required; operator JWTs cannot access PEP evaluation.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="PEP service authentication required (X-PEP-Token).",
        )

    token_clean = x_pep_token.strip()
    if not token_clean.startswith("agsp_") or "." not in token_clean:
        _record_pep_failure(db, request, reason="malformed_pep_token")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid PEP service credential format.",
        )

    prefix_part, _, raw_secret = token_clean.partition(".")
    credential_id = prefix_part.removeprefix("agsp_")
    if not credential_id or not raw_secret or any(ch.isspace() for ch in token_clean):
        _record_pep_failure(db, request, reason="invalid_pep_token_structure")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid PEP service credential.",
        )

    now = to_canonical_utc(utc_now())
    candidate_hash = sha256_hex(raw_secret)
    if len(candidate_hash) != 64:
        _record_pep_failure(db, request, reason="invalid_hash_length", credential_id=credential_id)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid PEP credential.")

    cred = db.execute(
        select(PepServiceCredential).where(PepServiceCredential.credential_id == credential_id)
    ).scalar_one_or_none()

    if cred is not None:
        if cred.status == PepCredentialStatus.REVOKED.value:
            _record_pep_failure(db, request, reason="revoked_pep_credential", service_id=cred.service_id, credential_id=cred.credential_id)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="PEP service credential has been revoked.",
            )
        if cred.expires_at is not None and to_canonical_utc(cred.expires_at) <= now:
            if cred.status == PepCredentialStatus.ACTIVE.value:
                cred.status = PepCredentialStatus.EXPIRED.value
                db.commit()
            _record_pep_failure(db, request, reason="expired_pep_credential", service_id=cred.service_id, credential_id=cred.credential_id)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="PEP service credential has expired.",
            )
        if cred.status != PepCredentialStatus.ACTIVE.value:
            _record_pep_failure(db, request, reason="inactive_pep_credential", service_id=cred.service_id, credential_id=cred.credential_id)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="PEP service credential is not active.",
            )
        if not hmac.compare_digest(cred.secret_hash, candidate_hash):
            _record_pep_failure(db, request, reason="invalid_pep_secret", service_id=cred.service_id, credential_id=cred.credential_id)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid PEP service credential.",
            )

        cred.last_used_at = now
        db.commit()
        principal = PepPrincipal(
            service_id=cred.service_id,
            environment=cred.environment,
            credential_id=cred.credential_id,
            auth_source="db",
        )
        enforce_pep_evaluate_rate_limit(principal.service_id)
        return principal

    settings: Settings = request.app.state.settings
    env_principal = _verify_env_pep_credential(
        settings,
        credential_id=credential_id,
        candidate_hash=candidate_hash,
        now=now,
    )
    if env_principal is None:
        _record_pep_failure(db, request, reason="unknown_or_invalid_pep_credential", credential_id=credential_id)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid PEP service credential.",
        )
    enforce_pep_evaluate_rate_limit(env_principal.service_id)
    return env_principal
