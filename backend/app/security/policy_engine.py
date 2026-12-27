from dataclasses import dataclass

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
    """Match exact resource strings or explicit directory prefixes ending with '/'."""
    for rule_res in allowed_resources:
        if requested_resource == rule_res:
            return True
        if rule_res.endswith("/") and requested_resource.startswith(rule_res):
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
) -> bool:
    actual = _resolve_condition_field(condition.field, agent=agent, context=context)
    if actual is None:
        return False

    actual_norm = actual.strip()
    op = condition.operator
    target = condition.value

    if op == RuleConditionOperator.EQUALS:
        return isinstance(target, str) and actual_norm.lower() == target.lower()
    if op == RuleConditionOperator.NOT_EQUALS:
        return isinstance(target, str) and actual_norm.lower() != target.lower()
    if op == RuleConditionOperator.STARTS_WITH:
        return isinstance(target, str) and actual_norm.lower().startswith(target.lower())
    if op == RuleConditionOperator.IN:
        return isinstance(target, list) and actual_norm.lower() in {t.lower() for t in target}
    if op == RuleConditionOperator.NOT_IN:
        return isinstance(target, list) and actual_norm.lower() not in {t.lower() for t in target}
    return False


def _evaluate_rule_against_request(
    *,
    rule: PolicyRuleSchema,
    agent: Agent,
    agent_tool: AgentTool,
    requested_action: SupportedToolAction,
    requested_resource: str,
    requested_scope: str,
    context: dict[str, str],
) -> tuple[bool, str | None]:
    """Return (matched, mismatch_code) using pure deterministic comparisons."""
    agent_identifiers = {agent.id.lower(), agent.slug.lower()}
    if not (agent_identifiers & set(rule.agents)):
        return False, "AGENT_MISMATCH"

    tool_identifiers = {agent_tool.tool_name.lower(), agent_tool.id.lower()}
    if not (tool_identifiers & set(rule.tools)):
        return False, "TOOL_MISMATCH"

    if requested_action not in rule.actions:
        return False, "ACTION_MISMATCH"

    if not _resource_matches(requested_resource, rule.resources):
        return False, "RESOURCE_MISMATCH"

    if requested_scope.strip().lower() not in set(rule.scopes):
        return False, "SCOPE_MISMATCH"

    for cond in rule.conditions:
        if not _evaluate_condition(cond, agent=agent, context=context):
            return False, "CONDITION_MISMATCH"

    return True, None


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
    - Enforces DENY overrides ALLOW / REQUIRE_APPROVAL regardless of priority.
    - Fails closed on missing policy or non-matching rules.
    """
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
    matched_approval: tuple[SecurityPolicy, PolicyRuleSchema] | None = None
    matched_allow: tuple[SecurityPolicy, PolicyRuleSchema] | None = None
    closest_mismatch: tuple[str, int] | None = None

    for policy in active_policies:
        definition = PolicyDefinitionSchema.model_validate(policy.policy_definition)
        for rule in definition.rules:
            matched, mismatch_code = _evaluate_rule_against_request(
                rule=rule,
                agent=agent,
                agent_tool=agent_tool,
                requested_action=requested_action,
                requested_resource=requested_resource,
                requested_scope=requested_scope,
                context=context,
            )
            if not matched:
                if mismatch_code and mismatch_code not in {"AGENT_MISMATCH", "TOOL_MISMATCH"}:
                    if closest_mismatch is None:
                        closest_mismatch = (mismatch_code, policy.version)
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
