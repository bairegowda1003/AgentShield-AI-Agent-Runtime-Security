from datetime import timedelta
import logging

from fastapi import HTTPException, status
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.base import utc_now
from app.models.agent import Agent, AgentTool
from app.models.approval import ApprovalRequest
from app.schemas.approval import ApprovalCreateRequest, ApprovalRequestResponse
from app.schemas.common import (
    ApprovalRequestStatus,
    AuditEventCategory,
    AuditOutcome,
    PolicyDecisionType,
)
from app.security.ed25519_identity import generate_entity_id, to_canonical_utc
from app.security.operator_auth import OperatorPrincipal
from app.services.audit_service import append_audit_event

logger = logging.getLogger("agentshield.approval")


def _expire_stale_pending(db: Session, *, now, target_id: str | None = None) -> int:
    """Transition expired PENDING approval requests to EXPIRED and record audit events."""
    stmt = select(ApprovalRequest).where(
        ApprovalRequest.status == ApprovalRequestStatus.PENDING.value,
        ApprovalRequest.expires_at <= now,
    )
    if target_id is not None:
        stmt = stmt.where(ApprovalRequest.id == target_id)

    stale_rows = db.execute(stmt).scalars().all()
    if not stale_rows:
        return 0

    expired_count = 0
    for row in stale_rows:
        res = db.execute(
            update(ApprovalRequest)
            .where(
                ApprovalRequest.id == row.id,
                ApprovalRequest.status == ApprovalRequestStatus.PENDING.value,
                ApprovalRequest.expires_at <= now,
            )
            .values(status=ApprovalRequestStatus.EXPIRED.value)
            .execution_options(synchronize_session=False)
        )
        if res.rowcount == 1:
            expired_count += 1
            append_audit_event(
                db,
                event_type="APPROVAL_EXPIRED",
                event_category=AuditEventCategory.APPROVAL_WORKFLOW,
                outcome=AuditOutcome.EXPIRED,
                actor_id="system",
                actor_type="SYSTEM",
                agent_id=row.agent_id,
                resource=row.requested_resource,
                request_id=row.request_id,
                details={
                    "approvalRequestId": row.id,
                    "toolId": row.tool_id,
                    "requestedAction": row.requested_action,
                    "policyDecisionId": row.policy_decision_id,
                },
            )
    if expired_count > 0:
        db.commit()
        db.expire_all()
    return expired_count


def create_approval_request_for_decision(
    db: Session,
    *,
    agent_id: str,
    tool_id: str,
    tool_name: str,
    requested_action: str,
    requested_resource: str,
    requested_scope: str,
    request_context: dict[str, str],
    policy_decision_id: str,
    matched_policy_key: str | None,
    matched_rule_id: str | None,
    reason: str,
    requested_by: str,
    request_id: str,
    ttl_seconds: int = 900,
    now=None,
) -> ApprovalRequest:
    current = to_canonical_utc(now or utc_now())
    approval = ApprovalRequest(
        id=generate_entity_id("apr"),
        agent_id=agent_id,
        tool_id=tool_id,
        tool_name=tool_name,
        requested_action=requested_action,
        requested_resource=requested_resource,
        requested_scope=requested_scope,
        request_context=dict(request_context),
        policy_decision_id=policy_decision_id,
        matched_policy_key=matched_policy_key,
        matched_rule_id=matched_rule_id,
        reason=reason[:500],
        requested_by=requested_by[:120],
        request_id=request_id[:64],
        status=ApprovalRequestStatus.PENDING.value,
        expires_at=current + timedelta(seconds=ttl_seconds),
    )
    db.add(approval)
    db.flush()
    append_audit_event(
        db,
        event_type="APPROVAL_CREATED",
        event_category=AuditEventCategory.APPROVAL_WORKFLOW,
        outcome=AuditOutcome.REQUIRE_APPROVAL,
        actor_id=requested_by,
        actor_type="OPERATOR" if requested_by.startswith("opr_") else "PEP_SERVICE",
        agent_id=agent_id,
        resource=requested_resource,
        request_id=request_id,
        details={
            "approvalRequestId": approval.id,
            "toolId": tool_id,
            "toolName": tool_name,
            "requestedAction": requested_action,
            "requestedScope": requested_scope,
            "policyDecisionId": policy_decision_id,
            "matchedPolicyKey": matched_policy_key,
            "matchedRuleId": matched_rule_id,
        },
        occurred_at=current,
    )
    return approval


def create_manual_approval_request(
    db: Session,
    settings: Settings,
    payload: ApprovalCreateRequest,
    *,
    requested_by: str,
    request_id: str,
) -> ApprovalRequestResponse:
    agent = db.execute(select(Agent).where(Agent.id == payload.agent_id)).scalar_one_or_none()
    if agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Agent '{payload.agent_id}' not found.",
        )
    agent_tool = db.execute(
        select(AgentTool).where(
            AgentTool.agent_id == agent.id,
            or_(AgentTool.id == payload.tool_id, AgentTool.tool_name == payload.tool_id.lower()),
        )
    ).scalar_one_or_none()
    if agent_tool is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tool '{payload.tool_id}' is not registered for agent '{agent.id}'.",
        )

    now = to_canonical_utc(utc_now())
    ttl = payload.expires_in_seconds or settings.approval_ttl_seconds
    synthetic_dec_id = generate_entity_id("dec")
    approval = create_approval_request_for_decision(
        db,
        agent_id=agent.id,
        tool_id=agent_tool.id,
        tool_name=agent_tool.tool_name,
        requested_action=payload.requested_action.value,
        requested_resource=payload.requested_resource,
        requested_scope=payload.requested_scope,
        request_context=payload.context,
        policy_decision_id=synthetic_dec_id,
        matched_policy_key=None,
        matched_rule_id=None,
        reason=payload.reason,
        requested_by=requested_by,
        request_id=request_id,
        ttl_seconds=ttl,
        now=now,
    )
    db.commit()
    db.refresh(approval)
    return ApprovalRequestResponse.model_validate(approval)


def list_approvals(
    db: Session,
    *,
    status_filter: ApprovalRequestStatus | None = None,
    agent_id: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[ApprovalRequestResponse]:
    now = to_canonical_utc(utc_now())
    _expire_stale_pending(db, now=now)

    stmt = select(ApprovalRequest).order_by(ApprovalRequest.created_at.desc(), ApprovalRequest.id.desc())
    if status_filter is not None:
        stmt = stmt.where(ApprovalRequest.status == status_filter.value)
    if agent_id and agent_id.strip():
        stmt = stmt.where(ApprovalRequest.agent_id == agent_id.strip())
    stmt = stmt.offset(max(0, offset)).limit(max(1, min(limit, 500)))
    rows = db.execute(stmt).scalars().all()
    return [ApprovalRequestResponse.model_validate(r) for r in rows]


def list_approval_history(
    db: Session,
    *,
    agent_id: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[ApprovalRequestResponse]:
    now = to_canonical_utc(utc_now())
    _expire_stale_pending(db, now=now)

    stmt = (
        select(ApprovalRequest)
        .where(
            ApprovalRequest.status.in_(
                [
                    ApprovalRequestStatus.APPROVED.value,
                    ApprovalRequestStatus.DENIED.value,
                    ApprovalRequestStatus.EXPIRED.value,
                    ApprovalRequestStatus.CANCELLED.value,
                ]
            )
        )
        .order_by(ApprovalRequest.updated_at.desc(), ApprovalRequest.id.desc())
    )
    if agent_id and agent_id.strip():
        stmt = stmt.where(ApprovalRequest.agent_id == agent_id.strip())
    stmt = stmt.offset(max(0, offset)).limit(max(1, min(limit, 500)))
    rows = db.execute(stmt).scalars().all()
    return [ApprovalRequestResponse.model_validate(r) for r in rows]


def get_approval(db: Session, approval_id: str) -> ApprovalRequestResponse:
    now = to_canonical_utc(utc_now())
    _expire_stale_pending(db, now=now, target_id=approval_id)
    row = db.get(ApprovalRequest, approval_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Approval request '{approval_id}' not found.",
        )
    return ApprovalRequestResponse.model_validate(row)


def decide_approval(
    db: Session,
    *,
    approval_id: str,
    approve: bool,
    operator: OperatorPrincipal,
    reason: str,
    request_id: str,
) -> ApprovalRequestResponse:
    row = db.get(ApprovalRequest, approval_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Approval request '{approval_id}' not found.",
        )

    if row.requested_by == operator.operator_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operators cannot approve or deny their own approval requests.",
        )

    now = to_canonical_utc(utc_now())
    _expire_stale_pending(db, now=now, target_id=approval_id)
    db.refresh(row)

    if row.status == ApprovalRequestStatus.EXPIRED.value:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Approval request has expired and cannot be decided.",
        )
    if row.status != ApprovalRequestStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Approval request is already finalized with status '{row.status}'.",
        )

    next_status = ApprovalRequestStatus.APPROVED if approve else ApprovalRequestStatus.DENIED
    res = db.execute(
        update(ApprovalRequest)
        .where(
            ApprovalRequest.id == row.id,
            ApprovalRequest.status == ApprovalRequestStatus.PENDING.value,
            ApprovalRequest.expires_at > now,
        )
        .values(
            status=next_status.value,
            decided_by=operator.operator_id,
            decided_by_username=operator.username,
            decision_reason=reason,
            decided_at=now,
        )
        .execution_options(synchronize_session=False)
    )
    if res.rowcount != 1:
        db.rollback()
        latest = db.get(ApprovalRequest, approval_id)
        if latest is not None and latest.status == ApprovalRequestStatus.EXPIRED.value:
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Approval request expired before decision completed.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approval request was already decided by a concurrent operator.",
        )

    append_audit_event(
        db,
        event_type="APPROVAL_APPROVED" if approve else "APPROVAL_DENIED",
        event_category=AuditEventCategory.APPROVAL_WORKFLOW,
        outcome=AuditOutcome.APPROVED if approve else AuditOutcome.DENIED,
        actor_id=operator.operator_id,
        actor_type="OPERATOR",
        agent_id=row.agent_id,
        resource=row.requested_resource,
        request_id=request_id,
        details={
            "approvalRequestId": row.id,
            "toolId": row.tool_id,
            "requestedAction": row.requested_action,
            "requestedScope": row.requested_scope,
            "decisionReason": reason,
            "decidedByUsername": operator.username,
        },
        occurred_at=now,
    )
    db.commit()
    db.expire_all()
    updated = db.get(ApprovalRequest, approval_id)
    assert updated is not None
    return ApprovalRequestResponse.model_validate(updated)


def cancel_approval(
    db: Session,
    *,
    approval_id: str,
    operator: OperatorPrincipal,
    reason: str,
    request_id: str,
) -> ApprovalRequestResponse:
    row = db.get(ApprovalRequest, approval_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Approval request '{approval_id}' not found.",
        )
    now = to_canonical_utc(utc_now())
    _expire_stale_pending(db, now=now, target_id=approval_id)
    db.refresh(row)
    if row.status != ApprovalRequestStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel approval request in status '{row.status}'.",
        )

    res = db.execute(
        update(ApprovalRequest)
        .where(
            ApprovalRequest.id == row.id,
            ApprovalRequest.status == ApprovalRequestStatus.PENDING.value,
        )
        .values(
            status=ApprovalRequestStatus.CANCELLED.value,
            decided_by=operator.operator_id,
            decided_by_username=operator.username,
            decision_reason=reason,
            decided_at=now,
        )
        .execution_options(synchronize_session=False)
    )
    if res.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approval request was already finalized.",
        )

    append_audit_event(
        db,
        event_type="APPROVAL_CANCELLED",
        event_category=AuditEventCategory.APPROVAL_WORKFLOW,
        outcome=AuditOutcome.CANCELLED,
        actor_id=operator.operator_id,
        actor_type="OPERATOR",
        agent_id=row.agent_id,
        resource=row.requested_resource,
        request_id=request_id,
        details={"approvalRequestId": row.id, "reason": reason},
        occurred_at=now,
    )
    db.commit()
    db.expire_all()
    updated = db.get(ApprovalRequest, approval_id)
    assert updated is not None
    return ApprovalRequestResponse.model_validate(updated)


def consume_approved_request_for_evaluation(
    db: Session,
    *,
    approval_request_id: str,
    agent_id: str,
    tool_id: str,
    requested_action: str,
    requested_resource: str,
    requested_scope: str,
    decision_id: str,
    request_id: str,
    now,
) -> tuple[PolicyDecisionType, str, str]:
    """
    Validate strict request binding and atomically consume an APPROVED request once.
    Never called before identity verification, tool authorization, and policy DENY checks.
    """
    row = db.get(ApprovalRequest, approval_request_id)
    if row is None:
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_NOT_FOUND",
            f"Approval request '{approval_request_id}' does not exist; fail-closed DENY applied.",
        )

    # Strict binding to original request tuple
    if (
        row.agent_id != agent_id
        or row.tool_id != tool_id
        or row.requested_action != requested_action
        or row.requested_resource != requested_resource
        or row.requested_scope != requested_scope.strip().lower()
    ):
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_BINDING_MISMATCH",
            "Approval request is bound to a different agent, tool, action, resource, or scope.",
        )

    if row.status == ApprovalRequestStatus.DENIED.value:
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_DENIED",
            "Referenced approval request was explicitly denied by an operator.",
        )
    if row.status == ApprovalRequestStatus.CANCELLED.value:
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_CANCELLED",
            "Referenced approval request was cancelled.",
        )
    if row.status == ApprovalRequestStatus.EXPIRED.value or to_canonical_utc(row.expires_at) <= now:
        if row.status in (ApprovalRequestStatus.PENDING.value, ApprovalRequestStatus.APPROVED.value):
            db.execute(
                update(ApprovalRequest)
                .where(
                    ApprovalRequest.id == row.id,
                    ApprovalRequest.status.in_(
                        [ApprovalRequestStatus.PENDING.value, ApprovalRequestStatus.APPROVED.value]
                    ),
                )
                .values(status=ApprovalRequestStatus.EXPIRED.value)
                .execution_options(synchronize_session=False)
            )
            append_audit_event(
                db,
                event_type="APPROVAL_EXPIRED",
                event_category=AuditEventCategory.APPROVAL_WORKFLOW,
                outcome=AuditOutcome.EXPIRED,
                actor_id="system",
                actor_type="SYSTEM",
                agent_id=agent_id,
                resource=requested_resource,
                request_id=request_id,
                details={"approvalRequestId": row.id, "decisionId": decision_id},
                occurred_at=now,
            )
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_EXPIRED",
            "Referenced approval request has expired.",
        )

    if row.status == ApprovalRequestStatus.PENDING.value:
        return (
            PolicyDecisionType.REQUIRE_APPROVAL,
            "APPROVAL_PENDING",
            "Referenced approval request is still awaiting operator decision.",
        )

    if row.status != ApprovalRequestStatus.APPROVED.value:
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_INVALID_STATE",
            f"Approval request status '{row.status}' cannot authorize execution.",
        )

    consume_res = db.execute(
        update(ApprovalRequest)
        .where(
            ApprovalRequest.id == row.id,
            ApprovalRequest.status == ApprovalRequestStatus.APPROVED.value,
            ApprovalRequest.consumed_at.is_(None),
            ApprovalRequest.expires_at > now,
        )
        .values(
            consumed_by_decision_id=decision_id,
            consumed_at=now,
        )
        .execution_options(synchronize_session=False)
    )
    if consume_res.rowcount != 1:
        return (
            PolicyDecisionType.DENY,
            "APPROVAL_REPLAY_OR_EXPIRED",
            "Approval request has already been consumed or expired; replay prevented.",
        )

    append_audit_event(
        db,
        event_type="APPROVAL_CONSUMED",
        event_category=AuditEventCategory.APPROVAL_WORKFLOW,
        outcome=AuditOutcome.ALLOWED,
        actor_id=row.decided_by or "operator",
        actor_type="OPERATOR",
        agent_id=agent_id,
        resource=requested_resource,
        request_id=request_id,
        details={
            "approvalRequestId": row.id,
            "decisionId": decision_id,
            "decidedBy": row.decided_by,
        },
        occurred_at=now,
    )
    return (
        PolicyDecisionType.ALLOW,
        "APPROVED_BY_HUMAN_OPERATOR",
        (
            f"Authorized once via human operator approval '{row.id}' "
            f"(decided by {row.decided_by_username or row.decided_by})."
        ),
    )
