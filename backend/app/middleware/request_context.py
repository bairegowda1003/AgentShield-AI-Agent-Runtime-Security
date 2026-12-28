import re
from uuid import uuid4

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

_VALID_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


def sanitize_request_id(raw_value: str | None) -> str:
    """Accept only bounded ASCII request IDs; replace invalid/CRLF values with a UUID."""
    if raw_value is not None and _VALID_REQUEST_ID_PATTERN.fullmatch(raw_value):
        return raw_value
    return str(uuid4())


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attach a validated or server-generated X-Request-ID header for request correlation."""

    async def dispatch(self, request: Request, call_next) -> Response:  # type: ignore[override]
        request_id = sanitize_request_id(request.headers.get("X-Request-ID"))
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response
