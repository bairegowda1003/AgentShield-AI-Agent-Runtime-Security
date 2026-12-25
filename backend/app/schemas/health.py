from datetime import datetime
from typing import Literal

from app.schemas.common import CamelCaseModel, DataSourceMetaSchema


class HealthResponse(CamelCaseModel):
    """Liveness response for GET /api/v1/health."""

    status: Literal["ok"]
    service: str
    environment: str
    api_version: str
    phase: str
    uptime_seconds: float
    timestamp: datetime
    meta: DataSourceMetaSchema


class DatabaseHealthResponse(CamelCaseModel):
    """Database connectivity & Alembic schema readiness response."""

    status: Literal["connected", "error"]
    connected: bool
    dialect: str
    database_target: str
    alembic_revision: str | None = None
    tables_ready: list[str]
    latency_ms: float | None = None
    detail: str
    timestamp: datetime
    meta: DataSourceMetaSchema
