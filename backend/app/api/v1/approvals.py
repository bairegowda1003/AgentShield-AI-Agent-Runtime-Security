from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.approval import (
    ApprovalCreateRequest,
    ApprovalDecisionActionRequest,
    ApprovalRequestResponse,
)
from app.schemas.common import ApprovalRequestStatus
from app.security.operator_auth import (
    OperatorPrincipal,
    require_operator_admin,
    require_operator_reader,
)
from app.services import approval_service

router = APIRouter(prefix="/approvals", tags=["approvals"])


@router.post(
    "",
    response_model=ApprovalRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a pending human approval request bound to an agent tool request",
)
def create_approval_endpoint(
    payload: ApprovalCreateRequest,
    request: Request,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> ApprovalRequestResponse:
    request_id = getattr(request.state, "request_id", "req-untracked")
    return approval_service.create_manual_approval_request(
        db,
        request.app.state.settings,
        payload,
        requested_by=operator.operator_id,
        request_id=request_id,
    )


@router.get(
    "",
    response_model=list[ApprovalRequestResponse],
    summary="List approval requests with optional status and agent filters (RBAC reader+)",
)
def list_approvals_endpoint(
    approval_status: ApprovalRequestStatus | None = Query(default=None, alias="status"),
    agent_id: str | None = Query(default=None, alias="agentId"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[ApprovalRequestResponse]:
    return approval_service.list_approvals(
        db,
        status_filter=approval_status,
        agent_id=agent_id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/pending",
    response_model=list[ApprovalRequestResponse],
    summary="List pending approval requests awaiting human decision (RBAC reader+)",
)
def list_pending_approvals_endpoint(
    agent_id: str | None = Query(default=None, alias="agentId"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[ApprovalRequestResponse]:
    return approval_service.list_approvals(
        db,
        status_filter=ApprovalRequestStatus.PENDING,
        agent_id=agent_id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/history",
    response_model=list[ApprovalRequestResponse],
    summary="List decided, expired, and cancelled approval history (RBAC reader+)",
)
def list_approval_history_endpoint(
    agent_id: str | None = Query(default=None, alias="agentId"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[ApprovalRequestResponse]:
    return approval_service.list_approval_history(
        db,
        agent_id=agent_id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{approval_id}",
    response_model=ApprovalRequestResponse,
    summary="Retrieve details of a specific approval request (RBAC reader+)",
)
def get_approval_endpoint(
    approval_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> ApprovalRequestResponse:
    return approval_service.get_approval(db, approval_id)


@router.post(
    "/{approval_id}/approve",
    response_model=ApprovalRequestResponse,
    summary="Approve a pending approval request (SUPER_ADMIN / SECURITY_ADMIN only)",
)
def approve_request_endpoint(
    approval_id: str,
    payload: ApprovalDecisionActionRequest,
    request: Request,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> ApprovalRequestResponse:
    request_id = getattr(request.state, "request_id", "req-untracked")
    return approval_service.decide_approval(
        db,
        approval_id=approval_id,
        approve=True,
        operator=operator,
        reason=payload.reason,
        request_id=request_id,
    )


@router.post(
    "/{approval_id}/deny",
    response_model=ApprovalRequestResponse,
    summary="Deny a pending approval request (SUPER_ADMIN / SECURITY_ADMIN only)",
)
def deny_request_endpoint(
    approval_id: str,
    payload: ApprovalDecisionActionRequest,
    request: Request,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> ApprovalRequestResponse:
    request_id = getattr(request.state, "request_id", "req-untracked")
    return approval_service.decide_approval(
        db,
        approval_id=approval_id,
        approve=False,
        operator=operator,
        reason=payload.reason,
        request_id=request_id,
    )


@router.post(
    "/{approval_id}/cancel",
    response_model=ApprovalRequestResponse,
    summary="Cancel a pending approval request (SUPER_ADMIN / SECURITY_ADMIN only)",
)
def cancel_request_endpoint(
    approval_id: str,
    payload: ApprovalDecisionActionRequest,
    request: Request,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> ApprovalRequestResponse:
    request_id = getattr(request.state, "request_id", "req-untracked")
    return approval_service.cancel_approval(
        db,
        approval_id=approval_id,
        operator=operator,
        reason=payload.reason,
        request_id=request_id,
    )
