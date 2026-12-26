"""Phase 2B agent identity, cryptographic challenges, tools, and lifecycle tables

Revision ID: 20261226_0002
Revises: 20261225_0001
Create Date: 2026-12-26 21:05:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261226_0002"
down_revision: Union[str, Sequence[str], None] = "20261225_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "agents",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("owner", sa.String(length=120), nullable=False),
        sa.Column("department", sa.String(length=120), nullable=False),
        sa.Column("model_provider", sa.String(length=64), nullable=False),
        sa.Column("model_name", sa.String(length=120), nullable=False),
        sa.Column("model", sa.String(length=192), nullable=False),
        sa.Column("endpoint", sa.String(length=500), nullable=True),
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("verification_method", sa.String(length=32), nullable=False),
        sa.Column("public_key_pem", sa.Text(), nullable=False),
        sa.Column("identity_status", sa.String(length=24), nullable=False),
        sa.Column("identity_verified", sa.Boolean(), nullable=False),
        sa.Column("identity_fingerprint", sa.String(length=71), nullable=False),
        sa.Column("risk_tier", sa.String(length=16), nullable=False),
        sa.Column("permissions_summary", sa.String(length=500), nullable=False),
        sa.Column("requests_today", sa.Integer(), nullable=False),
        sa.Column("blocked_today", sa.Integer(), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("suspended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agents")),
        sa.UniqueConstraint("identity_fingerprint", name=op.f("uq_agents_identity_fingerprint")),
        sa.UniqueConstraint("slug", name=op.f("uq_agents_slug")),
    )
    with op.batch_alter_table("agents", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_agents_slug"), ["slug"], unique=True)
        batch_op.create_index(op.f("ix_agents_status"), ["status"], unique=False)

    op.create_table(
        "agent_identity_challenges",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=36), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("challenge_sha256", sa.String(length=64), nullable=False),
        sa.Column("nonce_sha256", sa.String(length=64), nullable=False),
        sa.Column("expected_fingerprint", sa.String(length=71), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("failed_attempts", sa.Integer(), nullable=False),
        sa.Column("max_attempts", sa.Integer(), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_agent_identity_challenges_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_identity_challenges")),
        sa.UniqueConstraint(
            "challenge_sha256",
            name=op.f("uq_agent_identity_challenges_challenge_sha256"),
        ),
    )
    with op.batch_alter_table("agent_identity_challenges", schema=None) as batch_op:
        batch_op.create_index(
            op.f("ix_agent_identity_challenges_agent_id"),
            ["agent_id"],
            unique=False,
        )
        batch_op.create_index(
            op.f("ix_agent_identity_challenges_expires_at"),
            ["expires_at"],
            unique=False,
        )
        batch_op.create_index(
            op.f("ix_agent_identity_challenges_status"),
            ["status"],
            unique=False,
        )

    op.create_table(
        "agent_tools",
        sa.Column("id", sa.String(length=40), nullable=False),
        sa.Column("agent_id", sa.String(length=36), nullable=False),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("permission_scope", sa.String(length=120), nullable=False),
        sa.Column("authorization_status", sa.String(length=24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_agent_tools_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_tools")),
        sa.UniqueConstraint("agent_id", "tool_name", name=op.f("uq_agent_tools_agent_id")),
    )
    with op.batch_alter_table("agent_tools", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_agent_tools_agent_id"), ["agent_id"], unique=False)

    op.create_table(
        "agent_lifecycle_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=36), nullable=False),
        sa.Column("from_status", sa.String(length=32), nullable=True),
        sa.Column("to_status", sa.String(length=32), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("actor", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_agent_lifecycle_events_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_lifecycle_events")),
    )
    with op.batch_alter_table("agent_lifecycle_events", schema=None) as batch_op:
        batch_op.create_index(
            op.f("ix_agent_lifecycle_events_agent_id"),
            ["agent_id"],
            unique=False,
        )


def downgrade() -> None:
    with op.batch_alter_table("agent_lifecycle_events", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_agent_lifecycle_events_agent_id"))
    op.drop_table("agent_lifecycle_events")

    with op.batch_alter_table("agent_tools", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_agent_tools_agent_id"))
    op.drop_table("agent_tools")

    with op.batch_alter_table("agent_identity_challenges", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_agent_identity_challenges_status"))
        batch_op.drop_index(op.f("ix_agent_identity_challenges_expires_at"))
        batch_op.drop_index(op.f("ix_agent_identity_challenges_agent_id"))
    op.drop_table("agent_identity_challenges")

    with op.batch_alter_table("agents", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_agents_status"))
        batch_op.drop_index(op.f("ix_agents_slug"))
    op.drop_table("agents")
