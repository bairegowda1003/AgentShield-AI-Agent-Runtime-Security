from dataclasses import dataclass

from fastapi import HTTPException, status


@dataclass(frozen=True)
class OperatorPrincipal:
    """Authenticated operator context populated by future Operator Auth/RBAC middleware."""

    operator_id: str
    role: str


@dataclass(frozen=True)
class PepPrincipal:
    """Authenticated Policy Enforcement Point (gateway/runtime) service identity."""

    service_id: str
    environment: str


def require_operator_admin() -> OperatorPrincipal:
    """
    Fail-closed authorization boundary for administrative lifecycle, policy management,
    and audit-read endpoints. Remains HTTP 501 until Operator Authentication & RBAC is enabled.
    """
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=(
            "Operator authentication required; administrative and audit endpoints "
            "remain unavailable until operator auth RBAC is enabled."
        ),
    )


def require_pep_service_auth() -> PepPrincipal:
    """
    Fail-closed authentication boundary for runtime Policy Enforcement Point (PEP) callers.
    Remains HTTP 501 until signed PEP/gateway authentication, rate limiting, and trusted
    context derivation are enabled.
    """
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=(
            "Authenticated PEP/service identity required; policy evaluation endpoint "
            "remains unavailable until gateway service authentication is enabled."
        ),
    )
