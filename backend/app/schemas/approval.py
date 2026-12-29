from datetime import datetime
import re
from typing import Any

from pydantic import Field, field_validator

from app.schemas.agent import StrictRequestModel
from app.schemas.common import (
    ApprovalRequestStatus,
    CamelCaseModel,
    SupportedToolAction,
)
from app.schemas.policy import (
    _ALLOWED_CONTEXT_KEYS,
    _reject_control_or_whitespace,
    _reject_unsafe_token,
    _strip_required_text,
    AGENT_EVAL_ID_PATTERN,
    SCOPE_TOKEN_PATTERN,
    TOOL_REF_PATTERN,
    validate_canonical_resource,
)

APPROVAL_ID_PATTERN = re.compile(r"^apr_[0-9a-f]{32}$")


class ApprovalCreateRequest(StrictRequestModel):
    agent_id: str = Field(min_length=3, max_length=64)
    tool_id: str = Field(min_length=2, max_length=100)
    requested_action: SupportedToolAction
    requested_resource: str = Field(min_length=1, max_length=255)
    requested_scope: str = Field(min_length=1, max_length=120)
    reason: str = Field(min_length=5, max_length=500)
    expires_in_seconds: int | None = Field(default=None, ge=60, le=86400)
    context: dict[str, str] = Field(default_factory=dict)

    @field_validator("agent_id", mode="before")
    @classmethod
    def _validate_agent_id(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("agentId must be a string.")
        _reject_control_or_whitespace(value, "agentId")
        if not AGENT_EVAL_ID_PATTERN.fullmatch(value):
            raise ValueError("agentId contains disallowed characters.")
        return value

    @field_validator("tool_id", mode="before")
    @classmethod
    def _validate_tool_id(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("toolId must be a string.")
        _reject_control_or_whitespace(value, "toolId")
        if not TOOL_REF_PATTERN.fullmatch(value):
            raise ValueError("toolId contains disallowed characters.")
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

    @field_validator("reason", mode="before")
    @classmethod
    def _validate_reason(cls, value: object) -> object:
        return _strip_required_text(value, "reason")

    @field_validator("context")
    @classmethod
    def _validate_context(cls, ctx: dict[str, str]) -> dict[str, str]:
        if len(ctx) > 10:
            raise ValueError("Context cannot contain more than 10 attributes.")
        sanitized: dict[str, str] = {}
        for k, v in ctx.items():
            _reject_control_or_whitespace(k, "context key")
            if k not in _ALLOWED_CONTEXT_KEYS:
                raise ValueError(f"Unsupported evaluation context key '{k}'.")
            _reject_control_or_whitespace(v, f"context[{k}]")
            sanitized[k] = _reject_unsafe_token(v, f"context[{k}]")
        return sanitized


class ApprovalDecisionActionRequest(StrictRequestModel):
    reason: str = Field(min_length=5, max_length=500)

    @field_validator("reason", mode="before")
    @classmethod
    def _validate_reason(cls, value: object) -> object:
        return _strip_required_text(value, "reason")


class ApprovalRequestResponse(CamelCaseModel):
    id: str
    agent_id: str
    tool_id: str
    tool_name: str
    requested_action: SupportedToolAction
    requested_resource: str
    requested_scope: str
    request_context: dict[str, Any]
    policy_decision_id: str
    matched_policy_key: str | None = None
    matched_rule_id: str | None = None
    reason: str
    requested_by: str
    request_id: str
    status: ApprovalRequestStatus
    expires_at: datetime
    decided_by: str | None = None
    decided_by_username: str | None = None
    decision_reason: str | None = None
    decided_at: datetime | None = None
    consumed_by_decision_id: str | None = None
    consumed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
