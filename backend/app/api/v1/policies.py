from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.common import PolicyDecisionType, PolicyLifecycleStatus
from app.schemas.policy import (
    AgentToolGovernanceResponse,
    PolicyAssignmentCreateRequest,
    PolicyAssignmentResponse,
    PolicyCreateRequest,
    PolicyDecisionResponse,
    PolicyEvaluateRequest,
    PolicyEvaluationResponse,
    PolicyResponse,
    PolicyUpdateRequest,
    ToolAuthorizationResponse,
    ToolAuthorizeRequest,
    ToolRevokeRequest,
)
from app.security.operator_auth import (
    OperatorPrincipal,
    PepPrincipal,
    require_operator_admin,
    require_operator_executor,
    require_operator_reader,
    require_pep_service_auth,
)
from app.security.rate_limiter import enforce_pep_evaluate_rate_limit
from app.services import policy_service

router = APIRouter(tags=["policies"])


# ---------------------------------------------------------------------------
# Policy Management (RBAC-protected via require_operator_admin / reader)
# ---------------------------------------------------------------------------


@router.post(
    "/policies",
    response_model=PolicyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new versioned deterministic security policy (admin-gated)",
)
def create_policy_endpoint(
    payload: PolicyCreateRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    return policy_service.create_policy(db, payload, actor_id=operator.operator_id)


@router.get(
    "/policies",
    response_model=list[PolicyResponse],
    summary="List security policies (RBAC reader+)",
)
def list_policies_endpoint(
    policy_status: PolicyLifecycleStatus | None = Query(default=None, alias="status"),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[PolicyResponse]:
    return policy_service.list_policies(db, status_filter=policy_status)


@router.get(
    "/policies/{policy_id}",
    response_model=PolicyResponse,
    summary="Get security policy details (RBAC reader+)",
)
def get_policy_endpoint(
    policy_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    return policy_service.get_policy(db, policy_id)


@router.patch(
    "/policies/{policy_id}",
    response_model=PolicyResponse,
    summary="Update policy rules/metadata and increment version (admin-gated)",
)
def update_policy_endpoint(
    policy_id: str,
    payload: PolicyUpdateRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    return policy_service.update_policy(db, policy_id, payload, actor_id=operator.operator_id)


@router.post(
    "/policies/{policy_id}/activate",
    response_model=PolicyResponse,
    summary="Activate a deterministic security policy (admin-gated)",
)
def activate_policy_endpoint(
    policy_id: str,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    return policy_service.activate_policy(db, policy_id, actor_id=operator.operator_id)


@router.post(
    "/policies/{policy_id}/deactivate",
    response_model=PolicyResponse,
    summary="Deactivate a deterministic security policy (admin-gated)",
)
def deactivate_policy_endpoint(
    policy_id: str,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PolicyResponse:
    return policy_service.deactivate_policy(db, policy_id, actor_id=operator.operator_id)


# ---------------------------------------------------------------------------
# Policy Assignments (admin-gated)
# ---------------------------------------------------------------------------


@router.post(
    "/policies/{policy_id}/assignments",
    response_model=PolicyAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Assign a policy explicitly to an agent (admin-gated)",
)
def assign_policy_endpoint(
    policy_id: str,
    payload: PolicyAssignmentCreateRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PolicyAssignmentResponse:
    return policy_service.assign_policy_to_agent(db, policy_id, payload, actor_id=operator.operator_id)


@router.get(
    "/policies/{policy_id}/assignments",
    response_model=list[PolicyAssignmentResponse],
    summary="List explicit agent assignments for a policy (RBAC reader+)",
)
def list_policy_assignments_endpoint(
    policy_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[PolicyAssignmentResponse]:
    return policy_service.list_policy_assignments(db, policy_id)


# ---------------------------------------------------------------------------
# Agent-to-Tool Authorization (admin-gated)
# ---------------------------------------------------------------------------


@router.post(
    "/agents/{agent_id}/tools/{tool_id}/authorize",
    response_model=ToolAuthorizationResponse,
    summary="Grant explicit scoped authorization for an agent tool (admin-gated)",
)
def authorize_tool_endpoint(
    agent_id: str,
    tool_id: str,
    payload: ToolAuthorizeRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> ToolAuthorizationResponse:
    return policy_service.authorize_agent_tool(
        db,
        agent_id=agent_id,
        tool_id=tool_id,
        payload=payload,
        granted_by=operator.operator_id,
    )


@router.get(
    "/agents/{agent_id}/tools",
    response_model=list[AgentToolGovernanceResponse],
    summary="List bound tools and explicit authorizations for an agent (RBAC reader+)",
)
def list_agent_tools_endpoint(
    agent_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[AgentToolGovernanceResponse]:
    return policy_service.list_agent_tools_governance(db, agent_id)


@router.post(
    "/agents/{agent_id}/tools/{tool_id}/revoke",
    response_model=ToolAuthorizationResponse,
    summary="Revoke explicit authorization grant for an agent tool (admin-gated)",
)
def revoke_tool_endpoint(
    agent_id: str,
    tool_id: str,
    payload: ToolRevokeRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> ToolAuthorizationResponse:
    return policy_service.revoke_agent_tool(
        db,
        agent_id=agent_id,
        tool_id=tool_id,
        reason=payload.reason,
        actor_id=operator.operator_id,
    )


# ---------------------------------------------------------------------------
# Deterministic Policy Decision Point (PDP) & Decision History
# ---------------------------------------------------------------------------


@router.post(
    "/policy/evaluate",
    response_model=PolicyEvaluationResponse,
    summary="Evaluate agent tool access deterministically (trusted PEP credential required)",
)
def evaluate_policy_endpoint(
    payload: PolicyEvaluateRequest,
    request: Request,
    pep: PepPrincipal = Depends(require_pep_service_auth),
    db: Session = Depends(get_db),
) -> PolicyEvaluationResponse:
    supplied_env = payload.context.get("request.environment")
    if supplied_env is not None and supplied_env.lower() != pep.environment.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PEP credential cannot assert a mismatched request.environment context.",
        )
    bound_context = dict(payload.context)
    bound_context["request.environment"] = pep.environment
    trusted_payload = payload.model_copy(update={"context": bound_context})
    request_id = getattr(request.state, "request_id", "req-untracked")
    return policy_service.evaluate_agent_tool_request(
        db,
        trusted_payload,
        request_id=request_id,
        requested_by=pep.service_id,
        approval_ttl_seconds=request.app.state.settings.approval_ttl_seconds,
    )


@router.post(
    "/policy/operator-evaluate",
    response_model=PolicyEvaluationResponse,
    summary="Evaluate deterministic policy decision via authenticated operator console (JWT RBAC)",
)
def operator_evaluate_policy_endpoint(
    payload: PolicyEvaluateRequest,
    request: Request,
    operator: OperatorPrincipal = Depends(require_operator_executor),
    db: Session = Depends(get_db),
) -> PolicyEvaluationResponse:
    settings = request.app.state.settings
    supplied_env = payload.context.get("request.environment")
    if supplied_env is not None and supplied_env.lower() != settings.app_env.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operator session cannot assert a mismatched request.environment context.",
        )
    enforce_pep_evaluate_rate_limit(f"op-eval:{operator.operator_id}")
    bound_context = dict(payload.context)
    bound_context["request.environment"] = settings.app_env
    trusted_payload = payload.model_copy(update={"context": bound_context})
    request_id = getattr(request.state, "request_id", "req-untracked")
    return policy_service.evaluate_agent_tool_request(
        db,
        trusted_payload,
        request_id=request_id,
        requested_by=f"ui-operator:{operator.username}",
        approval_ttl_seconds=settings.approval_ttl_seconds,
    )


@router.get(
    "/policy/decisions",
    response_model=list[PolicyDecisionResponse],
    summary="List recorded deterministic policy evaluation audit decisions (RBAC reader+)",
)
def list_policy_decisions_endpoint(
    agent_id: str | None = Query(default=None, alias="agentId"),
    decision: PolicyDecisionType | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[PolicyDecisionResponse]:
    return policy_service.list_policy_decisions(
        db,
        agent_id=agent_id,
        decision_filter=decision,
        limit=limit,
    )


@router.get(
    "/policy/decisions/{decision_id}",
    response_model=PolicyDecisionResponse,
    summary="Retrieve a specific policy evaluation audit decision (RBAC reader+)",
)
def get_policy_decision_endpoint(
    decision_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> PolicyDecisionResponse:
    return policy_service.get_policy_decision(db, decision_id)
