from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.services.health_service import _sanitized_db_target


def test_health_endpoint_returns_camel_case_payload(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert "X-Request-ID" in response.headers

    data = response.json()
    assert data["status"] == "ok"
    assert data["apiVersion"] == "v1"
    assert data["phase"] == "phase_2a_foundation"
    assert "uptimeSeconds" in data
    assert data["meta"]["mode"] == "LIVE_BACKEND"
    assert "lastUpdated" in data["meta"]


def test_database_health_endpoint_reports_sqlite_tables_without_abs_path(
    client: TestClient,
) -> None:
    response = client.get("/api/v1/health/database")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "connected"
    assert data["connected"] is True
    assert data["dialect"] == "sqlite"
    assert data["databaseTarget"] == "test_agentshield.db"
    assert not Path(data["databaseTarget"]).is_absolute()
    assert "/" not in data["databaseTarget"] and "\\" not in data["databaseTarget"]
    assert "system_metadata" in data["tablesReady"]
    assert isinstance(data["latencyMs"], float)
    assert data["meta"]["mode"] == "LIVE_BACKEND"


def test_sanitized_db_target_masks_paths_and_remote_credentials(tmp_path: Path) -> None:
    relative_sqlite = Settings(database_url="sqlite:///./data/agentshield.db")
    assert _sanitized_db_target(relative_sqlite) == "data/agentshield.db"

    external_sqlite = Settings(database_url=f"sqlite:///{(tmp_path / 'ext.db').as_posix()}")
    assert _sanitized_db_target(external_sqlite) == "ext.db"

    memory_sqlite = Settings(database_url="sqlite:///:memory:")
    assert _sanitized_db_target(memory_sqlite) == ":memory:"

    remote_pg = Settings(
        database_url="postgresql+psycopg://svc_user:demo_pw_val@pg-prod.internal:5432/agentshield_prod?sslmode=require"
    )
    sanitized_pg = _sanitized_db_target(remote_pg)
    assert sanitized_pg == "postgresql+psycopg://pg-prod.internal:5432/agentshield_prod"
    assert "svc_user" not in sanitized_pg
    assert "demo_pw_val" not in sanitized_pg


def test_cors_allows_vite_dev_origin(client: TestClient) -> None:
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
