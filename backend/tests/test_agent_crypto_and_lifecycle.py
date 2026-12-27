import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import re

from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import HTTPException
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.db.base import utc_now
from app.models.agent import Agent, AgentIdentityChallenge, AgentTool
from app.schemas.agent import (
    AgentRegisterRequest,
    AgentRotateKeyRequest,
    AgentVerifyRequest,
)
from app.schemas.common import ChallengePurpose
from app.security.ed25519_identity import (
    build_rotation_bind_message,
    parse_and_canonicalize_ed25519_public_key,
    to_canonical_utc,
)
from app.security.identity_guard import verify_agent_identity_for_execution
from app.security.rate_limiter import SlidingWindowRateLimiter
from app.services import agent_service


def _new_keypair() -> tuple[Ed25519PrivateKey, str]:
    priv = Ed25519PrivateKey.generate()
    pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    return priv, pem


def _sign_b64(priv: Ed25519PrivateKey, message: str) -> str:
    return base64.b64encode(priv.sign(message.encode("utf-8"))).decode("ascii")


def _register_sample(db: Session, slug: str, pem: str):
    req = AgentRegisterRequest(
        name=f"Agent {slug}",
        slug=slug,
        purpose="Autonomous verification security test workload.",
        owner="SecOps",
        department="Security Engineering",
        model_provider="Ollama",
        model_name="llama3.2:1b",
        public_key_pem=pem,
        assigned_tools=["web_search", "read_cost_ledger"],
        requested_permissions=["search:public_web", "finance:ledger_read"],
        permissions_summary="Read-only ledger and public search manifests.",
        risk_tier="HIGH",
    )
    return agent_service.register_agent(db, req)


def test_agent_id_entropy_and_fingerprint_canonicalization(
    db_session: Session,
    test_settings: Settings,
) -> None:
    _, pem = _new_keypair()
    noisy_pem = f"\n  {pem.replace(chr(10), chr(13) + chr(10))}  \n"
    _, canon1, fp1 = parse_and_canonicalize_ed25519_public_key(pem)
    _, canon2, fp2 = parse_and_canonicalize_ed25519_public_key(noisy_pem)
    assert canon1 == canon2
    assert fp1 == fp2
    assert fp1.startswith("sha256:") and len(fp1) == 71

    a1 = _register_sample(db_session, "entropy-agent-one", pem)
    _, pem2 = _new_keypair()
    a2 = _register_sample(db_session, "entropy-agent-two", pem2)

    assert re.fullmatch(r"agt_[0-9a-f]{32}", a1.id)
    assert re.fullmatch(r"agt_[0-9a-f]{32}", a2.id)
    assert a1.id != a2.id
    assert a1.status.value == "PENDING_VERIFICATION"
    assert a1.identity_verified is False

    # Registration never authorizes tools automatically.
    tools = db_session.execute(
        select(AgentTool).where(AgentTool.agent_id == a1.id)
    ).scalars().all()
    assert len(tools) == 2
    assert all(t.authorization_status == "REQUESTED" for t in tools)

    # Gate rejects unverified pending agent
    orm_agent = db_session.get(Agent, a1.id)
    gate = verify_agent_identity_for_execution(orm_agent)
    assert gate.allowed is False
    assert gate.tool_authorized is False
    assert gate.code == "AGENT_STATUS_NOT_ACTIVE"


def test_challenge_invalid_signature_bounded_attempts_and_persisted_rejection(
    db_session: Session,
    test_settings: Settings,
) -> None:
    priv, pem = _new_keypair()
    other_priv, _ = _new_keypair()
    created = _register_sample(db_session, "attempt-limit-agent", pem)
    ch = agent_service.create_agent_challenge(db_session, test_settings, created.id)

    for expected_attempts in (1, 2, 3):
        with pytest.raises(HTTPException) as exc_info:
            agent_service.verify_agent_challenge(
                db_session,
                created.id,
                AgentVerifyRequest(
                    challenge_id=ch.challenge_id,
                    challenge=ch.challenge,
                    signature=_sign_b64(other_priv, ch.challenge),
                ),
            )
        assert exc_info.value.status_code == 401
        row = db_session.get(AgentIdentityChallenge, ch.challenge_id)
        assert row is not None
        assert row.failed_attempts == expected_attempts
        if expected_attempts < 3:
            assert row.status == "PENDING"
        else:
            assert row.status == "REJECTED"
            assert row.consumed_at is not None

    # 4th attempt even with valid signature must fail because challenge is REJECTED.
    with pytest.raises(HTTPException) as replay_exc:
        agent_service.verify_agent_challenge(
            db_session,
            created.id,
            AgentVerifyRequest(
                challenge_id=ch.challenge_id,
                challenge=ch.challenge,
                signature=_sign_b64(priv, ch.challenge),
            ),
        )
    assert replay_exc.value.status_code == 409


def test_challenge_expiry_persisted_before_http_410(
    db_session: Session,
    test_settings: Settings,
) -> None:
    priv, pem = _new_keypair()
    created = _register_sample(db_session, "expiry-agent", pem)
    ch = agent_service.create_agent_challenge(db_session, test_settings, created.id)

    row = db_session.get(AgentIdentityChallenge, ch.challenge_id)
    assert row is not None
    row.expires_at = to_canonical_utc(utc_now()) - timedelta(seconds=10)
    db_session.commit()

    with pytest.raises(HTTPException) as exc_info:
        agent_service.verify_agent_challenge(
            db_session,
            created.id,
            AgentVerifyRequest(
                challenge_id=ch.challenge_id,
                challenge=ch.challenge,
                signature=_sign_b64(priv, ch.challenge),
            ),
        )
    assert exc_info.value.status_code == 410

    refreshed = db_session.get(AgentIdentityChallenge, ch.challenge_id)
    assert refreshed is not None
    assert refreshed.status == "EXPIRED"


def test_concurrent_challenge_verification_allows_strictly_one_winner(
    test_settings: Settings,
) -> None:
    from app.db.base import Base
    from app.db.session import build_engine

    engine = build_engine(test_settings.resolved_database_url)
    Base.metadata.create_all(bind=engine)
    Factory = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    priv, pem = _new_keypair()
    with Factory() as setup_db:
        created = _register_sample(setup_db, "concurrent-race-agent", pem)
        ch = agent_service.create_agent_challenge(setup_db, test_settings, created.id)
        sig = _sign_b64(priv, ch.challenge)
        agent_id = created.id

    def _worker() -> int:
        with Factory() as thread_db:
            try:
                agent_service.verify_agent_challenge(
                    thread_db,
                    agent_id,
                    AgentVerifyRequest(
                        challenge_id=ch.challenge_id,
                        challenge=ch.challenge,
                        signature=sig,
                    ),
                )
                return 200
            except HTTPException as exc:
                return exc.status_code

    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            statuses = list(pool.map(lambda _: _worker(), range(4)))
        assert statuses.count(200) == 1
        assert statuses.count(409) == 3
    finally:
        engine.dispose()


def test_dual_proof_key_rotation_and_lifecycle_execution_gate(
    db_session: Session,
    test_settings: Settings,
) -> None:
    old_priv, old_pem = _new_keypair()
    new_priv, new_pem = _new_keypair()
    bad_priv, _ = _new_keypair()

    created = _register_sample(db_session, "rotation-lifecycle-agent", old_pem)
    ch1 = agent_service.create_agent_challenge(db_session, test_settings, created.id)
    verified = agent_service.verify_agent_challenge(
        db_session,
        created.id,
        AgentVerifyRequest(
            challenge_id=ch1.challenge_id,
            challenge=ch1.challenge,
            signature=_sign_b64(old_priv, ch1.challenge),
        ),
    )
    assert verified.status.value == "ACTIVE"
    assert verified.identity_verified is True

    # Execution gate accepts active verified agent & matching fingerprint, never authorizes tools
    orm_agent = db_session.get(Agent, created.id)
    gate_ok = verify_agent_identity_for_execution(orm_agent, verified.identity_fingerprint)
    assert gate_ok.allowed is True
    assert gate_ok.tool_authorized is False

    # Mismatched fingerprint fails closed
    gate_mismatch = verify_agent_identity_for_execution(orm_agent, "sha256:" + "0" * 64)
    assert gate_mismatch.allowed is False
    assert gate_mismatch.code == "FINGERPRINT_MISMATCH"

    # Self-service rotation with wrong new_signature preserves existing public key
    rot_ch = agent_service.create_agent_challenge(
        db_session,
        test_settings,
        created.id,
        purpose=ChallengePurpose.KEY_ROTATION,
    )
    _, _, new_fp = parse_and_canonicalize_ed25519_public_key(new_pem)
    bind_msg = build_rotation_bind_message(
        challenge_id=rot_ch.challenge_id,
        agent_id=created.id,
        previous_fingerprint=verified.identity_fingerprint,
        new_fingerprint=new_fp,
        issued_at=rot_ch.issued_at,
        expires_at=rot_ch.expires_at,
    )

    with pytest.raises(HTTPException) as bad_rot:
        agent_service.rotate_agent_key(
            db_session,
            created.id,
            AgentRotateKeyRequest(
                challenge_id=rot_ch.challenge_id,
                challenge=rot_ch.challenge,
                old_signature=_sign_b64(old_priv, rot_ch.challenge),
                new_public_key_pem=new_pem,
                new_signature=_sign_b64(bad_priv, bind_msg),
            ),
        )
    assert bad_rot.value.status_code == 401
    assert db_session.get(Agent, created.id).identity_fingerprint == verified.identity_fingerprint

    # Dual valid proof succeeds and updates fingerprint
    rotated = agent_service.rotate_agent_key(
        db_session,
        created.id,
        AgentRotateKeyRequest(
            challenge_id=rot_ch.challenge_id,
            challenge=rot_ch.challenge,
            old_signature=_sign_b64(old_priv, rot_ch.challenge),
            new_public_key_pem=new_pem,
            new_signature=_sign_b64(new_priv, bind_msg),
        ),
    )
    assert rotated.identity_fingerprint == new_fp

    # Suspend immediately fails execution gate; activate restores
    agent_service.suspend_agent(db_session, created.id, reason="Security investigation", actor="sec-admin")
    assert verify_agent_identity_for_execution(db_session.get(Agent, created.id)).allowed is False

    agent_service.activate_agent(db_session, created.id, reason="Cleared investigation", actor="sec-admin")
    assert verify_agent_identity_for_execution(db_session.get(Agent, created.id)).allowed is True

    # Revoke is terminal and blocks activation, key rotation, and recovery
    revoked = agent_service.revoke_agent(
        db_session,
        created.id,
        reason="Suspected private key compromise",
        actor="sec-admin",
    )
    assert revoked.status.value == "REVOKED"
    assert revoked.identity_verified is False
    assert verify_agent_identity_for_execution(db_session.get(Agent, created.id)).allowed is False

    with pytest.raises(HTTPException) as act_revoked:
        agent_service.activate_agent(db_session, created.id, reason="Try reactivate", actor="sec-admin")
    assert act_revoked.value.status_code == 409

    _, third_pem = _new_keypair()
    with pytest.raises(HTTPException) as rec_revoked:
        agent_service.recovery_rotate_agent_key(
            db_session,
            created.id,
            new_public_key_pem=third_pem,
            reason="Attempt recovery after revocation",
            actor="sec-admin",
        )
    assert rec_revoked.value.status_code == 409


def test_rejects_rsa_and_ecdsa_public_keys_cleanly() -> None:
    rsa_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    rsa_pem = rsa_key.public_key().public_bytes(
        Encoding.PEM, PublicFormat.SubjectPublicKeyInfo
    ).decode("ascii")
    with pytest.raises(ValueError, match="Ed25519"):
        parse_and_canonicalize_ed25519_public_key(rsa_pem)

    ec_key = ec.generate_private_key(ec.SECP256R1())
    ec_pem = ec_key.public_key().public_bytes(
        Encoding.PEM, PublicFormat.SubjectPublicKeyInfo
    ).decode("ascii")
    with pytest.raises(ValueError, match="Ed25519"):
        parse_and_canonicalize_ed25519_public_key(ec_pem)


def test_wrong_old_signature_in_key_rotation_preserves_existing_key(
    db_session: Session,
    test_settings: Settings,
) -> None:
    old_priv, old_pem = _new_keypair()
    new_priv, new_pem = _new_keypair()
    attacker_priv, _ = _new_keypair()

    created = _register_sample(db_session, "old-sig-preserve-agent", old_pem)
    ch1 = agent_service.create_agent_challenge(db_session, test_settings, created.id)
    verified = agent_service.verify_agent_challenge(
        db_session,
        created.id,
        AgentVerifyRequest(
            challenge_id=ch1.challenge_id,
            challenge=ch1.challenge,
            signature=_sign_b64(old_priv, ch1.challenge),
        ),
    )

    rot_ch = agent_service.create_agent_challenge(
        db_session,
        test_settings,
        created.id,
        purpose=ChallengePurpose.KEY_ROTATION,
    )
    _, _, new_fp = parse_and_canonicalize_ed25519_public_key(new_pem)
    bind_msg = build_rotation_bind_message(
        challenge_id=rot_ch.challenge_id,
        agent_id=created.id,
        previous_fingerprint=verified.identity_fingerprint,
        new_fingerprint=new_fp,
        issued_at=rot_ch.issued_at,
        expires_at=rot_ch.expires_at,
    )

    with pytest.raises(HTTPException) as exc_info:
        agent_service.rotate_agent_key(
            db_session,
            created.id,
            AgentRotateKeyRequest(
                challenge_id=rot_ch.challenge_id,
                challenge=rot_ch.challenge,
                old_signature=_sign_b64(attacker_priv, rot_ch.challenge),
                new_public_key_pem=new_pem,
                new_signature=_sign_b64(new_priv, bind_msg),
            ),
        )
    assert exc_info.value.status_code == 401
    persisted = db_session.get(Agent, created.id)
    assert persisted is not None
    assert persisted.identity_fingerprint == verified.identity_fingerprint
    assert persisted.public_key_pem == verified.public_key_pem


def test_rate_limiter_bounded_storage_cleanup_and_active_window_preservation() -> None:
    limiter = SlidingWindowRateLimiter(
        max_requests=2,
        window_seconds=60,
        action_label="test limiter",
        max_buckets=4,
    )

    # Exhaust an active bucket for real key
    limiter.enforce("127.0.0.1:real-agent", now=100.0)
    limiter.enforce("127.0.0.1:real-agent", now=105.0)
    with pytest.raises(HTTPException) as active_exc:
        limiter.enforce("127.0.0.1:real-agent", now=106.0)
    assert active_exc.value.status_code == 429
    assert "Retry-After" in active_exc.value.headers

    # Fill remaining capacity with random unknown keys (up to max_buckets=4)
    limiter.enforce("127.0.0.1:rand-1", now=110.0)
    limiter.enforce("127.0.0.1:rand-2", now=110.0)
    limiter.enforce("127.0.0.1:rand-3", now=110.0)
    assert limiter.bucket_count == 4

    # Further random IDs cannot grow _buckets or evict active window
    with pytest.raises(HTTPException) as sat_exc:
        limiter.enforce("127.0.0.1:rand-overflow", now=115.0)
    assert sat_exc.value.status_code == 429
    assert limiter.bucket_count == 4

    # Running cleanup before expiry cannot reset the active rate-limited key
    removed_early = limiter.cleanup_expired(now=120.0)
    assert removed_early == 0
    with pytest.raises(HTTPException) as still_blocked:
        limiter.enforce("127.0.0.1:real-agent", now=125.0)
    assert still_blocked.value.status_code == 429

    # Once real-agent expires (100+60=160, 105+60=165), rand buckets expire at 170 and cleanup removes them
    removed_after = limiter.cleanup_expired(now=175.0)
    assert removed_after == 4
    assert limiter.bucket_count == 0
    limiter.enforce("127.0.0.1:real-agent", now=176.0)
    assert limiter.bucket_count == 1
