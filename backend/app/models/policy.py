from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, utc_now


class SecurityPolicy(TimestampMixin, Base):
    """Deterministic versioned security policy specification (JSON rule structure, zero eval)."""

    __tablename__ = "security_policies"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    policy_key: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(24), index=True, nullable=False, default="INACTIVE")
    priority: Mapped[int] = mapped_column(Integer, index=True, nullable=False, default=100)
    policy_definition: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)

    assignments: Mapped[list["PolicyAssignment"]] = relationship(
        back_populates="policy",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PolicyAssignment(Base):
    """Explicit binding of a security policy to an autonomous AI agent (no global implicit wildcards)."""

    __tablename__ = "policy_assignments"
    __table_args__ = (UniqueConstraint("policy_id", "agent_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    policy_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("security_policies.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    agent_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("agents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    assignment_status: Mapped[str] = mapped_column(
        String(24),
        index=True,
        nullable=False,
        default="ACTIVE",
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    policy: Mapped[SecurityPolicy] = relationship(back_populates="assignments")


class ToolAuthorization(Base):
    """Explicit, scoped, expirable authorization grant linking an agent to a registered AgentTool."""

    __tablename__ = "tool_authorizations"
    __table_args__ = (UniqueConstraint("agent_id", "tool_id"),)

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
    authorization_status: Mapped[str] = mapped_column(
        String(24),
        index=True,
        nullable=False,
        default="AUTHORIZED",
    )
    permission_scope: Mapped[str] = mapped_column(String(255), nullable=False)
    granted_by: Mapped[str] = mapped_column(String(120), nullable=False)
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        index=True,
        nullable=True,
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class PolicyDecision(Base):
    """
    Append-style audit trail for every deterministic PDP evaluation.
    Uses plain indexed identifiers for agent_id and tool_id so evaluations of unknown
    agents or unknown tools fail closed AND persist cleanly without FK errors.
    """

    __tablename__ = "policy_decisions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    decision_id: Mapped[str] = mapped_column(String(36), unique=True, index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tool_id: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    requested_action: Mapped[str] = mapped_column(String(64), nullable=False)
    requested_resource: Mapped[str] = mapped_column(String(255), nullable=False)
    decision: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    reason_code: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    policy_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
        default=utc_now,
        nullable=False,
    )
    request_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
