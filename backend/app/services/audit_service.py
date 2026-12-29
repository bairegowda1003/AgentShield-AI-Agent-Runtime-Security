from datetime import datetime
import hashlib
import hmac
import json
import logging
import re
import threading
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import utc_now
from app.models.audit import AuditEvent
from app.schemas.audit import (
    AuditChainAnomalyResponse,
    AuditChainVerificationResponse,
    AuditEventResponse,
)
from app.schemas.common import AuditEventCategory, AuditOutcome
from app.security.ed25519_identity import generate_entity_id, to_canonical_utc, to_canonical_utc_z

logger = logging.getLogger("agentshield.audit")

AUDIT_GENESIS_HASH = hashlib.sha256(b"agentshield:v1:audit-log:genesis").hexdigest()
_AUDIT_CHAIN_LOCK = threading.Lock()

_SENSITIVE_DETAIL_KEYS = frozenset(
    {
        "password",
        "passwordhash",
        "currentpassword",
        "newpassword",
        "secret",
        "secrethash",
        "token",
        "accesstoken",
        "issuedtoken",
        "jwttoken",
        "jwt",
        "privatekey",
        "privatekeypem",
        "signature",
        "oldsignature",
        "newsignature",
        "challenge",
        "challengenonce",
        "nonce",
        "xpeptoken",
        "xbootstraptoken",
        "authorization",
    }
)

_VALUE_REDACT_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"), "[REDACTED_JWT]"),
    (re.compile(r"agsp_[a-z0-9_]+\.[A-Za-z0-9_-]+"), "[REDACTED_PEP_TOKEN]"),
    (re.compile(r"scrypt\$\d+\$\d+\$\d+\$[^\s]+"), "[REDACTED_PASSWORD_HASH]"),
    (re.compile(r"-----BEGIN[^-]*PRIVATE KEY-----[\s\S]*?-----END[^-]*PRIVATE KEY-----", re.IGNORECASE), "[REDACTED_PRIVATE_KEY]"),
)

_DISCLAIMER = (
    "Hash chaining provides tamper-evidence against accidental edits or partial record tampering; "
    "it does not guarantee absolute protection against a privileged attacker able to rewrite the "
    "entire database and recompute the full hash chain."
)


def _normalize_key_name(key: str) -> str:
    return re.sub(r"[^a-z0-9]", "", key.lower())


def sanitize_audit_string(value: str) -> str:
    cleaned = "".join(ch if (32 <= ord(ch) < 127 or ch == "\t") else " " for ch in value)
    for pattern, replacement in _VALUE_REDACT_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned[:1000]


def sanitize_audit_details(details: Any) -> Any:
    """Recursively strip/redact sensitive credentials, tokens, hashes, and private keys."""
    if details is None:
        return {}
    if isinstance(details, dict):
        sanitized: dict[str, Any] = {}
        for k, v in details.items():
            key_str = str(k)[:100]
            if _normalize_key_name(key_str) in _SENSITIVE_DETAIL_KEYS:
                sanitized[key_str] = "[REDACTED]"
            else:
                sanitized[key_str] = sanitize_audit_details(v)
        return sanitized
    if isinstance(details, (list, tuple)):
        return [sanitize_audit_details(item) for item in list(details)[:50]]
    if isinstance(details, str):
        return sanitize_audit_string(details)
    if isinstance(details, (bool, int, float)):
        return details
    if isinstance(details, datetime):
        return to_canonical_utc_z(details)
    return sanitize_audit_string(str(details))


def compute_audit_record_hash(
    *,
    sequence_number: int,
    event_id: str,
    event_type: str,
    event_category: str,
    occurred_at: datetime,
    actor_id: str | None,
    actor_type: str | None,
    agent_id: str | None,
    resource: str | None,
    request_id: str | None,
    outcome: str,
    details: dict[str, Any],
    previous_hash: str,
) -> str:
    """Compute canonical SHA-256 digest over deterministic sorted UTF-8 JSON."""
    payload = {
        "sequenceNumber": sequence_number,
        "eventId": event_id,
        "eventType": event_type,
        "eventCategory": event_category,
        "occurredAt": to_canonical_utc_z(occurred_at),
        "actorId": actor_id,
        "actorType": actor_type,
        "agentId": agent_id,
        "resource": resource,
        "requestId": request_id,
        "outcome": outcome,
        "details": details,
        "previousHash": previous_hash,
    }
    canonical_json = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    return hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()


def append_audit_event(
    db: Session,
    *,
    event_type: str,
    event_category: AuditEventCategory,
    outcome: AuditOutcome,
    actor_id: str | None = None,
    actor_type: str | None = None,
    agent_id: str | None = None,
    resource: str | None = None,
    request_id: str | None = None,
    details: dict[str, Any] | None = None,
    occurred_at: datetime | None = None,
    commit: bool = False,
) -> AuditEvent:
    """
    Transactionally append a canonical SHA-256 hash-chained audit record.
    Serializes sequence assignment under an in-process lock with retry protection on
    SQLite unique constraint races across concurrent worker threads.
    """
    ts = to_canonical_utc(occurred_at or utc_now())
    sanitized_details = sanitize_audit_details(details or {})
    if not isinstance(sanitized_details, dict):
        sanitized_details = {"value": sanitized_details}

    safe_actor = sanitize_audit_string(actor_id)[:120] if actor_id else None
    safe_agent = sanitize_audit_string(agent_id)[:64] if agent_id else None
    safe_resource = sanitize_audit_string(resource)[:255] if resource else None
    safe_request = sanitize_audit_string(request_id)[:64] if request_id else None

    for attempt in range(5):
        with _AUDIT_CHAIN_LOCK:
            tail = db.execute(
                select(AuditEvent).order_by(AuditEvent.sequence_number.desc()).limit(1)
            ).scalar_one_or_none()
            seq = (tail.sequence_number + 1) if tail is not None else 1
            prev_hash = tail.current_hash if tail is not None else AUDIT_GENESIS_HASH
            row_id = generate_entity_id("aud")
            event_id = generate_entity_id("evt")
            current_hash = compute_audit_record_hash(
                sequence_number=seq,
                event_id=event_id,
                event_type=event_type,
                event_category=event_category.value,
                occurred_at=ts,
                actor_id=safe_actor,
                actor_type=actor_type,
                agent_id=safe_agent,
                resource=safe_resource,
                request_id=safe_request,
                outcome=outcome.value,
                details=sanitized_details,
                previous_hash=prev_hash,
            )
            record = AuditEvent(
                id=row_id,
                sequence_number=seq,
                event_id=event_id,
                event_type=event_type,
                event_category=event_category.value,
                occurred_at=ts,
                actor_id=safe_actor,
                actor_type=actor_type,
                agent_id=safe_agent,
                resource=safe_resource,
                request_id=safe_request,
                outcome=outcome.value,
                details=sanitized_details,
                previous_hash=prev_hash,
                current_hash=current_hash,
            )
            db.add(record)
            try:
                if commit:
                    db.commit()
                    db.refresh(record)
                else:
                    db.flush()
                return record
            except IntegrityError:
                if commit:
                    db.rollback()
                    if attempt == 4:
                        raise
                    continue
                raise

    raise RuntimeError("Failed to append tamper-evident audit event after retries.")


def record_isolated_audit_event(
    bind_session: Session,
    *,
    event_type: str,
    event_category: AuditEventCategory,
    outcome: AuditOutcome,
    actor_id: str | None = None,
    actor_type: str | None = None,
    agent_id: str | None = None,
    resource: str | None = None,
    request_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """
    Commit an audit event in an isolated session sharing the same database bind.
    Used for authentication and PEP rejection failures that raise HTTPException(401/403)
    without disturbing the caller's request transaction.
    """
    engine = bind_session.get_bind()
    IsolatedSession = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)
    with IsolatedSession() as iso_db:
        append_audit_event(
            iso_db,
            event_type=event_type,
            event_category=event_category,
            outcome=outcome,
            actor_id=actor_id,
            actor_type=actor_type,
            agent_id=agent_id,
            resource=resource,
            request_id=request_id,
            details=details,
            commit=True,
        )


def list_audit_events(
    db: Session,
    *,
    event_category: AuditEventCategory | None = None,
    event_type: str | None = None,
    actor_id: str | None = None,
    agent_id: str | None = None,
    outcome: AuditOutcome | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[AuditEventResponse]:
    stmt = select(AuditEvent).order_by(AuditEvent.sequence_number.desc())
    if event_category is not None:
        stmt = stmt.where(AuditEvent.event_category == event_category.value)
    if event_type and event_type.strip():
        stmt = stmt.where(AuditEvent.event_type == event_type.strip())
    if actor_id and actor_id.strip():
        stmt = stmt.where(AuditEvent.actor_id == actor_id.strip())
    if agent_id and agent_id.strip():
        stmt = stmt.where(AuditEvent.agent_id == agent_id.strip())
    if outcome is not None:
        stmt = stmt.where(AuditEvent.outcome == outcome.value)

    stmt = stmt.offset(max(0, offset)).limit(max(1, min(limit, 500)))
    rows = db.execute(stmt).scalars().all()
    return [AuditEventResponse.model_validate(r) for r in rows]


def get_audit_event(db: Session, event_id: str) -> AuditEventResponse:
    row = db.execute(select(AuditEvent).where(AuditEvent.event_id == event_id)).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Audit event '{event_id}' not found.",
        )
    return AuditEventResponse.model_validate(row)


def verify_audit_chain(db: Session) -> AuditChainVerificationResponse:
    """
    Verify hash-chain integrity across every persisted AuditEvent in sequence order:
    - Genesis linkage (sequence_number=1 -> AUDIT_GENESIS_HASH)
    - Sequence continuity (detects missing/deleted records)
    - Previous-hash linkage continuity
    - Canonical SHA-256 recomputation per record (detects altered fields or corrupted hashes)
    """
    rows = db.execute(select(AuditEvent).order_by(AuditEvent.sequence_number.asc())).scalars().all()
    total = len(rows)
    if total == 0:
        return AuditChainVerificationResponse(
            valid=True,
            status="EMPTY_CHAIN",
            total_records=0,
            verified_records=0,
            first_sequence=None,
            last_sequence=None,
            genesis_hash=AUDIT_GENESIS_HASH,
            head_hash=None,
            anomalies=[],
            tamper_evidence_disclaimer=_DISCLAIMER,
        )

    anomalies: list[AuditChainAnomalyResponse] = []
    verified_count = 0
    expected_seq = 1
    expected_prev_hash = AUDIT_GENESIS_HASH

    for row in rows:
        row_ok = True
        if row.sequence_number != expected_seq:
            anomalies.append(
                AuditChainAnomalyResponse(
                    sequence_number=row.sequence_number,
                    event_id=row.event_id,
                    anomaly_type="MISSING_SEQUENCE_GAP",
                    detail=(
                        f"Expected sequenceNumber {expected_seq} but found {row.sequence_number}; "
                        "one or more audit records are missing."
                    ),
                )
            )
            row_ok = False

        if not hmac.compare_digest(row.previous_hash, expected_prev_hash):
            anomalies.append(
                AuditChainAnomalyResponse(
                    sequence_number=row.sequence_number,
                    event_id=row.event_id,
                    anomaly_type="PREVIOUS_HASH_MISMATCH",
                    detail="Record previousHash does not match prior record's currentHash (or genesis hash).",
                )
            )
            row_ok = False

        recomputed = compute_audit_record_hash(
            sequence_number=row.sequence_number,
            event_id=row.event_id,
            event_type=row.event_type,
            event_category=row.event_category,
            occurred_at=row.occurred_at,
            actor_id=row.actor_id,
            actor_type=row.actor_type,
            agent_id=row.agent_id,
            resource=row.resource,
            request_id=row.request_id,
            outcome=row.outcome,
            details=row.details if isinstance(row.details, dict) else {},
            previous_hash=row.previous_hash,
        )
        if not hmac.compare_digest(row.current_hash, recomputed):
            anomalies.append(
                AuditChainAnomalyResponse(
                    sequence_number=row.sequence_number,
                    event_id=row.event_id,
                    anomaly_type="RECORD_HASH_MISMATCH",
                    detail="Stored currentHash does not match canonical SHA-256 recomputation; record was altered.",
                )
            )
            row_ok = False

        if row_ok:
            verified_count += 1

        expected_seq = row.sequence_number + 1
        expected_prev_hash = row.current_hash

    valid = len(anomalies) == 0
    return AuditChainVerificationResponse(
        valid=valid,
        status="VALID" if valid else "TAMPERED",
        total_records=total,
        verified_records=verified_count,
        first_sequence=rows[0].sequence_number,
        last_sequence=rows[-1].sequence_number,
        genesis_hash=AUDIT_GENESIS_HASH,
        head_hash=rows[-1].current_hash,
        anomalies=anomalies,
        tamper_evidence_disclaimer=_DISCLAIMER,
    )
