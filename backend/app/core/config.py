from pathlib import Path
from typing import Literal

from pydantic import Field, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = BACKEND_DIR / "data" / "agentshield.db"


class Settings(BaseSettings):
    """Environment-driven configuration for the AgentShield FastAPI control plane."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AgentShield Control Plane"
    app_env: Literal["development", "staging", "production"] = "development"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"
    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    ollama_base_url: str = "http://127.0.0.1:11434"
    challenge_ttl_seconds: int = Field(default=120, ge=30, le=300)
    challenge_max_attempts: int = Field(default=3, ge=1, le=10)
    challenge_max_active_pending: int = Field(default=3, ge=1, le=10)

    # Phase 2D: Environment-driven operator JWT, bootstrap, and PEP service credentials.
    # Leave unset by default so misconfigured/unbootstrapped deployments fail closed.
    operator_jwt_secret: str | None = Field(default=None, min_length=32)
    operator_jwt_ttl_seconds: int = Field(default=1800, ge=60, le=86400)
    operator_jwt_issuer: str = "agentshield-control-plane"
    operator_jwt_audience: str = "agentshield-operator-api"
    operator_bootstrap_token: str | None = Field(default=None, min_length=32)
    pep_service_credentials_json: str | None = None
    approval_ttl_seconds: int = Field(default=900, ge=60, le=86400)

    # Phase 3: Optional supplementary Ollama classification & controlled tool execution bounds
    ollama_enabled: bool = False
    ollama_model: str = "llama3.2:1b"
    ollama_timeout_seconds: float = Field(default=3.0, ge=0.5, le=15.0)
    tool_execution_timeout_seconds: float = Field(default=5.0, ge=0.5, le=30.0)
    dlp_default_pii_action: Literal["BLOCK", "REDACT", "REVIEW"] = "REDACT"

    @computed_field
    @property
    def resolved_database_url(self) -> str:
        """Resolve relative SQLite paths cleanly against backend/ regardless of CWD."""
        prefix = "sqlite:///"
        if not self.database_url.startswith(prefix):
            return self.database_url

        raw_path = self.database_url[len(prefix) :]
        if raw_path == ":memory:" or raw_path.startswith("file:"):
            return self.database_url

        candidate = Path(raw_path)
        if not candidate.is_absolute():
            candidate = (BACKEND_DIR / candidate).resolve()
        candidate.parent.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{candidate.as_posix()}"

    @computed_field
    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
