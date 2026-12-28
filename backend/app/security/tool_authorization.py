from dataclasses import dataclass
from datetime import datetime

from app.models.agent import AgentTool
from app.models.policy import ToolAuthorization
from app.schemas.common import ToolGrantStatus
from app.security.ed25519_identity import to_canonical_utc


@dataclass(frozen=True)
class ToolAuthorizationCheckResult:
    """Deterministic Policy Enforcement Point verdict for an agent-to-tool grant."""

    allowed: bool
    reason_code: str
    reason: str
    is_expired: bool = False
    granted_scopes: frozenset[str] = frozenset()


def parse_granted_scopes(permission_scope: str) -> frozenset[str]:
    return frozenset(
        part.strip().lower() for part in permission_scope.split(",") if part.strip()
    )


def verify_tool_authorization(
    *,
    agent_tool: AgentTool | None,
    grant: ToolAuthorization | None,
    requested_scope: str,
    now: datetime,
) -> ToolAuthorizationCheckResult:
    """
    Fail-closed authorization gate checking tool registration, explicit grant status,
    expiration timestamp, and explicit requested scope membership.
    """
    if agent_tool is None:
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="UNKNOWN_TOOL",
            reason="Requested tool is not bound to the agent's manifest.",
        )

    if grant is None:
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="TOOL_NOT_AUTHORIZED",
            reason=f"Tool '{agent_tool.tool_name}' has no active authorization grant.",
        )

    if grant.authorization_status == ToolGrantStatus.REVOKED.value:
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="TOOL_AUTHORIZATION_REVOKED",
            reason=f"Tool authorization for '{agent_tool.tool_name}' has been revoked.",
        )

    if grant.expires_at is not None and to_canonical_utc(grant.expires_at) <= to_canonical_utc(now):
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="TOOL_AUTHORIZATION_EXPIRED",
            reason=f"Tool authorization for '{agent_tool.tool_name}' has expired.",
            is_expired=True,
        )

    if grant.authorization_status == ToolGrantStatus.EXPIRED.value:
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="TOOL_AUTHORIZATION_EXPIRED",
            reason=f"Tool authorization for '{agent_tool.tool_name}' is expired.",
            is_expired=True,
        )

    if grant.authorization_status != ToolGrantStatus.AUTHORIZED.value:
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="TOOL_NOT_AUTHORIZED",
            reason=f"Tool authorization status '{grant.authorization_status}' does not permit access.",
        )

    granted_scopes = parse_granted_scopes(grant.permission_scope)
    normalized_scope = requested_scope.strip().lower()
    if normalized_scope not in granted_scopes:
        return ToolAuthorizationCheckResult(
            allowed=False,
            reason_code="SCOPE_MISMATCH",
            reason=(
                f"Requested scope '{normalized_scope}' is absent from explicit tool "
                f"authorization grant for '{agent_tool.tool_name}'."
            ),
            granted_scopes=granted_scopes,
        )

    return ToolAuthorizationCheckResult(
        allowed=True,
        reason_code="TOOL_AUTHORIZED",
        reason=f"Tool '{agent_tool.tool_name}' holds valid explicit grant for scope '{normalized_scope}'.",
        granted_scopes=granted_scopes,
    )
