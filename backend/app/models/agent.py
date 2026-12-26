from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, utc_now


class Agent(TimestampMixin, Base):
    """Registered autonomous AI agent workload and public-key identity record."""

    __tablename__ = "agents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    owner: Mapped[str] = mapped_column(String(120), nullable=False)
    department: Mapped[str] = mapped_column(String(120), nullable=False)
    model_provider: Mapped[str] = mapped_column(String(64), nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), nullable=False)
    model: Mapped[str] = mapped_column(String(192), nullable=False)
    endpoint: Mapped[str | None] = mapped_column(String(500), nullable=True)
    purpose: Mapped[str] = mapped_column(Text, nullable=False)

    status: Mapped[str] = mapped_column(
        String(32),
        index=True,
        nullable=False,
        default="PENDING_VERIFICATION",
    )
    verification_method: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="ED25519_KEY",
    )
    public_key_pem: Mapped[str] = mapped_column(Text, nullable=False)
    identity_status: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="PENDING",
    )
    identity_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    identity_fingerprint: Mapped[str] = mapped_column(String(71), unique=True, nullable=False)

    risk_tier: Mapped[str] = mapped_column(String(16), nullable=False)
    permissions_summary: Mapped[str] = mapped_column(String(500), nullable=False)
    requests_today: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    blocked_today: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    tools: Mapped[list["AgentTool"]] = relationship(
        back_populates="agent",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="AgentTool.tool_name",
    )
    challenges: Mapped[list["AgentIdentityChallenge"]] = relationship(
        back_populates="agent",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="AgentIdentityChallenge.issued_at.desc()",
    )
    lifecycle_events: Mapped[list["AgentLifecycleEvent"]] = relationship(
        back_populates="agent",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="AgentLifecycleEvent.created_at.desc()",
    )


class AgentIdentityChallenge(Base):
    """Single-use anti-replay challenge storing only hashed challenge and nonce digests."""

    __tablename__ = "agent_identity_challenges"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    agent_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("agents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    purpose: Mapped[str] = mapped_column(String(32), nullable=False)
    challenge_sha256: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    nonce_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    expected_fingerprint: Mapped[str] = mapped_column(String(71), nullable=False)
    status: Mapped[str] = mapped_column(
        String(24),
        index=True,
        nullable=False,
        default="PENDING",
    )
    failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
        nullable=False,
    )
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    agent: Mapped[Agent] = relationship(back_populates="challenges")


class AgentTool(Base):
    """Requested tool & permission manifest bound to an agent (registration never authorizes)."""

    __tablename__ = "agent_tools"
    __table_args__ = (UniqueConstraint("agent_id", "tool_name"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    agent_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("agents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    tool_name: Mapped[str] = mapped_column(String(100), nullable=False)
    permission_scope: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    authorization_status: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="REQUESTED",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    agent: Mapped[Agent] = relationship(back_populates="tools")


class AgentLifecycleEvent(Base):
    """Immutable lifecycle transition audit trail for registered agents."""

    __tablename__ = "agent_lifecycle_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    agent_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("agents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    from_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    actor: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )

    agent: Mapped[Agent] = relationship(back_populates="lifecycle_events")
