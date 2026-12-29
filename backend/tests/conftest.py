from collections.abc import Generator
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.db.base import Base
from app.db.session import build_engine, get_db
from app.main import create_app
from app.models.system_metadata import SystemMetadata
from app.security.rate_limiter import (
    challenge_rate_limiter,
    login_ip_rate_limiter,
    login_rate_limiter,
    pep_evaluate_rate_limiter,
    registration_rate_limiter,
    verify_rate_limiter,
)


@pytest.fixture(autouse=True)
def reset_rate_limiters() -> Generator[None, None, None]:
    challenge_rate_limiter.reset()
    verify_rate_limiter.reset()
    registration_rate_limiter.reset()
    login_rate_limiter.reset()
    login_ip_rate_limiter.reset()
    pep_evaluate_rate_limiter.reset()
    yield
    challenge_rate_limiter.reset()
    verify_rate_limiter.reset()
    registration_rate_limiter.reset()
    login_rate_limiter.reset()
    login_ip_rate_limiter.reset()
    pep_evaluate_rate_limiter.reset()


@pytest.fixture()
def test_db_path(tmp_path: Path) -> Path:
    return tmp_path / "test_agentshield.db"


@pytest.fixture()
def test_settings(test_db_path: Path) -> Settings:
    return Settings(
        app_name="AgentShield Test Control Plane",
        app_env="development",
        database_url=f"sqlite:///{test_db_path.as_posix()}",
        cors_origins="http://localhost:5173,http://127.0.0.1:5173",
        operator_jwt_secret="test-only-operator-jwt-signing-key-min-32-chars",
        operator_bootstrap_token="test-only-bootstrap-token-minimum-32-chars",
    )


@pytest.fixture()
def db_session(test_settings: Settings) -> Generator[Session, None, None]:
    engine = build_engine(test_settings.resolved_database_url)
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    session = TestingSession()
    session.add(
        SystemMetadata(
            key="schema_phase",
            value="phase_2a_foundation",
            description="Test foundation row",
        )
    )
    session.commit()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(test_settings: Settings, db_session: Session) -> Generator[TestClient, None, None]:
    application = create_app(test_settings)

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    application.dependency_overrides[get_db] = _override_get_db
    with TestClient(application) as test_client:
        yield test_client
    application.dependency_overrides.clear()
