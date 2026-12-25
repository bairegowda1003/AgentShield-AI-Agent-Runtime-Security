from contextlib import asynccontextmanager
import logging
from time import perf_counter

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_v1_router
from app.core.config import Settings, settings as default_settings
from app.core.logging import configure_logging
from app.middleware.request_context import RequestContextMiddleware

logger = logging.getLogger("agentshield.main")


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    """Create and configure the AgentShield FastAPI application."""
    app_settings = custom_settings or default_settings

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        configure_logging(app_settings.log_level)
        # Ensure SQLite parent directory exists cleanly before traffic arrives.
        _ = app_settings.resolved_database_url
        application.state.started_at = perf_counter()
        application.state.settings = app_settings
        logger.info("AgentShield API initialized (env=%s)", app_settings.app_env)
        yield
        logger.info("AgentShield API shutting down")

    application = FastAPI(
        title=app_settings.app_name,
        version="0.1.0",
        description="Runtime Security and Governance Control Plane for Autonomous AI Agents",
        docs_url=f"{app_settings.api_v1_prefix}/docs",
        redoc_url=f"{app_settings.api_v1_prefix}/redoc",
        openapi_url=f"{app_settings.api_v1_prefix}/openapi.json",
        lifespan=lifespan,
    )

    application.state.settings = app_settings
    application.state.started_at = perf_counter()

    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    application.include_router(api_v1_router, prefix=app_settings.api_v1_prefix)
    return application


app = create_app()
