from dataclasses import dataclass
from typing import Literal

from app.models.agent import Agent, AgentTool
from app.models.policy import SecurityPolicy
from app.schemas.common import (
    PolicyDecisionType,
    PolicyLifecycleStatus,
    RuleConditionField,
    RuleConditionOperator,
    SupportedToolAction,
)
from app.schemas.policy import (
    PolicyDefinitionSchema,
    PolicyRuleConditionSchema,
    PolicyRuleSchema,
    is_canonical_resource,
)


@dataclass(frozen=True)
class PolicyEvaluationVerdict:
    """Authoritative deterministic PDP evaluation output."""

    decision: PolicyDecisionType
    reason_code: str
    reason: str
    policy_version: int | None = None
    matched_policy_key: str | None = None
    matched_rule_id: str | None = None


def _resource_matches(requested_resource: str, allowed_resources: list[str]) -> bool:
    """
    Defense-in-depth canonical, case-preserving, segment-aware resource matching.
    - Rejects any non-canonical resource path (./, //, /., .., leading /) fail-closed.
    - Treats a directory rule ending in '/' as matching the directory itself (with or without
      a trailing slash) as well as all segment descendants, while never matching sibling
      names like 'reports-old/file.csv'.
    - Preserves exact non-directory matching and case sensitivity.
    """
    if not is_canonical_resource(requested_resource):
        return False

    req_clean = requested_resource[:-1] if requested_resource.endswith("/") else requested_resource
    req_segments = req_clean.split("/")

    for rule_res in allowed_resources:
        if not is_canonical_resource(rule_res):
            continue
        if requested_resource == rule_res:
            return True
        if rule_res.endswith("/"):
            rule_segments = rule_res[:-1].split("/")
            if len(req_segments) >= len(rule_segments) and req_segments[: len(rule_segments)] == rule_segments:
                return True
    return False


def _resolve_condition_field(
    field: RuleConditionField,
    *,
    agent: Agent,
    context: dict[str, str],
) -> str | None:
    if field == RuleConditionField.AGENT_RISK_TIER:
        return agent.risk_tier
    if field == RuleConditionField.AGENT_DEPARTMENT:
        return agent.department
    if field == RuleConditionField.AGENT_MODEL_PROVIDER:
        return agent.model_provider
    return context.get(field.value)


def _evaluate_condition(
    condition: PolicyRuleConditionSchema,
    *,
    agent: Agent,
    context: dict[str, str],
) -> Literal["MATCH", "NO_MATCH", "MISSING_CONTEXT"]:
    actual = _resolve_condition_field(condition.field, agent=agent, context=context)
    if actual is None:
        return "MISSING_CONTEXT"

    actual_norm = actual.strip()
    if not actual_norm:
        return "MISSING_CONTEXT"

    op = condition.operator
    target = condition.value

    if op == RuleConditionOperator.EQUALS:
        return "MATCH" if (isinstance(target, str) and actual_norm.lower() == target.lower()) else "NO_MATCH"
    if op == RuleConditionOperator.NOT_EQUALS:
        return "MATCH" if (isinstance(target, str) and actual_norm.lower() != target.lower()) else "NO_MATCH"
    if op == RuleConditionOperator.STARTS_WITH:
        return "MATCH" if (isinstance(target, str) and actual_norm.lower().startswith(target.lower())) else "NO_MATCH"
    if op == RuleConditionOperator.IN:
        return (
            "MATCH"
            if (isinstance(target, list) and actual_norm.lower() in {t.lower() for t in target})
            else "NO_MATCH"
        )
    if op == RuleConditionOperator.NOT_IN:
        return (
            "MATCH"
            if (isinstance(target, list) and actual_norm.lower() not in {t.lower() for t in target})
            else "NO_MATCH"
        )
    return "NO_MATCH"


def _evaluate_rule_against_request(
    *,
    rule: PolicyRuleSchema,
    agent: Agent,
    agent_tool: AgentTool,
    requested_action: SupportedToolAction,
    requested_resource: str,
    requested_scope: str,
    context: dict[str, str],
) -> tuple[Literal["MATCH", "MISMATCH", "MISSING_CONTEXT"], str | None]:
    """Return deterministic rule match state and diagnostic detail."""
    agent_identifiers = {agent.id.lower(), agent.slug.lower()}
    if not (agent_identifiers & set(rule.agents)):
        return "MISMATCH", "AGENT_MISMATCH"

    tool_identifiers = {agent_tool.tool_name.lower(), agent_tool.id.lower()}
    if not (tool_identifiers & set(rule.tools)):
        return "MISMATCH", "TOOL_MISMATCH"

    if requested_action not in rule.actions:
        return "MISMATCH", "ACTION_MISMATCH"

    if not _resource_matches(requested_resource, rule.resources):
        return "MISMATCH", "RESOURCE_MISMATCH"

    if requested_scope.strip().lower() not in set(rule.scopes):
        return "MISMATCH", "SCOPE_MISMATCH"

    missing_fields: list[str] = []
    for cond in rule.conditions:
        cond_status = _evaluate_condition(cond, agent=agent, context=context)
        if cond_status == "NO_MATCH":
            return "MISMATCH", "CONDITION_MISMATCH"
        if cond_status == "MISSING_CONTEXT":
            missing_fields.append(cond.field.value)

    if missing_fields:
        return "MISSING_CONTEXT", missing_fields[0]

    return "MATCH", None


def evaluate_policies_deterministically(
    *,
    agent: Agent,
    agent_tool: AgentTool,
    requested_action: SupportedToolAction,
    requested_resource: str,
    requested_scope: str,
    context: dict[str, str],
    policies: list[SecurityPolicy],
) -> PolicyEvaluationVerdict:
    """
    Deterministic Policy Decision Point (PDP):
    - Evaluates ONLY ACTIVE assigned policies ordered by (priority asc, policy_key asc).
    - Never relies on eval(), exec(), or LLM outputs.
    - Enforces strict fail-closed handling for non-canonical paths and absent context fields.
    - Enforces DENY overrides REQUIRE_APPROVAL overrides ALLOW regardless of priority.
    - Fails closed on missing policy or non-matching rules.
    """
    if not is_canonical_resource(requested_resource):
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code="INVALID_RESOURCE_PATH",
            reason="Non-canonical or unsafe resource path rejected fail-closed by policy engine.",
            policy_version=None,
        )

    active_policies = sorted(
        (p for p in policies if p.status == PolicyLifecycleStatus.ACTIVE.value),
        key=lambda p: (p.priority, p.policy_key),
    )
    if not active_policies:
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code="NO_ACTIVE_POLICY",
            reason="No active policy is assigned to this agent; fail-closed DENY applied.",
            policy_version=None,
        )

    matched_deny: tuple[SecurityPolicy, PolicyRuleSchema] | None = None
    missing_deny_ctx: tuple[SecurityPolicy, PolicyRuleSchema, str] | None = None
    matched_approval: tuple[SecurityPolicy, PolicyRuleSchema] | None = None
    missing_approval_ctx: tuple[SecurityPolicy, PolicyRuleSchema, str] | None = None
    matched_allow: tuple[SecurityPolicy, PolicyRuleSchema] | None = None
    missing_allow_ctx: tuple[SecurityPolicy, PolicyRuleSchema, str] | None = None
    closest_mismatch: tuple[str, int] | None = None

    for policy in active_policies:
        definition = PolicyDefinitionSchema.model_validate(policy.policy_definition)
        for rule in definition.rules:
            state, detail = _evaluate_rule_against_request(
                rule=rule,
                agent=agent,
                agent_tool=agent_tool,
                requested_action=requested_action,
                requested_resource=requested_resource,
                requested_scope=requested_scope,
                context=context,
            )
            if state == "MISMATCH":
                if detail and detail not in {"AGENT_MISMATCH", "TOOL_MISMATCH"}:
                    if closest_mismatch is None:
                        closest_mismatch = (detail, policy.version)
                continue

            if state == "MISSING_CONTEXT":
                field_name = detail or "context"
                if rule.effect == PolicyDecisionType.DENY and missing_deny_ctx is None:
                    missing_deny_ctx = (policy, rule, field_name)
                elif rule.effect == PolicyDecisionType.REQUIRE_APPROVAL and missing_approval_ctx is None:
                    missing_approval_ctx = (policy, rule, field_name)
                elif rule.effect == PolicyDecisionType.ALLOW and missing_allow_ctx is None:
                    missing_allow_ctx = (policy, rule, field_name)
                continue

            if rule.effect == PolicyDecisionType.DENY and matched_deny is None:
                matched_deny = (policy, rule)
            elif rule.effect == PolicyDecisionType.REQUIRE_APPROVAL and matched_approval is None:
                matched_approval = (policy, rule)
            elif rule.effect == PolicyDecisionType.ALLOW and matched_allow is None:
                matched_allow = (policy, rule)

    if matched_deny is not None:
        pol, rule = matched_deny
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code="EXPLICIT_POLICY_DENY",
            reason=(
                f"Blocked by explicit DENY rule '{rule.rule_id}' in policy "
                f"'{pol.policy_key}' v{pol.version}: {rule.description}"
            ),
            policy_version=pol.version,
            matched_policy_key=pol.policy_key,
            matched_rule_id=rule.rule_id,
        )

    if missing_deny_ctx is not None:
        pol, rule, field_name = missing_deny_ctx
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code="MISSING_REQUIRED_CONTEXT",
            reason=(
                f"Fail-closed DENY: restrictive rule '{rule.rule_id}' in policy "
                f"'{pol.policy_key}' v{pol.version} requires absent context attribute '{field_name}'."
            ),
            policy_version=pol.version,
            matched_policy_key=pol.policy_key,
            matched_rule_id=rule.rule_id,
        )

    if matched_approval is not None:
        pol, rule = matched_approval
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.REQUIRE_APPROVAL,
            reason_code="APPROVAL_REQUIRED_BY_POLICY",
            reason=(
                f"Human approval required by rule '{rule.rule_id}' in policy "
                f"'{pol.policy_key}' v{pol.version}: {rule.description}"
            ),
            policy_version=pol.version,
            matched_policy_key=pol.policy_key,
            matched_rule_id=rule.rule_id,
        )

    if missing_approval_ctx is not None:
        pol, rule, field_name = missing_approval_ctx
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code="MISSING_REQUIRED_CONTEXT",
            reason=(
                f"Fail-closed DENY: approval rule '{rule.rule_id}' in policy "
                f"'{pol.policy_key}' v{pol.version} requires absent context attribute '{field_name}'."
            ),
            policy_version=pol.version,
            matched_policy_key=pol.policy_key,
            matched_rule_id=rule.rule_id,
        )

    if matched_allow is not None:
        pol, rule = matched_allow
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.ALLOW,
            reason_code="EXPLICIT_POLICY_ALLOW",
            reason=(
                f"Allowed by rule '{rule.rule_id}' in policy "
                f"'{pol.policy_key}' v{pol.version}: {rule.description}"
            ),
            policy_version=pol.version,
            matched_policy_key=pol.policy_key,
            matched_rule_id=rule.rule_id,
        )

    if missing_allow_ctx is not None:
        pol, rule, field_name = missing_allow_ctx
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code="MISSING_REQUIRED_CONTEXT",
            reason=(
                f"Fail-closed DENY: policy rule '{rule.rule_id}' in policy "
                f"'{pol.policy_key}' v{pol.version} requires absent context attribute '{field_name}'."
            ),
            policy_version=pol.version,
            matched_policy_key=pol.policy_key,
            matched_rule_id=rule.rule_id,
        )

    if closest_mismatch is not None:
        code, pol_ver = closest_mismatch
        return PolicyEvaluationVerdict(
            decision=PolicyDecisionType.DENY,
            reason_code=code,
            reason=(
                f"Request denied fail-closed due to {code.lower().replace('_', ' ')} "
                f"on active policies for tool '{agent_tool.tool_name}'."
            ),
            policy_version=pol_ver,
        )

    return PolicyEvaluationVerdict(
        decision=PolicyDecisionType.DENY,
        reason_code="NO_MATCHING_POLICY_RULE",
        reason=(
            f"No active assigned rule matched tool '{agent_tool.tool_name}' "
            f"and action '{requested_action.value}'; fail-closed DENY applied."
        ),
        policy_version=active_policies[0].version,
    )
