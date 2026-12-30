from datetime import datetime
import re
from typing import Any

from pydantic import Field, field_validator

from app.schemas.agent import StrictRequestModel
from app.schemas.common import (
    CamelCaseModel,
    DetectionSource,
    DlpAction,
    GatewayOutcome,
    SeverityLevel,
    SupportedToolAction,
    ThreatCategory,
    ThreatRecommendedAction,
    ToolExecutionStatus,
)
from app.schemas.policy import (
    AGENT_EVAL_ID_PATTERN,
    APPROVAL_REF_PATTERN,
    FINGERPRINT_PATTERN,
    SCOPE_TOKEN_PATTERN,
    TOOL_REF_PATTERN,
    _ALLOWED_CONTEXT_KEYS,
    _reject_control_or_whitespace,
    _reject_unsafe_token,
    validate_canonical_resource,
)

IDEMPOTENCY_KEY_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{8,120}$")
HANDLER_KEY_PATTERN = re.compile(r"^[a-z0-9_]{3,80}$")
SAFE_CATEGORY_PATTERN = re.compile(r"^[a-z0-9_-]{2,64}$")


def _strip_required(value: object, label: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{label} must be a string.")
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{label} cannot be blank.")
    return cleaned


class ToolRegistryCreateRequest(StrictRequestModel):
    tool_name: str = Field(min_length=2, max_length=100)
    description: str = Field(min_length=5, max_length=500)
    category: str = Field(min_length=2, max_length=64)
    supported_actions: list[SupportedToolAction] = Field(min_length=1, max_length=9)
    required_scope: str = Field(min_length=2, max_length=120)
    input_schema: dict[str, Any]
    handler_key: str = Field(min_length=3, max_length=80)
    is_active: bool = True
    is_demo: bool = True

    @field_validator("tool_name", mode="before")
    @classmethod
    def _validate_tool_name(cls, value: object) -> str:
        cleaned = _strip_required(value, "toolName").lower()
        if not TOOL_REF_PATTERN.fullmatch(cleaned):
            raise ValueError("toolName must match '[a-z0-9_:-]{2,100}'.")
        return cleaned

    @field_validator("description", mode="before")
    @classmethod
    def _validate_description(cls, value: object) -> str:
        return _strip_required(value, "description")

    @field_validator("category", mode="before")
    @classmethod
    def _validate_category(cls, value: object) -> str:
        cleaned = _strip_required(value, "category").lower()
        if not SAFE_CATEGORY_PATTERN.fullmatch(cleaned):
            raise ValueError("category must match '[a-z0-9_-]{2,64}'.")
        return cleaned

    @field_validator("required_scope", mode="before")
    @classmethod
    def _validate_required_scope(cls, value: object) -> str:
        cleaned = _strip_required(value, "requiredScope").lower()
        _reject_unsafe_token(cleaned, "requiredScope")
        if not SCOPE_TOKEN_PATTERN.fullmatch(cleaned):
            raise ValueError("requiredScope contains disallowed characters.")
        return cleaned

    @field_validator("handler_key", mode="before")
    @classmethod
    def _validate_handler_key(cls, value: object) -> str:
        cleaned = _strip_required(value, "handlerKey").lower()
        if not HANDLER_KEY_PATTERN.fullmatch(cleaned):
            raise ValueError("handlerKey must match '[a-z0-9_]{3,80}'.")
        return cleaned

    @field_validator("input_schema")
    @classmethod
    def _validate_input_schema(cls, schema: dict[str, Any]) -> dict[str, Any]:
        if schema.get("type") != "object":
            raise ValueError("inputSchema must declare top-level type='object'.")
        props = schema.get("properties")
        if not isinstance(props, dict) or not props:
            raise ValueError("inputSchema must define non-empty 'properties'.")
        if schema.get("additionalProperties", False) is not False:
            raise ValueError("inputSchema must enforce additionalProperties=false.")
        return schema


class ToolStatusUpdateRequest(StrictRequestModel):
    is_active: bool
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("reason", mode="before")
    @classmethod
    def _validate_reason(cls, value: object) -> str | None:
        if value is None:
            return None
        return _strip_required(value, "reason")


class RegisteredToolResponse(CamelCaseModel):
    id: str
    tool_name: str
    description: str
    category: str
    supported_actions: list[SupportedToolAction]
    required_scope: str
    input_schema: dict[str, Any]
    handler_key: str
    is_active: bool
    is_demo: bool
    execution_mode_label: str = "CONTROLLED_DEMONSTRATION_TOOL"
    created_at: datetime
    updated_at: datetime


class GatewayExecuteRequest(StrictRequestModel):
    agent_id: str = Field(min_length=3, max_length=64)
    tool_name: str = Field(min_length=2, max_length=100)
    requested_action: SupportedToolAction
    requested_resource: str = Field(min_length=1, max_length=255)
    requested_scope: str = Field(min_length=1, max_length=120)
    presented_fingerprint: str | None = Field(default=None, max_length=120)
    approval_request_id: str | None = Field(default=None, max_length=64)
    idempotency_key: str | None = Field(default=None, max_length=120)
    tool_input: dict[str, Any] = Field(default_factory=dict)
    context: dict[str, str] = Field(default_factory=dict)

    @field_validator("agent_id", mode="before")
    @classmethod
    def _validate_agent_id(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("agentId must be a string.")
        _reject_control_or_whitespace(value, "agentId")
        if not AGENT_EVAL_ID_PATTERN.fullmatch(value):
            raise ValueError("agentId does not match valid identifier format.")
        return value

    @field_validator("tool_name", mode="before")
    @classmethod
    def _validate_tool_name(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("toolName must be a string.")
        _reject_control_or_whitespace(value, "toolName")
        if not TOOL_REF_PATTERN.fullmatch(value):
            raise ValueError("toolName does not match valid tool identifier format.")
        return value

    @field_validator("requested_resource", mode="before")
    @classmethod
    def _validate_resource(cls, value: object) -> str:
        return validate_canonical_resource(value, "requestedResource")

    @field_validator("requested_scope", mode="before")
    @classmethod
    def _validate_scope(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("requestedScope must be a string.")
        _reject_control_or_whitespace(value, "requestedScope")
        safe = _reject_unsafe_token(value, "requestedScope").lower()
        if not SCOPE_TOKEN_PATTERN.fullmatch(safe):
            raise ValueError("requestedScope contains disallowed characters.")
        return safe

    @field_validator("presented_fingerprint", mode="before")
    @classmethod
    def _validate_fingerprint(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("presentedFingerprint must be a string.")
        _reject_control_or_whitespace(value, "presentedFingerprint")
        if not FINGERPRINT_PATTERN.fullmatch(value):
            raise ValueError("presentedFingerprint must match 'sha256:<64 lowercase hex>'.")
        return value

    @field_validator("approval_request_id", mode="before")
    @classmethod
    def _validate_approval_request_id(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("approvalRequestId must be a string.")
        _reject_control_or_whitespace(value, "approvalRequestId")
        if not APPROVAL_REF_PATTERN.fullmatch(value):
            raise ValueError("approvalRequestId must match 'apr_<32 lowercase hex>'.")
        return value

    @field_validator("idempotency_key", mode="before")
    @classmethod
    def _validate_idempotency_key(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("idempotencyKey must be a string.")
        _reject_control_or_whitespace(value, "idempotencyKey")
        if not IDEMPOTENCY_KEY_PATTERN.fullmatch(value):
            raise ValueError("idempotencyKey must be 8..120 chars using [A-Za-z0-9_.:-].")
        return value

    @field_validator("tool_input")
    @classmethod
    def _validate_tool_input_bounds(cls, value: dict[str, Any]) -> dict[str, Any]:
        if len(value) > 25:
            raise ValueError("toolInput cannot exceed 25 top-level keys.")
        return value

    @field_validator("context")
    @classmethod
    def _validate_context(cls, ctx: dict[str, str]) -> dict[str, str]:
        if len(ctx) > 10:
            raise ValueError("Context cannot contain more than 10 attributes.")
        sanitized: dict[str, str] = {}
        for k, v in ctx.items():
            _reject_control_or_whitespace(k, "context key")
            if k not in _ALLOWED_CONTEXT_KEYS:
                raise ValueError(
                    f"Unsupported context key '{k}'; allowed keys: {sorted(_ALLOWED_CONTEXT_KEYS)}."
                )
            _reject_control_or_whitespace(v, f"context[{k}]")
            sanitized[k] = _reject_unsafe_token(v, f"context[{k}]")
        return sanitized


class DlpFindingSchema(CamelCaseModel):
    rule_id: str
    category: str
    location: str
    field_path: str
    action: DlpAction
    masked_preview: str


class ThreatFindingSchema(CamelCaseModel):
    threat_category: ThreatCategory
    severity: SeverityLevel
    confidence_score: float
    detection_source: DetectionSource
    rule_id: str
    explanation: str
    recommended_action: ThreatRecommendedAction


class GatewayExecuteResponse(CamelCaseModel):
    gateway_event_id: str
    request_id: str
    agent_id: str
    tool_name: str
    outcome: GatewayOutcome
    reason_code: str
    reason: str
    policy_decision_id: str | None = None
    approval_request_id: str | None = None
    execution_status: ToolExecutionStatus
    execution_duration_ms: float | None = None
    tool_output: dict[str, Any] | None = None
    is_demo_tool: bool = True
    threat_detected: bool
    threat_findings: list[ThreatFindingSchema] = Field(default_factory=list)
    dlp_detected: bool
    dlp_action: DlpAction
    dlp_findings: list[DlpFindingSchema] = Field(default_factory=list)
    dlp_limitation_note: str
    evaluated_at: datetime


class RuntimeGatewayEventResponse(CamelCaseModel):
    id: str
    idempotency_key: str | None = None
    request_id: str
    pep_service_id: str
    agent_id: str
    tool_name: str
    requested_action: str
    requested_resource: str
    requested_scope: str
    outcome: GatewayOutcome
    reason_code: str
    policy_decision_id: str | None = None
    approval_request_id: str | None = None
    threat_detected: bool
    threat_severity: str | None = None
    dlp_detected: bool
    dlp_action: str | None = None
    execution_status: ToolExecutionStatus
    execution_duration_ms: float | None = None
    total_duration_ms: float
    findings_summary: dict[str, Any]
    created_at: datetime


class ThreatDetectionRecordResponse(CamelCaseModel):
    id: str
    gateway_event_id: str
    agent_id: str
    tool_name: str
    threat_category: ThreatCategory
    severity: SeverityLevel
    confidence_score: float
    detection_source: DetectionSource
    rule_id: str
    explanation: str
    recommended_action: ThreatRecommendedAction
    created_at: datetime


class ToolExecutionRecordResponse(CamelCaseModel):
    id: str
    gateway_event_id: str
    agent_id: str
    tool_id: str | None = None
    tool_name: str
    requested_action: str
    requested_resource: str
    execution_status: ToolExecutionStatus
    duration_ms: float
    sanitized_output_preview: str | None = None
    error_code: str | None = None
    is_demo_tool: bool
    executed_at: datetime


class RuntimeMetricsResponse(CamelCaseModel):
    total_requests: int
    allowed_count: int
    blocked_count: int
    require_approval_count: int
    execution_failed_count: int
    threat_events_count: int
    dlp_events_count: int
    tool_executions_success: int
    tool_executions_failed: int
    pending_approvals_count: int
    registered_tools_count: int
    active_tools_count: int
    avg_total_duration_ms: float
    ollama_enabled: bool
    generated_at: datetime


class ThreatSummaryResponse(CamelCaseModel):
    total_findings: int
    by_severity: dict[str, int]
    by_category: dict[str, int]
    by_source: dict[str, int]
    recent_findings: list[ThreatDetectionRecordResponse]


class IntegrationProbeItemSchema(CamelCaseModel):
    id: str
    name: str
    category: str
    status: str
    detail: str
    endpoint_label: str
    implemented: bool = True
    checked_at: datetime


class MonitoringIntegrationsResponse(CamelCaseModel):
    environment: str
    overall_status: str
    services: list[IntegrationProbeItemSchema]
    safe_posture: dict[str, str | int | float | bool]
    checked_at: datetime
