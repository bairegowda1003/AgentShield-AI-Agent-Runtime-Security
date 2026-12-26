import base64
import binascii
from datetime import datetime, timezone
import hashlib
import secrets

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    PublicFormat,
    load_pem_public_key,
)


def generate_entity_id(prefix: str) -> str:
    """Generate a non-guessable 128-bit CSPRNG identifier with an entity prefix."""
    return f"{prefix}_{secrets.token_hex(16)}"


def generate_challenge_nonce() -> str:
    """Generate a 256-bit cryptographically secure random nonce."""
    return secrets.token_urlsafe(32)


def sha256_hex(text: str) -> str:
    """Compute SHA-256 hex digest of UTF-8 text."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def to_canonical_utc(dt: datetime) -> datetime:
    """Normalize SQLite naive datetimes and aware datetimes to second-precision UTC."""
    aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    return aware.replace(microsecond=0)


def to_canonical_utc_z(dt: datetime) -> str:
    """Serialize a timestamp canonically as YYYY-MM-DDTHH:MM:SSZ."""
    return to_canonical_utc(dt).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_and_canonicalize_ed25519_public_key(
    pem_text: str,
) -> tuple[Ed25519PublicKey, str, str]:
    """
    Validate an Ed25519 SPKI PEM public key and derive its canonical PEM + SHA-256 fingerprint.
    Rejects private-key headers or unsupported key algorithms cleanly without echoing input.
    """
    if not isinstance(pem_text, str) or not pem_text.strip():
        raise ValueError("Ed25519 public key PEM is required.")

    upper = pem_text.upper()
    if "PRIVATE KEY" in upper:
        raise ValueError("Private key material is strictly forbidden in registration or rotation requests.")

    normalized_input = pem_text.strip().encode("utf-8")
    try:
        loaded = load_pem_public_key(normalized_input)
    except Exception as exc:
        raise ValueError("Invalid SPKI PEM public key encoding.") from exc

    if not isinstance(loaded, Ed25519PublicKey):
        raise ValueError("Public key algorithm must be Ed25519.")

    raw_bytes = loaded.public_bytes(Encoding.Raw, PublicFormat.Raw)
    fingerprint = f"sha256:{hashlib.sha256(raw_bytes).hexdigest()}"
    canonical_pem = (
        loaded.public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo)
        .decode("ascii")
        .strip()
    )
    return loaded, canonical_pem, fingerprint


def build_challenge_message(
    *,
    purpose: str,
    challenge_id: str,
    agent_id: str,
    expected_fingerprint: str,
    issued_at: datetime,
    expires_at: datetime,
    nonce: str,
) -> str:
    """Build exact canonical UTF-8 LF signing message for identity & key-rotation challenges."""
    lines = (
        "agentshield:v1:challenge",
        f"purpose={purpose}",
        f"challengeId={challenge_id}",
        f"agentId={agent_id}",
        f"fingerprint={expected_fingerprint}",
        f"issuedAt={to_canonical_utc_z(issued_at)}",
        f"expiresAt={to_canonical_utc_z(expires_at)}",
        f"nonce={nonce}",
    )
    return "\n".join(lines)


def build_rotation_bind_message(
    *,
    challenge_id: str,
    agent_id: str,
    previous_fingerprint: str,
    new_fingerprint: str,
    issued_at: datetime,
    expires_at: datetime,
) -> str:
    """Build exact canonical UTF-8 LF message signed by the replacement key during rotation."""
    lines = (
        "agentshield:v1:rotate-key-bind",
        f"challengeId={challenge_id}",
        f"agentId={agent_id}",
        f"previousFingerprint={previous_fingerprint}",
        f"newFingerprint={new_fingerprint}",
        f"issuedAt={to_canonical_utc_z(issued_at)}",
        f"expiresAt={to_canonical_utc_z(expires_at)}",
    )
    return "\n".join(lines)


def verify_ed25519_signature(public_key_pem: str, signature_b64: str, message: str) -> bool:
    """Verify base64-encoded 64-byte Ed25519 signature over UTF-8 canonical message."""
    if not isinstance(signature_b64, str) or not signature_b64.strip():
        return False

    try:
        sig_bytes = base64.b64decode(signature_b64.strip(), validate=True)
    except (binascii.Error, ValueError):
        return False

    if len(sig_bytes) != 64:
        return False

    try:
        public_key, _, _ = parse_and_canonicalize_ed25519_public_key(public_key_pem)
        public_key.verify(sig_bytes, message.encode("utf-8"))
        return True
    except (InvalidSignature, ValueError):
        return False
