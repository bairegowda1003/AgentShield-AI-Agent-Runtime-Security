import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import secrets
from typing import Any

from app.schemas.common import OperatorRole

_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32
_SCRYPT_MAXMEM = 32 * 1024 * 1024
_ALLOWED_JWT_ALG = "HS256"
_TOKEN_TYPE_CLAIM = "operator_access"


class JwtVerificationError(ValueError):
    """Raised when an operator JWT fails signature, format, issuer, audience, or expiry checks."""


@dataclass(frozen=True)
class VerifiedOperatorClaims:
    operator_id: str
    username: str
    role: OperatorRole
    token_version: int
    jti: str
    issued_at: datetime
    expires_at: datetime


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    if not segment or any(ch.isspace() for ch in segment):
        raise ValueError("Invalid base64url token segment.")
    padded = segment + ("=" * ((4 - len(segment) % 4) % 4))
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def hash_password(password: str) -> str:
    """Hash a password using memory-hard RFC 7914 Scrypt with a 128-bit CSPRNG salt."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        maxmem=_SCRYPT_MAXMEM,
        dklen=_SCRYPT_DKLEN,
    )
    return (
        f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}$"
        f"{_b64url_encode(salt)}${_b64url_encode(digest)}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a candidate password against a stored Scrypt hash in constant time."""
    if not isinstance(password, str) or not isinstance(stored_hash, str):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    try:
        n_cost = int(parts[1])
        r_cost = int(parts[2])
        p_cost = int(parts[3])
        if n_cost < 1024 or r_cost < 1 or p_cost < 1:
            return False
        salt = _b64url_decode(parts[4])
        expected = _b64url_decode(parts[5])
    except (ValueError, TypeError):
        return False

    if len(salt) < 8 or len(expected) < 16:
        return False

    try:
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=n_cost,
            r=r_cost,
            p=p_cost,
            maxmem=_SCRYPT_MAXMEM,
            dklen=len(expected),
        )
    except ValueError:
        return False
    return hmac.compare_digest(derived, expected)


def issue_operator_jwt(
    *,
    secret: str,
    issuer: str,
    audience: str,
    ttl_seconds: int,
    operator_id: str,
    username: str,
    role: OperatorRole,
    token_version: int,
    now: datetime | None = None,
) -> tuple[str, str, datetime]:
    """Issue an RFC 7519 HS256 JWT access token returning (token, jti, expires_at)."""
    if not secret or len(secret) < 32:
        raise ValueError("Operator JWT signing secret must be configured (>= 32 characters).")

    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)
    expires_at = current + timedelta(seconds=ttl_seconds)
    jti = f"jti_{secrets.token_hex(16)}"

    header: dict[str, Any] = {"alg": _ALLOWED_JWT_ALG, "typ": "JWT"}
    payload: dict[str, Any] = {
        "iss": issuer,
        "aud": audience,
        "sub": operator_id,
        "username": username,
        "role": role.value,
        "ver": token_version,
        "jti": jti,
        "token_type": _TOKEN_TYPE_CLAIM,
        "iat": int(current.timestamp()),
        "nbf": int(current.timestamp()),
        "exp": int(expires_at.timestamp()),
    }

    encoded_header = _b64url_encode(json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    encoded_payload = _b64url_encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    signature = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    token = f"{encoded_header}.{encoded_payload}.{_b64url_encode(signature)}"
    return token, jti, expires_at


def decode_and_verify_operator_jwt(
    token: str,
    *,
    secret: str,
    issuer: str,
    audience: str,
    now: datetime | None = None,
) -> VerifiedOperatorClaims:
    """Verify HS256 JWT header, constant-time HMAC signature, issuer, audience, and timestamps."""
    if not secret or len(secret) < 32:
        raise JwtVerificationError("Operator authentication signing key is not configured.")
    if not isinstance(token, str) or token.count(".") != 2:
        raise JwtVerificationError("Malformed JWT structure.")

    header_b64, payload_b64, sig_b64 = token.split(".")
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        sig_bytes = _b64url_decode(sig_b64)
    except Exception as exc:
        raise JwtVerificationError("Invalid JWT encoding.") from exc

    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise JwtVerificationError("Invalid JWT claims payload.")
    if set(header.keys()) != {"alg", "typ"}:
        raise JwtVerificationError("Unsupported JWT header parameters.")
    if header.get("alg") != _ALLOWED_JWT_ALG or header.get("typ") != "JWT":
        raise JwtVerificationError("Unsupported JWT algorithm or token type.")

    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(sig_bytes, expected_sig):
        raise JwtVerificationError("Invalid JWT signature.")

    if payload.get("iss") != issuer or payload.get("aud") != audience:
        raise JwtVerificationError("Invalid JWT issuer or audience.")
    if payload.get("token_type") != _TOKEN_TYPE_CLAIM:
        raise JwtVerificationError("Invalid token type claim.")

    current_ts = int((now or datetime.now(timezone.utc)).astimezone(timezone.utc).timestamp())
    exp = payload.get("exp")
    nbf = payload.get("nbf")
    iat = payload.get("iat")
    if type(exp) is not int or type(iat) is not int or type(nbf) is not int:
        raise JwtVerificationError("Missing numeric timestamp claims.")
    if current_ts >= exp:
        raise JwtVerificationError("Operator access token has expired.")
    if current_ts + 30 < nbf or current_ts + 30 < iat:
        raise JwtVerificationError("Token timestamp is not yet valid.")

    sub = payload.get("sub")
    username = payload.get("username")
    role_raw = payload.get("role")
    jti = payload.get("jti")
    ver = payload.get("ver")
    if (
        not isinstance(sub, str)
        or not isinstance(username, str)
        or not isinstance(role_raw, str)
        or not isinstance(jti, str)
        or type(ver) is not int
    ):
        raise JwtVerificationError("Incomplete operator claims in JWT.")

    try:
        role = OperatorRole(role_raw)
    except ValueError as exc:
        raise JwtVerificationError("Unrecognized operator role claim.") from exc

    return VerifiedOperatorClaims(
        operator_id=sub,
        username=username,
        role=role,
        token_version=ver,
        jti=jti,
        issued_at=datetime.fromtimestamp(iat, tz=timezone.utc),
        expires_at=datetime.fromtimestamp(exp, tz=timezone.utc),
    )
