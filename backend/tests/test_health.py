from fastapi.testclient import TestClient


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


def test_database_health_endpoint_reports_sqlite_tables(client: TestClient) -> None:
    response = client.get("/api/v1/health/database")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "connected"
    assert data["connected"] is True
    assert data["dialect"] == "sqlite"
    assert "system_metadata" in data["tablesReady"]
    assert isinstance(data["latencyMs"], float)
    assert data["meta"]["mode"] == "LIVE_BACKEND"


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
