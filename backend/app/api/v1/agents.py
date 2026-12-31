from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.agent import (
    AgentDetailResponse,
    AgentLifecycleReasonRequest,
    AgentRecoveryRotateKeyRequest,
    AgentRegisterRequest,
    AgentResponse,
    AgentRotateKeyRequest,
    AgentUpdateRequest,
    AgentVerifyRequest,
    ChallengeCreateRequest,
    ChallengeResponse,
)
from app.schemas.common import AgentIdentityStatus, AgentStatus, RiskTier
from app.security.operator_auth import (
    OperatorPrincipal,
    require_operator_admin,
    require_operator_reader,
)
from app.security.rate_limiter import (
    enforce_challenge_rate_limit,
    enforce_registration_rate_limit,
    enforce_verification_rate_limit,
)
from app.services import agent_service

router = APIRouter(prefix="/agents", tags=["agents"])


@router.post(
    "",
    response_model=AgentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_registration_rate_limit)],
    summary="Register an autonomous AI agent with an Ed25519 public key",
)
def register_agent_endpoint(
    payload: AgentRegisterRequest,
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.register_agent(db, payload)


@router.get(
    "",
    response_model=list[AgentResponse],
    summary="List registered AI agents (RBAC reader+)",
)
def list_agents_endpoint(
    search: str | None = Query(default=None),
    agent_status: AgentStatus | None = Query(default=None, alias="status"),
    identity_status: AgentIdentityStatus | None = Query(default=None, alias="identityStatus"),
    risk_tier: RiskTier | None = Query(default=None, alias="riskTier"),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[AgentResponse]:
    return agent_service.list_agents(
        db,
        search=search,
        status_filter=agent_status,
        identity_status_filter=identity_status,
        risk_tier_filter=risk_tier,
    )


@router.get(
    "/{agent_id}",
    response_model=AgentDetailResponse,
    summary="Retrieve agent identity details, requested tools, and lifecycle history (RBAC reader+)",
)
def get_agent_detail_endpoint(
    agent_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> AgentDetailResponse:
    return agent_service.get_agent_detail(db, agent_id)


@router.patch(
    "/{agent_id}",
    response_model=AgentResponse,
    summary="Update non-identity agent metadata and requested manifest (admin RBAC)",
)
def update_agent_endpoint(
    agent_id: str,
    payload: AgentUpdateRequest,
    _operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.update_agent_metadata(db, agent_id, payload)


@router.post(
    "/{agent_id}/challenge",
    response_model=ChallengeResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_challenge_rate_limit)],
    summary="Issue a short-lived single-use cryptographic proof challenge",
)
def create_challenge_endpoint(
    agent_id: str,
    request: Request,
    payload: ChallengeCreateRequest | None = None,
    db: Session = Depends(get_db),
) -> ChallengeResponse:
    effective = payload or ChallengeCreateRequest()
    return agent_service.create_agent_challenge(
        db,
        request.app.state.settings,
        agent_id,
        purpose=effective.purpose,
    )


@router.post(
    "/{agent_id}/verify",
    response_model=AgentResponse,
    dependencies=[Depends(enforce_verification_rate_limit)],
    summary="Verify Ed25519 challenge signature and activate agent identity",
)
def verify_agent_endpoint(
    agent_id: str,
    payload: AgentVerifyRequest,
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.verify_agent_challenge(db, agent_id, payload)


@router.post(
    "/{agent_id}/rotate-key",
    response_model=AgentResponse,
    dependencies=[Depends(enforce_verification_rate_limit)],
    summary="Self-service Ed25519 key rotation requiring old-key and new-key proofs",
)
def rotate_key_endpoint(
    agent_id: str,
    payload: AgentRotateKeyRequest,
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.rotate_agent_key(db, agent_id, payload)


@router.post(
    "/{agent_id}/recovery-rotate-key",
    response_model=AgentResponse,
    summary="Admin-authorized lost-key recovery rotation (SUPER_ADMIN / SECURITY_ADMIN)",
)
def recovery_rotate_key_endpoint(
    agent_id: str,
    payload: AgentRecoveryRotateKeyRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.recovery_rotate_agent_key(
        db,
        agent_id,
        new_public_key_pem=payload.new_public_key_pem,
        reason=payload.reason,
        actor=operator.operator_id,
    )


@router.post(
    "/{agent_id}/suspend",
    response_model=AgentResponse,
    summary="Admin-authorized agent suspension (SUPER_ADMIN / SECURITY_ADMIN)",
)
def suspend_agent_endpoint(
    agent_id: str,
    payload: AgentLifecycleReasonRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.suspend_agent(
        db,
        agent_id,
        reason=payload.reason,
        actor=operator.operator_id,
    )


@router.post(
    "/{agent_id}/activate",
    response_model=AgentResponse,
    summary="Admin-authorized reactivation of verified suspended agent (SUPER_ADMIN / SECURITY_ADMIN)",
)
def activate_agent_endpoint(
    agent_id: str,
    payload: AgentLifecycleReasonRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.activate_agent(
        db,
        agent_id,
        reason=payload.reason,
        actor=operator.operator_id,
    )


@router.post(
    "/{agent_id}/revoke",
    response_model=AgentResponse,
    summary="Admin-authorized terminal revocation (SUPER_ADMIN / SECURITY_ADMIN)",
)
def revoke_agent_endpoint(
    agent_id: str,
    payload: AgentLifecycleReasonRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> AgentResponse:
    return agent_service.revoke_agent(
        db,
        agent_id,
        reason=payload.reason,
        actor=operator.operator_id,
    )
