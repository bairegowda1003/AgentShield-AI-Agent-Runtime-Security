from fastapi import APIRouter, Depends, Header, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import (
    BootstrapAdminRequest,
    OperatorChangePasswordRequest,
    OperatorCreateRequest,
    OperatorLoginRequest,
    OperatorLogoutRequest,
    OperatorResponse,
    OperatorTokenResponse,
    OperatorUpdateRequest,
)
from app.security.operator_auth import (
    OperatorPrincipal,
    require_operator_authenticated,
    require_super_admin,
)
from app.security.rate_limiter import enforce_login_rate_limit
from app.services import auth_service

auth_router = APIRouter(prefix="/auth", tags=["authentication"])
operators_router = APIRouter(prefix="/operators", tags=["operators"])


@auth_router.post(
    "/bootstrap",
    response_model=OperatorResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Bootstrap initial SUPER_ADMIN when no admin exists (requires OPERATOR_BOOTSTRAP_TOKEN)",
)
def bootstrap_admin_endpoint(
    payload: BootstrapAdminRequest,
    request: Request,
    x_bootstrap_token: str | None = Header(default=None, alias="X-Bootstrap-Token"),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    return auth_service.bootstrap_super_admin(
        db,
        request.app.state.settings,
        bootstrap_token=x_bootstrap_token,
        payload=payload,
    )


@auth_router.post(
    "/login",
    response_model=OperatorTokenResponse,
    summary="Authenticate operator credentials and issue a signed HS256 JWT access token",
)
def login_endpoint(
    payload: OperatorLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> OperatorTokenResponse:
    enforce_login_rate_limit(request, payload.username)
    return auth_service.login_operator(db, request.app.state.settings, payload)


@auth_router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Invalidate the current JWT (and optionally all sessions for this operator)",
)
def logout_endpoint(
    payload: OperatorLogoutRequest | None = None,
    operator: OperatorPrincipal = Depends(require_operator_authenticated),
    db: Session = Depends(get_db),
) -> None:
    effective = payload or OperatorLogoutRequest()
    auth_service.logout_operator(
        db,
        operator_id=operator.operator_id,
        jti=operator.jti,
        expires_at=operator.expires_at,
        all_sessions=effective.all_sessions,
    )


@auth_router.get(
    "/me",
    response_model=OperatorResponse,
    summary="Retrieve the authenticated operator identity and role",
)
def me_endpoint(
    operator: OperatorPrincipal = Depends(require_operator_authenticated),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    return auth_service.get_operator(db, operator.operator_id)


@auth_router.post(
    "/change-password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Rotate the authenticated operator's password and invalidate active sessions",
)
def change_password_endpoint(
    payload: OperatorChangePasswordRequest,
    operator: OperatorPrincipal = Depends(require_operator_authenticated),
    db: Session = Depends(get_db),
) -> None:
    auth_service.change_operator_password(
        db,
        operator_id=operator.operator_id,
        current_jti=operator.jti,
        current_expires_at=operator.expires_at,
        payload=payload,
    )


@operators_router.post(
    "",
    response_model=OperatorResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an operator account with least-privilege RBAC role (SUPER_ADMIN only)",
)
def create_operator_endpoint(
    payload: OperatorCreateRequest,
    operator: OperatorPrincipal = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    return auth_service.create_operator(db, payload, actor_id=operator.operator_id)


@operators_router.get(
    "",
    response_model=list[OperatorResponse],
    summary="List operator accounts (SUPER_ADMIN only)",
)
def list_operators_endpoint(
    _operator: OperatorPrincipal = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> list[OperatorResponse]:
    return auth_service.list_operators(db)


@operators_router.patch(
    "/{operator_id}",
    response_model=OperatorResponse,
    summary="Update operator role or active status (SUPER_ADMIN only)",
)
def update_operator_endpoint(
    operator_id: str,
    payload: OperatorUpdateRequest,
    operator: OperatorPrincipal = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    return auth_service.update_operator(db, operator_id, payload, actor_id=operator.operator_id)
