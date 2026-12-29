from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, Integer, String, event
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.db.base import Base, utc_now


class AuditImmutabilityError(RuntimeError):
    """Raised if application ORM code attempts to modify or delete an append-only AuditEvent."""


class AuditEvent(Base):
    """
    Append-only SHA-256 hash-chained audit record.
    Hash chaining provides tamper-evidence against accidental or partial tampering,
    not absolute protection against a privileged attacker able to rewrite the entire database.
    """

    __tablename__ = "audit_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    sequence_number: Mapped[int] = mapped_column(Integer, unique=True, index=True, nullable=False)
    event_id: Mapped[str] = mapped_column(String(36), unique=True, index=True, nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    event_category: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
        default=utc_now,
        nullable=False,
    )
    actor_id: Mapped[str | None] = mapped_column(String(120), index=True, nullable=True)
    actor_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    agent_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    resource: Mapped[str | None] = mapped_column(String(255), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    outcome: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    previous_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    current_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)


@event.listens_for(Session, "before_flush")
def _enforce_audit_event_append_only(session: Session, _flush_context: Any, _instances: Any) -> None:
    """Prevent normal application code from updating or deleting persisted AuditEvent rows."""
    for obj in session.dirty:
        if isinstance(obj, AuditEvent) and session.is_modified(obj, include_collections=False):
            raise AuditImmutabilityError(
                "AuditEvent records are strictly append-only and cannot be modified."
            )
    for obj in session.deleted:
        if isinstance(obj, AuditEvent):
            raise AuditImmutabilityError(
                "AuditEvent records are strictly append-only and cannot be deleted."
            )
