from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.health import DatabaseHealthResponse, HealthResponse
from app.services.health_service import get_database_health, get_service_health

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Control plane liveness check")
def read_health(request: Request) -> HealthResponse:
    settings = request.app.state.settings
    started_at = request.app.state.started_at
    return get_service_health(settings=settings, started_at=started_at)


@router.get(
    "/health/database",
    response_model=DatabaseHealthResponse,
    summary="SQLAlchemy database connectivity and schema check",
)
def read_database_health(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> DatabaseHealthResponse:
    settings = request.app.state.settings
    status_code, payload = get_database_health(db=db, settings=settings)
    response.status_code = status_code
    return payload
