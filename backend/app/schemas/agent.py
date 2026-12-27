from datetime import datetime
import re
from urllib.parse import urlparse

from pydantic import ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel

from app.schemas.common import (
    AgentIdentityStatus,
    AgentStatus,
    CamelCaseModel,
    ChallengePurpose,
    RiskTier,
    ToolAuthorizationStatus,
    VerificationMethod,
)
from app.security.ed25519_identity import parse_and_canonicalize_ed25519_public_key

SLUG_PATTERN = re.compile(r"^[a-z0-9-]+$")
TOOL_PATTERN = re.compile(r"^[a-z0-9_:-]+$")
SCOPE_PATTERN = re.compile(r"^[a-z0-9_:*.-]+$")
MAX_PERMISSION_SCOPE_LENGTH = 120


def compute_tool_scope_assignments(
    assigned_tools: list[str],
    requested_permissions: list[str],
) -> list[tuple[str, str]]:
    """
    Map requested permissions across assigned tools deterministically and reject any
    combined scope string exceeding the persistent column bound (120 chars) instead of
    truncating silently.
    """
    assignments: list[tuple[str, str]] = []
    total_tools = len(assigned_tools)
    for idx, tool_name in enumerate(assigned_tools):
        if idx == 0 and len(requested_permissions) > total_tools:
            extras = [requested_permissions[0], *requested_permissions[total_tools:]]
            scope_value = ", ".join(extras)
        elif idx < len(requested_permissions):
            scope_value = requested_permissions[idx]
        else:
            scope_value = ""

        if len(scope_value) > MAX_PERMISSION_SCOPE_LENGTH:
            raise ValueError(
                f"Assigned permission scope for tool '{tool_name}' exceeds "
                f"{MAX_PERMISSION_SCOPE_LENGTH} characters ({len(scope_value)} given); "
                "use shorter scopes or bind additional tools."
            )
        assignments.append((tool_name, scope_value))
    return assignments


class StrictRequestModel(CamelCaseModel):
    """Reject unknown or client-spoofed attributes such as id, status, or identityVerified."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
        extra="forbid",
    )


def _validate_optional_endpoint(value: str | None) -> str | None:
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    parsed = urlparse(trimmed)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or not parsed.hostname:
        raise ValueError("Endpoint must be a valid http:// or https:// URL with a hostname.")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Endpoint URL must not embed credentials.")
    return trimmed


def _validate_ed25519_pem_field(value: str) -> str:
    _, canonical_pem, _ = parse_and_canonicalize_ed25519_public_key(value)
    return canonical_pem


class AgentRegisterRequest(StrictRequestModel):
    name: str = Field(min_length=3, max_length=120)
    slug: str = Field(min_length=3, max_length=80)
    purpose: str = Field(min_length=10, max_length=1000)
    owner: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=120)
    model_provider: str = Field(min_length=2, max_length=64)
    model_name: str = Field(min_length=2, max_length=120)
    verification_method: VerificationMethod = VerificationMethod.ED25519_KEY
    public_key_pem: str = Field(min_length=40, max_length=4096)
    endpoint: str | None = Field(default=None, max_length=500)
    assigned_tools: list[str] = Field(min_length=1, max_length=30)
    requested_permissions: list[str] = Field(min_length=1, max_length=30)
    permissions_summary: str = Field(min_length=8, max_length=500)
    risk_tier: RiskTier = RiskTier.MODERATE

    @field_validator(
        "name",
        "purpose",
        "owner",
        "department",
        "model_provider",
        "model_name",
        "permissions_summary",
        mode="before",
    )
    @classmethod
    def _strip_text(cls, value: object) -> object:
        if isinstance(value, str):
            cleaned = value.strip()
            if not cleaned:
                raise ValueError("Field cannot be blank or whitespace-only.")
            return cleaned
        return value

    @field_validator("slug")
    @classmethod
    def _validate_slug(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not SLUG_PATTERN.fullmatch(normalized):
            raise ValueError("Slug may only contain lowercase letters, numbers, and hyphens.")
        return normalized

    @field_validator("verification_method")
    @classmethod
    def _require_ed25519_in_phase_2b(cls, value: VerificationMethod) -> VerificationMethod:
        if value != VerificationMethod.ED25519_KEY:
            raise ValueError(
                "Only ED25519_KEY is supported in Phase 2B; "
                "SPIFFE_X509 and SIGNED_JWT remain planned for future phases."
            )
        return value

    @field_validator("public_key_pem")
    @classmethod
    def _validate_public_key_pem(cls, value: str) -> str:
        return _validate_ed25519_pem_field(value)

    @field_validator("endpoint")
    @classmethod
    def _check_endpoint(cls, value: str | None) -> str | None:
        return _validate_optional_endpoint(value)

    @field_validator("assigned_tools")
    @classmethod
    def _validate_tools(cls, items: list[str]) -> list[str]:
        normalized: list[str] = []
        seen: set[str] = set()
        for raw in items:
            tool = raw.strip().lower()
            if not TOOL_PATTERN.fullmatch(tool):
                raise ValueError(
                    f"Invalid tool identifier '{raw}'; allowed characters: a-z, 0-9, '_', ':', '-'."
                )
            if tool not in seen:
                seen.add(tool)
                normalized.append(tool)
        return normalized

    @field_validator("requested_permissions")
    @classmethod
    def _validate_permissions(cls, items: list[str]) -> list[str]:
        normalized: list[str] = []
        seen: set[str] = set()
        for raw in items:
            scope = raw.strip().lower()
            if not SCOPE_PATTERN.fullmatch(scope):
                raise ValueError(f"Invalid permission scope '{raw}'.")
            if len(scope) > MAX_PERMISSION_SCOPE_LENGTH:
                raise ValueError(
                    f"Permission scope '{scope}' exceeds {MAX_PERMISSION_SCOPE_LENGTH} characters."
                )
            if scope not in seen:
                seen.add(scope)
                normalized.append(scope)
        return normalized

    @model_validator(mode="after")
    def _validate_tool_permission_fit(self) -> "AgentRegisterRequest":
        compute_tool_scope_assignments(self.assigned_tools, self.requested_permissions)
        return self


class AgentUpdateRequest(StrictRequestModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    purpose: str | None = Field(default=None, min_length=10, max_length=1000)
    owner: str | None = Field(default=None, min_length=2, max_length=120)
    department: str | None = Field(default=None, min_length=2, max_length=120)
    model_provider: str | None = Field(default=None, min_length=2, max_length=64)
    model_name: str | None = Field(default=None, min_length=2, max_length=120)
    endpoint: str | None = Field(default=None, max_length=500)
    assigned_tools: list[str] | None = Field(default=None, min_length=1, max_length=30)
    requested_permissions: list[str] | None = Field(default=None, min_length=1, max_length=30)
    permissions_summary: str | None = Field(default=None, min_length=8, max_length=500)
    risk_tier: RiskTier | None = None

    @field_validator(
        "name",
        "purpose",
        "owner",
        "department",
        "model_provider",
        "model_name",
        "permissions_summary",
        mode="before",
    )
    @classmethod
    def _strip_optional_text(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, str):
            cleaned = value.strip()
            if not cleaned:
                raise ValueError("Field cannot be blank or whitespace-only.")
            return cleaned
        return value

    @field_validator("endpoint")
    @classmethod
    def _check_endpoint(cls, value: str | None) -> str | None:
        return _validate_optional_endpoint(value)

    @field_validator("assigned_tools")
    @classmethod
    def _validate_tools(cls, items: list[str] | None) -> list[str] | None:
        if items is None:
            return None
        return AgentRegisterRequest._validate_tools(items)

    @field_validator("requested_permissions")
    @classmethod
    def _validate_permissions(cls, items: list[str] | None) -> list[str] | None:
        if items is None:
            return None
        return AgentRegisterRequest._validate_permissions(items)

    @model_validator(mode="after")
    def _validate_tool_permission_fit(self) -> "AgentUpdateRequest":
        if self.assigned_tools is not None and self.requested_permissions is not None:
            compute_tool_scope_assignments(self.assigned_tools, self.requested_permissions)
        return self


class ChallengeCreateRequest(StrictRequestModel):
    purpose: ChallengePurpose = ChallengePurpose.VERIFY_IDENTITY


class ChallengeResponse(CamelCaseModel):
    challenge_id: str
    agent_id: str
    purpose: ChallengePurpose
    algorithm: str = "Ed25519"
    challenge: str
    expected_fingerprint: str
    issued_at: datetime
    expires_at: datetime


class AgentVerifyRequest(StrictRequestModel):
    challenge_id: str = Field(min_length=8, max_length=64)
    challenge: str = Field(min_length=20, max_length=2048)
    signature: str = Field(min_length=16, max_length=512)


class AgentRotateKeyRequest(StrictRequestModel):
    challenge_id: str = Field(min_length=8, max_length=64)
    challenge: str = Field(min_length=20, max_length=2048)
    old_signature: str = Field(min_length=16, max_length=512)
    new_public_key_pem: str = Field(min_length=40, max_length=4096)
    new_signature: str = Field(min_length=16, max_length=512)

    @field_validator("new_public_key_pem")
    @classmethod
    def _validate_new_public_key(cls, value: str) -> str:
        return _validate_ed25519_pem_field(value)


class AgentLifecycleReasonRequest(StrictRequestModel):
    reason: str = Field(min_length=5, max_length=500)

    @field_validator("reason")
    @classmethod
    def _strip_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Reason must be at least 5 characters.")
        return cleaned


class AgentRecoveryRotateKeyRequest(StrictRequestModel):
    new_public_key_pem: str = Field(min_length=40, max_length=4096)
    reason: str = Field(min_length=5, max_length=500)

    @field_validator("new_public_key_pem")
    @classmethod
    def _validate_new_public_key(cls, value: str) -> str:
        return _validate_ed25519_pem_field(value)

    @field_validator("reason")
    @classmethod
    def _strip_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Reason must be at least 5 characters.")
        return cleaned


class AgentToolManifestItem(CamelCaseModel):
    id: str
    tool_name: str
    permission_scope: str
    authorization_status: ToolAuthorizationStatus
    created_at: datetime


class AgentLifecycleEventResponse(CamelCaseModel):
    id: str
    from_status: AgentStatus | None = None
    to_status: AgentStatus
    action: str
    reason: str
    actor: str
    created_at: datetime


class AgentResponse(CamelCaseModel):
    """Public agent identity response aligned with frontend/src/types/domain.ts AgentIdentity."""

    id: str
    slug: str
    name: str
    owner: str
    department: str
    model_provider: str
    model_name: str
    model: str
    endpoint: str | None = None
    purpose: str
    status: AgentStatus
    verification_method: VerificationMethod
    public_key_pem: str
    identity_status: AgentIdentityStatus
    identity_verified: bool
    identity_fingerprint: str
    risk_tier: RiskTier
    assigned_tools: list[str]
    requested_permissions: list[str]
    permissions_summary: str
    requests_today: int
    blocked_today: int
    is_demo: bool
    verified_at: datetime | None = None
    suspended_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime
    last_seen_at: datetime


class AgentDetailResponse(AgentResponse):
    tool_manifest: list[AgentToolManifestItem]
    lifecycle_events: list[AgentLifecycleEventResponse]
