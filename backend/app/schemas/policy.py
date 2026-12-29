from datetime import datetime, timezone
import re
from typing import Any, Literal

from pydantic import Field, field_validator, model_validator

from app.schemas.agent import MAX_PERMISSION_SCOPE_LENGTH, StrictRequestModel
from app.schemas.common import (
    CamelCaseModel,
    PolicyAssignmentStatus,
    PolicyDecisionType,
    PolicyLifecycleStatus,
    RuleConditionField,
    RuleConditionOperator,
    SupportedToolAction,
    ToolAuthorizationStatus,
    ToolGrantStatus,
)

POLICY_KEY_PATTERN = re.compile(r"^[a-z0-9-]+$")
RULE_ID_PATTERN = re.compile(r"^[a-z0-9_-]+$")
AGENT_REF_PATTERN = re.compile(r"^(?:agt_[0-9a-f]{32}|[a-z0-9-]+)$")
AGENT_EVAL_ID_PATTERN = re.compile(r"^[a-z0-9_-]{3,64}$")
TOOL_REF_PATTERN = re.compile(r"^[a-z0-9_:-]{2,100}$")
SCOPE_TOKEN_PATTERN = re.compile(r"^[a-z0-9_:.-]+$")
RESOURCE_PATTERN = re.compile(r"^[A-Za-z0-9_./:-]+$")
FINGERPRINT_PATTERN = re.compile(r"^sha256:[0-9a-f]{64}$")
APPROVAL_REF_PATTERN = re.compile(r"^apr_[0-9a-f]{32}$")

_ALLOWED_CONTEXT_KEYS = frozenset(
    {
        "request.environment",
        "request.sensitivity",
        "request.impactLevel",
    }
)


def _reject_control_or_whitespace(value: str, label: str) -> str:
    """Reject control characters, CR/LF, and any whitespace without silent trimming."""
    if not value:
        raise ValueError(f"{label} cannot be blank.")
    if any(ord(ch) < 32 or ord(ch) == 127 or ch.isspace() for ch in value):
        raise ValueError(f"{label} cannot contain whitespace or control characters.")
    return value


def _reject_unsafe_token(value: str, label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{label} cannot be blank.")
    if "*" in cleaned or "?" in cleaned or "%" in cleaned or ".*" in cleaned:
        raise ValueError(f"{label} cannot contain implicit wildcards (*, ?, %, .*).")
    if cleaned.lower() in {"all", "any", "global"}:
        raise ValueError(f"{label} cannot use unsafe catch-all value '{cleaned}'.")
    if ".." in cleaned.split("/"):
        raise ValueError(f"{label} cannot contain path traversal segments ('..').")
    return cleaned


def validate_canonical_resource(value: object, label: str = "Resource") -> str:
    """
    Strictly reject non-canonical resource paths rather than silently normalizing them:
    - blocks CR/LF, control chars, and whitespace
    - blocks wildcards (*, ?, %, .*) and catch-all tokens (all, any, global)
    - blocks leading '/', duplicate '//', '.' segments ('./', '/./', '/.'), and '..' segments
    """
    if not isinstance(value, str):
        raise ValueError(f"{label} must be a string.")
    _reject_control_or_whitespace(value, label)
    _reject_unsafe_token(value, label)
    if not RESOURCE_PATTERN.fullmatch(value):
        raise ValueError(f"{label} contains disallowed characters.")
    if value.startswith("/"):
        raise ValueError(f"{label} cannot start with '/'.")

    check_body = value[:-1] if value.endswith("/") else value
    if not check_body:
        raise ValueError(f"{label} cannot be a bare '/'.")
    segments = check_body.split("/")
    for seg in segments:
        if not seg:
            raise ValueError(f"{label} cannot contain empty path segments ('//').")
        if seg in {".", ".."}:
            raise ValueError(f"{label} cannot contain non-canonical dot segments ('.' or '..').")
    return value


def is_canonical_resource(value: str) -> bool:
    """Boolean defense-in-depth helper for PDP runtime evaluation."""
    try:
        validate_canonical_resource(value, "Resource")
        return True
    except ValueError:
        return False


def _strip_required_text(value: object, label: str = "Field") -> object:
    if isinstance(value, str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(f"{label} cannot be blank or whitespace-only.")
        return cleaned
    return value


class PolicyRuleConditionSchema(StrictRequestModel):
    """Structured deterministic predicate — never evaluated via eval() or exec()."""

    field: RuleConditionField
    operator: RuleConditionOperator
    value: str | list[str]

    @model_validator(mode="after")
    def _validate_operator_and_value(self) -> "PolicyRuleConditionSchema":
        if self.operator in (RuleConditionOperator.IN, RuleConditionOperator.NOT_IN):
            if not isinstance(self.value, list) or not (1 <= len(self.value) <= 20):
                raise ValueError(f"Operator '{self.operator.value}' requires a non-empty list of 1..20 strings.")
            cleaned_list: list[str] = []
            for item in self.value:
                cleaned_list.append(_reject_unsafe_token(item, "Condition list item"))
            self.value = cleaned_list
        else:
            if not isinstance(self.value, str):
                raise ValueError(f"Operator '{self.operator.value}' requires a single string value.")
            self.value = _reject_unsafe_token(self.value, "Condition value")
        return self


class PolicyRuleSchema(StrictRequestModel):
    rule_id: str = Field(min_length=2, max_length=64)
    effect: PolicyDecisionType
    description: str = Field(min_length=5, max_length=300)
    agents: list[str] = Field(min_length=1, max_length=50)
    tools: list[str] = Field(min_length=1, max_length=50)
    actions: list[SupportedToolAction] = Field(min_length=1, max_length=9)
    resources: list[str] = Field(min_length=1, max_length=50)
    scopes: list[str] = Field(min_length=1, max_length=30)
    conditions: list[PolicyRuleConditionSchema] = Field(default_factory=list, max_length=10)

    @field_validator("rule_id", mode="before")
    @classmethod
    def _validate_rule_id(cls, value: object) -> object:
        cleaned = _strip_required_text(value, "ruleId")
        if isinstance(cleaned, str):
            norm = cleaned.lower()
            if not RULE_ID_PATTERN.fullmatch(norm):
                raise ValueError("ruleId may only contain lowercase letters, numbers, '_', and '-'.")
            return norm
        return cleaned

    @field_validator("description", mode="before")
    @classmethod
    def _validate_desc(cls, value: object) -> object:
        return _strip_required_text(value, "description")

    @field_validator("agents")
    @classmethod
    def _validate_agents(cls, items: list[str]) -> list[str]:
        out: list[str] = []
        seen: set[str] = set()
        for raw in items:
            cleaned = _reject_unsafe_token(raw, "Agent restriction").lower()
            if not AGENT_REF_PATTERN.fullmatch(cleaned):
                raise ValueError(f"Invalid agent identifier/slug '{raw}'.")
            if cleaned not in seen:
                seen.add(cleaned)
                out.append(cleaned)
        return out

    @field_validator("tools")
    @classmethod
    def _validate_tools(cls, items: list[str]) -> list[str]:
        out: list[str] = []
        seen: set[str] = set()
        for raw in items:
            cleaned = _reject_unsafe_token(raw, "Tool restriction").lower()
            if not TOOL_REF_PATTERN.fullmatch(cleaned):
                raise ValueError(f"Invalid tool restriction '{raw}'.")
            if cleaned not in seen:
                seen.add(cleaned)
                out.append(cleaned)
        return out

    @field_validator("resources")
    @classmethod
    def _validate_resources(cls, items: list[str]) -> list[str]:
        out: list[str] = []
        seen: set[str] = set()
        for raw in items:
            canonical = validate_canonical_resource(raw, "Resource restriction")
            if canonical not in seen:
                seen.add(canonical)
                out.append(canonical)
        return out

    @field_validator("scopes")
    @classmethod
    def _validate_scopes(cls, items: list[str]) -> list[str]:
        out: list[str] = []
        seen: set[str] = set()
        for raw in items:
            cleaned = _reject_unsafe_token(raw, "Scope restriction").lower()
            if not SCOPE_TOKEN_PATTERN.fullmatch(cleaned):
                raise ValueError(f"Invalid scope restriction '{raw}'.")
            if cleaned not in seen:
                seen.add(cleaned)
                out.append(cleaned)
        return out


class PolicyDefinitionSchema(StrictRequestModel):
    schema_version: Literal["1.0"] = "1.0"
    rules: list[PolicyRuleSchema] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def _ensure_unique_rule_ids(self) -> "PolicyDefinitionSchema":
        seen: set[str] = set()
        for rule in self.rules:
            if rule.rule_id in seen:
                raise ValueError(f"Duplicate ruleId '{rule.rule_id}' in policy definition.")
            seen.add(rule.rule_id)
        return self


class PolicyCreateRequest(StrictRequestModel):
    policy_key: str = Field(min_length=3, max_length=80)
    name: str = Field(min_length=3, max_length=140)
    description: str = Field(min_length=10, max_length=1000)
    priority: int = Field(default=100, ge=1, le=10000)
    policy_definition: PolicyDefinitionSchema

    @field_validator("policy_key", mode="before")
    @classmethod
    def _validate_key(cls, value: object) -> object:
        cleaned = _strip_required_text(value, "policyKey")
        if isinstance(cleaned, str):
            norm = cleaned.lower()
            if not POLICY_KEY_PATTERN.fullmatch(norm):
                raise ValueError("policyKey may only contain lowercase letters, numbers, and hyphens.")
            return norm
        return cleaned

    @field_validator("name", "description", mode="before")
    @classmethod
    def _strip_fields(cls, value: object) -> object:
        return _strip_required_text(value)


class PolicyUpdateRequest(StrictRequestModel):
    name: str | None = Field(default=None, min_length=3, max_length=140)
    description: str | None = Field(default=None, min_length=10, max_length=1000)
    priority: int | None = Field(default=None, ge=1, le=10000)
    policy_definition: PolicyDefinitionSchema | None = None

    @field_validator("name", "description", mode="before")
    @classmethod
    def _strip_optional_fields(cls, value: object) -> object:
        if value is None:
            return None
        return _strip_required_text(value)

    @model_validator(mode="after")
    def _require_non_empty_patch(self) -> "PolicyUpdateRequest":
        if (
            self.name is None
            and self.description is None
            and self.priority is None
            and self.policy_definition is None
        ):
            raise ValueError("At least one policy attribute must be provided for update.")
        return self


class PolicyResponse(CamelCaseModel):
    id: str
    policy_key: str
    name: str
    description: str
    version: int
    status: PolicyLifecycleStatus
    priority: int
    policy_definition: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class PolicyAssignmentCreateRequest(StrictRequestModel):
    agent_id: str = Field(min_length=3, max_length=64)

    @field_validator("agent_id", mode="before")
    @classmethod
    def _clean_agent_id(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("agentId must be a string.")
        _reject_control_or_whitespace(value, "agentId")
        if not AGENT_EVAL_ID_PATTERN.fullmatch(value):
            raise ValueError("agentId contains invalid characters; expected lowercase alphanumeric, '_' or '-'.")
        return value


class PolicyAssignmentResponse(CamelCaseModel):
    id: str
    policy_id: str
    agent_id: str
    assignment_status: PolicyAssignmentStatus
    assigned_at: datetime


class ToolAuthorizeRequest(StrictRequestModel):
    permission_scopes: list[str] = Field(min_length=1, max_length=20)
    expires_at: datetime | None = None

    @field_validator("permission_scopes")
    @classmethod
    def _validate_granted_scopes(cls, items: list[str]) -> list[str]:
        out: list[str] = []
        seen: set[str] = set()
        for raw in items:
            cleaned = _reject_unsafe_token(raw, "Permission scope").lower()
            if not SCOPE_TOKEN_PATTERN.fullmatch(cleaned):
                raise ValueError(f"Invalid permission scope '{raw}'.")
            if cleaned not in seen:
                seen.add(cleaned)
                out.append(cleaned)
        joined = ", ".join(out)
        if len(joined) > MAX_PERMISSION_SCOPE_LENGTH:
            raise ValueError(
                f"Combined granted permission scopes exceed {MAX_PERMISSION_SCOPE_LENGTH} characters."
            )
        return out

    @field_validator("expires_at")
    @classmethod
    def _validate_future_expiry(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        if aware <= datetime.now(timezone.utc):
            raise ValueError("expiresAt must be a future UTC timestamp.")
        return aware


class ToolRevokeRequest(StrictRequestModel):
    reason: str = Field(min_length=5, max_length=300)

    @field_validator("reason", mode="before")
    @classmethod
    def _clean_reason(cls, value: object) -> object:
        return _strip_required_text(value, "reason")


class ToolAuthorizationResponse(CamelCaseModel):
    id: str
    agent_id: str
    tool_id: str
    tool_name: str
    authorization_status: ToolGrantStatus
    permission_scope: str
    granted_by: str
    granted_at: datetime
    expires_at: datetime | None = None
    revoked_at: datetime | None = None


class AgentToolGovernanceResponse(CamelCaseModel):
    tool_id: str
    tool_name: str
    requested_scope: str
    manifest_status: ToolAuthorizationStatus
    created_at: datetime
    authorization: ToolAuthorizationResponse | None = None


class PolicyEvaluateRequest(StrictRequestModel):
    agent_id: str = Field(min_length=3, max_length=64)
    tool_id: str = Field(min_length=2, max_length=100)
    requested_action: SupportedToolAction
    requested_resource: str = Field(min_length=1, max_length=255)
    requested_scope: str = Field(min_length=1, max_length=120)
    presented_fingerprint: str | None = Field(default=None, max_length=71)
    approval_request_id: str | None = Field(default=None, max_length=64)
    context: dict[str, str] = Field(default_factory=dict)

    @field_validator("agent_id", mode="before")
    @classmethod
    def _validate_agent_id(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("agentId must be a string.")
        _reject_control_or_whitespace(value, "agentId")
        if not AGENT_EVAL_ID_PATTERN.fullmatch(value):
            raise ValueError(
                "agentId must match strict Phase 2B agent identifier format (lowercase a-z, 0-9, '_', '-')."
            )
        return value

    @field_validator("tool_id", mode="before")
    @classmethod
    def _validate_tool_id(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("toolId must be a string.")
        _reject_control_or_whitespace(value, "toolId")
        if not TOOL_REF_PATTERN.fullmatch(value):
            raise ValueError(
                "toolId must match strict tool identifier format (lowercase a-z, 0-9, '_', ':', '-')."
            )
        return value

    @field_validator("presented_fingerprint", mode="before")
    @classmethod
    def _validate_presented_fingerprint(cls, value: object) -> object:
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
    def _validate_approval_request_id(cls, value: object) -> object:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("approvalRequestId must be a string.")
        _reject_control_or_whitespace(value, "approvalRequestId")
        if not APPROVAL_REF_PATTERN.fullmatch(value):
            raise ValueError("approvalRequestId must match 'apr_<32 lowercase hex>'.")
        return value

    @field_validator("requested_resource", mode="before")
    @classmethod
    def _validate_resource(cls, value: object) -> object:
        return validate_canonical_resource(value, "requestedResource")

    @field_validator("requested_scope", mode="before")
    @classmethod
    def _validate_scope(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("requestedScope must be a string.")
        _reject_control_or_whitespace(value, "requestedScope")
        safe = _reject_unsafe_token(value, "requestedScope").lower()
        if not SCOPE_TOKEN_PATTERN.fullmatch(safe):
            raise ValueError("requestedScope contains disallowed characters.")
        return safe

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
                    f"Unsupported evaluation context key '{k}'; "
                    f"allowed keys: {sorted(_ALLOWED_CONTEXT_KEYS)}."
                )
            _reject_control_or_whitespace(v, f"context[{k}]")
            sanitized[k] = _reject_unsafe_token(v, f"context[{k}]")
        return sanitized


class PolicyDecisionResponse(CamelCaseModel):
    id: str
    decision_id: str
    agent_id: str
    tool_id: str
    requested_action: SupportedToolAction
    requested_resource: str
    decision: PolicyDecisionType
    reason_code: str
    reason: str
    policy_version: int | None = None
    evaluated_at: datetime
    request_id: str


class PolicyEvaluationResponse(PolicyDecisionResponse):
    matched_policy_key: str | None = None
    matched_rule_id: str | None = None
    approval_request_id: str | None = None
