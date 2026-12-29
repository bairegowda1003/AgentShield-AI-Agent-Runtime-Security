from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import (
    PepCredentialCreateRequest,
    PepCredentialIssuedResponse,
    PepCredentialResponse,
    PepCredentialRotateRequest,
)
from app.security.operator_auth import OperatorPrincipal, require_operator_admin
from app.services import auth_service

router = APIRouter(prefix="/pep-credentials", tags=["pep-credentials"])


@router.post(
    "",
    response_model=PepCredentialIssuedResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Issue a trusted PEP service credential (SUPER_ADMIN / SECURITY_ADMIN only)",
)
def create_pep_credential_endpoint(
    payload: PepCredentialCreateRequest,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PepCredentialIssuedResponse:
    return auth_service.create_pep_credential(db, payload, issued_by=operator.operator_id)


@router.get(
    "",
    response_model=list[PepCredentialResponse],
    summary="List PEP service credentials without exposing secrets (SUPER_ADMIN / SECURITY_ADMIN only)",
)
def list_pep_credentials_endpoint(
    _operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> list[PepCredentialResponse]:
    return auth_service.list_pep_credentials(db)


@router.post(
    "/{service_id}/rotate",
    response_model=PepCredentialIssuedResponse,
    summary="Rotate a PEP service credential and invalidate the prior secret hash immediately",
)
def rotate_pep_credential_endpoint(
    service_id: str,
    payload: PepCredentialRotateRequest | None = None,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PepCredentialIssuedResponse:
    effective = payload or PepCredentialRotateRequest()
    return auth_service.rotate_pep_credential(db, service_id, effective, actor_id=operator.operator_id)


@router.post(
    "/{service_id}/revoke",
    response_model=PepCredentialResponse,
    summary="Revoke a PEP service credential immediately",
)
def revoke_pep_credential_endpoint(
    service_id: str,
    operator: OperatorPrincipal = Depends(require_operator_admin),
    db: Session = Depends(get_db),
) -> PepCredentialResponse:
    return auth_service.revoke_pep_credential(db, service_id, actor_id=operator.operator_id)
