from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.gateway import (
    RegisteredToolResponse,
    ToolRegistryCreateRequest,
    ToolStatusUpdateRequest,
)
from app.security.operator_auth import (
    OperatorPrincipal,
    require_operator_admin,
    require_operator_reader,
)
from app.services import gateway_service

router = APIRouter(prefix="/tools", tags=["tool-registry"])


@router.post(
    "",
    response_model=RegisteredToolResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register an allowlisted controlled runtime tool (admin-gated)",
)
def create_registered_tool_endpoint(
    payload: ToolRegistryCreateRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> RegisteredToolResponse:
    return gateway_service.register_tool(
        db,
        payload=payload,
        actor_id=operator.operator_id,
    )


@router.get(
    "",
    response_model=list[RegisteredToolResponse],
    summary="List registered controlled runtime tools (RBAC reader+)",
)
def list_registered_tools_endpoint(
    active_only: bool = Query(default=False, alias="activeOnly"),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[RegisteredToolResponse]:
    return gateway_service.list_registered_tools(db, active_only=active_only)


@router.get(
    "/{tool_id}",
    response_model=RegisteredToolResponse,
    summary="Inspect a registered controlled runtime tool (RBAC reader+)",
)
def get_registered_tool_endpoint(
    tool_id: str,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> RegisteredToolResponse:
    return gateway_service.get_registered_tool(db, tool_id)


@router.patch(
    "/{tool_id}/status",
    response_model=RegisteredToolResponse,
    summary="Enable or disable a registered controlled tool (admin-gated)",
)
def update_registered_tool_status_endpoint(
    tool_id: str,
    payload: ToolStatusUpdateRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> RegisteredToolResponse:
    return gateway_service.update_registered_tool_status(
        db,
        tool_id=tool_id,
        is_active=payload.is_active,
        reason=payload.reason,
        actor_id=operator.operator_id,
    )
