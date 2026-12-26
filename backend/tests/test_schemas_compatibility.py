from datetime import datetime, timezone

from app.schemas.common import (
    AgentIdentityStatus,
    AgentStatus,
    ApprovalStatus,
    CamelCaseModel,
    DecisionType,
    PolicyCategory,
    SeverityLevel,
    ThreatCategory,
)


class _SampleCamelPayload(CamelCaseModel):
    agent_name: str
    identity_verified: bool
    last_seen_at: datetime


def test_camel_case_serialization_matches_frontend_domain_ts() -> None:
    now = datetime(2026, 12, 25, 15, 0, 0, tzinfo=timezone.utc)
    model = _SampleCamelPayload(
        agent_name="FinOps Research Agent",
        identity_verified=True,
        last_seen_at=now,
    )
    dumped = model.model_dump(by_alias=True)
    assert set(dumped.keys()) == {"agentName", "identityVerified", "lastSeenAt"}


def test_enums_match_frontend_domain_ts_values() -> None:
    assert {e.value for e in DecisionType} == {"ALLOW", "BLOCK", "REVIEW"}
    assert {e.value for e in SeverityLevel} == {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
    assert {e.value for e in AgentStatus} == {
        "ACTIVE",
        "INACTIVE",
        "SUSPENDED",
        "PENDING_VERIFICATION",
        "REVOKED",
    }
    assert {e.value for e in AgentIdentityStatus} == {"VERIFIED", "PENDING", "UNVERIFIED"}
    assert {e.value for e in ApprovalStatus} == {"PENDING", "APPROVED", "REJECTED", "EXPIRED"}
    assert {e.value for e in PolicyCategory} == {
        "TOOL_ACCESS",
        "DATA_EGRESS",
        "HOST_PROTECTION",
        "INCIDENT_RESPONSE",
        "IDENTITY_GUARD",
    }
    assert ThreatCategory.DIRECT_PROMPT_INJECTION.value == "DIRECT_PROMPT_INJECTION"
    assert ThreatCategory.IDENTITY_VERIFICATION_FAILURE.value == "IDENTITY_VERIFICATION_FAILURE"
