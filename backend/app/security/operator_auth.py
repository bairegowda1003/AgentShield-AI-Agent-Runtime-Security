from dataclasses import dataclass

from fastapi import HTTPException, status


@dataclass(frozen=True)
class OperatorPrincipal:
    """Authenticated operator context populated by future Operator Auth/RBAC middleware."""

    operator_id: str
    role: str


def require_operator_admin() -> OperatorPrincipal:
    """
    Fail-closed authorization boundary for administrative lifecycle endpoints
    (/suspend, /activate, /revoke, /recovery-rotate-key).
    Remains HTTP 501 until Operator Authentication & RBAC is implemented.
    """
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=(
            "Operator authentication required; administrative lifecycle endpoints "
            "remain unavailable until operator auth RBAC is enabled."
        ),
    )
