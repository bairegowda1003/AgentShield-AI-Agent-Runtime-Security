from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class ApprovalRequest(TimestampMixin, Base):
    """
    Human-in-the-loop governance approval request bound strictly to its original
    (agent, tool, action, resource, scope) tuple and policy decision.
    """

    __tablename__ = "approval_requests"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    agent_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("agents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    tool_id: Mapped[str] = mapped_column(
        String(40),
        ForeignKey("agent_tools.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    tool_name: Mapped[str] = mapped_column(String(100), nullable=False)
    requested_action: Mapped[str] = mapped_column(String(64), nullable=False)
    requested_resource: Mapped[str] = mapped_column(String(255), nullable=False)
    requested_scope: Mapped[str] = mapped_column(String(120), nullable=False)
    request_context: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    policy_decision_id: Mapped[str] = mapped_column(
        String(36),
        unique=True,
        index=True,
        nullable=False,
    )
    matched_policy_key: Mapped[str | None] = mapped_column(String(80), nullable=True)
    matched_rule_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    requested_by: Mapped[str] = mapped_column(String(120), nullable=False)
    request_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)

    status: Mapped[str] = mapped_column(String(24), index=True, nullable=False, default="PENDING")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)

    decided_by: Mapped[str | None] = mapped_column(String(36), nullable=True)
    decided_by_username: Mapped[str | None] = mapped_column(String(64), nullable=True)
    decision_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    consumed_by_decision_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
