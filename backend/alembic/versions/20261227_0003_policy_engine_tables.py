"""Phase 2C deterministic policy engine, assignments, tool authorizations, and decisions

Revision ID: 20261227_0003
Revises: 20261226_0002
Create Date: 2026-12-27 19:55:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261227_0003"
down_revision: Union[str, Sequence[str], None] = "20261226_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "security_policies",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("policy_key", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("priority", sa.Integer(), nullable=False),
        sa.Column("policy_definition", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_security_policies")),
        sa.UniqueConstraint("policy_key", name=op.f("uq_security_policies_policy_key")),
    )
    with op.batch_alter_table("security_policies", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_security_policies_policy_key"), ["policy_key"], unique=True)
        batch_op.create_index(op.f("ix_security_policies_priority"), ["priority"], unique=False)
        batch_op.create_index(op.f("ix_security_policies_status"), ["status"], unique=False)

    op.create_table(
        "policy_assignments",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("policy_id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=36), nullable=False),
        sa.Column("assignment_status", sa.String(length=24), nullable=False),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_policy_assignments_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["policy_id"],
            ["security_policies.id"],
            name=op.f("fk_policy_assignments_policy_id_security_policies"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_policy_assignments")),
        sa.UniqueConstraint("policy_id", "agent_id", name=op.f("uq_policy_assignments_policy_id")),
    )
    with op.batch_alter_table("policy_assignments", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_policy_assignments_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(
            op.f("ix_policy_assignments_assignment_status"),
            ["assignment_status"],
            unique=False,
        )
        batch_op.create_index(op.f("ix_policy_assignments_policy_id"), ["policy_id"], unique=False)

    op.create_table(
        "tool_authorizations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=36), nullable=False),
        sa.Column("tool_id", sa.String(length=40), nullable=False),
        sa.Column("authorization_status", sa.String(length=24), nullable=False),
        sa.Column("permission_scope", sa.String(length=255), nullable=False),
        sa.Column("granted_by", sa.String(length=120), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["agents.id"],
            name=op.f("fk_tool_authorizations_agent_id_agents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tool_id"],
            ["agent_tools.id"],
            name=op.f("fk_tool_authorizations_tool_id_agent_tools"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tool_authorizations")),
        sa.UniqueConstraint("agent_id", "tool_id", name=op.f("uq_tool_authorizations_agent_id")),
    )
    with op.batch_alter_table("tool_authorizations", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_tool_authorizations_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(
            op.f("ix_tool_authorizations_authorization_status"),
            ["authorization_status"],
            unique=False,
        )
        batch_op.create_index(op.f("ix_tool_authorizations_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index(op.f("ix_tool_authorizations_tool_id"), ["tool_id"], unique=False)

    op.create_table(
        "policy_decisions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("decision_id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("tool_id", sa.String(length=100), nullable=False),
        sa.Column("requested_action", sa.String(length=64), nullable=False),
        sa.Column("requested_resource", sa.String(length=255), nullable=False),
        sa.Column("decision", sa.String(length=24), nullable=False),
        sa.Column("reason_code", sa.String(length=64), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("policy_version", sa.Integer(), nullable=True),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_policy_decisions")),
        sa.UniqueConstraint("decision_id", name=op.f("uq_policy_decisions_decision_id")),
    )
    with op.batch_alter_table("policy_decisions", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_policy_decisions_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(op.f("ix_policy_decisions_decision"), ["decision"], unique=False)
        batch_op.create_index(op.f("ix_policy_decisions_decision_id"), ["decision_id"], unique=True)
        batch_op.create_index(op.f("ix_policy_decisions_evaluated_at"), ["evaluated_at"], unique=False)
        batch_op.create_index(op.f("ix_policy_decisions_reason_code"), ["reason_code"], unique=False)
        batch_op.create_index(op.f("ix_policy_decisions_request_id"), ["request_id"], unique=False)
        batch_op.create_index(op.f("ix_policy_decisions_tool_id"), ["tool_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("policy_decisions", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_policy_decisions_tool_id"))
        batch_op.drop_index(op.f("ix_policy_decisions_request_id"))
        batch_op.drop_index(op.f("ix_policy_decisions_reason_code"))
        batch_op.drop_index(op.f("ix_policy_decisions_evaluated_at"))
        batch_op.drop_index(op.f("ix_policy_decisions_decision_id"))
        batch_op.drop_index(op.f("ix_policy_decisions_decision"))
        batch_op.drop_index(op.f("ix_policy_decisions_agent_id"))
    op.drop_table("policy_decisions")

    with op.batch_alter_table("tool_authorizations", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_tool_authorizations_tool_id"))
        batch_op.drop_index(op.f("ix_tool_authorizations_expires_at"))
        batch_op.drop_index(op.f("ix_tool_authorizations_authorization_status"))
        batch_op.drop_index(op.f("ix_tool_authorizations_agent_id"))
    op.drop_table("tool_authorizations")

    with op.batch_alter_table("policy_assignments", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_policy_assignments_policy_id"))
        batch_op.drop_index(op.f("ix_policy_assignments_assignment_status"))
        batch_op.drop_index(op.f("ix_policy_assignments_agent_id"))
    op.drop_table("policy_assignments")

    with op.batch_alter_table("security_policies", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_security_policies_status"))
        batch_op.drop_index(op.f("ix_security_policies_priority"))
        batch_op.drop_index(op.f("ix_security_policies_policy_key"))
    op.drop_table("security_policies")
