from datetime import datetime
import hmac
import logging
import secrets

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.base import utc_now
from app.models.auth import (
    OperatorAccount,
    PepServiceCredential,
    RevokedOperatorToken,
)
from app.models.system_metadata import SystemMetadata
from app.schemas.auth import (
    BootstrapAdminRequest,
    OperatorChangePasswordRequest,
    OperatorCreateRequest,
    OperatorLoginRequest,
    OperatorResponse,
    OperatorTokenResponse,
    OperatorUpdateRequest,
    PepCredentialCreateRequest,
    PepCredentialIssuedResponse,
    PepCredentialResponse,
    PepCredentialRotateRequest,
    _validate_strong_password,
)
from app.schemas.common import (
    AuditEventCategory,
    AuditOutcome,
    OperatorRole,
    PepCredentialStatus,
)
from app.security.auth_tokens import hash_password, issue_operator_jwt, verify_password
from app.security.ed25519_identity import generate_entity_id, sha256_hex, to_canonical_utc
from app.services.audit_service import append_audit_event, record_isolated_audit_event

logger = logging.getLogger("agentshield.auth")

_DUMMY_SCRYPT_HASH = hash_password("Dummy!Equalize99Timing#Check")
_BOOTSTRAP_SENTINEL_KEY = "bootstrap_super_admin_done"


def _safe_log(value: str) -> str:
    return "".join(ch if 32 <= ord(ch) < 127 else "_" for ch in value)


def _issue_raw_pep_secret() -> tuple[str, str, str]:
    credential_id = generate_entity_id("pcr")
    raw_secret = secrets.token_urlsafe(32)
    issued_token = f"agsp_{credential_id}.{raw_secret}"
    return credential_id, sha256_hex(raw_secret), issued_token


def bootstrap_super_admin(
    db: Session,
    settings: Settings,
    *,
    bootstrap_token: str | None,
    payload: BootstrapAdminRequest,
) -> OperatorResponse:
    configured_token = settings.operator_bootstrap_token
    if not configured_token or len(configured_token) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Operator bootstrap endpoint is disabled (OPERATOR_BOOTSTRAP_TOKEN not configured).",
        )
    if not bootstrap_token or not hmac.compare_digest(bootstrap_token.strip(), configured_token):
        record_isolated_audit_event(
            db,
            event_type="SECURITY_CONFIG_BOOTSTRAP_FAILED",
            event_category=AuditEventCategory.SECURITY_CONFIG,
            outcome=AuditOutcome.FAILURE,
            actor_id="anonymous",
            actor_type="ANONYMOUS",
            details={"reason": "invalid_bootstrap_token", "username": payload.username},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid bootstrap token.",
        )

    super_admin_count = db.execute(
        select(func.count(OperatorAccount.id)).where(
            OperatorAccount.role == OperatorRole.SUPER_ADMIN.value
        )
    ).scalar_one()
    if super_admin_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Initial SUPER_ADMIN account has already been bootstrapped.",
        )

    # Atomic PK sentinel prevents concurrent bootstrap races from creating duplicate SUPER_ADMINs
    db.add(
        SystemMetadata(
            key=_BOOTSTRAP_SENTINEL_KEY,
            value="true",
            description="Marks one-time initial SUPER_ADMIN bootstrap complete.",
        )
    )
    operator = OperatorAccount(
        id=generate_entity_id("opr"),
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        role=OperatorRole.SUPER_ADMIN.value,
        password_hash=hash_password(payload.password),
        is_active=True,
        token_version=1,
    )
    db.add(operator)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Initial SUPER_ADMIN account has already been bootstrapped.",
        ) from exc

    append_audit_event(
        db,
        event_type="SECURITY_CONFIG_BOOTSTRAPPED",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id=operator.id,
        actor_type="OPERATOR",
        details={"username": operator.username, "role": operator.role},
    )
    append_audit_event(
        db,
        event_type="OPERATOR_CREATED",
        event_category=AuditEventCategory.OPERATOR_RBAC,
        outcome=AuditOutcome.SUCCESS,
        actor_id="bootstrap-cli-or-token",
        actor_type="SYSTEM",
        details={"operatorId": operator.id, "username": operator.username, "role": operator.role},
    )
    db.commit()
    db.refresh(operator)
    return OperatorResponse.model_validate(operator)


def create_operator(
    db: Session,
    payload: OperatorCreateRequest,
    *,
    actor_id: str,
) -> OperatorResponse:
    existing = db.execute(
        select(OperatorAccount.id).where(
            or_(
                OperatorAccount.username == payload.username,
                OperatorAccount.email == payload.email,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Operator username or email already exists.",
        )

    operator = OperatorAccount(
        id=generate_entity_id("opr"),
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        role=payload.role.value,
        password_hash=hash_password(payload.password),
        is_active=True,
        token_version=1,
    )
    db.add(operator)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Operator username or email already exists.",
        ) from exc

    append_audit_event(
        db,
        event_type="OPERATOR_CREATED",
        event_category=AuditEventCategory.OPERATOR_RBAC,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR" if actor_id.startswith("opr_") else "SYSTEM",
        details={
            "operatorId": operator.id,
            "username": operator.username,
            "role": operator.role,
        },
    )
    db.commit()
    db.refresh(operator)
    logger.info(
        "Created operator account id=%s username=%s role=%s by=%s",
        _safe_log(operator.id),
        _safe_log(operator.username),
        operator.role,
        _safe_log(actor_id),
    )
    return OperatorResponse.model_validate(operator)


def login_operator(
    db: Session,
    settings: Settings,
    payload: OperatorLoginRequest,
) -> OperatorTokenResponse:
    secret = settings.operator_jwt_secret
    if not secret or len(secret) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Operator login is unavailable (OPERATOR_JWT_SECRET not configured).",
        )

    operator = db.execute(
        select(OperatorAccount).where(
            or_(
                OperatorAccount.username == payload.username,
                OperatorAccount.email == payload.username,
            )
        )
    ).scalar_one_or_none()

    if operator is None:
        verify_password(payload.password, _DUMMY_SCRYPT_HASH)
        record_isolated_audit_event(
            db,
            event_type="AUTH_LOGIN_FAILED",
            event_category=AuditEventCategory.AUTHENTICATION,
            outcome=AuditOutcome.FAILURE,
            actor_id=payload.username,
            actor_type="ANONYMOUS",
            details={"reason": "unknown_operator", "username": payload.username},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    pw_ok = verify_password(payload.password, operator.password_hash)
    if not pw_ok or not operator.is_active:
        record_isolated_audit_event(
            db,
            event_type="AUTH_LOGIN_FAILED",
            event_category=AuditEventCategory.AUTHENTICATION,
            outcome=AuditOutcome.FAILURE,
            actor_id=operator.id,
            actor_type="OPERATOR",
            details={
                "reason": "inactive_account" if pw_ok else "invalid_password",
                "username": operator.username,
            },
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    now = to_canonical_utc(utc_now())
    token, jti, expires_at = issue_operator_jwt(
        secret=secret,
        issuer=settings.operator_jwt_issuer,
        audience=settings.operator_jwt_audience,
        ttl_seconds=settings.operator_jwt_ttl_seconds,
        operator_id=operator.id,
        username=operator.username,
        role=OperatorRole(operator.role),
        token_version=operator.token_version,
        now=now,
    )
    operator.last_login_at = now
    append_audit_event(
        db,
        event_type="AUTH_LOGIN_SUCCESS",
        event_category=AuditEventCategory.AUTHENTICATION,
        outcome=AuditOutcome.SUCCESS,
        actor_id=operator.id,
        actor_type="OPERATOR",
        details={"username": operator.username, "role": operator.role, "jti": jti},
        occurred_at=now,
    )
    db.commit()
    db.refresh(operator)
    logger.info("Operator login succeeded id=%s role=%s", _safe_log(operator.id), operator.role)
    return OperatorTokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=settings.operator_jwt_ttl_seconds,
        expires_at=expires_at,
        operator=OperatorResponse.model_validate(operator),
    )


def logout_operator(
    db: Session,
    *,
    operator_id: str,
    jti: str,
    expires_at: datetime,
    all_sessions: bool = False,
) -> None:
    now = to_canonical_utc(utc_now())
    stale = db.execute(
        select(RevokedOperatorToken).where(RevokedOperatorToken.expires_at <= now)
    ).scalars().all()
    for row in stale:
        db.delete(row)

    existing = db.get(RevokedOperatorToken, jti)
    if existing is None:
        db.add(
            RevokedOperatorToken(
                jti=jti,
                operator_id=operator_id,
                revoked_at=now,
                expires_at=to_canonical_utc(expires_at),
            )
        )

    if all_sessions:
        operator = db.get(OperatorAccount, operator_id)
        if operator is not None:
            operator.token_version += 1

    append_audit_event(
        db,
        event_type="AUTH_LOGOUT",
        event_category=AuditEventCategory.AUTHENTICATION,
        outcome=AuditOutcome.SUCCESS,
        actor_id=operator_id,
        actor_type="OPERATOR",
        details={"jti": jti, "allSessions": all_sessions},
        occurred_at=now,
    )
    db.commit()
    logger.info(
        "Operator logged out id=%s all_sessions=%s",
        _safe_log(operator_id),
        all_sessions,
    )


def change_operator_password(
    db: Session,
    *,
    operator_id: str,
    current_jti: str,
    current_expires_at: datetime,
    payload: OperatorChangePasswordRequest,
) -> None:
    operator = db.get(OperatorAccount, operator_id)
    if operator is None or not operator.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Operator account not found.")

    if not verify_password(payload.current_password, operator.password_hash):
        record_isolated_audit_event(
            db,
            event_type="AUTH_PASSWORD_CHANGE_FAILED",
            event_category=AuditEventCategory.AUTHENTICATION,
            outcome=AuditOutcome.FAILURE,
            actor_id=operator.id,
            actor_type="OPERATOR",
            details={"reason": "incorrect_current_password"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect.",
        )

    now = to_canonical_utc(utc_now())
    operator.password_hash = hash_password(payload.new_password)
    operator.token_version += 1
    if db.get(RevokedOperatorToken, current_jti) is None:
        db.add(
            RevokedOperatorToken(
                jti=current_jti,
                operator_id=operator_id,
                revoked_at=now,
                expires_at=to_canonical_utc(current_expires_at),
            )
        )
    append_audit_event(
        db,
        event_type="AUTH_PASSWORD_CHANGED",
        event_category=AuditEventCategory.AUTHENTICATION,
        outcome=AuditOutcome.SUCCESS,
        actor_id=operator.id,
        actor_type="OPERATOR",
        details={"tokenVersion": operator.token_version},
        occurred_at=now,
    )
    db.commit()
    logger.info("Operator rotated password id=%s", _safe_log(operator.id))


def reset_admin_password_cli(
    db: Session,
    *,
    username: str,
    new_password: str,
) -> OperatorResponse:
    """
    Securely reset an existing active SUPER_ADMIN operator's password from local CLI.
    Preserves role/active status, increments token_version to invalidate active JWTs,
    enforces password complexity, hashes with scrypt, and appends an audit record.
    """
    normalized_username = username.strip().lower()
    if not normalized_username:
        raise ValueError("Username cannot be blank.")

    operator = db.execute(
        select(OperatorAccount).where(OperatorAccount.username == normalized_username)
    ).scalar_one_or_none()
    if operator is None:
        raise ValueError(f"Operator account '{normalized_username}' does not exist.")
    if operator.role != OperatorRole.SUPER_ADMIN.value:
        raise ValueError(
            f"Operator '{normalized_username}' has role '{operator.role}'; "
            "reset-admin-password is restricted to SUPER_ADMIN accounts."
        )
    if not operator.is_active:
        raise ValueError(f"SUPER_ADMIN account '{normalized_username}' is inactive.")

    validated_pw = _validate_strong_password(new_password, username=operator.username)
    now = to_canonical_utc(utc_now())
    operator.password_hash = hash_password(validated_pw)
    operator.token_version += 1

    append_audit_event(
        db,
        event_type="AUTH_ADMIN_PASSWORD_RESET",
        event_category=AuditEventCategory.AUTHENTICATION,
        outcome=AuditOutcome.SUCCESS,
        actor_id=operator.id,
        actor_type="CLI_ADMIN",
        details={
            "username": operator.username,
            "role": operator.role,
            "tokenVersion": operator.token_version,
        },
        occurred_at=now,
    )
    db.commit()
    db.refresh(operator)
    logger.info(
        "Reset SUPER_ADMIN password id=%s token_version=%d",
        _safe_log(operator.id),
        operator.token_version,
    )
    return OperatorResponse.model_validate(operator)


def get_operator(db: Session, operator_id: str) -> OperatorResponse:
    operator = db.get(OperatorAccount, operator_id)
    if operator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Operator account not found.")
    return OperatorResponse.model_validate(operator)


def list_operators(db: Session) -> list[OperatorResponse]:
    rows = db.execute(
        select(OperatorAccount).order_by(OperatorAccount.created_at.asc(), OperatorAccount.username.asc())
    ).scalars().all()
    return [OperatorResponse.model_validate(r) for r in rows]


def update_operator(
    db: Session,
    operator_id: str,
    payload: OperatorUpdateRequest,
    *,
    actor_id: str,
) -> OperatorResponse:
    operator = db.get(OperatorAccount, operator_id)
    if operator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Operator account not found.")

    if operator_id == actor_id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Operators cannot deactivate their own active account.",
        )

    demoting_super = (
        operator.role == OperatorRole.SUPER_ADMIN.value
        and (
            (payload.role is not None and payload.role != OperatorRole.SUPER_ADMIN)
            or payload.is_active is False
        )
    )
    if demoting_super:
        active_supers = db.execute(
            select(func.count(OperatorAccount.id)).where(
                OperatorAccount.role == OperatorRole.SUPER_ADMIN.value,
                OperatorAccount.is_active.is_(True),
            )
        ).scalar_one()
        if active_supers <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot deactivate or demote the last active SUPER_ADMIN account.",
            )

    prev_role = operator.role
    prev_active = operator.is_active
    invalidate_tokens = False
    if payload.full_name is not None:
        operator.full_name = payload.full_name
    if payload.role is not None and payload.role.value != operator.role:
        operator.role = payload.role.value
        invalidate_tokens = True
    if payload.is_active is not None and payload.is_active != operator.is_active:
        operator.is_active = payload.is_active
        invalidate_tokens = True

    if invalidate_tokens:
        operator.token_version += 1

    append_audit_event(
        db,
        event_type="OPERATOR_UPDATED",
        event_category=AuditEventCategory.OPERATOR_RBAC,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        details={
            "targetOperatorId": operator.id,
            "previousRole": prev_role,
            "newRole": operator.role,
            "previousActive": prev_active,
            "newActive": operator.is_active,
            "sessionsInvalidated": invalidate_tokens,
        },
    )
    db.commit()
    db.refresh(operator)
    logger.info(
        "Updated operator id=%s role=%s active=%s by=%s",
        _safe_log(operator.id),
        operator.role,
        operator.is_active,
        _safe_log(actor_id),
    )
    return OperatorResponse.model_validate(operator)


def create_pep_credential(
    db: Session,
    payload: PepCredentialCreateRequest,
    *,
    issued_by: str,
) -> PepCredentialIssuedResponse:
    existing = db.execute(
        select(PepServiceCredential.id).where(PepServiceCredential.service_id == payload.service_id)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"PEP serviceId '{payload.service_id}' already exists.",
        )

    credential_id, secret_hash, issued_token = _issue_raw_pep_secret()
    row = PepServiceCredential(
        id=generate_entity_id("pep"),
        service_id=payload.service_id,
        description=payload.description,
        environment=payload.environment.value,
        credential_id=credential_id,
        secret_hash=secret_hash,
        status=PepCredentialStatus.ACTIVE.value,
        issued_by=issued_by,
        expires_at=to_canonical_utc(payload.expires_at) if payload.expires_at else None,
    )
    db.add(row)
    append_audit_event(
        db,
        event_type="PEP_CREDENTIAL_CREATED",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id=issued_by,
        actor_type="OPERATOR",
        resource=row.service_id,
        details={"serviceId": row.service_id, "credentialId": row.credential_id, "environment": row.environment},
    )
    db.commit()
    db.refresh(row)
    logger.info(
        "Issued PEP service credential service_id=%s credential_id=%s env=%s by=%s",
        _safe_log(row.service_id),
        _safe_log(row.credential_id),
        row.environment,
        _safe_log(issued_by),
    )
    return PepCredentialIssuedResponse(
        **PepCredentialResponse.model_validate(row).model_dump(),
        issued_token=issued_token,
    )


def list_pep_credentials(db: Session) -> list[PepCredentialResponse]:
    now = to_canonical_utc(utc_now())
    rows = db.execute(
        select(PepServiceCredential).order_by(PepServiceCredential.created_at.desc())
    ).scalars().all()
    out: list[PepCredentialResponse] = []
    for r in rows:
        item = PepCredentialResponse.model_validate(r)
        if (
            r.status == PepCredentialStatus.ACTIVE.value
            and r.expires_at is not None
            and to_canonical_utc(r.expires_at) <= now
        ):
            item.status = PepCredentialStatus.EXPIRED
        out.append(item)
    return out


def rotate_pep_credential(
    db: Session,
    service_id: str,
    payload: PepCredentialRotateRequest,
    *,
    actor_id: str,
) -> PepCredentialIssuedResponse:
    row = db.execute(
        select(PepServiceCredential).where(PepServiceCredential.service_id == service_id)
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"PEP serviceId '{service_id}' not found.",
        )

    prev_cred_id = row.credential_id
    credential_id, secret_hash, issued_token = _issue_raw_pep_secret()
    row.credential_id = credential_id
    row.secret_hash = secret_hash
    row.status = PepCredentialStatus.ACTIVE.value
    row.revoked_at = None
    row.issued_by = actor_id
    row.expires_at = to_canonical_utc(payload.expires_at) if payload.expires_at else None
    append_audit_event(
        db,
        event_type="PEP_CREDENTIAL_ROTATED",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=row.service_id,
        details={
            "serviceId": row.service_id,
            "previousCredentialId": prev_cred_id,
            "newCredentialId": row.credential_id,
        },
    )
    db.commit()
    db.refresh(row)
    logger.info(
        "Rotated PEP credential service_id=%s new_credential_id=%s by=%s",
        _safe_log(row.service_id),
        _safe_log(row.credential_id),
        _safe_log(actor_id),
    )
    return PepCredentialIssuedResponse(
        **PepCredentialResponse.model_validate(row).model_dump(),
        issued_token=issued_token,
    )


def revoke_pep_credential(
    db: Session,
    service_id: str,
    *,
    actor_id: str,
) -> PepCredentialResponse:
    row = db.execute(
        select(PepServiceCredential).where(PepServiceCredential.service_id == service_id)
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"PEP serviceId '{service_id}' not found.",
        )
    if row.status == PepCredentialStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"PEP serviceId '{service_id}' is already revoked.",
        )

    now = to_canonical_utc(utc_now())
    row.status = PepCredentialStatus.REVOKED.value
    row.revoked_at = now
    append_audit_event(
        db,
        event_type="PEP_CREDENTIAL_REVOKED",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=row.service_id,
        details={"serviceId": row.service_id, "credentialId": row.credential_id},
        occurred_at=now,
    )
    db.commit()
    db.refresh(row)
    logger.info(
        "Revoked PEP credential service_id=%s credential_id=%s by=%s",
        _safe_log(row.service_id),
        _safe_log(row.credential_id),
        _safe_log(actor_id),
    )
    return PepCredentialResponse.model_validate(row)
