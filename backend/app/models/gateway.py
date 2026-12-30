from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, utc_now


class RegisteredTool(TimestampMixin, Base):
    """
    Controlled runtime tool catalog. Only active tools mapped to allowlisted
    internal handlers can be executed by the AgentShield Runtime Security Gateway.
    """

    __tablename__ = "registered_tools"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    tool_name: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    description: Mapped[str] = mapped_column(String(500), nullable=False)
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    supported_actions: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    required_scope: Mapped[str] = mapped_column(String(120), nullable=False)
    input_schema: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    handler_key: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, index=True, nullable=False, default=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class RuntimeGatewayEvent(Base):
    """Sanitized runtime security gateway interception record for monitoring & metrics."""

    __tablename__ = "runtime_gateway_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    idempotency_key: Mapped[str | None] = mapped_column(
        String(120), unique=True, index=True, nullable=True
    )
    request_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    pep_service_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tool_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    requested_action: Mapped[str] = mapped_column(String(64), nullable=False)
    requested_resource: Mapped[str] = mapped_column(String(255), nullable=False)
    requested_scope: Mapped[str] = mapped_column(String(120), nullable=False)

    outcome: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    reason_code: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    policy_decision_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    approval_request_id: Mapped[str | None] = mapped_column(String(36), nullable=True)

    threat_detected: Mapped[bool] = mapped_column(Boolean, index=True, nullable=False, default=False)
    threat_severity: Mapped[str | None] = mapped_column(String(16), nullable=True)
    dlp_detected: Mapped[bool] = mapped_column(Boolean, index=True, nullable=False, default=False)
    dlp_action: Mapped[str | None] = mapped_column(String(16), nullable=True)

    execution_status: Mapped[str] = mapped_column(String(32), nullable=False)
    execution_duration_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    total_duration_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    findings_summary: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, default=utc_now, nullable=False
    )


class ThreatDetectionRecord(Base):
    """Persisted structured threat detection finding linked to a gateway interception."""

    __tablename__ = "threat_detection_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    gateway_event_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("runtime_gateway_events.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    agent_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tool_name: Mapped[str] = mapped_column(String(100), nullable=False)
    threat_category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False)
    detection_source: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    rule_id: Mapped[str] = mapped_column(String(64), nullable=False)
    explanation: Mapped[str] = mapped_column(String(500), nullable=False)
    recommended_action: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, default=utc_now, nullable=False
    )


class ToolExecutionRecord(Base):
    """Audit-safe record of controlled demonstration tool execution."""

    __tablename__ = "tool_execution_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    gateway_event_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("runtime_gateway_events.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    agent_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tool_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    tool_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    requested_action: Mapped[str] = mapped_column(String(64), nullable=False)
    requested_resource: Mapped[str] = mapped_column(String(255), nullable=False)
    execution_status: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    duration_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sanitized_output_preview: Mapped[str | None] = mapped_column(String(500), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_demo_tool: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    executed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, default=utc_now, nullable=False
    )
