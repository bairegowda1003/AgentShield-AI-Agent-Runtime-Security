import json
import logging
import time
from typing import Any

from fastapi import HTTPException, status
import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.base import utc_now
from app.models.agent import Agent, AgentTool
from app.models.approval import ApprovalRequest
from app.models.gateway import (
    RegisteredTool,
    RuntimeGatewayEvent,
    ThreatDetectionRecord,
    ToolExecutionRecord,
)
from app.models.policy import (
    PolicyAssignment,
    PolicyDecision,
    SecurityPolicy,
    ToolAuthorization,
)
from app.schemas.common import (
    ApprovalRequestStatus,
    AuditEventCategory,
    AuditOutcome,
    DetectionSource,
    DlpAction,
    GatewayOutcome,
    PolicyAssignmentStatus,
    PolicyDecisionType,
    PolicyLifecycleStatus,
    SeverityLevel,
    SupportedToolAction,
    ThreatCategory,
    ThreatRecommendedAction,
    ToolExecutionStatus,
    ToolGrantStatus,
)
from app.schemas.gateway import (
    DlpFindingSchema,
    GatewayExecuteRequest,
    GatewayExecuteResponse,
    IntegrationProbeItemSchema,
    MonitoringIntegrationsResponse,
    RegisteredToolResponse,
    RuntimeGatewayEventResponse,
    RuntimeMetricsResponse,
    ThreatDetectionRecordResponse,
    ThreatFindingSchema,
    ThreatSummaryResponse,
    ToolExecutionRecordResponse,
    ToolRegistryCreateRequest,
)
from app.security.dlp_inspector import (
    DLP_LIMITATION_DISCLAIMER,
    DlpFinding,
    inspect_payload_for_dlp,
)
from app.security.ed25519_identity import generate_entity_id, to_canonical_utc
from app.security.identity_guard import verify_agent_identity_for_execution
from app.security.operator_auth import PepPrincipal
from app.security.policy_engine import evaluate_policies_deterministically
from app.security.threat_detector import ThreatSignal, inspect_request_for_threats
from app.security.tool_authorization import verify_tool_authorization
from app.security.tool_registry import (
    SAFE_TOOL_HANDLERS,
    ToolInputValidationError,
    ensure_default_demo_tools_seeded,
    execute_registered_tool,
    validate_tool_input,
)
from app.services.approval_service import (
    consume_approved_request_for_evaluation,
    create_approval_request_for_decision,
)
from app.services.audit_service import append_audit_event

logger = logging.getLogger("agentshield.gateway")

_DLP_PRIORITY: dict[DlpAction, int] = {
    DlpAction.CLEAN: 0,
    DlpAction.REDACT: 1,
    DlpAction.REVIEW: 2,
    DlpAction.BLOCK: 3,
}

_SEVERITY_ORDER: dict[SeverityLevel, int] = {
    SeverityLevel.LOW: 0,
    SeverityLevel.MEDIUM: 1,
    SeverityLevel.HIGH: 2,
    SeverityLevel.CRITICAL: 3,
}


def _safe_log_token(value: str) -> str:
    return "".join(ch if (ch.isalnum() or ch in ("_", "-", ".", ":")) else "_" for ch in value)[:80]


def _highest_dlp(a: DlpAction, b: DlpAction) -> DlpAction:
    return a if _DLP_PRIORITY[a] >= _DLP_PRIORITY[b] else b


def _highest_threat_severity(signals: list[ThreatSignal]) -> str | None:
    if not signals:
        return None
    top = max(signals, key=lambda s: _SEVERITY_ORDER[s.severity])
    return top.severity.value


def _map_identity_denial(agent: Agent | None, gate_code: str, gate_reason: str) -> tuple[str, str]:
    if agent is None:
        return "AGENT_NOT_FOUND", "Unknown agent ID denied fail-closed by identity gate."
    if agent.status == "SUSPENDED":
        return "AGENT_SUSPENDED", "Suspended agent denied by fail-closed identity enforcement."
    if agent.status == "REVOKED":
        return "AGENT_REVOKED", "Revoked agent permanently denied by fail-closed identity enforcement."
    if gate_code == "FINGERPRINT_MISMATCH":
        return "FINGERPRINT_MISMATCH", gate_reason
    return "AGENT_NOT_VERIFIED", gate_reason


def _to_registered_tool_response(row: RegisteredTool) -> RegisteredToolResponse:
    return RegisteredToolResponse(
        id=row.id,
        tool_name=row.tool_name,
        description=row.description,
        category=row.category,
        supported_actions=[SupportedToolAction(a) for a in row.supported_actions],
        required_scope=row.required_scope,
        input_schema=row.input_schema,
        handler_key=row.handler_key,
        is_active=row.is_active,
        is_demo=row.is_demo,
        execution_mode_label="CONTROLLED_DEMONSTRATION_TOOL",
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def register_tool(
    db: Session,
    *,
    payload: ToolRegistryCreateRequest,
    actor_id: str,
) -> RegisteredToolResponse:
    ensure_default_demo_tools_seeded(db)
    if payload.handler_key not in SAFE_TOOL_HANDLERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Handler '{payload.handler_key}' is not in the server allowlist. "
                f"Allowed handlers: {sorted(SAFE_TOOL_HANDLERS)}."
            ),
        )

    existing_name = db.execute(
        select(RegisteredTool).where(RegisteredTool.tool_name == payload.tool_name)
    ).scalar_one_or_none()
    if existing_name is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Registered tool '{payload.tool_name}' already exists.",
        )

    existing_handler = db.execute(
        select(RegisteredTool).where(RegisteredTool.handler_key == payload.handler_key)
    ).scalar_one_or_none()
    if existing_handler is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Handler '{payload.handler_key}' is already bound to tool '{existing_handler.tool_name}'.",
        )

    now = to_canonical_utc(utc_now())
    tool = RegisteredTool(
        id=generate_entity_id("tol"),
        tool_name=payload.tool_name,
        description=payload.description,
        category=payload.category,
        supported_actions=[a.value for a in payload.supported_actions],
        required_scope=payload.required_scope,
        input_schema=payload.input_schema,
        handler_key=payload.handler_key,
        is_active=payload.is_active,
        is_demo=payload.is_demo,
    )
    db.add(tool)
    append_audit_event(
        db,
        event_type="REGISTERED_TOOL_CREATED",
        event_category=AuditEventCategory.TOOL_GOVERNANCE,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=tool.tool_name,
        details={
            "toolId": tool.id,
            "handlerKey": tool.handler_key,
            "requiredScope": tool.required_scope,
            "isDemo": tool.is_demo,
        },
        occurred_at=now,
    )
    db.commit()
    db.refresh(tool)
    return _to_registered_tool_response(tool)


def list_registered_tools(
    db: Session,
    *,
    active_only: bool = False,
) -> list[RegisteredToolResponse]:
    ensure_default_demo_tools_seeded(db)
    db.commit()
    stmt = select(RegisteredTool).order_by(RegisteredTool.tool_name.asc())
    if active_only:
        stmt = stmt.where(RegisteredTool.is_active.is_(True))
    rows = db.execute(stmt).scalars().all()
    return [_to_registered_tool_response(r) for r in rows]


def get_registered_tool(db: Session, tool_id: str) -> RegisteredToolResponse:
    ensure_default_demo_tools_seeded(db)
    db.commit()
    row = db.execute(
        select(RegisteredTool).where(
            (RegisteredTool.id == tool_id) | (RegisteredTool.tool_name == tool_id.lower())
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Registered tool '{tool_id}' not found.",
        )
    return _to_registered_tool_response(row)


def update_registered_tool_status(
    db: Session,
    *,
    tool_id: str,
    is_active: bool,
    reason: str | None,
    actor_id: str,
) -> RegisteredToolResponse:
    ensure_default_demo_tools_seeded(db)
    row = db.execute(
        select(RegisteredTool).where(
            (RegisteredTool.id == tool_id) | (RegisteredTool.tool_name == tool_id.lower())
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Registered tool '{tool_id}' not found.",
        )

    now = to_canonical_utc(utc_now())
    row.is_active = is_active
    append_audit_event(
        db,
        event_type="REGISTERED_TOOL_STATUS_UPDATED",
        event_category=AuditEventCategory.TOOL_GOVERNANCE,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor_id,
        actor_type="OPERATOR",
        resource=row.tool_name,
        details={
            "toolId": row.id,
            "isActive": is_active,
            "reason": reason or "status_updated",
        },
        occurred_at=now,
    )
    db.commit()
    db.refresh(row)
    return _to_registered_tool_response(row)


def _persist_gateway_bundle(
    db: Session,
    *,
    gateway_event: RuntimeGatewayEvent,
    threat_signals: list[ThreatSignal],
    execution_record: ToolExecutionRecord | None,
    audit_outcome: AuditOutcome,
    actor_id: str,
    audit_details: dict[str, Any],
    now,
) -> None:
    db.add(gateway_event)
    for sig in threat_signals:
        db.add(
            ThreatDetectionRecord(
                id=generate_entity_id("thr"),
                gateway_event_id=gateway_event.id,
                agent_id=gateway_event.agent_id,
                tool_name=gateway_event.tool_name,
                threat_category=sig.threat_category.value,
                severity=sig.severity.value,
                confidence_score=sig.confidence_score,
                detection_source=sig.detection_source.value,
                rule_id=sig.rule_id,
                explanation=sig.explanation[:500],
                recommended_action=sig.recommended_action.value,
                created_at=now,
            )
        )
    if execution_record is not None:
        db.add(execution_record)

    append_audit_event(
        db,
        event_type="RUNTIME_GATEWAY_ENFORCED",
        event_category=AuditEventCategory.RUNTIME_GATEWAY,
        outcome=audit_outcome,
        actor_id=actor_id,
        actor_type="PEP_SERVICE",
        agent_id=gateway_event.agent_id,
        resource=gateway_event.requested_resource,
        request_id=gateway_event.request_id,
        details=audit_details,
        occurred_at=now,
    )


def execute_via_runtime_gateway(
    db: Session,
    *,
    settings: Settings,
    payload: GatewayExecuteRequest,
    pep: PepPrincipal,
    request_id: str,
) -> GatewayExecuteResponse:
    """
    12-step Runtime Security Gateway orchestration between autonomous agents and registered tools:
    1-3. Request validated + PEP authenticated + environment bound by router; check idempotency replay.
    4.   Verify Phase 2B agent identity & lifecycle status (fail-closed).
    5.   Verify Phase 2C ToolAuthorization grant, expiration & scope (fail-closed).
    6.   Validate active RegisteredTool allowlist, action, scope & strict JSON input schema.
    7.   Run pattern-based DLP input inspection (never logging raw secrets/PII) + threat detection
         (deterministic rules + optional non-authoritative Ollama classifier).
    8.   Evaluate deterministic SecurityPolicy rules (DENY > REQUIRE_APPROVAL > ALLOW).
    9.   Enforce BLOCK / REQUIRE_APPROVAL (with Phase 2E single-use approval binding & consumption).
    10.  Execute only allowlisted registered tool handler inside bounded timeout.
    11.  Inspect tool output via DLP; block leaked secrets or redact PII.
    12.  Persist RuntimeGatewayEvent, ThreatDetectionRecords, ToolExecutionRecord & SHA-256 AuditEvent.
    """
    started = time.perf_counter()
    now = to_canonical_utc(utc_now())
    ensure_default_demo_tools_seeded(db)

    if payload.idempotency_key is not None:
        duplicate = db.execute(
            select(RuntimeGatewayEvent.id).where(
                RuntimeGatewayEvent.idempotency_key == payload.idempotency_key
            )
        ).scalar_one_or_none()
        if duplicate is not None:
            append_audit_event(
                db,
                event_type="GATEWAY_IDEMPOTENCY_REJECTED",
                event_category=AuditEventCategory.RUNTIME_GATEWAY,
                outcome=AuditOutcome.DENIED,
                actor_id=pep.service_id,
                actor_type="PEP_SERVICE",
                agent_id=payload.agent_id,
                resource=payload.requested_resource,
                request_id=request_id,
                details={
                    "toolName": payload.tool_name,
                    "reasonCode": "DUPLICATE_IDEMPOTENCY_KEY",
                    "existingGatewayEventId": duplicate,
                },
                occurred_at=now,
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate idempotencyKey rejected to prevent replay execution.",
            )

    gateway_event_id = generate_entity_id("gwe")
    outcome = GatewayOutcome.BLOCKED
    reason_code = "GATEWAY_DENIED"
    reason = "Request denied by fail-closed Runtime Security Gateway."
    policy_decision_id: str | None = None
    approval_request_id: str | None = None
    exec_status = ToolExecutionStatus.SKIPPED
    exec_duration_ms: float | None = None
    tool_output: dict[str, Any] | None = None
    is_demo_tool = True
    threat_signals: list[ThreatSignal] = []
    dlp_findings_all: list[DlpFinding] = []
    combined_dlp_action = DlpAction.CLEAN
    execution_record: ToolExecutionRecord | None = None
    default_pii_action = DlpAction(settings.dlp_default_pii_action)

    try:
        # Step 4: Identity gate
        agent = db.execute(select(Agent).where(Agent.id == payload.agent_id)).scalar_one_or_none()
        identity_gate = verify_agent_identity_for_execution(agent, payload.presented_fingerprint)
        if not identity_gate.allowed:
            reason_code, reason = _map_identity_denial(
                agent, identity_gate.code, identity_gate.reason
            )
        else:
            assert agent is not None
            # Step 5: ToolAuthorization check
            agent_tool = db.execute(
                select(AgentTool).where(
                    AgentTool.agent_id == agent.id,
                    AgentTool.tool_name == payload.tool_name.lower(),
                )
            ).scalar_one_or_none()
            grant = (
                db.execute(
                    select(ToolAuthorization).where(
                        ToolAuthorization.agent_id == agent.id,
                        ToolAuthorization.tool_id == agent_tool.id,
                    )
                ).scalar_one_or_none()
                if agent_tool is not None
                else None
            )
            authz = verify_tool_authorization(
                agent_tool=agent_tool,
                grant=grant,
                requested_scope=payload.requested_scope,
                now=now,
            )
            if (
                authz.is_expired
                and grant is not None
                and grant.authorization_status == ToolGrantStatus.AUTHORIZED.value
            ):
                grant.authorization_status = ToolGrantStatus.EXPIRED.value

            if not authz.allowed:
                reason_code = authz.reason_code
                reason = authz.reason
            else:
                assert agent_tool is not None
                # Step 6: Registered tool catalog, active status, action, scope & strict input schema
                registered_tool = db.execute(
                    select(RegisteredTool).where(
                        RegisteredTool.tool_name == payload.tool_name.lower()
                    )
                ).scalar_one_or_none()
                if registered_tool is None:
                    reason_code = "UNREGISTERED_RUNTIME_TOOL"
                    reason = (
                        f"Tool '{payload.tool_name}' is not registered in the controlled runtime catalog."
                    )
                elif not registered_tool.is_active:
                    is_demo_tool = registered_tool.is_demo
                    reason_code = "TOOL_DISABLED"
                    reason = f"Registered tool '{registered_tool.tool_name}' is disabled."
                elif payload.requested_action.value not in registered_tool.supported_actions:
                    is_demo_tool = registered_tool.is_demo
                    reason_code = "UNSUPPORTED_TOOL_ACTION"
                    reason = (
                        f"Action '{payload.requested_action.value}' is not supported by tool "
                        f"'{registered_tool.tool_name}'."
                    )
                elif payload.requested_scope != registered_tool.required_scope:
                    is_demo_tool = registered_tool.is_demo
                    reason_code = "TOOL_SCOPE_MISMATCH"
                    reason = (
                        f"Requested scope '{payload.requested_scope}' does not match tool "
                        f"required scope '{registered_tool.required_scope}'."
                    )
                else:
                    is_demo_tool = registered_tool.is_demo
                    try:
                        validated_input = validate_tool_input(
                            registered_tool.input_schema, payload.tool_input
                        )
                    except ToolInputValidationError as exc:
                        reason_code = "INVALID_TOOL_INPUT"
                        reason = str(exc)
                    else:
                        # Step 7A: DLP inspection on request toolInput & resource BEFORE Ollama/tool exec
                        in_dlp_action, in_dlp_findings, redacted_input = inspect_payload_for_dlp(
                            validated_input,
                            location="REQUEST_INPUT",
                            default_pii_action=default_pii_action,
                        )
                        combined_dlp_action = _highest_dlp(combined_dlp_action, in_dlp_action)
                        dlp_findings_all.extend(in_dlp_findings)

                        # Step 7B: Threat detection (deterministic rules + optional Ollama on sanitized text)
                        threat_signals = inspect_request_for_threats(
                            db=db,
                            settings=settings,
                            agent_id=agent.id,
                            tool_name=registered_tool.tool_name,
                            requested_action=payload.requested_action.value,
                            requested_resource=payload.requested_resource,
                            redacted_tool_input=redacted_input,
                            now=now,
                        )
                        has_threat_block = any(
                            sig.recommended_action == ThreatRecommendedAction.BLOCK
                            for sig in threat_signals
                        )
                        has_threat_review = any(
                            sig.recommended_action == ThreatRecommendedAction.REVIEW
                            for sig in threat_signals
                        )

                        if in_dlp_action == DlpAction.BLOCK:
                            reason_code = "DLP_SENSITIVE_DATA_BLOCKED"
                            reason = (
                                "Request blocked by DLP inspection due to sensitive secret or "
                                "private-key pattern in tool input."
                            )
                        elif has_threat_block:
                            top_block = next(
                                s
                                for s in threat_signals
                                if s.recommended_action == ThreatRecommendedAction.BLOCK
                            )
                            reason_code = "THREAT_DETECTED_BLOCKED"
                            reason = f"Threat blocked ({top_block.rule_id}): {top_block.explanation}"
                        else:
                            # Step 8: Deterministic policy evaluation (authoritative PDP)
                            policies = (
                                db.execute(
                                    select(SecurityPolicy)
                                    .join(
                                        PolicyAssignment,
                                        PolicyAssignment.policy_id == SecurityPolicy.id,
                                    )
                                    .where(
                                        PolicyAssignment.agent_id == agent.id,
                                        PolicyAssignment.assignment_status
                                        == PolicyAssignmentStatus.ACTIVE.value,
                                        SecurityPolicy.status == PolicyLifecycleStatus.ACTIVE.value,
                                    )
                                    .order_by(
                                        SecurityPolicy.priority.asc(),
                                        SecurityPolicy.policy_key.asc(),
                                    )
                                )
                                .scalars()
                                .all()
                            )
                            verdict = evaluate_policies_deterministically(
                                agent=agent,
                                agent_tool=agent_tool,
                                requested_action=payload.requested_action,
                                requested_resource=payload.requested_resource,
                                requested_scope=payload.requested_scope,
                                context=payload.context,
                                policies=list(policies),
                            )

                            policy_decision_id = generate_entity_id("dec")
                            effective_decision = verdict.decision
                            effective_reason_code = verdict.reason_code
                            effective_reason = verdict.reason

                            # Threats/DLP demanding REVIEW can escalate ALLOW -> REQUIRE_APPROVAL, never bypass DENY
                            if effective_decision == PolicyDecisionType.ALLOW and (
                                in_dlp_action == DlpAction.REVIEW or has_threat_review
                            ):
                                effective_decision = PolicyDecisionType.REQUIRE_APPROVAL
                                if in_dlp_action == DlpAction.REVIEW:
                                    effective_reason_code = "DLP_REVIEW_REQUIRED"
                                    effective_reason = (
                                        "DLP inspection flagged sensitive PII requiring human operator review."
                                    )
                                else:
                                    effective_reason_code = "THREAT_REVIEW_REQUIRED"
                                    effective_reason = (
                                        "Threat detection flagged suspicious pattern requiring operator approval."
                                    )

                            # Step 9: Human Approval Integration
                            if effective_decision == PolicyDecisionType.REQUIRE_APPROVAL:
                                if payload.approval_request_id is not None:
                                    approval_request_id = payload.approval_request_id
                                    (
                                        effective_decision,
                                        effective_reason_code,
                                        effective_reason,
                                    ) = consume_approved_request_for_evaluation(
                                        db,
                                        approval_request_id=payload.approval_request_id,
                                        agent_id=agent.id,
                                        tool_id=agent_tool.id,
                                        requested_action=payload.requested_action.value,
                                        requested_resource=payload.requested_resource,
                                        requested_scope=payload.requested_scope,
                                        decision_id=policy_decision_id,
                                        request_id=request_id,
                                        now=now,
                                    )
                                else:
                                    approval_row = create_approval_request_for_decision(
                                        db,
                                        agent_id=agent.id,
                                        tool_id=agent_tool.id,
                                        tool_name=agent_tool.tool_name,
                                        requested_action=payload.requested_action.value,
                                        requested_resource=payload.requested_resource,
                                        requested_scope=payload.requested_scope,
                                        request_context=payload.context,
                                        policy_decision_id=policy_decision_id,
                                        matched_policy_key=verdict.matched_policy_key,
                                        matched_rule_id=verdict.matched_rule_id,
                                        reason=effective_reason,
                                        requested_by=pep.service_id,
                                        request_id=request_id,
                                        ttl_seconds=settings.approval_ttl_seconds,
                                        now=now,
                                    )
                                    approval_request_id = approval_row.id

                            db.add(
                                PolicyDecision(
                                    id=generate_entity_id("pdr"),
                                    decision_id=policy_decision_id,
                                    agent_id=agent.id,
                                    tool_id=agent_tool.id,
                                    requested_action=payload.requested_action.value,
                                    requested_resource=payload.requested_resource,
                                    decision=effective_decision.value,
                                    reason_code=effective_reason_code,
                                    reason=effective_reason[:500],
                                    policy_version=verdict.policy_version,
                                    evaluated_at=now,
                                    request_id=request_id,
                                )
                            )

                            if effective_decision == PolicyDecisionType.DENY:
                                outcome = GatewayOutcome.BLOCKED
                                reason_code = effective_reason_code
                                reason = effective_reason
                            elif effective_decision == PolicyDecisionType.REQUIRE_APPROVAL:
                                outcome = GatewayOutcome.REQUIRE_APPROVAL
                                reason_code = effective_reason_code
                                reason = effective_reason
                            else:
                                # Step 10: Safe controlled tool execution (using DLP-sanitized input)
                                exec_res = execute_registered_tool(
                                    tool=registered_tool,
                                    validated_input=redacted_input,
                                    action=payload.requested_action.value,
                                    resource=payload.requested_resource,
                                    timeout_seconds=settings.tool_execution_timeout_seconds,
                                )
                                exec_status = exec_res.status
                                exec_duration_ms = exec_res.duration_ms

                                if exec_res.status != ToolExecutionStatus.SUCCESS:
                                    outcome = GatewayOutcome.EXECUTION_FAILED
                                    reason_code = exec_res.error_code or "TOOL_EXECUTION_FAILED"
                                    reason = (
                                        exec_res.error_message
                                        or "Controlled tool execution failed."
                                    )
                                    execution_record = ToolExecutionRecord(
                                        id=generate_entity_id("tex"),
                                        gateway_event_id=gateway_event_id,
                                        agent_id=agent.id,
                                        tool_id=registered_tool.id,
                                        tool_name=registered_tool.tool_name,
                                        requested_action=payload.requested_action.value,
                                        requested_resource=payload.requested_resource,
                                        execution_status=exec_res.status.value,
                                        duration_ms=exec_res.duration_ms,
                                        sanitized_output_preview=None,
                                        error_code=reason_code,
                                        is_demo_tool=registered_tool.is_demo,
                                        executed_at=now,
                                    )
                                else:
                                    # Step 11: DLP inspection on tool output
                                    out_dlp_action, out_dlp_findings, redacted_output = (
                                        inspect_payload_for_dlp(
                                            exec_res.output,
                                            location="TOOL_OUTPUT",
                                            default_pii_action=default_pii_action,
                                        )
                                    )
                                    combined_dlp_action = _highest_dlp(
                                        combined_dlp_action, out_dlp_action
                                    )
                                    dlp_findings_all.extend(out_dlp_findings)

                                    if out_dlp_action == DlpAction.BLOCK:
                                        outcome = GatewayOutcome.BLOCKED
                                        reason_code = "DLP_OUTPUT_BLOCKED"
                                        reason = (
                                            "Tool output withheld by DLP inspection due to sensitive "
                                            "credential or private-key pattern."
                                        )
                                        exec_status = ToolExecutionStatus.FAILED
                                        tool_output = None
                                        execution_record = ToolExecutionRecord(
                                            id=generate_entity_id("tex"),
                                            gateway_event_id=gateway_event_id,
                                            agent_id=agent.id,
                                            tool_id=registered_tool.id,
                                            tool_name=registered_tool.tool_name,
                                            requested_action=payload.requested_action.value,
                                            requested_resource=payload.requested_resource,
                                            execution_status=ToolExecutionStatus.FAILED.value,
                                            duration_ms=exec_res.duration_ms,
                                            sanitized_output_preview=None,
                                            error_code="DLP_OUTPUT_BLOCKED",
                                            is_demo_tool=registered_tool.is_demo,
                                            executed_at=now,
                                        )
                                    else:
                                        outcome = GatewayOutcome.ALLOWED
                                        reason_code = effective_reason_code
                                        reason = effective_reason
                                        tool_output = redacted_output
                                        preview = json.dumps(
                                            redacted_output,
                                            ensure_ascii=True,
                                            sort_keys=True,
                                        )[:480]
                                        execution_record = ToolExecutionRecord(
                                            id=generate_entity_id("tex"),
                                            gateway_event_id=gateway_event_id,
                                            agent_id=agent.id,
                                            tool_id=registered_tool.id,
                                            tool_name=registered_tool.tool_name,
                                            requested_action=payload.requested_action.value,
                                            requested_resource=payload.requested_resource,
                                            execution_status=ToolExecutionStatus.SUCCESS.value,
                                            duration_ms=exec_res.duration_ms,
                                            sanitized_output_preview=preview,
                                            error_code=None,
                                            is_demo_tool=registered_tool.is_demo,
                                            executed_at=now,
                                        )

        total_ms = round((time.perf_counter() - started) * 1000.0, 2)
        audit_outcome = (
            AuditOutcome.ALLOWED
            if outcome == GatewayOutcome.ALLOWED
            else (
                AuditOutcome.REQUIRE_APPROVAL
                if outcome == GatewayOutcome.REQUIRE_APPROVAL
                else AuditOutcome.DENIED
            )
        )
        gateway_event = RuntimeGatewayEvent(
            id=gateway_event_id,
            idempotency_key=payload.idempotency_key,
            request_id=request_id,
            pep_service_id=pep.service_id,
            agent_id=payload.agent_id,
            tool_name=payload.tool_name.lower(),
            requested_action=payload.requested_action.value,
            requested_resource=payload.requested_resource,
            requested_scope=payload.requested_scope,
            outcome=outcome.value,
            reason_code=reason_code,
            policy_decision_id=policy_decision_id,
            approval_request_id=approval_request_id,
            threat_detected=bool(threat_signals),
            threat_severity=_highest_threat_severity(threat_signals),
            dlp_detected=bool(dlp_findings_all),
            dlp_action=combined_dlp_action.value,
            execution_status=exec_status.value,
            execution_duration_ms=exec_duration_ms,
            total_duration_ms=total_ms,
            findings_summary={
                "threatCount": len(threat_signals),
                "threatRuleIds": [s.rule_id for s in threat_signals],
                "dlpCount": len(dlp_findings_all),
                "dlpRuleIds": sorted({f.rule_id for f in dlp_findings_all}),
            },
            created_at=now,
        )
        _persist_gateway_bundle(
            db,
            gateway_event=gateway_event,
            threat_signals=threat_signals,
            execution_record=execution_record,
            audit_outcome=audit_outcome,
            actor_id=pep.service_id,
            audit_details={
                "gatewayEventId": gateway_event_id,
                "toolName": payload.tool_name.lower(),
                "requestedAction": payload.requested_action.value,
                "outcome": outcome.value,
                "reasonCode": reason_code,
                "policyDecisionId": policy_decision_id,
                "approvalRequestId": approval_request_id,
                "threatDetected": bool(threat_signals),
                "dlpDetected": bool(dlp_findings_all),
                "dlpAction": combined_dlp_action.value,
                "executionStatus": exec_status.value,
            },
            now=now,
        )
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if payload.idempotency_key is not None and "idempotency_key" in str(exc).lower():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Duplicate idempotencyKey rejected to prevent replay execution.",
                ) from exc
            raise
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        logger.error(
            "Runtime gateway failed closed error_type=%s request_id=%s",
            exc.__class__.__name__,
            _safe_log_token(request_id),
        )
        total_ms = round((time.perf_counter() - started) * 1000.0, 2)
        outcome = GatewayOutcome.BLOCKED
        reason_code = "GATEWAY_INTERNAL_ERROR"
        reason = "Runtime Security Gateway failed closed due to an internal processing error."
        exec_status = ToolExecutionStatus.SKIPPED
        tool_output = None
        fallback_event = RuntimeGatewayEvent(
            id=gateway_event_id,
            idempotency_key=None,
            request_id=request_id,
            pep_service_id=pep.service_id,
            agent_id=payload.agent_id,
            tool_name=payload.tool_name.lower(),
            requested_action=payload.requested_action.value,
            requested_resource=payload.requested_resource,
            requested_scope=payload.requested_scope,
            outcome=GatewayOutcome.BLOCKED.value,
            reason_code=reason_code,
            policy_decision_id=None,
            approval_request_id=None,
            threat_detected=False,
            threat_severity=None,
            dlp_detected=False,
            dlp_action=DlpAction.CLEAN.value,
            execution_status=ToolExecutionStatus.SKIPPED.value,
            execution_duration_ms=None,
            total_duration_ms=total_ms,
            findings_summary={"errorType": exc.__class__.__name__},
            created_at=now,
        )
        _persist_gateway_bundle(
            db,
            gateway_event=fallback_event,
            threat_signals=[],
            execution_record=None,
            audit_outcome=AuditOutcome.DENIED,
            actor_id=pep.service_id,
            audit_details={
                "gatewayEventId": gateway_event_id,
                "reasonCode": reason_code,
                "errorType": exc.__class__.__name__,
            },
            now=now,
        )
        db.commit()

    return GatewayExecuteResponse(
        gateway_event_id=gateway_event_id,
        request_id=request_id,
        agent_id=payload.agent_id,
        tool_name=payload.tool_name.lower(),
        outcome=outcome,
        reason_code=reason_code,
        reason=reason,
        policy_decision_id=policy_decision_id,
        approval_request_id=approval_request_id,
        execution_status=exec_status,
        execution_duration_ms=exec_duration_ms,
        tool_output=tool_output,
        is_demo_tool=is_demo_tool,
        threat_detected=bool(threat_signals),
        threat_findings=[
            ThreatFindingSchema(
                threat_category=s.threat_category,
                severity=s.severity,
                confidence_score=s.confidence_score,
                detection_source=s.detection_source,
                rule_id=s.rule_id,
                explanation=s.explanation,
                recommended_action=s.recommended_action,
            )
            for s in threat_signals
        ],
        dlp_detected=bool(dlp_findings_all),
        dlp_action=combined_dlp_action,
        dlp_findings=[
            DlpFindingSchema(
                rule_id=f.rule_id,
                category=f.category,
                location=f.location,
                field_path=f.field_path,
                action=f.action,
                masked_preview=f.masked_preview,
            )
            for f in dlp_findings_all
        ],
        dlp_limitation_note=DLP_LIMITATION_DISCLAIMER,
        evaluated_at=now,
    )


def get_runtime_metrics(db: Session, *, settings: Settings) -> RuntimeMetricsResponse:
    ensure_default_demo_tools_seeded(db)
    db.commit()
    now = to_canonical_utc(utc_now())

    total_requests = db.execute(select(func.count(RuntimeGatewayEvent.id))).scalar_one() or 0
    allowed_count = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.outcome == GatewayOutcome.ALLOWED.value
            )
        ).scalar_one()
        or 0
    )
    blocked_count = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.outcome == GatewayOutcome.BLOCKED.value
            )
        ).scalar_one()
        or 0
    )
    require_approval_count = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.outcome == GatewayOutcome.REQUIRE_APPROVAL.value
            )
        ).scalar_one()
        or 0
    )
    execution_failed_count = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.outcome == GatewayOutcome.EXECUTION_FAILED.value
            )
        ).scalar_one()
        or 0
    )
    threat_events_count = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.threat_detected.is_(True)
            )
        ).scalar_one()
        or 0
    )
    dlp_events_count = (
        db.execute(
            select(func.count(RuntimeGatewayEvent.id)).where(
                RuntimeGatewayEvent.dlp_detected.is_(True)
            )
        ).scalar_one()
        or 0
    )
    avg_dur = (
        db.execute(select(func.avg(RuntimeGatewayEvent.total_duration_ms))).scalar_one() or 0.0
    )

    tool_exec_success = (
        db.execute(
            select(func.count(ToolExecutionRecord.id)).where(
                ToolExecutionRecord.execution_status == ToolExecutionStatus.SUCCESS.value
            )
        ).scalar_one()
        or 0
    )
    tool_exec_failed = (
        db.execute(
            select(func.count(ToolExecutionRecord.id)).where(
                ToolExecutionRecord.execution_status != ToolExecutionStatus.SUCCESS.value
            )
        ).scalar_one()
        or 0
    )
    pending_approvals = (
        db.execute(
            select(func.count(ApprovalRequest.id)).where(
                ApprovalRequest.status == ApprovalRequestStatus.PENDING.value
            )
        ).scalar_one()
        or 0
    )
    registered_tools = db.execute(select(func.count(RegisteredTool.id))).scalar_one() or 0
    active_tools = (
        db.execute(
            select(func.count(RegisteredTool.id)).where(RegisteredTool.is_active.is_(True))
        ).scalar_one()
        or 0
    )

    return RuntimeMetricsResponse(
        total_requests=int(total_requests),
        allowed_count=int(allowed_count),
        blocked_count=int(blocked_count),
        require_approval_count=int(require_approval_count),
        execution_failed_count=int(execution_failed_count),
        threat_events_count=int(threat_events_count),
        dlp_events_count=int(dlp_events_count),
        tool_executions_success=int(tool_exec_success),
        tool_executions_failed=int(tool_exec_failed),
        pending_approvals_count=int(pending_approvals),
        registered_tools_count=int(registered_tools),
        active_tools_count=int(active_tools),
        avg_total_duration_ms=round(float(avg_dur), 2),
        ollama_enabled=settings.ollama_enabled,
        generated_at=now,
    )


def list_gateway_events(
    db: Session,
    *,
    agent_id: str | None = None,
    outcome: GatewayOutcome | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[RuntimeGatewayEventResponse]:
    stmt = select(RuntimeGatewayEvent).order_by(
        RuntimeGatewayEvent.created_at.desc(), RuntimeGatewayEvent.id.desc()
    )
    if agent_id and agent_id.strip():
        stmt = stmt.where(RuntimeGatewayEvent.agent_id == agent_id.strip())
    if outcome is not None:
        stmt = stmt.where(RuntimeGatewayEvent.outcome == outcome.value)
    rows = db.execute(stmt.offset(max(0, offset)).limit(max(1, min(limit, 500)))).scalars().all()
    return [RuntimeGatewayEventResponse.model_validate(r) for r in rows]


def get_threat_summary(
    db: Session,
    *,
    agent_id: str | None = None,
    limit: int = 50,
) -> ThreatSummaryResponse:
    stmt = select(ThreatDetectionRecord).order_by(
        ThreatDetectionRecord.created_at.desc(), ThreatDetectionRecord.id.desc()
    )
    if agent_id and agent_id.strip():
        stmt = stmt.where(ThreatDetectionRecord.agent_id == agent_id.strip())
    all_rows = db.execute(stmt).scalars().all()

    by_severity: dict[str, int] = {}
    by_category: dict[str, int] = {}
    by_source: dict[str, int] = {}
    for row in all_rows:
        by_severity[row.severity] = by_severity.get(row.severity, 0) + 1
        by_category[row.threat_category] = by_category.get(row.threat_category, 0) + 1
        by_source[row.detection_source] = by_source.get(row.detection_source, 0) + 1

    return ThreatSummaryResponse(
        total_findings=len(all_rows),
        by_severity=by_severity,
        by_category=by_category,
        by_source=by_source,
        recent_findings=[
            ThreatDetectionRecordResponse.model_validate(r) for r in all_rows[: max(1, min(limit, 200))]
        ],
    )


def list_tool_executions(
    db: Session,
    *,
    agent_id: str | None = None,
    tool_name: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[ToolExecutionRecordResponse]:
    stmt = select(ToolExecutionRecord).order_by(
        ToolExecutionRecord.executed_at.desc(), ToolExecutionRecord.id.desc()
    )
    if agent_id and agent_id.strip():
        stmt = stmt.where(ToolExecutionRecord.agent_id == agent_id.strip())
    if tool_name and tool_name.strip():
        stmt = stmt.where(ToolExecutionRecord.tool_name == tool_name.strip().lower())
    rows = db.execute(stmt.offset(max(0, offset)).limit(max(1, min(limit, 500)))).scalars().all()
    return [ToolExecutionRecordResponse.model_validate(r) for r in rows]


def get_integrations_probe(
    db: Session,
    *,
    settings: Settings,
    started_at: float,
) -> MonitoringIntegrationsResponse:
    """
    Live non-secret infrastructure and runtime component probe.
    Distinguishes live connected components from disabled/unreachable optional services.
    """
    from app.services.health_service import get_database_health, get_service_health

    now = to_canonical_utc(utc_now())
    ensure_default_demo_tools_seeded(db)
    db.commit()

    api_health = get_service_health(settings=settings, started_at=started_at)
    db_status_code, db_health = get_database_health(db=db, settings=settings)

    total_tools = int(db.execute(select(func.count(RegisteredTool.id))).scalar_one() or 0)
    active_tools = int(
        db.execute(
            select(func.count(RegisteredTool.id)).where(RegisteredTool.is_active.is_(True))
        ).scalar_one()
        or 0
    )

    ollama_status = "NOT_CONFIGURED"
    ollama_detail = "Disabled by backend configuration (OLLAMA_ENABLED=false); deterministic rules active."
    if settings.ollama_enabled:
        try:
            resp = httpx.get(
                f"{settings.ollama_base_url.rstrip('/')}/api/tags",
                timeout=min(1.5, settings.ollama_timeout_seconds),
            )
            if resp.status_code == 200:
                ollama_status = "CONNECTED"
                ollama_detail = (
                    f"Reachable local Ollama daemon (model={settings.ollama_model}, advisory only)."
                )
            else:
                ollama_status = "DEGRADED"
                ollama_detail = f"Ollama responded with HTTP {resp.status_code}; deterministic rules govern."
        except httpx.HTTPError:
            ollama_status = "UNREACHABLE"
            ollama_detail = "Local Ollama daemon unreachable; deterministic threat detection remains active."

    services = [
        IntegrationProbeItemSchema(
            id="backend-api",
            name="AgentShield FastAPI Control Plane",
            category="BACKEND",
            status="CONNECTED" if api_health.status == "ok" else "DEGRADED",
            detail=f"Running ({settings.app_env}), uptime {api_health.uptime_seconds}s.",
            endpoint_label="/api/v1/health",
            checked_at=now,
        ),
        IntegrationProbeItemSchema(
            id="sqlite-database",
            name="SQLite Governance Store (SQLAlchemy + Alembic)",
            category="DATABASE",
            status="CONNECTED" if db_status_code == 200 else "DISCONNECTED",
            detail=f"Target: {db_health.database_target} | Latency: {db_health.latency_ms}ms",
            endpoint_label="/api/v1/health/database",
            checked_at=now,
        ),
        IntegrationProbeItemSchema(
            id="runtime-gateway",
            name="Runtime Security Gateway (Operator & PEP Enforcement)",
            category="SECURITY",
            status="CONNECTED",
            detail="12-step runtime enforcement pipeline online (identity, grant, threat, DLP, PDP, approval).",
            endpoint_label="/api/v1/gateway/operator-execute",
            checked_at=now,
        ),
        IntegrationProbeItemSchema(
            id="tool-registry",
            name="Controlled Demonstration Tool Registry",
            category="ORCHESTRATION",
            status="CONNECTED" if active_tools > 0 else "DEGRADED",
            detail=f"{active_tools} of {total_tools} registered allowlisted demo tools active.",
            endpoint_label="/api/v1/tools",
            checked_at=now,
        ),
        IntegrationProbeItemSchema(
            id="ollama-local",
            name="Local Ollama Threat Classifier (Optional Advisory)",
            category="LLM_RUNTIME",
            status=ollama_status,
            detail=ollama_detail,
            endpoint_label=settings.ollama_base_url,
            checked_at=now,
        ),
    ]

    return MonitoringIntegrationsResponse(
        environment=settings.app_env,
        overall_status="CONNECTED" if db_status_code == 200 else "DEGRADED",
        services=services,
        safe_posture={
            "appEnv": settings.app_env,
            "databaseTarget": db_health.database_target,
            "ollamaEnabled": settings.ollama_enabled,
            "ollamaModel": settings.ollama_model,
            "dlpDefaultPiiAction": settings.dlp_default_pii_action,
            "toolExecutionTimeoutSeconds": settings.tool_execution_timeout_seconds,
            "approvalTtlSeconds": settings.approval_ttl_seconds,
            "operatorJwtConfigured": bool(
                settings.operator_jwt_secret and len(settings.operator_jwt_secret) >= 32
            ),
            "activeRegisteredTools": active_tools,
        },
        checked_at=now,
    )
