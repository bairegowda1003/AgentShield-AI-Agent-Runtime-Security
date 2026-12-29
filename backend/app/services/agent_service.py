from datetime import timedelta
import hmac
import logging
import math

from fastapi import HTTPException, status
from sqlalchemy import case, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import Settings
from app.db.base import utc_now
from app.models.agent import (
    Agent,
    AgentIdentityChallenge,
    AgentLifecycleEvent,
    AgentTool,
)
from app.schemas.agent import (
    AgentDetailResponse,
    AgentLifecycleEventResponse,
    AgentRegisterRequest,
    AgentResponse,
    AgentRotateKeyRequest,
    AgentToolManifestItem,
    AgentUpdateRequest,
    AgentVerifyRequest,
    ChallengeResponse,
    compute_tool_scope_assignments,
)
from app.schemas.common import (
    AgentIdentityStatus,
    AgentLifecycleAction,
    AgentStatus,
    AuditEventCategory,
    AuditOutcome,
    ChallengePurpose,
    ChallengeStatus,
    RiskTier,
    ToolAuthorizationStatus,
    VerificationMethod,
)
from app.services.audit_service import append_audit_event
from app.security.ed25519_identity import (
    build_challenge_message,
    build_rotation_bind_message,
    generate_challenge_nonce,
    generate_entity_id,
    parse_and_canonicalize_ed25519_public_key,
    sha256_hex,
    to_canonical_utc,
    verify_ed25519_signature,
)

logger = logging.getLogger("agentshield.agents")


def _extract_permissions(tools: list[AgentTool]) -> list[str]:
    ordered: list[str] = []
    seen: set[str] = set()
    for tool in tools:
        for raw_scope in tool.permission_scope.split(","):
            scope = raw_scope.strip()
            if scope and scope not in seen:
                seen.add(scope)
                ordered.append(scope)
    return ordered


def _build_tool_rows(
    agent_id: str,
    assigned_tools: list[str],
    requested_permissions: list[str],
) -> list[AgentTool]:
    """
    Persist requested tool manifests as REQUESTED only without silent truncation.
    Registration never grants runtime tool authorization automatically.
    """
    try:
        assignments = compute_tool_scope_assignments(assigned_tools, requested_permissions)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    return [
        AgentTool(
            id=generate_entity_id("tool"),
            agent_id=agent_id,
            tool_name=tool_name,
            permission_scope=scope_value,
            authorization_status=ToolAuthorizationStatus.REQUESTED.value,
        )
        for tool_name, scope_value in assignments
    ]


def to_agent_response(agent: Agent) -> AgentResponse:
    return AgentResponse(
        id=agent.id,
        slug=agent.slug,
        name=agent.name,
        owner=agent.owner,
        department=agent.department,
        model_provider=agent.model_provider,
        model_name=agent.model_name,
        model=agent.model,
        endpoint=agent.endpoint,
        purpose=agent.purpose,
        status=AgentStatus(agent.status),
        verification_method=VerificationMethod(agent.verification_method),
        public_key_pem=agent.public_key_pem,
        identity_status=AgentIdentityStatus(agent.identity_status),
        identity_verified=agent.identity_verified,
        identity_fingerprint=agent.identity_fingerprint,
        risk_tier=RiskTier(agent.risk_tier),
        assigned_tools=[t.tool_name for t in agent.tools],
        requested_permissions=_extract_permissions(agent.tools),
        permissions_summary=agent.permissions_summary,
        requests_today=agent.requests_today,
        blocked_today=agent.blocked_today,
        is_demo=agent.is_demo,
        verified_at=agent.verified_at,
        suspended_at=agent.suspended_at,
        revoked_at=agent.revoked_at,
        created_at=agent.created_at,
        last_seen_at=agent.last_seen_at,
    )


def to_agent_detail_response(agent: Agent) -> AgentDetailResponse:
    base = to_agent_response(agent)
    return AgentDetailResponse(
        **base.model_dump(),
        tool_manifest=[
            AgentToolManifestItem(
                id=t.id,
                tool_name=t.tool_name,
                permission_scope=t.permission_scope,
                authorization_status=ToolAuthorizationStatus(t.authorization_status),
                created_at=t.created_at,
            )
            for t in agent.tools
        ],
        lifecycle_events=[
            AgentLifecycleEventResponse(
                id=ev.id,
                from_status=AgentStatus(ev.from_status) if ev.from_status else None,
                to_status=AgentStatus(ev.to_status),
                action=ev.action,
                reason=ev.reason,
                actor=ev.actor,
                created_at=ev.created_at,
            )
            for ev in agent.lifecycle_events
        ],
    )


def _get_agent_or_404(db: Session, agent_id: str, *, include_events: bool = False) -> Agent:
    stmt = select(Agent).where(Agent.id == agent_id).options(selectinload(Agent.tools))
    if include_events:
        stmt = stmt.options(selectinload(Agent.lifecycle_events))
    agent = db.execute(stmt).scalar_one_or_none()
    if agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Agent '{agent_id}' not found.",
        )
    return agent


def _append_lifecycle_event(
    db: Session,
    *,
    agent_id: str,
    from_status: str | None,
    to_status: str,
    action: AgentLifecycleAction,
    reason: str,
    actor: str,
) -> None:
    db.add(
        AgentLifecycleEvent(
            id=generate_entity_id("alc"),
            agent_id=agent_id,
            from_status=from_status,
            to_status=to_status,
            action=action.value,
            reason=reason,
            actor=actor,
        )
    )


def register_agent(db: Session, payload: AgentRegisterRequest) -> AgentResponse:
    _, canonical_pem, fingerprint = parse_and_canonicalize_ed25519_public_key(payload.public_key_pem)

    existing_slug = db.execute(
        select(Agent.id).where(Agent.slug == payload.slug)
    ).scalar_one_or_none()
    if existing_slug is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Agent slug '{payload.slug}' is already registered.",
        )

    existing_fp = db.execute(
        select(Agent.id).where(Agent.identity_fingerprint == fingerprint)
    ).scalar_one_or_none()
    if existing_fp is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Submitted public key fingerprint is already bound to another registered agent.",
        )

    now = to_canonical_utc(utc_now())
    agent_id = generate_entity_id("agt")
    agent = Agent(
        id=agent_id,
        slug=payload.slug,
        name=payload.name,
        owner=payload.owner,
        department=payload.department,
        model_provider=payload.model_provider,
        model_name=payload.model_name,
        model=f"{payload.model_name} ({payload.model_provider})",
        endpoint=payload.endpoint,
        purpose=payload.purpose,
        status=AgentStatus.PENDING_VERIFICATION.value,
        verification_method=payload.verification_method.value,
        public_key_pem=canonical_pem,
        identity_status=AgentIdentityStatus.PENDING.value,
        identity_verified=False,
        identity_fingerprint=fingerprint,
        risk_tier=payload.risk_tier.value,
        permissions_summary=payload.permissions_summary,
        requests_today=0,
        blocked_today=0,
        is_demo=False,
        last_seen_at=now,
    )
    agent.tools = _build_tool_rows(agent_id, payload.assigned_tools, payload.requested_permissions)
    db.add(agent)
    _append_lifecycle_event(
        db,
        agent_id=agent_id,
        from_status=None,
        to_status=AgentStatus.PENDING_VERIFICATION.value,
        action=AgentLifecycleAction.REGISTERED,
        reason="Registered Ed25519 workload identity; awaiting cryptographic challenge proof.",
        actor="self-registration",
    )

    try:
        db.flush()
        append_audit_event(
            db,
            event_type="AGENT_REGISTERED",
            event_category=AuditEventCategory.AGENT_IDENTITY,
            outcome=AuditOutcome.SUCCESS,
            actor_id="self-registration",
            actor_type="AGENT",
            agent_id=agent_id,
            resource=payload.slug,
            details={"slug": payload.slug, "riskTier": payload.risk_tier.value},
            occurred_at=now,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate agent slug or public key fingerprint conflict.",
        ) from exc

    logger.info("Registered agent id=%s slug=%s status=PENDING_VERIFICATION", agent_id, payload.slug)
    reloaded = _get_agent_or_404(db, agent_id)
    return to_agent_response(reloaded)


def list_agents(
    db: Session,
    *,
    search: str | None = None,
    status_filter: AgentStatus | None = None,
    identity_status_filter: AgentIdentityStatus | None = None,
    risk_tier_filter: RiskTier | None = None,
) -> list[AgentResponse]:
    stmt = (
        select(Agent)
        .options(selectinload(Agent.tools))
        .order_by(Agent.created_at.desc(), Agent.id.asc())
    )
    if status_filter is not None:
        stmt = stmt.where(Agent.status == status_filter.value)
    if identity_status_filter is not None:
        stmt = stmt.where(Agent.identity_status == identity_status_filter.value)
    if risk_tier_filter is not None:
        stmt = stmt.where(Agent.risk_tier == risk_tier_filter.value)
    if search and search.strip():
        q = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Agent.id).like(q),
                func.lower(Agent.slug).like(q),
                func.lower(Agent.name).like(q),
                func.lower(Agent.owner).like(q),
            )
        )

    agents = db.execute(stmt).scalars().all()
    return [to_agent_response(agent) for agent in agents]


def get_agent_detail(db: Session, agent_id: str) -> AgentDetailResponse:
    agent = _get_agent_or_404(db, agent_id, include_events=True)
    return to_agent_detail_response(agent)


def update_agent_metadata(
    db: Session,
    agent_id: str,
    payload: AgentUpdateRequest,
) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status == AgentStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Revoked agents are permanently frozen and cannot be modified.",
        )

    if payload.name is not None:
        agent.name = payload.name.strip()
    if payload.purpose is not None:
        agent.purpose = payload.purpose.strip()
    if payload.owner is not None:
        agent.owner = payload.owner.strip()
    if payload.department is not None:
        agent.department = payload.department.strip()
    if payload.model_provider is not None:
        agent.model_provider = payload.model_provider.strip()
    if payload.model_name is not None:
        agent.model_name = payload.model_name.strip()
    agent.model = f"{agent.model_name} ({agent.model_provider})"
    if "endpoint" in payload.model_fields_set:
        agent.endpoint = payload.endpoint
    if payload.permissions_summary is not None:
        agent.permissions_summary = payload.permissions_summary.strip()
    if payload.risk_tier is not None:
        agent.risk_tier = payload.risk_tier.value

    if payload.assigned_tools is not None or payload.requested_permissions is not None:
        next_tools = (
            payload.assigned_tools
            if payload.assigned_tools is not None
            else [t.tool_name for t in agent.tools]
        )
        next_scopes = (
            payload.requested_permissions
            if payload.requested_permissions is not None
            else _extract_permissions(agent.tools)
        )
        agent.tools.clear()
        db.flush()
        agent.tools.extend(_build_tool_rows(agent.id, next_tools, next_scopes))

    agent.last_seen_at = to_canonical_utc(utc_now())
    _append_lifecycle_event(
        db,
        agent_id=agent.id,
        from_status=agent.status,
        to_status=agent.status,
        action=AgentLifecycleAction.UPDATED,
        reason="Updated non-identity agent metadata and requested manifest.",
        actor="metadata-api",
    )
    append_audit_event(
        db,
        event_type="AGENT_METADATA_UPDATED",
        event_category=AuditEventCategory.AGENT_IDENTITY,
        outcome=AuditOutcome.SUCCESS,
        actor_id="operator-admin",
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=agent.slug,
        details={"riskTier": agent.risk_tier, "department": agent.department},
    )
    db.commit()
    return to_agent_response(_get_agent_or_404(db, agent.id))


def create_agent_challenge(
    db: Session,
    settings: Settings,
    agent_id: str,
    *,
    purpose: ChallengePurpose = ChallengePurpose.VERIFY_IDENTITY,
) -> ChallengeResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status in (
        AgentStatus.REVOKED.value,
        AgentStatus.SUSPENDED.value,
        AgentStatus.INACTIVE.value,
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot issue identity challenge while agent status is '{agent.status}'.",
        )

    if purpose == ChallengePurpose.KEY_ROTATION and (
        agent.status != AgentStatus.ACTIVE.value or not agent.identity_verified
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Self-service KEY_ROTATION challenge requires an ACTIVE verified agent.",
        )

    now = to_canonical_utc(utc_now())
    active_challenges = db.execute(
        select(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.agent_id == agent.id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
            AgentIdentityChallenge.expires_at >= now,
        )
        .order_by(AgentIdentityChallenge.expires_at.asc())
    ).scalars().all()

    if len(active_challenges) >= settings.challenge_max_active_pending:
        earliest_exp = to_canonical_utc(active_challenges[0].expires_at)
        retry_after = max(1, math.ceil((earliest_exp - now).total_seconds()))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
            detail=(
                "Maximum active unexpired challenges reached for this agent; "
                "complete an existing challenge or retry after expiry."
            ),
        )

    challenge_id = generate_entity_id("chl")
    nonce = generate_challenge_nonce()
    issued_at = now
    expires_at = issued_at + timedelta(seconds=settings.challenge_ttl_seconds)
    challenge_msg = build_challenge_message(
        purpose=purpose.value,
        challenge_id=challenge_id,
        agent_id=agent.id,
        expected_fingerprint=agent.identity_fingerprint,
        issued_at=issued_at,
        expires_at=expires_at,
        nonce=nonce,
    )

    row = AgentIdentityChallenge(
        id=challenge_id,
        agent_id=agent.id,
        purpose=purpose.value,
        challenge_sha256=sha256_hex(challenge_msg),
        nonce_sha256=sha256_hex(nonce),
        expected_fingerprint=agent.identity_fingerprint,
        status=ChallengeStatus.PENDING.value,
        failed_attempts=0,
        max_attempts=settings.challenge_max_attempts,
        issued_at=issued_at,
        expires_at=expires_at,
        consumed_at=None,
    )
    db.add(row)
    db.commit()

    return ChallengeResponse(
        challenge_id=challenge_id,
        agent_id=agent.id,
        purpose=purpose,
        algorithm="Ed25519",
        challenge=challenge_msg,
        expected_fingerprint=agent.identity_fingerprint,
        issued_at=issued_at,
        expires_at=expires_at,
    )


def _persist_expiry_and_raise(
    db: Session,
    *,
    challenge_id: str,
    agent_id: str,
    now,
) -> None:
    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.id == challenge_id,
            AgentIdentityChallenge.agent_id == agent_id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
            AgentIdentityChallenge.expires_at < now,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    append_audit_event(
        db,
        event_type="AGENT_VERIFIED",
        event_category=AuditEventCategory.AGENT_IDENTITY,
        outcome=AuditOutcome.SUCCESS,
        actor_id=fresh_agent.id,
        actor_type="AGENT",
        agent_id=fresh_agent.id,
        resource=fresh_agent.slug,
        details={"challengeId": challenge_row.id, "fromStatus": from_status, "toStatus": fresh_agent.status},
        occurred_at=now,
    )
    db.commit()
    db.expire_all()
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Identity challenge has expired; request a fresh challenge.",
    )


def _record_failed_attempt_and_raise(
    db: Session,
    *,
    challenge_id: str,
    agent_id: str,
    now,
    detail: str,
) -> None:
    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.id == challenge_id,
            AgentIdentityChallenge.agent_id == agent_id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
            AgentIdentityChallenge.expires_at >= now,
        )
        .values(
            failed_attempts=AgentIdentityChallenge.failed_attempts + 1,
            status=case(
                (
                    AgentIdentityChallenge.failed_attempts + 1 >= AgentIdentityChallenge.max_attempts,
                    ChallengeStatus.REJECTED.value,
                ),
                else_=AgentIdentityChallenge.status,
            ),
            consumed_at=case(
                (
                    AgentIdentityChallenge.failed_attempts + 1 >= AgentIdentityChallenge.max_attempts,
                    now,
                ),
                else_=AgentIdentityChallenge.consumed_at,
            ),
        )
        .execution_options(synchronize_session=False)
    )
    db.commit()
    db.expire_all()
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
    )


def _prevalidate_challenge(
    db: Session,
    *,
    agent: Agent,
    challenge_id: str,
    challenge_text: str,
    expected_purpose: ChallengePurpose,
    now,
) -> AgentIdentityChallenge:
    expired_res = db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.id == challenge_id,
            AgentIdentityChallenge.agent_id == agent.id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
            AgentIdentityChallenge.expires_at < now,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    if expired_res.rowcount == 1:
        db.commit()
        db.expire_all()
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Identity challenge has expired; request a fresh challenge.",
        )

    row = db.execute(
        select(AgentIdentityChallenge).where(
            AgentIdentityChallenge.id == challenge_id,
            AgentIdentityChallenge.agent_id == agent.id,
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Challenge does not exist for this agent.",
        )

    if row.purpose != expected_purpose.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Challenge purpose '{row.purpose}' does not match '{expected_purpose.value}'.",
        )

    if row.status == ChallengeStatus.EXPIRED.value:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Identity challenge has expired; request a fresh challenge.",
        )

    if to_canonical_utc(row.expires_at) < now:
        _persist_expiry_and_raise(db, challenge_id=row.id, agent_id=agent.id, now=now)

    if row.status in (ChallengeStatus.CONSUMED.value, ChallengeStatus.REJECTED.value):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Challenge cannot be reused (current status: {row.status}).",
        )

    if row.failed_attempts >= row.max_attempts:
        db.execute(
            update(AgentIdentityChallenge)
            .where(
                AgentIdentityChallenge.id == row.id,
                AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
            )
            .values(status=ChallengeStatus.REJECTED.value, consumed_at=now)
            .execution_options(synchronize_session=False)
        )
        db.commit()
        db.expire_all()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Challenge exceeded maximum failed verification attempts.",
        )

    if not hmac.compare_digest(sha256_hex(challenge_text), row.challenge_sha256):
        _record_failed_attempt_and_raise(
            db,
            challenge_id=row.id,
            agent_id=agent.id,
            now=now,
            detail="Submitted challenge payload failed integrity verification.",
        )

    if not hmac.compare_digest(row.expected_fingerprint, agent.identity_fingerprint):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Challenge is bound to an outdated public key fingerprint.",
        )

    return row


def _atomic_consume_challenge(
    db: Session,
    *,
    challenge_id: str,
    agent_id: str,
    now,
) -> None:
    consume_res = db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.id == challenge_id,
            AgentIdentityChallenge.agent_id == agent_id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
            AgentIdentityChallenge.consumed_at.is_(None),
            AgentIdentityChallenge.expires_at >= now,
        )
        .values(status=ChallengeStatus.CONSUMED.value, consumed_at=now)
        .execution_options(synchronize_session=False)
    )
    if consume_res.rowcount == 1:
        db.expire_all()
        return

    db.rollback()
    latest = db.execute(
        select(AgentIdentityChallenge).where(
            AgentIdentityChallenge.id == challenge_id,
            AgentIdentityChallenge.agent_id == agent_id,
        )
    ).scalar_one_or_none()
    if latest is not None and (
        latest.status == ChallengeStatus.EXPIRED.value or to_canonical_utc(latest.expires_at) < now
    ):
        _persist_expiry_and_raise(db, challenge_id=challenge_id, agent_id=agent_id, now=now)
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Challenge already consumed or invalidated by a concurrent request.",
    )


def verify_agent_challenge(
    db: Session,
    agent_id: str,
    payload: AgentVerifyRequest,
) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status in (AgentStatus.REVOKED.value, AgentStatus.SUSPENDED.value, AgentStatus.INACTIVE.value):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Agents in '{agent.status}' status cannot verify identity.",
        )

    now = to_canonical_utc(utc_now())
    challenge_row = _prevalidate_challenge(
        db,
        agent=agent,
        challenge_id=payload.challenge_id,
        challenge_text=payload.challenge,
        expected_purpose=ChallengePurpose.VERIFY_IDENTITY,
        now=now,
    )

    if not verify_ed25519_signature(agent.public_key_pem, payload.signature, payload.challenge):
        _record_failed_attempt_and_raise(
            db,
            challenge_id=challenge_row.id,
            agent_id=agent.id,
            now=now,
            detail="Ed25519 cryptographic signature verification failed.",
        )

    _atomic_consume_challenge(
        db,
        challenge_id=challenge_row.id,
        agent_id=agent.id,
        now=now,
    )

    # Re-read agent status atomically in case a concurrent lifecycle change happened.
    fresh_agent = _get_agent_or_404(db, agent_id)
    if fresh_agent.status in (AgentStatus.REVOKED.value, AgentStatus.SUSPENDED.value):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Agent status changed to '{fresh_agent.status}' during verification.",
        )

    from_status = fresh_agent.status
    fresh_agent.identity_status = AgentIdentityStatus.VERIFIED.value
    fresh_agent.identity_verified = True
    fresh_agent.verified_at = now
    fresh_agent.last_seen_at = now

    if from_status == AgentStatus.PENDING_VERIFICATION.value:
        fresh_agent.status = AgentStatus.ACTIVE.value
        _append_lifecycle_event(
            db,
            agent_id=fresh_agent.id,
            from_status=from_status,
            to_status=AgentStatus.ACTIVE.value,
            action=AgentLifecycleAction.VERIFIED,
            reason=f"Ed25519 proof verified on challenge {challenge_row.id}; agent activated.",
            actor="cryptographic-verifier",
        )
    else:
        _append_lifecycle_event(
            db,
            agent_id=fresh_agent.id,
            from_status=from_status,
            to_status=fresh_agent.status,
            action=AgentLifecycleAction.VERIFIED,
            reason=f"Ed25519 key possession re-verified on challenge {challenge_row.id}.",
            actor="cryptographic-verifier",
        )

    # Clean up remaining open verification challenges for this agent after successful activation.
    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.agent_id == fresh_agent.id,
            AgentIdentityChallenge.purpose == ChallengePurpose.VERIFY_IDENTITY.value,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    append_audit_event(
        db,
        event_type="AGENT_VERIFIED",
        event_category=AuditEventCategory.AGENT_IDENTITY,
        outcome=AuditOutcome.SUCCESS,
        actor_id=fresh_agent.id,
        actor_type="AGENT",
        agent_id=fresh_agent.id,
        resource=fresh_agent.slug,
        details={"challengeId": challenge_row.id, "fromStatus": from_status, "toStatus": fresh_agent.status},
        occurred_at=now,
    )
    db.commit()
    logger.info("Verified Ed25519 identity for agent id=%s", fresh_agent.id)
    return to_agent_response(_get_agent_or_404(db, fresh_agent.id))


def rotate_agent_key(
    db: Session,
    agent_id: str,
    payload: AgentRotateKeyRequest,
) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status != AgentStatus.ACTIVE.value or not agent.identity_verified:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Self-service key rotation requires an ACTIVE verified agent; "
                "use admin recovery for lost keys or register a new agent if compromised."
            ),
        )

    _, new_canonical_pem, new_fingerprint = parse_and_canonicalize_ed25519_public_key(
        payload.new_public_key_pem
    )
    if hmac.compare_digest(new_fingerprint, agent.identity_fingerprint):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Replacement public key must differ from the currently active key.",
        )

    duplicate_key = db.execute(
        select(Agent.id).where(
            Agent.identity_fingerprint == new_fingerprint,
            Agent.id != agent.id,
        )
    ).scalar_one_or_none()
    if duplicate_key is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Replacement public key fingerprint is already registered to another agent.",
        )

    now = to_canonical_utc(utc_now())
    challenge_row = _prevalidate_challenge(
        db,
        agent=agent,
        challenge_id=payload.challenge_id,
        challenge_text=payload.challenge,
        expected_purpose=ChallengePurpose.KEY_ROTATION,
        now=now,
    )

    if not verify_ed25519_signature(agent.public_key_pem, payload.old_signature, payload.challenge):
        _record_failed_attempt_and_raise(
            db,
            challenge_id=challenge_row.id,
            agent_id=agent.id,
            now=now,
            detail="Existing registered key failed cryptographic proof; key rotation aborted.",
        )

    bind_message = build_rotation_bind_message(
        challenge_id=challenge_row.id,
        agent_id=agent.id,
        previous_fingerprint=agent.identity_fingerprint,
        new_fingerprint=new_fingerprint,
        issued_at=to_canonical_utc(challenge_row.issued_at),
        expires_at=to_canonical_utc(challenge_row.expires_at),
    )
    if not verify_ed25519_signature(new_canonical_pem, payload.new_signature, bind_message):
        _record_failed_attempt_and_raise(
            db,
            challenge_id=challenge_row.id,
            agent_id=agent.id,
            now=now,
            detail="Replacement public key failed binding proof; key rotation aborted.",
        )

    _atomic_consume_challenge(
        db,
        challenge_id=challenge_row.id,
        agent_id=agent.id,
        now=now,
    )

    fresh_agent = _get_agent_or_404(db, agent_id)
    if fresh_agent.status != AgentStatus.ACTIVE.value or not fresh_agent.identity_verified:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Agent status changed to '{fresh_agent.status}' during key rotation.",
        )

    fresh_agent.public_key_pem = new_canonical_pem
    fresh_agent.identity_fingerprint = new_fingerprint
    fresh_agent.verified_at = now
    fresh_agent.last_seen_at = now

    # Expire all prior pending challenges bound to the retired key fingerprint.
    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.agent_id == fresh_agent.id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    _append_lifecycle_event(
        db,
        agent_id=fresh_agent.id,
        from_status=fresh_agent.status,
        to_status=fresh_agent.status,
        action=AgentLifecycleAction.KEY_ROTATED,
        reason=f"Rotated Ed25519 key via dual-proof challenge {challenge_row.id}.",
        actor="self-key-rotation",
    )

    try:
        db.flush()
        append_audit_event(
            db,
            event_type="AGENT_KEY_ROTATED",
            event_category=AuditEventCategory.AGENT_IDENTITY,
            outcome=AuditOutcome.SUCCESS,
            actor_id=fresh_agent.id,
            actor_type="AGENT",
            agent_id=fresh_agent.id,
            resource=fresh_agent.slug,
            details={"challengeId": challenge_row.id},
            occurred_at=now,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Replacement public key conflicts with another registered identity.",
        ) from exc

    logger.info("Rotated Ed25519 public key for agent id=%s", agent.id)
    return to_agent_response(_get_agent_or_404(db, agent.id))


def suspend_agent(db: Session, agent_id: str, *, reason: str, actor: str) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status == AgentStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Revoked agents are permanently terminated and cannot be suspended.",
        )
    if agent.status == AgentStatus.SUSPENDED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Agent is already suspended.",
        )

    now = to_canonical_utc(utc_now())
    from_status = agent.status
    agent.status = AgentStatus.SUSPENDED.value
    agent.suspended_at = now
    agent.last_seen_at = now

    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.agent_id == agent.id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    _append_lifecycle_event(
        db,
        agent_id=agent.id,
        from_status=from_status,
        to_status=AgentStatus.SUSPENDED.value,
        action=AgentLifecycleAction.SUSPENDED,
        reason=reason,
        actor=actor,
    )
    append_audit_event(
        db,
        event_type="AGENT_SUSPENDED",
        event_category=AuditEventCategory.AGENT_IDENTITY,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor,
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=agent.slug,
        details={"fromStatus": from_status, "reason": reason},
        occurred_at=now,
    )
    db.commit()
    db.expire_all()
    return to_agent_response(_get_agent_or_404(db, agent.id))


def activate_agent(db: Session, agent_id: str, *, reason: str, actor: str) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status == AgentStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Revoked agents are permanently terminated and cannot be reactivated.",
        )
    if agent.status == AgentStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Agent is already active.",
        )
    if not agent.identity_verified or agent.identity_status != AgentIdentityStatus.VERIFIED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Agent cannot be activated without completed cryptographic identity verification.",
        )

    now = to_canonical_utc(utc_now())
    from_status = agent.status
    agent.status = AgentStatus.ACTIVE.value
    agent.suspended_at = None
    agent.last_seen_at = now
    _append_lifecycle_event(
        db,
        agent_id=agent.id,
        from_status=from_status,
        to_status=AgentStatus.ACTIVE.value,
        action=AgentLifecycleAction.ACTIVATED,
        reason=reason,
        actor=actor,
    )
    append_audit_event(
        db,
        event_type="AGENT_ACTIVATED",
        event_category=AuditEventCategory.AGENT_IDENTITY,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor,
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=agent.slug,
        details={"fromStatus": from_status, "reason": reason},
        occurred_at=now,
    )
    db.commit()
    return to_agent_response(_get_agent_or_404(db, agent.id))


def revoke_agent(db: Session, agent_id: str, *, reason: str, actor: str) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status == AgentStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Agent identity is already permanently revoked.",
        )

    now = to_canonical_utc(utc_now())
    from_status = agent.status
    agent.status = AgentStatus.REVOKED.value
    agent.identity_status = AgentIdentityStatus.UNVERIFIED.value
    agent.identity_verified = False
    agent.revoked_at = now
    agent.last_seen_at = now

    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.agent_id == agent.id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    _append_lifecycle_event(
        db,
        agent_id=agent.id,
        from_status=from_status,
        to_status=AgentStatus.REVOKED.value,
        action=AgentLifecycleAction.REVOKED,
        reason=reason,
        actor=actor,
    )
    append_audit_event(
        db,
        event_type="AGENT_REVOKED",
        event_category=AuditEventCategory.AGENT_IDENTITY,
        outcome=AuditOutcome.SUCCESS,
        actor_id=actor,
        actor_type="OPERATOR",
        agent_id=agent.id,
        resource=agent.slug,
        details={"fromStatus": from_status, "reason": reason},
        occurred_at=now,
    )
    db.commit()
    db.expire_all()
    return to_agent_response(_get_agent_or_404(db, agent.id))


def recovery_rotate_agent_key(
    db: Session,
    agent_id: str,
    *,
    new_public_key_pem: str,
    reason: str,
    actor: str,
) -> AgentResponse:
    agent = _get_agent_or_404(db, agent_id)
    if agent.status == AgentStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Revoked agents cannot recover through key rotation; register a new agent.",
        )

    _, new_canonical_pem, new_fingerprint = parse_and_canonicalize_ed25519_public_key(
        new_public_key_pem
    )
    duplicate_key = db.execute(
        select(Agent.id).where(
            Agent.identity_fingerprint == new_fingerprint,
            Agent.id != agent.id,
        )
    ).scalar_one_or_none()
    if duplicate_key is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Replacement public key fingerprint is already registered to another agent.",
        )

    now = to_canonical_utc(utc_now())
    from_status = agent.status
    agent.public_key_pem = new_canonical_pem
    agent.identity_fingerprint = new_fingerprint
    agent.status = AgentStatus.PENDING_VERIFICATION.value
    agent.identity_status = AgentIdentityStatus.PENDING.value
    agent.identity_verified = False
    agent.verified_at = None
    agent.suspended_at = None
    agent.last_seen_at = now

    db.execute(
        update(AgentIdentityChallenge)
        .where(
            AgentIdentityChallenge.agent_id == agent.id,
            AgentIdentityChallenge.status == ChallengeStatus.PENDING.value,
        )
        .values(status=ChallengeStatus.EXPIRED.value)
        .execution_options(synchronize_session=False)
    )
    _append_lifecycle_event(
        db,
        agent_id=agent.id,
        from_status=from_status,
        to_status=AgentStatus.PENDING_VERIFICATION.value,
        action=AgentLifecycleAction.RECOVERY_KEY_ROTATED,
        reason=reason,
        actor=actor,
    )

    try:
        db.flush()
        append_audit_event(
            db,
            event_type="AGENT_RECOVERY_KEY_ROTATED",
            event_category=AuditEventCategory.AGENT_IDENTITY,
            outcome=AuditOutcome.SUCCESS,
            actor_id=actor,
            actor_type="OPERATOR",
            agent_id=agent.id,
            resource=agent.slug,
            details={"fromStatus": from_status, "reason": reason},
            occurred_at=now,
        )
        db.commit()
        db.expire_all()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Replacement public key conflicts with another registered identity.",
        ) from exc

    return to_agent_response(_get_agent_or_404(db, agent.id))
