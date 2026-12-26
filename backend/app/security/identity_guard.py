from dataclasses import dataclass
import hmac

from app.models.agent import Agent
from app.schemas.common import AgentIdentityStatus, AgentStatus


@dataclass(frozen=True)
class IdentityGateResult:
    """
    Deterministic workload identity gate decision.
    Identity authenticity NEVER authorizes tool execution (`tool_authorized` is strictly False).
    """

    allowed: bool
    code: str
    reason: str
    agent_id: str | None = None
    fingerprint: str | None = None
    tool_authorized: bool = False


def verify_agent_identity_for_execution(
    agent: Agent | None,
    presented_fingerprint: str | None = None,
) -> IdentityGateResult:
    """
    Fail-closed identity check reserved for runtime execution gateways (Phase 2C+).
    Explicitly rejects missing, pending, inactive, suspended, revoked, unverified, or mismatched agents.
    """
    if agent is None:
        return IdentityGateResult(
            allowed=False,
            code="AGENT_NOT_FOUND",
            reason="Agent identity record does not exist.",
            tool_authorized=False,
        )

    if agent.status != AgentStatus.ACTIVE.value:
        return IdentityGateResult(
            allowed=False,
            code="AGENT_STATUS_NOT_ACTIVE",
            reason=f"Agent status '{agent.status}' is blocked by fail-closed identity enforcement.",
            agent_id=agent.id,
            fingerprint=agent.identity_fingerprint,
            tool_authorized=False,
        )

    if (
        not agent.identity_verified
        or agent.identity_status != AgentIdentityStatus.VERIFIED.value
    ):
        return IdentityGateResult(
            allowed=False,
            code="IDENTITY_NOT_VERIFIED",
            reason="Agent cryptographic identity verification has not been completed.",
            agent_id=agent.id,
            fingerprint=agent.identity_fingerprint,
            tool_authorized=False,
        )

    if presented_fingerprint is not None and not hmac.compare_digest(
        presented_fingerprint.strip(),
        agent.identity_fingerprint,
    ):
        return IdentityGateResult(
            allowed=False,
            code="FINGERPRINT_MISMATCH",
            reason="Presented identity fingerprint does not match registered public key.",
            agent_id=agent.id,
            fingerprint=agent.identity_fingerprint,
            tool_authorized=False,
        )

    return IdentityGateResult(
        allowed=True,
        code="IDENTITY_VERIFIED",
        reason="Cryptographic agent identity is active and verified (tool authorization requires separate Policy Engine evaluation).",
        agent_id=agent.id,
        fingerprint=agent.identity_fingerprint,
        tool_authorized=False,
    )
