import logging

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.base import utc_now
from app.models.agent import Agent, AgentTool
from app.models.policy import (
    PolicyAssignment,
    PolicyDecision,
    SecurityPolicy,
    ToolAuthorization,
)
from app.schemas.common import (
    AgentStatus,
    AuditEventCategory,
    AuditOutcome,
    PolicyAssignmentStatus,
    PolicyDecisionType,
    PolicyLifecycleStatus,
    ToolAuthorizationStatus,
    ToolGrantStatus,
)
from app.schemas.policy import (
    AgentToolGovernanceResponse,
    PolicyAssignmentCreateRequest,
    PolicyAssignmentResponse,
    PolicyCreateRequest,
    PolicyDecisionResponse,
    PolicyDefinitionSchema,
    PolicyEvaluateRequest,
    PolicyEvaluationResponse,
    PolicyResponse,
    PolicyUpdateRequest,
    ToolAuthorizationResponse,
    ToolAuthorizeRequest,
)
from app.security.ed25519_identity import generate_entity_id, to_canonical_utc
from app.security.identity_guard import verify_agent_identity_for_execution
from app.security.policy_engine import evaluate_policies_deterministically
from app.security.tool_authorization import verify_tool_authorization
from app.services.approval_service import (
    consume_approved_request_for_evaluation,
    create_approval_request_for_decision,
)
from app.services.audit_service import append_audit_event

logger = logging.getLogger("agentshield.policy")


def _safe_log_token(value: str) -> str:
    """Strip CR/LF and non-printable characters before emitting any identifier to logs."""
    return "".join(ch if 32 <= ord(ch) < 127 else "_" for ch in value)


def _get_policy_or_404(db: Session, policy_id: str) -> SecurityPolicy:
    policy = db.execute(
        select(SecurityPolicy).where(SecurityPolicy.id == policy_id)
    ).scalar_one_or_none()
    if policy is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Security policy '{policy_id}' not found.",
        )
    return policy


def _get_agent_or_404(db: Session, agent_id: str) -> Agent:
    agent = db.execute(select(Agent).where(Agent.id == agent_id)).scalar_one_or_none()
    if agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Agent '{agent_id}' not found.",
        )
    return agent


def _resolve_agent_tool_or_404(db: Session, agent_id: str, tool_id: str) -> AgentTool:
    agent_tool = db.execute(
        select(AgentTool).where(
            AgentTool.agent_id == agent_id,
            or_(AgentTool.id == tool_id, AgentTool.tool_name == tool_id.lower()),
        )
    ).scalar_one_or_none()
    if agent_tool is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tool '{tool_id}' is not registered for agent '{agent_id}'.",
        )
    return agent_tool


def create_policy(
    db: Session,
    payload: PolicyCreateRequest,
    *,
    actor_id: str = "operator-admin",
) -> PolicyResponse:
    existing = db.execute(
        select(SecurityPolicy.id).where(SecurityPolicy.policy_key == payload.policy_key)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Policy key '{payload.policy_key}' already exists.",
        )

    policy = SecurityPolicy(
        id=generate_entity_id("pol"),
        policy_key=payload.policy_key,
        name=payload.name,
        description=payload.description,
        version=1,
        status=PolicyLifecycleStatus.INACTIVE.value,
        priority=payload.priority,
        policy_definition=payload.policy_definition.model_dump(mode="json", by_alias=True),
    )
    db.add(policy)
    try:
        db.flush()
        append_audit_event(
            db,
            event_type="POLICY_CREATED",
            event_category=AuditEventCategory.POLICY_MANAGEMENT,
            outcome=AuditOutcome.SUCCESS,
            actor_id=actor_id,
            actor_type="OPERATOR",
            resource=policy.policy_key,
            details={"policyId": policy.id, "policyKey": policy.policy_key, "version": policy.version},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Policy key '{payload.policy_key}' already exists.",
        ) from exc

    db.refresh(policy)
    logger.info(
        "Created security policy id=%s key=%s version=%s",
        _safe_log_token(policy.id),
        _safe_log_token(policy.policy_key),
        policy.version,
    )
    return PolicyResponse.model_validate(policy)


def list_policies(
    db: Session,
    *,
    status_filter: PolicyLifecycleStatus | None = None,
) -> list[PolicyResponse]:
    stmt = select(SecurityPolicy).order_by(SecurityPolicy.priority.asc(), SecurityPolicy.policy_key.asc())
    if status_filter is not None:
        stmt = stmt.where(SecurityPolicy.status == status_filter.value)
    rows = db.execute(stmt).scalars().all()
    return [PolicyResponse.model_validate(row) for row in rows]


def get_policy(db: Session, policy_id: str) -> PolicyResponse:
    return PolicyResponse.model_validate(_get_policy_or_404(db, policy_id))


def update_policy(
    db: Session,
    policy_id: str,
    payload: PolicyUpdateRequest,
    *,
    actor_id: str = "operator-admin",
) -> PolicyResponse:
    policy = _get_policy_or_404(db, policy_id)

    if payload.name is not None:
        policy.name = payload.name
    if payload.description is not None:
        policy.description = payload.description
    if payload.priority is not None:
        policy.priority = payload.priority
    if payload.policy_definition is not None:
        policy.policy_definition = payload.policy_definition.model_dump(mode="json", by_alias=True)

    policy.version += 1
    append_audit_event(
        db,
        event_type="POLICY_UPDATED",
        event_category=AuditEventCategory.POLICY_MANAGEMENT,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=policy.policy_key,
        details={"policyId": policy.id, "version": policy.version},
    )
    db.commit()
    db.refresh(policy)
    logger.info(
        "Updated security policy id=%s key=%s version=%s",
        _safe_log_token(policy.id),
        _safe_log_token(policy.policy_key),
        policy.version,
    )
    return PolicyResponse.model_validate(policy)


def activate_policy(
    db: Session,
    policy_id: str,
    *,
    actor_id: str = "operator-admin",
) -> PolicyResponse:
    policy = _get_policy_or_404(db, policy_id)
    if policy.status == PolicyLifecycleStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Policy '{policy.policy_key}' is already active.",
        )

    # Re-validate persisted definition before allowing activation.
    PolicyDefinitionSchema.model_validate(policy.policy_definition)
    policy.status = PolicyLifecycleStatus.ACTIVE.value
    append_audit_event(
        db,
        event_type="POLICY_ACTIVATED",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=policy.policy_key,
        details={"policyId": policy.id, "version": policy.version},
    )
    db.commit()
    db.refresh(policy)
    logger.info(
        "Activated security policy id=%s key=%s version=%s",
        _safe_log_token(policy.id),
        _safe_log_token(policy.policy_key),
        policy.version,
    )
    return PolicyResponse.model_validate(policy)


def deactivate_policy(
    db: Session,
    policy_id: str,
    *,
    actor_id: str = "operator-admin",
) -> PolicyResponse:
    policy = _get_policy_or_404(db, policy_id)
    if policy.status == PolicyLifecycleStatus.INACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Policy '{policy.policy_key}' is already inactive.",
        )

    policy.status = PolicyLifecycleStatus.INACTIVE.value
    append_audit_event(
        db,
        event_type="POLICY_DEACTIVATED",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=policy.policy_key,
        details={"policyId": policy.id, "version": policy.version},
    )
    db.commit()
    db.refresh(policy)
    logger.info(
        "Deactivated security policy id=%s key=%s",
        _safe_log_token(policy.id),
        _safe_log_token(policy.policy_key),
    )
    return PolicyResponse.model_validate(policy)


def assign_policy_to_agent(
    db: Session,
    policy_id: str,
    payload: PolicyAssignmentCreateRequest,
    *,
    actor_id: str = "operator-admin",
) -> PolicyAssignmentResponse:
    policy = _get_policy_or_404(db, policy_id)
    agent = _get_agent_or_404(db, payload.agent_id)
    if agent.status == AgentStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot assign policies to a permanently revoked agent.",
        )

    existing = db.execute(
        select(PolicyAssignment).where(
            PolicyAssignment.policy_id == policy.id,
            PolicyAssignment.agent_id == agent.id,
        )
    ).scalar_one_or_none()

    now = to_canonical_utc(utc_now())
    if existing is not None:
        if existing.assignment_status == PolicyAssignmentStatus.ACTIVE.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Policy '{policy.policy_key}' is already assigned to agent '{agent.id}'.",
            )
        existing.assignment_status = PolicyAssignmentStatus.ACTIVE.value
        existing.assigned_at = now
        append_audit_event(
            db,
            event_type="POLICY_ASSIGNED",
            event_category=AuditEventCategory.POLICY_MANAGEMENT,
            outcome=AuditOutcome.SUCCESS,
            actor_id=actor_id,
            actor_type="OPERATOR",
            agent_id=agent.id,
            resource=policy.policy_key,
            details={"policyId": policy.id, "assignmentId": existing.id},
            occurred_at=now,
        )
        db.commit()
        db.refresh(existing)
        return PolicyAssignmentResponse.model_validate(existing)

    assignment = PolicyAssignment(
        id=generate_entity_id("pas"),
        policy_id=policy.id,
        agent_id=agent.id,
        assignment_status=PolicyAssignmentStatus.ACTIVE.value,
        assigned_at=now,
    )
    db.add(assignment)
    append_audit_event(
        db,
        event_type="POLICY_ASSIGNED",
        event_category=AuditEventCategory.POLICY_MANAGEMENT,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=policy.policy_key,
        details={"policyId": policy.id, "assignmentId": assignment.id},
        occurred_at=now,
    )
    db.commit()
    db.refresh(assignment)
    logger.info(
        "Assigned policy id=%s to agent id=%s",
        _safe_log_token(policy.id),
        _safe_log_token(agent.id),
    )
    return PolicyAssignmentResponse.model_validate(assignment)


def list_policy_assignments(db: Session, policy_id: str) -> list[PolicyAssignmentResponse]:
    _get_policy_or_404(db, policy_id)
    rows = db.execute(
        select(PolicyAssignment)
        .where(PolicyAssignment.policy_id == policy_id)
        .order_by(PolicyAssignment.assigned_at.desc())
    ).scalars().all()
    return [PolicyAssignmentResponse.model_validate(row) for row in rows]


def authorize_agent_tool(
    db: Session,
    *,
    agent_id: str,
    tool_id: str,
    payload: ToolAuthorizeRequest,
    granted_by: str,
) -> ToolAuthorizationResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status in (AgentStatus.REVOKED.value, AgentStatus.SUSPENDED.value):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot authorize tools while agent status is '{agent.status}'.",
        )
    if not agent.identity_verified:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Agent must complete cryptographic identity verification before tool authorization.",
        )

    agent_tool = _resolve_agent_tool_or_404(db, agent.id, tool_id)
    now = to_canonical_utc(utc_now())
    scope_csv = ", ".join(payload.permission_scopes)

    grant = db.execute(
        select(ToolAuthorization).where(
            ToolAuthorization.agent_id == agent.id,
            ToolAuthorization.tool_id == agent_tool.id,
        )
    ).scalar_one_or_none()

    if grant is None:
        grant = ToolAuthorization(
            id=generate_entity_id("tau"),
            agent_id=agent.id,
            tool_id=agent_tool.id,
            authorization_status=ToolGrantStatus.AUTHORIZED.value,
            permission_scope=scope_csv,
            granted_by=granted_by,
            granted_at=now,
            expires_at=to_canonical_utc(payload.expires_at) if payload.expires_at else None,
            revoked_at=None,
        )
        db.add(grant)
    else:
        grant.authorization_status = ToolGrantStatus.AUTHORIZED.value
        grant.permission_scope = scope_csv
        grant.granted_by = granted_by
        grant.granted_at = now
        grant.expires_at = to_canonical_utc(payload.expires_at) if payload.expires_at else None
        grant.revoked_at = None

    append_audit_event(
        db,
        event_type="TOOL_AUTHORIZED",
        event_category=AuditEventCategory.TOOL_GOVERNANCE,
        outcome=AuditOutcome.SUCCESS,
        actor_id=granted_by,
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=agent_tool.tool_name,
        details={"toolId": agent_tool.id, "permissionScope": scope_csv},
        occurred_at=now,
    )
    db.commit()
    db.refresh(grant)
    logger.info(
        "Authorized tool id=%s (%s) for agent id=%s",
        _safe_log_token(agent_tool.id),
        _safe_log_token(agent_tool.tool_name),
        _safe_log_token(agent.id),
    )
    return ToolAuthorizationResponse(
        id=grant.id,
        agent_id=grant.agent_id,
        tool_id=grant.tool_id,
        tool_name=agent_tool.tool_name,
        authorization_status=ToolGrantStatus(grant.authorization_status),
        permission_scope=grant.permission_scope,
        granted_by=grant.granted_by,
        granted_at=grant.granted_at,
        expires_at=grant.expires_at,
        revoked_at=grant.revoked_at,
    )


def revoke_agent_tool(
    db: Session,
    *,
    agent_id: str,
    tool_id: str,
    reason: str,
    actor_id: str = "operator-admin",
) -> ToolAuthorizationResponse:
    agent = _get_agent_or_404(db, agent_id)
    agent_tool = _resolve_agent_tool_or_404(db, agent.id, tool_id)
    grant = db.execute(
        select(ToolAuthorization).where(
            ToolAuthorization.agent_id == agent.id,
            ToolAuthorization.tool_id == agent_tool.id,
        )
    ).scalar_one_or_none()
    if grant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No authorization grant exists for tool '{agent_tool.tool_name}'.",
        )
    if grant.authorization_status == ToolGrantStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Authorization for tool '{agent_tool.tool_name}' is already revoked.",
        )

    now = to_canonical_utc(utc_now())
    grant.authorization_status = ToolGrantStatus.REVOKED.value
    grant.revoked_at = now
    append_audit_event(
        db,
        event_type="TOOL_REVOKED",
        event_category=AuditEventCategory.TOOL_GOVERNANCE,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=agent_tool.tool_name,
        details={"toolId": agent_tool.id, "reason": reason},
        occurred_at=now,
    )
    db.commit()
    db.refresh(grant)
    logger.info(
        "Revoked tool id=%s for agent id=%s reason=%s",
        _safe_log_token(agent_tool.id),
        _safe_log_token(agent.id),
        _safe_log_token(reason[:80]),
    )
    return ToolAuthorizationResponse(
        id=grant.id,
        agent_id=grant.agent_id,
        tool_id=grant.tool_id,
        tool_name=agent_tool.tool_name,
        authorization_status=ToolGrantStatus(grant.authorization_status),
        permission_scope=grant.permission_scope,
        granted_by=grant.granted_by,
        granted_at=grant.granted_at,
        expires_at=grant.expires_at,
        revoked_at=grant.revoked_at,
    )


def list_agent_tools_governance(db: Session, agent_id: str) -> list[AgentToolGovernanceResponse]:
    agent = _get_agent_or_404(db, agent_id)
    tools = db.execute(
        select(AgentTool).where(AgentTool.agent_id == agent.id).order_by(AgentTool.tool_name.asc())
    ).scalars().all()
    grants = db.execute(
        select(ToolAuthorization).where(ToolAuthorization.agent_id == agent.id)
    ).scalars().all()
    grants_by_tool = {g.tool_id: g for g in grants}

    now = to_canonical_utc(utc_now())
    out: list[AgentToolGovernanceResponse] = []
    for t in tools:
        grant = grants_by_tool.get(t.id)
        auth_dto: ToolAuthorizationResponse | None = None
        if grant is not None:
            effective_status = grant.authorization_status
            if (
                effective_status == ToolGrantStatus.AUTHORIZED.value
                and grant.expires_at is not None
                and to_canonical_utc(grant.expires_at) < now
            ):
                effective_status = ToolGrantStatus.EXPIRED.value
            auth_dto = ToolAuthorizationResponse(
                id=grant.id,
                agent_id=grant.agent_id,
                tool_id=grant.tool_id,
                tool_name=t.tool_name,
                authorization_status=ToolGrantStatus(effective_status),
                permission_scope=grant.permission_scope,
                granted_by=grant.granted_by,
                granted_at=grant.granted_at,
                expires_at=grant.expires_at,
                revoked_at=grant.revoked_at,
            )
        out.append(
            AgentToolGovernanceResponse(
                tool_id=t.id,
                tool_name=t.tool_name,
                requested_scope=t.permission_scope,
                manifest_status=ToolAuthorizationStatus(t.authorization_status),
                created_at=t.created_at,
                authorization=auth_dto,
            )
        )
    return out


def _map_identity_denial(agent: Agent | None, gate_code: str, gate_reason: str) -> tuple[str, str]:
    if agent is None:
        return "AGENT_NOT_FOUND", "Unknown agent ID denied fail-closed by identity gate."
    if agent.status == AgentStatus.SUSPENDED.value:
        return "AGENT_SUSPENDED", "Suspended agent denied by fail-closed identity enforcement."
    if agent.status == AgentStatus.REVOKED.value:
        return "AGENT_REVOKED", "Revoked agent permanently denied by fail-closed identity enforcement."
    if gate_code == "FINGERPRINT_MISMATCH":
        return "FINGERPRINT_MISMATCH", gate_reason
    return "AGENT_NOT_VERIFIED", gate_reason


def _build_decision_row(
    *,
    decision_id: str,
    agent_id: str,
    tool_id: str,
    requested_action: str,
    requested_resource: str,
    decision: PolicyDecisionType,
    reason_code: str,
    reason: str,
    policy_version: int | None,
    evaluated_at,
    request_id: str,
) -> PolicyDecision:
    return PolicyDecision(
        id=generate_entity_id("pdr"),
        decision_id=decision_id,
        agent_id=agent_id,
        tool_id=tool_id,
        requested_action=requested_action,
        requested_resource=requested_resource,
        decision=decision.value,
        reason_code=reason_code,
        reason=reason[:500],
        policy_version=policy_version,
        evaluated_at=evaluated_at,
        request_id=request_id,
    )


def _decision_to_audit_outcome(decision: PolicyDecisionType) -> AuditOutcome:
    if decision == PolicyDecisionType.ALLOW:
        return AuditOutcome.ALLOWED
    if decision == PolicyDecisionType.REQUIRE_APPROVAL:
        return AuditOutcome.REQUIRE_APPROVAL
    return AuditOutcome.DENIED


def evaluate_agent_tool_request(
    db: Session,
    payload: PolicyEvaluateRequest,
    *,
    request_id: str,
    requested_by: str = "pep-gateway",
    approval_ttl_seconds: int = 900,
) -> PolicyEvaluationResponse:
    """
    Authoritative deterministic Policy Evaluation orchestration:
    1. Verify agent existence & Phase 2B cryptographic lifecycle/identity (read-only).
    2. Validate bound tool & explicit active non-expired ToolAuthorization grant + scope.
    3. Load active SecurityPolicy records explicitly assigned via PolicyAssignment.
    4. Run deterministic rule engine (DENY > REQUIRE_APPROVAL > ALLOW).
    5. When REQUIRE_APPROVAL triggers:
       - If approvalRequestId is supplied, validate exact binding + consume single-use APPROVED grant.
       - Otherwise create a PENDING ApprovalRequest for authorized human review.
    6. Persist PolicyDecision + tamper-evident AuditEvent atomically; fail closed on exceptions.
    """
    now = to_canonical_utc(utc_now())
    decision_id = generate_entity_id("dec")
    matched_policy_key: str | None = None
    matched_rule_id: str | None = None
    approval_request_id: str | None = None
    persisted_tool_id = payload.tool_id

    try:
        agent = db.execute(select(Agent).where(Agent.id == payload.agent_id)).scalar_one_or_none()
        identity_gate = verify_agent_identity_for_execution(agent, payload.presented_fingerprint)
        if not identity_gate.allowed:
            reason_code, reason = _map_identity_denial(agent, identity_gate.code, identity_gate.reason)
            decision_type = PolicyDecisionType.DENY
            policy_version = None
        else:
            assert agent is not None
            agent_tool = db.execute(
                select(AgentTool).where(
                    AgentTool.agent_id == agent.id,
                    or_(
                        AgentTool.id == payload.tool_id,
                        AgentTool.tool_name == payload.tool_id.lower(),
                    ),
                )
            ).scalar_one_or_none()
            if agent_tool is not None:
                persisted_tool_id = agent_tool.id

            grant = (
                db.execute(
                    select(ToolAuthorization).where(
                        ToolAuthorization.agent_id == agent.id,
                        ToolAuthorization.tool_id == agent_tool.id,
                    )
                ).scalar_one_or_none()
                if agent_tool is not None
                else None
            )

            authz = verify_tool_authorization(
                agent_tool=agent_tool,
                grant=grant,
                requested_scope=payload.requested_scope,
                now=now,
            )
            if authz.is_expired and grant is not None and grant.authorization_status == ToolGrantStatus.AUTHORIZED.value:
                grant.authorization_status = ToolGrantStatus.EXPIRED.value

            if not authz.allowed:
                decision_type = PolicyDecisionType.DENY
                reason_code = authz.reason_code
                reason = authz.reason
                policy_version = None
            else:
                assert agent_tool is not None
                policies = (
                    db.execute(
                        select(SecurityPolicy)
                        .join(PolicyAssignment, PolicyAssignment.policy_id == SecurityPolicy.id)
                        .where(
                            PolicyAssignment.agent_id == agent.id,
                            PolicyAssignment.assignment_status == PolicyAssignmentStatus.ACTIVE.value,
                            SecurityPolicy.status == PolicyLifecycleStatus.ACTIVE.value,
                        )
                        .order_by(SecurityPolicy.priority.asc(), SecurityPolicy.policy_key.asc())
                    )
                    .scalars()
                    .all()
                )
                verdict = evaluate_policies_deterministically(
                    agent=agent,
                    agent_tool=agent_tool,
                    requested_action=payload.requested_action,
                    requested_resource=payload.requested_resource,
                    requested_scope=payload.requested_scope,
                    context=payload.context,
                    policies=list(policies),
                )
                decision_type = verdict.decision
                reason_code = verdict.reason_code
                reason = verdict.reason
                policy_version = verdict.policy_version
                matched_policy_key = verdict.matched_policy_key
                matched_rule_id = verdict.matched_rule_id

                if decision_type == PolicyDecisionType.REQUIRE_APPROVAL:
                    if payload.approval_request_id is not None:
                        approval_request_id = payload.approval_request_id
                        decision_type, reason_code, reason = consume_approved_request_for_evaluation(
                            db,
                            approval_request_id=payload.approval_request_id,
                            agent_id=agent.id,
                            tool_id=agent_tool.id,
                            requested_action=payload.requested_action.value,
                            requested_resource=payload.requested_resource,
                            requested_scope=payload.requested_scope,
                            decision_id=decision_id,
                            request_id=request_id,
                            now=now,
                        )
                    else:
                        approval_row = create_approval_request_for_decision(
                            db,
                            agent_id=agent.id,
                            tool_id=agent_tool.id,
                            tool_name=agent_tool.tool_name,
                            requested_action=payload.requested_action.value,
                            requested_resource=payload.requested_resource,
                            requested_scope=payload.requested_scope,
                            request_context=payload.context,
                            policy_decision_id=decision_id,
                            matched_policy_key=matched_policy_key,
                            matched_rule_id=matched_rule_id,
                            reason=reason,
                            requested_by=requested_by,
                            request_id=request_id,
                            ttl_seconds=approval_ttl_seconds,
                            now=now,
                        )
                        approval_request_id = approval_row.id

        record = _build_decision_row(
            decision_id=decision_id,
            agent_id=payload.agent_id,
            tool_id=persisted_tool_id,
            requested_action=payload.requested_action.value,
            requested_resource=payload.requested_resource,
            decision=decision_type,
            reason_code=reason_code,
            reason=reason,
            policy_version=policy_version,
            evaluated_at=now,
            request_id=request_id,
        )
        db.add(record)
        append_audit_event(
            db,
            event_type="POLICY_EVALUATED",
            event_category=AuditEventCategory.POLICY_EVALUATION,
            outcome=_decision_to_audit_outcome(decision_type),
            actor_id=requested_by,
            actor_type="PEP_SERVICE",
            agent_id=payload.agent_id,
            resource=payload.requested_resource,
            request_id=request_id,
            details={
                "decisionId": decision_id,
                "toolId": persisted_tool_id,
                "requestedAction": payload.requested_action.value,
                "requestedScope": payload.requested_scope,
                "decision": decision_type.value,
                "reasonCode": reason_code,
                "policyVersion": policy_version,
                "approvalRequestId": approval_request_id,
            },
            occurred_at=now,
        )
        db.commit()
        db.refresh(record)
    except Exception as exc:
        db.rollback()
        logger.error(
            "Policy evaluation failed closed error_type=%s request_id=%s",
            exc.__class__.__name__,
            _safe_log_token(request_id),
        )
        record = _build_decision_row(
            decision_id=decision_id,
            agent_id=payload.agent_id,
            tool_id=persisted_tool_id,
            requested_action=payload.requested_action.value,
            requested_resource=payload.requested_resource,
            decision=PolicyDecisionType.DENY,
            reason_code="EVALUATION_INTERNAL_ERROR",
            reason="Deterministic policy evaluation failed closed due to an internal evaluation error.",
            policy_version=None,
            evaluated_at=now,
            request_id=request_id,
        )
        db.add(record)
        append_audit_event(
            db,
            event_type="POLICY_EVALUATED",
            event_category=AuditEventCategory.POLICY_EVALUATION,
            outcome=AuditOutcome.DENIED,
            actor_id=requested_by,
            actor_type="PEP_SERVICE",
            agent_id=payload.agent_id,
            resource=payload.requested_resource,
            request_id=request_id,
            details={
                "decisionId": decision_id,
                "toolId": persisted_tool_id,
                "decision": "DENY",
                "reasonCode": "EVALUATION_INTERNAL_ERROR",
                "errorType": exc.__class__.__name__,
            },
            occurred_at=now,
        )
        db.commit()
        db.refresh(record)
        matched_policy_key = None
        matched_rule_id = None
        approval_request_id = None

    logger.info(
        "Policy decision decisionId=%s agentId=%s toolId=%s decision=%s reasonCode=%s",
        _safe_log_token(record.decision_id),
        _safe_log_token(record.agent_id),
        _safe_log_token(record.tool_id),
        record.decision,
        record.reason_code,
    )
    return PolicyEvaluationResponse(
        id=record.id,
        decision_id=record.decision_id,
        agent_id=record.agent_id,
        tool_id=record.tool_id,
        requested_action=payload.requested_action,
        requested_resource=record.requested_resource,
        decision=PolicyDecisionType(record.decision),
        reason_code=record.reason_code,
        reason=record.reason,
        policy_version=record.policy_version,
        evaluated_at=record.evaluated_at,
        request_id=record.request_id,
        matched_policy_key=matched_policy_key,
        matched_rule_id=matched_rule_id,
        approval_request_id=approval_request_id,
    )


def list_policy_decisions(
    db: Session,
    *,
    agent_id: str | None = None,
    decision_filter: PolicyDecisionType | None = None,
    limit: int = 100,
) -> list[PolicyDecisionResponse]:
    stmt = select(PolicyDecision).order_by(PolicyDecision.evaluated_at.desc(), PolicyDecision.id.desc())
    if agent_id is not None and agent_id.strip():
        stmt = stmt.where(PolicyDecision.agent_id == agent_id.strip())
    if decision_filter is not None:
        stmt = stmt.where(PolicyDecision.decision == decision_filter.value)
    stmt = stmt.limit(max(1, min(limit, 500)))
    rows = db.execute(stmt).scalars().all()
    return [PolicyDecisionResponse.model_validate(row) for row in rows]


def get_policy_decision(db: Session, decision_id: str) -> PolicyDecisionResponse:
    row = db.execute(
        select(PolicyDecision).where(PolicyDecision.decision_id == decision_id)
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Policy decision '{decision_id}' not found.",
        )
    return PolicyDecisionResponse.model_validate(row)
