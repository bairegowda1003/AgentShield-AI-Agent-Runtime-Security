from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

from sqlalchemy import inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR, Settings
from app.schemas.common import DataSourceMetaSchema, DataSourceMode
from app.schemas.health import DatabaseHealthResponse, HealthResponse


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _sanitized_db_target(settings: Settings) -> str:
    """Return a safe relative identifier/filename or credential-free remote target."""
    url = settings.resolved_database_url
    if url.startswith("sqlite:///"):
        raw_path = url.removeprefix("sqlite:///")
        if raw_path == ":memory:" or raw_path.startswith("file::memory:"):
            return ":memory:"
        candidate = Path(raw_path).resolve()
        try:
            return candidate.relative_to(BACKEND_DIR).as_posix()
        except ValueError:
            return candidate.name

    try:
        parsed = make_url(url)
        host_part = f"{parsed.host}:{parsed.port}" if parsed.port else (parsed.host or "localhost")
        db_part = f"/{parsed.database}" if parsed.database else ""
        return f"{parsed.drivername}://{host_part}{db_part}"
    except Exception:
        return "configured-database"


def get_service_health(settings: Settings, started_at: float) -> HealthResponse:
    now = _utc_now()
    uptime = round(max(0.0, perf_counter() - started_at), 3)
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        environment=settings.app_env,
        api_version="v1",
        phase="phase_2a_foundation",
        uptime_seconds=uptime,
        timestamp=now,
        meta=DataSourceMetaSchema(
            mode=DataSourceMode.LIVE_BACKEND,
            label="FastAPI Control Plane",
            disclaimer="Phase 2A foundation health telemetry; security enforcement modules follow in Phase 2B.",
            last_updated=now,
        ),
    )


def get_database_health(db: Session, settings: Settings) -> tuple[int, DatabaseHealthResponse]:
    now = _utc_now()
    bind = db.get_bind()
    dialect = bind.dialect.name
    safe_target = _sanitized_db_target(settings)
    start = perf_counter()

    try:
        db.execute(text("SELECT 1"))
        inspector = inspect(bind)
        tables = sorted(inspector.get_table_names())
        alembic_revision: str | None = None
        if "alembic_version" in tables:
            row = db.execute(text("SELECT version_num FROM alembic_version LIMIT 1")).first()
            alembic_revision = str(row[0]) if row else None

        latency_ms = round((perf_counter() - start) * 1000.0, 2)
        return 200, DatabaseHealthResponse(
            status="connected",
            connected=True,
            dialect=dialect,
            database_target=safe_target,
            alembic_revision=alembic_revision,
            tables_ready=tables,
            latency_ms=latency_ms,
            detail="Database connection verified via SELECT 1.",
            timestamp=now,
            meta=DataSourceMetaSchema(
                mode=DataSourceMode.LIVE_BACKEND,
                label="FastAPI Database Probe",
                disclaimer="Verified live SQLAlchemy connection.",
                last_updated=now,
            ),
        )
    except SQLAlchemyError as exc:
        latency_ms = round((perf_counter() - start) * 1000.0, 2)
        return 503, DatabaseHealthResponse(
            status="error",
            connected=False,
            dialect=dialect,
            database_target=safe_target,
            alembic_revision=None,
            tables_ready=[],
            latency_ms=latency_ms,
            detail=f"Database health probe failed: {exc.__class__.__name__}.",
            timestamp=now,
            meta=DataSourceMetaSchema(
                mode=DataSourceMode.LIVE_BACKEND,
                label="FastAPI Database Probe",
                disclaimer="Database unreachable.",
                last_updated=now,
            ),
        )
