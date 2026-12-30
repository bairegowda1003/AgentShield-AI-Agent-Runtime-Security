from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.common import GatewayOutcome
from app.schemas.gateway import (
    GatewayExecuteRequest,
    GatewayExecuteResponse,
    MonitoringIntegrationsResponse,
    RuntimeGatewayEventResponse,
    RuntimeMetricsResponse,
    ThreatSummaryResponse,
    ToolExecutionRecordResponse,
)
from app.security.operator_auth import (
    OperatorPrincipal,
    PepPrincipal,
    require_operator_executor,
    require_operator_reader,
    require_pep_service_auth,
)
from app.security.rate_limiter import enforce_pep_evaluate_rate_limit
from app.services import gateway_service

router = APIRouter(tags=["runtime-gateway-and-monitoring"])


@router.post(
    "/gateway/execute",
    response_model=GatewayExecuteResponse,
    summary="Enforce identity, grants, threats, DLP, policy & approvals and run allowlisted tool (PEP-gated)",
)
def execute_via_gateway_endpoint(
    payload: GatewayExecuteRequest,
    request: Request,
    pep: PepPrincipal = Depends(require_pep_service_auth),
    db: Session = Depends(get_db),
) -> GatewayExecuteResponse:
    supplied_env = payload.context.get("request.environment")
    if supplied_env is not None and supplied_env.lower() != pep.environment.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="PEP credential cannot assert a mismatched request.environment context.",
        )
    bound_context = dict(payload.context)
    bound_context["request.environment"] = pep.environment
    trusted_payload = payload.model_copy(update={"context": bound_context})
    request_id = getattr(request.state, "request_id", "req-untracked")
    return gateway_service.execute_via_runtime_gateway(
        db,
        settings=request.app.state.settings,
        payload=trusted_payload,
        pep=pep,
        request_id=request_id,
    )


@router.post(
    "/gateway/operator-execute",
    response_model=GatewayExecuteResponse,
    summary="Operator-authenticated Runtime Gateway proxy (JWT RBAC; keeps PEP credentials server-side)",
)
def operator_execute_via_gateway_endpoint(
    payload: GatewayExecuteRequest,
    request: Request,
    operator: OperatorPrincipal = Depends(require_operator_executor),
    db: Session = Depends(get_db),
) -> GatewayExecuteResponse:
    settings = request.app.state.settings
    supplied_env = payload.context.get("request.environment")
    if supplied_env is not None and supplied_env.lower() != settings.app_env.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operator session cannot assert a mismatched request.environment context.",
        )
    enforce_pep_evaluate_rate_limit(f"op:{operator.operator_id}")
    server_pep = PepPrincipal(
        service_id=f"ui-operator:{operator.username}",
        environment=settings.app_env,
        credential_id="server-operator-proxy",
        auth_source="OPERATOR_JWT_PROXY",
    )
    bound_context = dict(payload.context)
    bound_context["request.environment"] = settings.app_env
    trusted_payload = payload.model_copy(update={"context": bound_context})
    request_id = getattr(request.state, "request_id", "req-untracked")
    return gateway_service.execute_via_runtime_gateway(
        db,
        settings=settings,
        payload=trusted_payload,
        pep=server_pep,
        request_id=request_id,
    )


@router.get(
    "/monitoring/integrations",
    response_model=MonitoringIntegrationsResponse,
    summary="Probe live non-secret infrastructure, DB, gateway, and Ollama connectivity (RBAC reader+)",
)
def get_monitoring_integrations_endpoint(
    request: Request,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> MonitoringIntegrationsResponse:
    return gateway_service.get_integrations_probe(
        db,
        settings=request.app.state.settings,
        started_at=request.app.state.started_at,
    )


@router.get(
    "/monitoring/metrics",
    response_model=RuntimeMetricsResponse,
    summary="Get sanitized runtime gateway & enforcement metrics (RBAC reader+)",
)
def get_runtime_metrics_endpoint(
    request: Request,
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> RuntimeMetricsResponse:
    return gateway_service.get_runtime_metrics(db, settings=request.app.state.settings)


@router.get(
    "/monitoring/events",
    response_model=list[RuntimeGatewayEventResponse],
    summary="List sanitized runtime gateway interception events (RBAC reader+)",
)
def list_gateway_events_endpoint(
    agent_id: str | None = Query(default=None, alias="agentId"),
    outcome: GatewayOutcome | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[RuntimeGatewayEventResponse]:
    return gateway_service.list_gateway_events(
        db,
        agent_id=agent_id,
        outcome=outcome,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/monitoring/threats",
    response_model=ThreatSummaryResponse,
    summary="Get sanitized runtime threat detection summary & findings (RBAC reader+)",
)
def get_threat_summary_endpoint(
    agent_id: str | None = Query(default=None, alias="agentId"),
    limit: int = Query(default=50, ge=1, le=200),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> ThreatSummaryResponse:
    return gateway_service.get_threat_summary(db, agent_id=agent_id, limit=limit)


@router.get(
    "/monitoring/executions",
    response_model=list[ToolExecutionRecordResponse],
    summary="List controlled runtime tool execution records (RBAC reader+)",
)
def list_tool_executions_endpoint(
    agent_id: str | None = Query(default=None, alias="agentId"),
    tool_name: str | None = Query(default=None, alias="toolName"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _operator: OperatorPrincipal = Depends(require_operator_reader),
    db: Session = Depends(get_db),
) -> list[ToolExecutionRecordResponse]:
    return gateway_service.list_tool_executions(
        db,
        agent_id=agent_id,
        tool_name=tool_name,
        limit=limit,
        offset=offset,
    )
