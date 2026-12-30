"""Phase 3 runtime security gateway, controlled tool registry, threat records, and execution logs

Revision ID: 20261230_0006
Revises: 20261229_0005
Create Date: 2026-12-30 18:40:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261230_0006"
down_revision: Union[str, Sequence[str], None] = "20261229_0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "registered_tools",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("supported_actions", sa.JSON(), nullable=False),
        sa.Column("required_scope", sa.String(length=120), nullable=False),
        sa.Column("input_schema", sa.JSON(), nullable=False),
        sa.Column("handler_key", sa.String(length=80), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_registered_tools")),
        sa.UniqueConstraint("handler_key", name=op.f("uq_registered_tools_handler_key")),
        sa.UniqueConstraint("tool_name", name=op.f("uq_registered_tools_tool_name")),
    )
    with op.batch_alter_table("registered_tools", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_registered_tools_category"), ["category"], unique=False)
        batch_op.create_index(op.f("ix_registered_tools_is_active"), ["is_active"], unique=False)
        batch_op.create_index(op.f("ix_registered_tools_tool_name"), ["tool_name"], unique=True)

    op.create_table(
        "runtime_gateway_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("idempotency_key", sa.String(length=120), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("pep_service_id", sa.String(length=80), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("requested_action", sa.String(length=64), nullable=False),
        sa.Column("requested_resource", sa.String(length=255), nullable=False),
        sa.Column("requested_scope", sa.String(length=120), nullable=False),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("reason_code", sa.String(length=64), nullable=False),
        sa.Column("policy_decision_id", sa.String(length=36), nullable=True),
        sa.Column("approval_request_id", sa.String(length=36), nullable=True),
        sa.Column("threat_detected", sa.Boolean(), nullable=False),
        sa.Column("threat_severity", sa.String(length=16), nullable=True),
        sa.Column("dlp_detected", sa.Boolean(), nullable=False),
        sa.Column("dlp_action", sa.String(length=16), nullable=True),
        sa.Column("execution_status", sa.String(length=32), nullable=False),
        sa.Column("execution_duration_ms", sa.Float(), nullable=True),
        sa.Column("total_duration_ms", sa.Float(), nullable=False),
        sa.Column("findings_summary", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_runtime_gateway_events")),
        sa.UniqueConstraint(
            "idempotency_key", name=op.f("uq_runtime_gateway_events_idempotency_key")
        ),
    )
    with op.batch_alter_table("runtime_gateway_events", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_runtime_gateway_events_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(op.f("ix_runtime_gateway_events_created_at"), ["created_at"], unique=False)
        batch_op.create_index(op.f("ix_runtime_gateway_events_dlp_detected"), ["dlp_detected"], unique=False)
        batch_op.create_index(
            op.f("ix_runtime_gateway_events_idempotency_key"), ["idempotency_key"], unique=True
        )
        batch_op.create_index(op.f("ix_runtime_gateway_events_outcome"), ["outcome"], unique=False)
        batch_op.create_index(
            op.f("ix_runtime_gateway_events_pep_service_id"), ["pep_service_id"], unique=False
        )
        batch_op.create_index(op.f("ix_runtime_gateway_events_reason_code"), ["reason_code"], unique=False)
        batch_op.create_index(op.f("ix_runtime_gateway_events_request_id"), ["request_id"], unique=False)
        batch_op.create_index(
            op.f("ix_runtime_gateway_events_threat_detected"), ["threat_detected"], unique=False
        )
        batch_op.create_index(op.f("ix_runtime_gateway_events_tool_name"), ["tool_name"], unique=False)

    op.create_table(
        "threat_detection_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("gateway_event_id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("threat_category", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False),
        sa.Column("confidence_score", sa.Float(), nullable=False),
        sa.Column("detection_source", sa.String(length=32), nullable=False),
        sa.Column("rule_id", sa.String(length=64), nullable=False),
        sa.Column("explanation", sa.String(length=500), nullable=False),
        sa.Column("recommended_action", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["gateway_event_id"],
            ["runtime_gateway_events.id"],
            name=op.f("fk_threat_detection_records_gateway_event_id_runtime_gateway_events"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_threat_detection_records")),
    )
    with op.batch_alter_table("threat_detection_records", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_threat_detection_records_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(op.f("ix_threat_detection_records_created_at"), ["created_at"], unique=False)
        batch_op.create_index(
            op.f("ix_threat_detection_records_detection_source"), ["detection_source"], unique=False
        )
        batch_op.create_index(
            op.f("ix_threat_detection_records_gateway_event_id"), ["gateway_event_id"], unique=False
        )
        batch_op.create_index(op.f("ix_threat_detection_records_severity"), ["severity"], unique=False)
        batch_op.create_index(
            op.f("ix_threat_detection_records_threat_category"), ["threat_category"], unique=False
        )

    op.create_table(
        "tool_execution_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("gateway_event_id", sa.String(length=36), nullable=False),
        sa.Column("agent_id", sa.String(length=64), nullable=False),
        sa.Column("tool_id", sa.String(length=36), nullable=True),
        sa.Column("tool_name", sa.String(length=100), nullable=False),
        sa.Column("requested_action", sa.String(length=64), nullable=False),
        sa.Column("requested_resource", sa.String(length=255), nullable=False),
        sa.Column("execution_status", sa.String(length=32), nullable=False),
        sa.Column("duration_ms", sa.Float(), nullable=False),
        sa.Column("sanitized_output_preview", sa.String(length=500), nullable=True),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("is_demo_tool", sa.Boolean(), nullable=False),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["gateway_event_id"],
            ["runtime_gateway_events.id"],
            name=op.f("fk_tool_execution_records_gateway_event_id_runtime_gateway_events"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tool_execution_records")),
    )
    with op.batch_alter_table("tool_execution_records", schema=None) as batch_op:
        batch_op.create_index(op.f("ix_tool_execution_records_agent_id"), ["agent_id"], unique=False)
        batch_op.create_index(op.f("ix_tool_execution_records_executed_at"), ["executed_at"], unique=False)
        batch_op.create_index(
            op.f("ix_tool_execution_records_execution_status"), ["execution_status"], unique=False
        )
        batch_op.create_index(
            op.f("ix_tool_execution_records_gateway_event_id"), ["gateway_event_id"], unique=False
        )
        batch_op.create_index(op.f("ix_tool_execution_records_tool_name"), ["tool_name"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("tool_execution_records", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_tool_execution_records_tool_name"))
        batch_op.drop_index(op.f("ix_tool_execution_records_gateway_event_id"))
        batch_op.drop_index(op.f("ix_tool_execution_records_execution_status"))
        batch_op.drop_index(op.f("ix_tool_execution_records_executed_at"))
        batch_op.drop_index(op.f("ix_tool_execution_records_agent_id"))
    op.drop_table("tool_execution_records")

    with op.batch_alter_table("threat_detection_records", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_threat_detection_records_threat_category"))
        batch_op.drop_index(op.f("ix_threat_detection_records_severity"))
        batch_op.drop_index(op.f("ix_threat_detection_records_gateway_event_id"))
        batch_op.drop_index(op.f("ix_threat_detection_records_detection_source"))
        batch_op.drop_index(op.f("ix_threat_detection_records_created_at"))
        batch_op.drop_index(op.f("ix_threat_detection_records_agent_id"))
    op.drop_table("threat_detection_records")

    with op.batch_alter_table("runtime_gateway_events", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_runtime_gateway_events_tool_name"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_threat_detected"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_request_id"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_reason_code"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_pep_service_id"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_outcome"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_idempotency_key"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_dlp_detected"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_created_at"))
        batch_op.drop_index(op.f("ix_runtime_gateway_events_agent_id"))
    op.drop_table("runtime_gateway_events")

    with op.batch_alter_table("registered_tools", schema=None) as batch_op:
        batch_op.drop_index(op.f("ix_registered_tools_tool_name"))
        batch_op.drop_index(op.f("ix_registered_tools_is_active"))
        batch_op.drop_index(op.f("ix_registered_tools_category"))
    op.drop_table("registered_tools")
