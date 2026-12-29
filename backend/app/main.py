from contextlib import asynccontextmanager
import logging
from time import perf_counter

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_v1_router
from app.core.config import Settings, settings as default_settings
from app.core.logging import configure_logging
from app.middleware.request_context import RequestContextMiddleware

logger = logging.getLogger("agentshield.main")

_SENSITIVE_INPUT_FIELDS = frozenset(
    {
        "publicKeyPem",
        "public_key_pem",
        "newPublicKeyPem",
        "new_public_key_pem",
        "privateKey",
        "private_key",
        "signature",
        "oldSignature",
        "old_signature",
        "newSignature",
        "new_signature",
        "challenge",
        "secret",
        "password",
        "currentPassword",
        "current_password",
        "newPassword",
        "new_password",
        "token",
        "accessToken",
        "access_token",
        "issuedToken",
        "issued_token",
        "x-pep-token",
        "x-bootstrap-token",
    }
)


async def _sanitized_validation_handler(
    _request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """Prevent echoing private keys, signatures, or challenges in HTTP 422 validation errors."""
    sanitized_errors = []
    for err in exc.errors():
        cleaned = dict(err)
        cleaned.pop("ctx", None)
        loc_parts = {str(part) for part in err.get("loc", ())}
        raw_input = err.get("input")
        if (
            loc_parts & _SENSITIVE_INPUT_FIELDS
            or (isinstance(raw_input, str) and "PRIVATE KEY" in raw_input.upper())
        ):
            cleaned["input"] = "[REDACTED]"
        sanitized_errors.append(cleaned)

    return JSONResponse(
        status_code=422,
        content={"detail": jsonable_encoder(sanitized_errors)},
    )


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

    application.add_exception_handler(RequestValidationError, _sanitized_validation_handler)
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
