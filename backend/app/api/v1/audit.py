from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.audit import AuditChainVerificationResponse, AuditEventResponse
from app.schemas.common import AuditEventCategory, AuditOutcome
from app.security.operator_auth import OperatorPrincipal, require_operator_reader
from app.services import audit_service

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get(
    "/events",
    response_model=list[AuditEventResponse],
    summary="Query tamper-evident SHA-256 hash-chained audit events (RBAC reader+)",
)
def list_audit_events_endpoint(
    event_category: AuditEventCategory | None = Query(default=None, alias="eventCategory"),
    event_type: str | None = Query(default=None, alias="eventType"),
    actor_id: str | None = Query(default=None, alias="actorId"),
    agent_id: str | None = Query(default=None, alias="agentId"),
    outcome: AuditOutcome | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[AuditEventResponse]:
    return audit_service.list_audit_events(
        db,
        event_category=event_category,
        event_type=event_type,
        actor_id=actor_id,
        agent_id=agent_id,
        outcome=outcome,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/verify",
    response_model=AuditChainVerificationResponse,
    summary="Verify SHA-256 audit hash-chain integrity from genesis record (RBAC reader+)",
)
def verify_audit_chain_endpoint(
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> AuditChainVerificationResponse:
    return audit_service.verify_audit_chain(db)


@router.get(
    "/events/{event_id}",
    response_model=AuditEventResponse,
    summary="Retrieve a specific audit event by eventId (RBAC reader+)",
)
def get_audit_event_endpoint(
    event_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> AuditEventResponse:
    return audit_service.get_audit_event(db, event_id)
