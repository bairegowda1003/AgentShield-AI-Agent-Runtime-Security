"""Phase 2E human approval requests and tamper-evident hash-chained audit events

Revision ID: 20261229_0005
Revises: 20261229_0004
Create Date: 20261229 12:35:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261229_0005"
down_revision: Union[str, Sequence[str], None] = "20261229_0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "approval_requests",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=36), nullable=False),
        sa.Column("tool_id", sa.String(length=40), nullable=False),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("requested_action", sa.String(length=64), nullable=False),
        sa.Column("requested_resource", sa.String(length=255), nullable=False),
        sa.Column("requested_scope", sa.String(length=120), nullable=False),
        sa.Column("request_context", sa.JSON(), nullable=False),
        sa.Column("policy_decision_id", sa.String(length=36), nullable=False),
        sa.Column("matched_policy_key", sa.String(length=80), nullable=True),
        sa.Column("matched_rule_id", sa.String(length=64), nullable=True),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("requested_by", sa.String(length=120), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_by", sa.String(length=36), nullable=True),
        sa.Column("decided_by_username", sa.String(length=64), nullable=True),
        sa.Column("decision_reason", sa.String(length=500), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("consumed_by_decision_id", sa.String(length=36), nullable=True),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_approval_requests_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tool_id"],
            ["agent_tools.id"],
            name=op.f("fk_approval_requests_tool_id_agent_tools"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_requests")),
        sa.UniqueConstraint("policy_decision_id", name=op.f("uq_approval_requests_policy_decision_id")),
    )
    with op.batch_alter_table("approval_requests", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_approval_requests_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(op.f("ix_approval_requests_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index(
            op.f("ix_approval_requests_policy_decision_id"),
            ["policy_decision_id"],
            unique=True,
        )
        batch_op.create_index(op.f("ix_approval_requests_request_id"), ["request_id"], unique=False)
        batch_op.create_index(op.f("ix_approval_requests_status"), ["status"], unique=False)
        batch_op.create_index(op.f("ix_approval_requests_tool_id"), ["tool_id"], unique=False)

    op.create_table(
        "audit_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("event_id", sa.String(length=36), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("event_category", sa.String(length=32), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_id", sa.String(length=120), nullable=True),
        sa.Column("actor_type", sa.String(length=32), nullable=True),
        sa.Column("agent_id", sa.String(length=64), nullable=True),
        sa.Column("resource", sa.String(length=255), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("previous_hash", sa.String(length=64), nullable=False),
        sa.Column("current_hash", sa.String(length=64), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_events")),
        sa.UniqueConstraint("current_hash", name=op.f("uq_audit_events_current_hash")),
        sa.UniqueConstraint("event_id", name=op.f("uq_audit_events_event_id")),
        sa.UniqueConstraint("sequence_number", name=op.f("uq_audit_events_sequence_number")),
    )
    with op.batch_alter_table("audit_events", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_audit_events_actor_id"), ["actor_id"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_event_category"), ["event_category"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_event_id"), ["event_id"], unique=True)
        batch_op.create_index(op.f("ix_audit_events_event_type"), ["event_type"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_occurred_at"), ["occurred_at"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_outcome"), ["outcome"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_request_id"), ["request_id"], unique=False)
        batch_op.create_index(op.f("ix_audit_events_sequence_number"), ["sequence_number"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("audit_events", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_audit_events_sequence_number"))
        batch_op.drop_index(op.f("ix_audit_events_request_id"))
        batch_op.drop_index(op.f("ix_audit_events_outcome"))
        batch_op.drop_index(op.f("ix_audit_events_occurred_at"))
        batch_op.drop_index(op.f("ix_audit_events_event_type"))
        batch_op.drop_index(op.f("ix_audit_events_event_id"))
        batch_op.drop_index(op.f("ix_audit_events_event_category"))
        batch_op.drop_index(op.f("ix_audit_events_agent_id"))
        batch_op.drop_index(op.f("ix_audit_events_actor_id"))
    op.drop_table("audit_events")

    with op.batch_alter_table("approval_requests", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_approval_requests_tool_id"))
        batch_op.drop_index(op.f("ix_approval_requests_status"))
        batch_op.drop_index(op.f("ix_approval_requests_request_id"))
        batch_op.drop_index(op.f("ix_approval_requests_policy_decision_id"))
        batch_op.drop_index(op.f("ix_approval_requests_expires_at"))
        batch_op.drop_index(op.f("ix_approval_requests_agent_id"))
    op.drop_table("approval_requests")
