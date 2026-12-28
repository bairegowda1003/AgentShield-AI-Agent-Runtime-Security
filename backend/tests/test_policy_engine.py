import base64
from datetime import timedelta

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from pydantic import ValidationError
import pytest
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.base import utc_now
from app.models.agent import Agent
from app.models.policy import ToolAuthorization
from app.schemas.agent import AgentRegisterRequest, AgentVerifyRequest
from app.schemas.common import (
    PolicyDecisionType,
    RuleConditionField,
    RuleConditionOperator,
    SupportedToolAction,
)
from app.schemas.policy import (
    PolicyAssignmentCreateRequest,
    PolicyCreateRequest,
    PolicyDefinitionSchema,
    PolicyEvaluateRequest,
    PolicyRuleConditionSchema,
    PolicyRuleSchema,
    PolicyUpdateRequest,
    ToolAuthorizeRequest,
)
from app.security.ed25519_identity import to_canonical_utc
from app.security.policy_engine import evaluate_policies_deterministically
from app.security.tool_authorization import verify_tool_authorization
from app.services import agent_service, policy_service


def _gen_verified_agent(db: Session, settings: Settings, slug: str, *, risk_tier: str = "MODERATE"):
    priv = Ed25519PrivateKey.generate()
    pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    created = agent_service.register_agent(
        db,
        AgentRegisterRequest(
            name=f"Policy Agent {slug}",
            slug=slug,
            purpose="Deterministic PDP policy evaluation test workload.",
            owner="SecOps",
            department="Finance",
            model_provider="Ollama",
            model_name="llama3.2:1b",
            public_key_pem=pem,
            assigned_tools=["web_search", "export_csv_report"],
            requested_permissions=["search:public_web", "egress:csv_review_gated"],
            permissions_summary="Public web search and governed CSV export.",
            risk_tier=risk_tier,
        ),
    )
    ch = agent_service.create_agent_challenge(db, settings, created.id)
    sig = base64.b64encode(priv.sign(ch.challenge.encode("utf-8"))).decode("ascii")
    verified = agent_service.verify_agent_challenge(
        db,
        created.id,
        AgentVerifyRequest(challenge_id=ch.challenge_id, challenge=ch.challenge, signature=sig),
    )
    return verified


def _create_active_assigned_policy(
    db: Session,
    *,
    policy_key: str,
    agent_id: str,
    priority: int,
    rules: list[PolicyRuleSchema],
    activate: bool = True,
):
    pol = policy_service.create_policy(
        db,
        PolicyCreateRequest(
            policy_key=policy_key,
            name=f"Policy {policy_key}",
            description="Deterministic authorization rule set for unit testing.",
            priority=priority,
            policy_definition=PolicyDefinitionSchema(rules=rules),
        ),
    )
    if activate:
        pol = policy_service.activate_policy(db, pol.id)
    policy_service.assign_policy_to_agent(
        db,
        pol.id,
        PolicyAssignmentCreateRequest(agent_id=agent_id),
    )
    return pol


def test_verified_agent_with_and_without_explicit_tool_permission(
    db_session: Session,
    test_settings: Settings,
) -> None:
    agent = _gen_verified_agent(db_session, test_settings, "perm-check-agent")
    _create_active_assigned_policy(
        db_session,
        policy_key="allow-search-pol",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-public-search",
                effect=PolicyDecisionType.ALLOW,
                description="Allow verified agent public web search",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH, SupportedToolAction.READ],
                resources=["docs/public/"],
                scopes=["search:public_web"],
            )
        ],
    )

    # Verified agent WITHOUT explicit ToolAuthorization -> DENY (identity != authorization)
    denied_no_grant = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
        ),
        request_id="req-no-grant",
    )
    assert denied_no_grant.decision == PolicyDecisionType.DENY
    assert denied_no_grant.reason_code == "TOOL_NOT_AUTHORIZED"

    # Grant explicit tool authorization -> ALLOW
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    allowed = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
        ),
        request_id="req-allow-1",
    )
    assert allowed.decision == PolicyDecisionType.ALLOW
    assert allowed.reason_code == "EXPLICIT_POLICY_ALLOW"
    assert allowed.policy_version == 1
    assert allowed.request_id == "req-allow-1"

    # Unknown tool denied fail-closed
    unknown_tool = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="raw_sql_dump",
            requested_action=SupportedToolAction.EXECUTE,
            requested_resource="db/users",
            requested_scope="db:admin",
        ),
        request_id="req-unknown-tool",
    )
    assert unknown_tool.decision == PolicyDecisionType.DENY
    assert unknown_tool.reason_code == "UNKNOWN_TOOL"


def test_identity_states_always_fail_closed_and_evaluation_never_mutates_identity(
    db_session: Session,
    test_settings: Settings,
) -> None:
    # 1. Unverified agent denied and remains PENDING_VERIFICATION
    priv = Ed25519PrivateKey.generate()
    pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    unverified = agent_service.register_agent(
        db_session,
        AgentRegisterRequest(
            name="Unverified Agent",
            slug="unverified-pol-agent",
            purpose="Ensure unverified agents are denied fail-closed.",
            owner="SecOps",
            department="Security",
            model_provider="Ollama",
            model_name="llama3.2:1b",
            public_key_pem=pem,
            assigned_tools=["web_search"],
            requested_permissions=["search:public_web"],
            permissions_summary="Public search only.",
            risk_tier="LOW",
        ),
    )
    res_unverified = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=unverified.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/a",
            requested_scope="search:public_web",
        ),
        request_id="req-unv",
    )
    assert res_unverified.decision == PolicyDecisionType.DENY
    assert res_unverified.reason_code == "AGENT_NOT_VERIFIED"
    assert db_session.get(Agent, unverified.id).identity_verified is False

    # 2. Suspended & Revoked agents denied
    active_agent = _gen_verified_agent(db_session, test_settings, "lifecycle-eval-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=active_agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="lifecycle-allow",
        agent_id=active_agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="r1",
                effect=PolicyDecisionType.ALLOW,
                description="Allow web search",
                agents=[active_agent.id],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
            )
        ],
    )

    agent_service.suspend_agent(db_session, active_agent.id, reason="Suspending for review", actor="sec-admin")
    res_susp = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=active_agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/a",
            requested_scope="search:public_web",
        ),
        request_id="req-susp",
    )
    assert res_susp.decision == PolicyDecisionType.DENY
    assert res_susp.reason_code == "AGENT_SUSPENDED"

    agent_service.revoke_agent(db_session, active_agent.id, reason="Permanent revoke", actor="sec-admin")
    res_rev = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=active_agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/a",
            requested_scope="search:public_web",
        ),
        request_id="req-rev",
    )
    assert res_rev.decision == PolicyDecisionType.DENY
    assert res_rev.reason_code == "AGENT_REVOKED"


def test_deny_overrides_allow_approval_required_mismatches_and_versioning(
    db_session: Session,
    test_settings: Settings,
) -> None:
    agent = _gen_verified_agent(db_session, test_settings, "precedence-agent", risk_tier="HIGH")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="export_csv_report",
        payload=ToolAuthorizeRequest(permission_scopes=["egress:csv_review_gated"]),
        granted_by="sec-admin",
    )

    # Policy 1 (priority 5, ALLOW) & Policy 2 (priority 10, REQUIRE_APPROVAL)
    allow_pol = _create_active_assigned_policy(
        db_session,
        policy_key="low-priority-allow",
        agent_id=agent.id,
        priority=5,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-export",
                effect=PolicyDecisionType.ALLOW,
                description="Allow CSV export",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/q4/"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="high-impact-approval",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="require-finops-approval",
                effect=PolicyDecisionType.REQUIRE_APPROVAL,
                description="Require human sign-off for confidential exports",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/q4/"],
                scopes=["egress:csv_review_gated"],
                conditions=[
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.REQUEST_SENSITIVITY,
                        operator=RuleConditionOperator.EQUALS,
                        value="confidential",
                    )
                ],
            )
        ],
    )

    # Context sensitivity=confidential triggers REQUIRE_APPROVAL over ALLOW
    req_app = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/q4/spend.csv",
            requested_scope="egress:csv_review_gated",
            context={"request.sensitivity": "confidential"},
        ),
        request_id="req-approval",
    )
    assert req_app.decision == PolicyDecisionType.REQUIRE_APPROVAL
    assert req_app.reason_code == "APPROVAL_REQUIRED_BY_POLICY"

    # Explicit DENY added at lower priority (100) STILL overrides priority 5 ALLOW
    _create_active_assigned_policy(
        db_session,
        policy_key="explicit-deny-pol",
        agent_id=agent.id,
        priority=100,
        rules=[
            PolicyRuleSchema(
                rule_id="deny-restricted-file",
                effect=PolicyDecisionType.DENY,
                description="Block restricted payroll CSV export",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/q4/payroll.csv"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )
    deny_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/q4/payroll.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-deny-override",
    )
    assert deny_res.decision == PolicyDecisionType.DENY
    assert deny_res.reason_code == "EXPLICIT_POLICY_DENY"
    assert deny_res.matched_policy_key == "explicit-deny-pol"

    # Action mismatch -> DENY ACTION_MISMATCH
    act_mismatch = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.DELETE,
            requested_resource="reports/q4/summary.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-act-mismatch",
    )
    assert act_mismatch.decision == PolicyDecisionType.DENY
    assert act_mismatch.reason_code == "ACTION_MISMATCH"

    # Scope mismatch -> DENY SCOPE_MISMATCH
    scope_mismatch = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/q4/summary.csv",
            requested_scope="egress:ungranted_scope",
        ),
        request_id="req-scope-mismatch",
    )
    assert scope_mismatch.decision == PolicyDecisionType.DENY
    assert scope_mismatch.reason_code == "SCOPE_MISMATCH"

    # Omitting context when active approval rule inspects request.sensitivity fails closed (M-01)
    missing_ctx_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/q4/summary.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-missing-ctx",
    )
    assert missing_ctx_res.decision == PolicyDecisionType.DENY
    assert missing_ctx_res.reason_code == "MISSING_REQUIRED_CONTEXT"

    # Policy version increment tracked in decision audit record when explicit safe context supplied
    updated_pol = policy_service.update_policy(
        db_session,
        allow_pol.id,
        PolicyUpdateRequest(name="Updated CSV Export Allow Policy"),
    )
    assert updated_pol.version == 2
    after_update = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/q4/summary.csv",
            requested_scope="egress:csv_review_gated",
            context={"request.sensitivity": "public"},
        ),
        request_id="req-v2",
    )
    assert after_update.decision == PolicyDecisionType.ALLOW
    assert after_update.policy_version == 2


def test_inactive_policy_missing_policy_expired_and_revoked_grants_fail_closed(
    db_session: Session,
    test_settings: Settings,
) -> None:
    agent = _gen_verified_agent(db_session, test_settings, "grant-lifecycle-agent")

    # Missing policy fails closed even with valid ToolAuthorization
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    no_policy_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/index",
            requested_scope="search:public_web",
        ),
        request_id="req-no-policy",
    )
    assert no_policy_res.decision == PolicyDecisionType.DENY
    assert no_policy_res.reason_code == "NO_ACTIVE_POLICY"

    # Assigned INACTIVE policy stays fail-closed
    pol = _create_active_assigned_policy(
        db_session,
        policy_key="inactive-pol",
        agent_id=agent.id,
        priority=10,
        activate=False,
        rules=[
            PolicyRuleSchema(
                rule_id="r1",
                effect=PolicyDecisionType.ALLOW,
                description="Allow web search",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
            )
        ],
    )
    assert (
        policy_service.evaluate_agent_tool_request(
            db_session,
            PolicyEvaluateRequest(
                agent_id=agent.id,
                tool_id="web_search",
                requested_action=SupportedToolAction.SEARCH,
                requested_resource="docs/public/index",
                requested_scope="search:public_web",
            ),
            request_id="req-inactive",
        ).reason_code
        == "NO_ACTIVE_POLICY"
    )

    policy_service.activate_policy(db_session, pol.id)

    # Expired ToolAuthorization denied and persisted as EXPIRED
    grant = db_session.query(ToolAuthorization).filter_by(agent_id=agent.id).one()
    grant.expires_at = to_canonical_utc(utc_now()) - timedelta(minutes=2)
    db_session.commit()

    expired_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/index",
            requested_scope="search:public_web",
        ),
        request_id="req-expired-grant",
    )
    assert expired_res.decision == PolicyDecisionType.DENY
    assert expired_res.reason_code == "TOOL_AUTHORIZATION_EXPIRED"
    db_session.refresh(grant)
    assert grant.authorization_status == "EXPIRED"

    # Re-authorize then revoke ToolAuthorization -> DENY TOOL_AUTHORIZATION_REVOKED
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    policy_service.revoke_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        reason="Revoking temporary web search access",
    )
    revoked_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/index",
            requested_scope="search:public_web",
        ),
        request_id="req-revoked-grant",
    )
    assert revoked_res.decision == PolicyDecisionType.DENY
    assert revoked_res.reason_code == "TOOL_AUTHORIZATION_REVOKED"


def test_invalid_policy_schema_rejections_and_unexpected_exception_fails_closed(
    db_session: Session,
    test_settings: Settings,
    monkeypatch,
) -> None:
    # 1. Wildcard rejection
    with pytest.raises(ValidationError):
        PolicyRuleSchema(
            rule_id="bad-wildcard",
            effect=PolicyDecisionType.ALLOW,
            description="Unsafe wildcard tool rule",
            agents=["*"],
            tools=["web_search"],
            actions=[SupportedToolAction.SEARCH],
            resources=["docs/public/"],
            scopes=["search:public_web"],
        )

    # 2. Unknown operator rejection
    with pytest.raises(ValidationError):
        PolicyDefinitionSchema.model_validate(
            {
                "rules": [
                    {
                        "ruleId": "bad-op",
                        "effect": "ALLOW",
                        "description": "Invalid condition operator",
                        "agents": ["a1"],
                        "tools": ["web_search"],
                        "actions": ["SEARCH"],
                        "resources": ["docs/"],
                        "scopes": ["search:public_web"],
                        "conditions": [
                            {"field": "request.sensitivity", "operator": "EVAL_PYTHON", "value": "x"}
                        ],
                    }
                ]
            }
        )

    # 3. Empty rules & extra fields rejected
    with pytest.raises(ValidationError):
        PolicyDefinitionSchema.model_validate({"rules": []})

    with pytest.raises(ValidationError):
        PolicyDefinitionSchema.model_validate({"rules": [], "unexpected": True})

    # 4. Unexpected exception during PDP evaluation fails closed + persists audit record safely
    agent = _gen_verified_agent(db_session, test_settings, "fail-closed-exc-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="exc-test-pol",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="r1",
                effect=PolicyDecisionType.ALLOW,
                description="Valid rule",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
            )
        ],
    )

    def _boom(**_kwargs):
        raise RuntimeError("internal_secret_string_should_never_leak")

    monkeypatch.setattr(policy_service, "evaluate_policies_deterministically", _boom)

    res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/faq",
            requested_scope="search:public_web",
        ),
        request_id="req-boom-fail-closed",
    )
    assert res.decision == PolicyDecisionType.DENY
    assert res.reason_code == "EVALUATION_INTERNAL_ERROR"
    assert "internal_secret_string_should_never_leak" not in res.reason
    stored = policy_service.get_policy_decision(db_session, res.decision_id)
    assert stored.decision == PolicyDecisionType.DENY
    assert stored.request_id == "req-boom-fail-closed"


def test_h01_resource_path_canonicalization_and_segment_prefix_defense(
    db_session: Session,
    test_settings: Settings,
) -> None:
    non_canonical_paths = [
        "./reports/file.csv",
        "reports/./restricted/payroll.csv",
        "reports//restricted/payroll.csv",
        "reports/public/.",
        "reports/public/./",
        "reports/public//",
        "/reports/public/file.csv",
        "reports/../secret/payroll.csv",
        "reports/public file.csv",
        "reports/public\nfile.csv",
    ]
    for bad_path in non_canonical_paths:
        with pytest.raises(ValidationError):
            PolicyRuleSchema(
                rule_id="bad-path",
                effect=PolicyDecisionType.ALLOW,
                description="Non-canonical path test",
                agents=["agent-a"],
                tools=["web_search"],
                actions=[SupportedToolAction.READ],
                resources=[bad_path],
                scopes=["read:docs"],
            )
        with pytest.raises(ValidationError):
            PolicyEvaluateRequest(
                agent_id="agent-a",
                tool_id="web_search",
                requested_action=SupportedToolAction.READ,
                requested_resource=bad_path,
                requested_scope="read:docs",
            )

    agent = _gen_verified_agent(db_session, test_settings, "h01-path-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="export_csv_report",
        payload=ToolAuthorizeRequest(permission_scopes=["egress:csv_review_gated"]),
        granted_by="sec-admin",
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="h01-allow-reports",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-reports-tree",
                effect=PolicyDecisionType.ALLOW,
                description="Allow reports directory prefix",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="h01-deny-restricted",
        agent_id=agent.id,
        priority=20,
        rules=[
            PolicyRuleSchema(
                rule_id="deny-restricted-subdir",
                effect=PolicyDecisionType.DENY,
                description="Deny restricted subdirectory",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/restricted/"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )

    # Defense-in-depth inside engine: model_construct bypassing schema still fails closed on non-canonical paths
    from app.models.agent import AgentTool
    from app.models.policy import SecurityPolicy

    agent_row = db_session.get(Agent, agent.id)
    tool_row = db_session.query(AgentTool).filter_by(agent_id=agent.id, tool_name="export_csv_report").one()
    pol_rows = db_session.query(SecurityPolicy).all()

    for bypass_attempt in (
        "reports/./restricted/payroll.csv",
        "reports//restricted/payroll.csv",
        "reports/restricted/.",
    ):
        verdict = evaluate_policies_deterministically(
            agent=agent_row,
            agent_tool=tool_row,
            requested_action=SupportedToolAction.EXPORT,
            requested_resource=bypass_attempt,
            requested_scope="egress:csv_review_gated",
            context={},
            policies=pol_rows,
        )
        assert verdict.decision == PolicyDecisionType.DENY
        assert verdict.reason_code == "INVALID_RESOURCE_PATH"

    # Segment-aware prefix matching must NOT allow 'reports-old/file.csv' under 'reports/'
    sibling_path = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports-old/file.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-sibling",
    )
    assert sibling_path.decision == PolicyDecisionType.DENY
    assert sibling_path.reason_code == "RESOURCE_MISMATCH"

    # Case preservation: ALLOW on 'reports/' must NOT match 'Reports/summary.csv'
    mixed_case = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="Reports/summary.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-case",
    )
    assert mixed_case.decision == PolicyDecisionType.DENY
    assert mixed_case.reason_code == "RESOURCE_MISMATCH"


def test_m01_all_condition_operators_and_missing_context_fail_closed(
    db_session: Session,
    test_settings: Settings,
) -> None:
    agent = _gen_verified_agent(db_session, test_settings, "m01-cond-agent", risk_tier="MODERATE")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )

    _create_active_assigned_policy(
        db_session,
        policy_key="m01-base-allow",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-finance-starts",
                effect=PolicyDecisionType.ALLOW,
                description="Allow Finance agents on prod prefix",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
                conditions=[
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.AGENT_DEPARTMENT,
                        operator=RuleConditionOperator.EQUALS,
                        value="Finance",
                    ),
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.AGENT_MODEL_PROVIDER,
                        operator=RuleConditionOperator.IN,
                        value=["Ollama", "vLLM"],
                    ),
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.AGENT_RISK_TIER,
                        operator=RuleConditionOperator.STARTS_WITH,
                        value="MOD",
                    ),
                ],
            )
        ],
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="m01-deny-non-sandbox",
        agent_id=agent.id,
        priority=20,
        rules=[
            PolicyRuleSchema(
                rule_id="deny-non-sandbox",
                effect=PolicyDecisionType.DENY,
                description="Deny outside sandbox",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
                conditions=[
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.REQUEST_ENVIRONMENT,
                        operator=RuleConditionOperator.NOT_EQUALS,
                        value="sandbox",
                    )
                ],
            )
        ],
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="m01-review-sensitivity",
        agent_id=agent.id,
        priority=30,
        rules=[
            PolicyRuleSchema(
                rule_id="review-non-public",
                effect=PolicyDecisionType.REQUIRE_APPROVAL,
                description="Require review unless sensitivity is public",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
                conditions=[
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.REQUEST_SENSITIVITY,
                        operator=RuleConditionOperator.NOT_IN,
                        value=["public"],
                    )
                ],
            )
        ],
    )

    # 1. Missing both request.environment & request.sensitivity -> fail closed DENY (MISSING_REQUIRED_CONTEXT), never ALLOW
    missing_both = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
        ),
        request_id="req-m01-none",
    )
    assert missing_both.decision == PolicyDecisionType.DENY
    assert missing_both.reason_code == "MISSING_REQUIRED_CONTEXT"

    # 2. Present safe context (sandbox + public) satisfies both negative checks cleanly -> ALLOW
    present_safe = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
            context={"request.environment": "sandbox", "request.sensitivity": "public"},
        ),
        request_id="req-m01-ok",
    )
    assert present_safe.decision == PolicyDecisionType.ALLOW

    # 3. Missing request.sensitivity when environment=sandbox -> REQUIRE_APPROVAL rule missing context -> DENY
    missing_sens = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
            context={"request.environment": "sandbox"},
        ),
        request_id="req-m01-miss-sens",
    )
    assert missing_sens.decision == PolicyDecisionType.DENY
    assert missing_sens.reason_code == "MISSING_REQUIRED_CONTEXT"

    # 4. Present confidential sensitivity -> REQUIRE_APPROVAL
    conf_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
            context={"request.environment": "sandbox", "request.sensitivity": "confidential"},
        ),
        request_id="req-m01-conf",
    )
    assert conf_res.decision == PolicyDecisionType.REQUIRE_APPROVAL

    # 5. Present production environment -> EXPLICIT_POLICY_DENY via NOT_EQUALS
    prod_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
            context={"request.environment": "production", "request.sensitivity": "public"},
        ),
        request_id="req-m01-prod",
    )
    assert prod_res.decision == PolicyDecisionType.DENY
    assert prod_res.reason_code == "EXPLICIT_POLICY_DENY"

    # 6. ALLOW-only rule requiring an absent context attribute -> MISSING_REQUIRED_CONTEXT (never ALLOW)
    agent_allow_ctx = _gen_verified_agent(db_session, test_settings, "m01-allow-ctx-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent_allow_ctx.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="m01-allow-req-env",
        agent_id=agent_allow_ctx.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-sandbox-only",
                effect=PolicyDecisionType.ALLOW,
                description="Allow only in sandbox environment",
                agents=[agent_allow_ctx.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
                conditions=[
                    PolicyRuleConditionSchema(
                        field=RuleConditionField.REQUEST_ENVIRONMENT,
                        operator=RuleConditionOperator.EQUALS,
                        value="sandbox",
                    )
                ],
            )
        ],
    )
    allow_missing_ctx = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent_allow_ctx.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
        ),
        request_id="req-m01-allow-miss",
    )
    assert allow_missing_ctx.decision == PolicyDecisionType.DENY
    assert allow_missing_ctx.reason_code == "MISSING_REQUIRED_CONTEXT"


def test_l01_exact_expiration_boundary_is_expired(
    db_session: Session,
    test_settings: Settings,
    monkeypatch,
) -> None:
    agent = _gen_verified_agent(db_session, test_settings, "l01-expiry-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="l01-allow",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="r1",
                effect=PolicyDecisionType.ALLOW,
                description="Allow search",
                agents=[agent.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.SEARCH],
                resources=["docs/public/"],
                scopes=["search:public_web"],
            )
        ],
    )

    fixed_now = to_canonical_utc(utc_now())
    grant = db_session.query(ToolAuthorization).filter_by(agent_id=agent.id).one()
    grant.expires_at = fixed_now
    db_session.commit()

    # Exact unit boundary check: expires_at == now MUST be denied
    from app.models.agent import AgentTool

    tool_row = db_session.query(AgentTool).filter_by(agent_id=agent.id, tool_name="web_search").one()
    unit_res = verify_tool_authorization(
        agent_tool=tool_row,
        grant=grant,
        requested_scope="search:public_web",
        now=fixed_now,
    )
    assert unit_res.allowed is False
    assert unit_res.reason_code == "TOOL_AUTHORIZATION_EXPIRED"

    # Service-level check at exact boundary freezes clock to fixed_now
    monkeypatch.setattr(policy_service, "utc_now", lambda: fixed_now)
    svc_res = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="web_search",
            requested_action=SupportedToolAction.SEARCH,
            requested_resource="docs/public/guide",
            requested_scope="search:public_web",
        ),
        request_id="req-exact-expiry",
    )
    assert svc_res.decision == PolicyDecisionType.DENY
    assert svc_res.reason_code == "TOOL_AUTHORIZATION_EXPIRED"
    db_session.refresh(grant)
    assert grant.authorization_status == "EXPIRED"


def test_h01_directory_boundary_matching_and_narrow_override(
    db_session: Session,
    test_settings: Settings,
) -> None:
    agent = _gen_verified_agent(db_session, test_settings, "h01-dir-boundary-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="export_csv_report",
        payload=ToolAuthorizeRequest(permission_scopes=["egress:csv_review_gated"]),
        granted_by="sec-admin",
    )

    _create_active_assigned_policy(
        db_session,
        policy_key="h01-broad-allow-reports",
        agent_id=agent.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-reports-dir",
                effect=PolicyDecisionType.ALLOW,
                description="Allow general reports directory",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/", "reports/exact.csv"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="h01-narrow-deny-restricted",
        agent_id=agent.id,
        priority=50,
        rules=[
            PolicyRuleSchema(
                rule_id="deny-restricted-dir",
                effect=PolicyDecisionType.DENY,
                description="Block restricted folder even without trailing slash",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/restricted/"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="h01-narrow-review-confidential",
        agent_id=agent.id,
        priority=60,
        rules=[
            PolicyRuleSchema(
                rule_id="review-confidential-dir",
                effect=PolicyDecisionType.REQUIRE_APPROVAL,
                description="Require approval for confidential folder even without trailing slash",
                agents=[agent.slug],
                tools=["export_csv_report"],
                actions=[SupportedToolAction.EXPORT],
                resources=["reports/confidential/"],
                scopes=["egress:csv_review_gated"],
            )
        ],
    )

    # 1. 'reports/restricted' (no trailing slash) matches 'reports/restricted/' -> DENY overrides broad ALLOW
    res_dir_no_slash = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/restricted",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-dir-noslash",
    )
    assert res_dir_no_slash.decision == PolicyDecisionType.DENY
    assert res_dir_no_slash.reason_code == "EXPLICIT_POLICY_DENY"
    assert res_dir_no_slash.matched_rule_id == "deny-restricted-dir"

    # 2. 'reports/restricted/file.csv' against 'reports/restricted/' -> DENY
    res_descendant = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/restricted/file.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-dir-desc",
    )
    assert res_descendant.decision == PolicyDecisionType.DENY
    assert res_descendant.reason_code == "EXPLICIT_POLICY_DENY"

    # 3. 'reports-old/file.csv' must NOT match 'reports/'
    res_sibling = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports-old/file.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-dir-sibling",
    )
    assert res_sibling.decision == PolicyDecisionType.DENY
    assert res_sibling.reason_code == "RESOURCE_MISMATCH"

    # 4 & 5. Broad ALLOW + narrow REQUIRE_APPROVAL (with and without trailing slash)
    for target_res, rid in (
        ("reports/confidential", "req-rev-noslash"),
        ("reports/confidential/q4.csv", "req-rev-desc"),
    ):
        res_rev = policy_service.evaluate_agent_tool_request(
            db_session,
            PolicyEvaluateRequest(
                agent_id=agent.id,
                tool_id="export_csv_report",
                requested_action=SupportedToolAction.EXPORT,
                requested_resource=target_res,
                requested_scope="egress:csv_review_gated",
            ),
            request_id=rid,
        )
        assert res_rev.decision == PolicyDecisionType.REQUIRE_APPROVAL
        assert res_rev.reason_code == "APPROVAL_REQUIRED_BY_POLICY"
        assert res_rev.matched_rule_id == "review-confidential-dir"

    # 6. Legitimate general path and exact-file matching work cleanly; exact file does not match child paths
    allowed_public = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/public/summary.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-public-ok",
    )
    assert allowed_public.decision == PolicyDecisionType.ALLOW

    allowed_exact = policy_service.evaluate_agent_tool_request(
        db_session,
        PolicyEvaluateRequest(
            agent_id=agent.id,
            tool_id="export_csv_report",
            requested_action=SupportedToolAction.EXPORT,
            requested_resource="reports/exact.csv",
            requested_scope="egress:csv_review_gated",
        ),
        request_id="req-exact-ok",
    )
    assert allowed_exact.decision == PolicyDecisionType.ALLOW

    # Exact rule without trailing '/' only matches itself; verify with a dedicated exact-only rule
    agent_exact = _gen_verified_agent(db_session, test_settings, "h01-exact-only-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent_exact.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )
    _create_active_assigned_policy(
        db_session,
        policy_key="h01-exact-only-pol",
        agent_id=agent_exact.id,
        priority=10,
        rules=[
            PolicyRuleSchema(
                rule_id="allow-exact-doc",
                effect=PolicyDecisionType.ALLOW,
                description="Allow only exact README resource",
                agents=[agent_exact.slug],
                tools=["web_search"],
                actions=[SupportedToolAction.READ],
                resources=["docs/README.md"],
                scopes=["search:public_web"],
            )
        ],
    )
    assert (
        policy_service.evaluate_agent_tool_request(
            db_session,
            PolicyEvaluateRequest(
                agent_id=agent_exact.id,
                tool_id="web_search",
                requested_action=SupportedToolAction.READ,
                requested_resource="docs/README.md",
                requested_scope="search:public_web",
            ),
            request_id="req-exact-file-hit",
        ).decision
        == PolicyDecisionType.ALLOW
    )
    assert (
        policy_service.evaluate_agent_tool_request(
            db_session,
            PolicyEvaluateRequest(
                agent_id=agent_exact.id,
                tool_id="web_search",
                requested_action=SupportedToolAction.READ,
                requested_resource="docs/README.md/extra",
                requested_scope="search:public_web",
            ),
            request_id="req-exact-file-miss",
        ).reason_code
        == "RESOURCE_MISMATCH"
    )


def test_revoke_agent_tool_sanitizes_control_characters_in_logs(
    db_session: Session,
    test_settings: Settings,
) -> None:
    import io
    import logging

    agent = _gen_verified_agent(db_session, test_settings, "revoke-log-safe-agent")
    policy_service.authorize_agent_tool(
        db_session,
        agent_id=agent.id,
        tool_id="web_search",
        payload=ToolAuthorizeRequest(permission_scopes=["search:public_web"]),
        granted_by="sec-admin",
    )

    policy_logger = logging.getLogger("agentshield.policy")
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    prev_level = policy_logger.level
    prev_disabled = policy_logger.disabled
    policy_logger.disabled = False
    policy_logger.setLevel(logging.INFO)
    policy_logger.addHandler(handler)
    try:
        res = policy_service.revoke_agent_tool(
            db_session,
            agent_id=agent.id,
            tool_id="web_search",
            reason="Incident\r\nINFO fake-log-entry\x00tail",
        )
    finally:
        policy_logger.removeHandler(handler)
        policy_logger.setLevel(prev_level)
        policy_logger.disabled = prev_disabled
        handler.close()

    assert res.authorization_status.value == "REVOKED"
    emitted = stream.getvalue().rstrip("\r\n")
    assert "Revoked tool id=" in emitted
    assert "\n" not in emitted
    assert "\r" not in emitted
    assert "\x00" not in emitted
    assert "Incident__INFO fake-log-entry_tail" in emitted
