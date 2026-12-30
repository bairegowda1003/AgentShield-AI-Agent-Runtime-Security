import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import BACKEND_DIR, Settings
from app.db.base import Base, utc_now
from app.db.session import build_engine
from app.models.approval import ApprovalRequest
from app.models.audit import AuditEvent, AuditImmutabilityError
from app.models.auth import OperatorAccount
from app.models.system_metadata import SystemMetadata
from app.schemas.auth import BootstrapAdminRequest
from app.schemas.common import (
    AuditEventCategory,
    AuditOutcome,
    OperatorRole,
    PolicyDecisionType,
)
from app.security.auth_tokens import (
    JwtVerificationError,
    decode_and_verify_operator_jwt,
    issue_operator_jwt,
)
from app.security.ed25519_identity import to_canonical_utc
from app.security.operator_auth import OperatorPrincipal
from app.security.rate_limiter import login_ip_rate_limiter
from app.services import approval_service, audit_service, auth_service


def _bootstrap_and_login(client: TestClient) -> tuple[str, dict]:
    boot = client.post(
        "/api/v1/auth/bootstrap",
        headers={"X-Bootstrap-Token": client.app.state.settings.operator_bootstrap_token},
        json={
            "username": "superadmin",
            "email": "superadmin@agentshield.local",
            "fullName": "Root Security Admin",
            "password": "Super!Admin#2026Strong",
        },
    )
    assert boot.status_code == 201
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "superadmin", "password": "Super!Admin#2026Strong"},
    )
    assert login.status_code == 200
    return login.json()["accessToken"], boot.json()


def _create_operator_and_login(
    client: TestClient,
    super_hdr: dict[str, str],
    username: str,
    role: str,
) -> tuple[str, dict]:
    created = client.post(
        "/api/v1/operators",
        headers=super_hdr,
        json={
            "username": username,
            "email": f"{username}@agentshield.local",
            "fullName": f"User {username}",
            "password": "Role!User#2026Strong",
            "role": role,
        },
    )
    assert created.status_code == 201
    login = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "Role!User#2026Strong"},
    )
    assert login.status_code == 200
    return login.json()["accessToken"], created.json()


def _setup_governed_agent_and_pep(
    client: TestClient,
    admin_hdr: dict[str, str],
    slug: str,
) -> tuple[str, str, str]:
    priv = Ed25519PrivateKey.generate()
    pub_pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    reg = client.post(
        "/api/v1/agents",
        json={
            "name": f"Agent {slug}",
            "slug": slug,
            "purpose": "Verify human approval workflow and tamper-evident audit logging.",
            "owner": "SecOps",
            "department": "Finance",
            "modelProvider": "Ollama",
            "modelName": "llama3.2:1b",
            "verificationMethod": "ED25519_KEY",
            "publicKeyPem": pub_pem,
            "assignedTools": ["ledger_writer", "web_search"],
            "requestedPermissions": ["ledger:write", "search:public_web"],
            "permissionsSummary": "Gated ledger writes and public search.",
            "riskTier": "HIGH",
        },
    )
    assert reg.status_code == 201
    agent_id = reg.json()["id"]

    ch = client.post(f"/api/v1/agents/{agent_id}/challenge").json()
    sig = base64.b64encode(priv.sign(ch["challenge"].encode("utf-8"))).decode("ascii")
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={"challengeId": ch["challengeId"], "challenge": ch["challenge"], "signature": sig},
        ).status_code
        == 200
    )

    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/tools/ledger_writer/authorize",
            headers=admin_hdr,
            json={"permissionScopes": ["ledger:write"]},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/tools/web_search/authorize",
            headers=admin_hdr,
            json={"permissionScopes": ["search:public_web"]},
        ).status_code
        == 200
    )

    pol = client.post(
        "/api/v1/policies",
        headers=admin_hdr,
        json={
            "policyKey": f"approval-pol-{slug}",
            "name": "Gated Ledger Policy",
            "description": "Require human approval for restricted ledger writes and deny audit wipes.",
            "priority": 10,
            "policyDefinition": {
                "schemaVersion": "1.0",
                "rules": [
                    {
                        "ruleId": "review-ledger-write",
                        "effect": "REQUIRE_APPROVAL",
                        "description": "Human sign-off required for ledger writes",
                        "agents": [slug],
                        "tools": ["ledger_writer"],
                        "actions": ["WRITE"],
                        "resources": ["ledger/restricted/"],
                        "scopes": ["ledger:write"],
                    },
                    {
                        "ruleId": "deny-ledger-delete",
                        "effect": "DENY",
                        "description": "Explicitly forbid deleting ledger entries",
                        "agents": [slug],
                        "tools": ["ledger_writer"],
                        "actions": ["DELETE"],
                        "resources": ["ledger/restricted/"],
                        "scopes": ["ledger:write"],
                    },
                    {
                        "ruleId": "allow-public-search",
                        "effect": "ALLOW",
                        "description": "Allow read-only search",
                        "agents": [slug],
                        "tools": ["web_search"],
                        "actions": ["SEARCH"],
                        "resources": ["docs/public/"],
                        "scopes": ["search:public_web"],
                    },
                ],
            },
        },
    ).json()
    assert client.post(f"/api/v1/policies/{pol['id']}/activate", headers=admin_hdr).status_code == 200
    assert client.post(f"/api/v1/policies/{pol['id']}/assignments", headers=admin_hdr, json={"agentId": agent_id}).status_code == 201

    pep = client.post(
        "/api/v1/pep-credentials",
        headers=admin_hdr,
        json={
            "serviceId": f"pep-{slug}",
            "description": "Test PEP gateway",
            "environment": "production",
        },
    )
    assert pep.status_code == 201
    return agent_id, pep.json()["issuedToken"], reg.json()["identityFingerprint"]


def test_alembic_0005_upgrade_downgrade_roundtrip(tmp_path: Path, monkeypatch) -> None:
    temp_db = tmp_path / "alembic_phase2e.db"
    db_url = f"sqlite:///{temp_db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)

    import app.core.config as cfg_mod

    monkeypatch.setattr(cfg_mod.settings, "database_url", db_url)

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    command.upgrade(alembic_cfg, "20261229_0005")
    with sqlite3.connect(temp_db) as conn:
        tables = {
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert {"approval_requests", "audit_events"}.issubset(tables)
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("20261229_0005",)

    command.downgrade(alembic_cfg, "20261229_0004")
    with sqlite3.connect(temp_db) as conn:
        tables_down = {
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert "operator_accounts" in tables_down
        assert "approval_requests" not in tables_down
        assert "audit_events" not in tables_down

    command.upgrade(alembic_cfg, "20261229_0005")
    with sqlite3.connect(temp_db) as conn:
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("20261229_0005",)


def test_phase2d_security_review_fixes_bootstrap_race_ip_spray_and_jwt_bools(
    test_settings: Settings,
    client: TestClient,
) -> None:
    # 1. Reject boolean-disguised JWT claims and unexpected header params
    import base64 as b64
    import hashlib
    import hmac
    import json

    secret = "test-only-operator-jwt-signing-key-min-32-chars"
    now = datetime(2026, 12, 29, 12, 0, 0, tzinfo=timezone.utc)
    bad_hdr = b64.urlsafe_b64encode(
        json.dumps({"alg": "HS256", "typ": "JWT", "crit": ["exp"]}).encode()
    ).rstrip(b"=").decode()
    good_hdr = b64.urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()).rstrip(b"=").decode()
    bool_payload = b64.urlsafe_b64encode(
        json.dumps(
            {
                "iss": "agentshield-control-plane",
                "aud": "agentshield-operator-api",
                "sub": "opr_1",
                "username": "u",
                "role": "SUPER_ADMIN",
                "ver": True,
                "jti": "jti_1",
                "token_type": "operator_access",
                "iat": int(now.timestamp()),
                "nbf": int(now.timestamp()),
                "exp": int((now + timedelta(minutes=5)).timestamp()),
            }
        ).encode()
    ).rstrip(b"=").decode()
    for h, p in ((bad_hdr, bool_payload), (good_hdr, bool_payload)):
        sig = b64.urlsafe_b64encode(
            hmac.new(secret.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest()
        ).rstrip(b"=").decode()
        with pytest.raises(JwtVerificationError):
            decode_and_verify_operator_jwt(
                f"{h}.{p}.{sig}",
                secret=secret,
                issuer="agentshield-control-plane",
                audience="agentshield-operator-api",
                now=now,
            )

    # 2. Concurrent bootstrap race allows strictly ONE SUPER_ADMIN via sentinel PK
    engine = build_engine(test_settings.resolved_database_url)
    Base.metadata.create_all(bind=engine)
    Factory = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

    def _boot_worker(idx: int) -> int:
        with Factory() as s:
            try:
                auth_service.bootstrap_super_admin(
                    s,
                    test_settings,
                    bootstrap_token=test_settings.operator_bootstrap_token,
                    payload=BootstrapAdminRequest(
                        username=f"raceadmin{idx}",
                        email=f"raceadmin{idx}@agentshield.local",
                        full_name="Race Admin",
                        password="Super!Admin#2026Strong",
                    ),
                )
                return 201
            except HTTPException as exc:
                return exc.status_code

    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(_boot_worker, range(4)))
        assert codes.count(201) == 1
        assert codes.count(409) == 3
        with Factory() as check_s:
            assert check_s.query(OperatorAccount).filter_by(role="SUPER_ADMIN").count() == 1
    finally:
        engine.dispose()

    # 3. Per-IP login rate limit prevents password spraying across distinct usernames
    orig_ip_max = login_ip_rate_limiter.max_requests
    login_ip_rate_limiter.max_requests = 4
    login_ip_rate_limiter.reset()
    try:
        for idx in range(4):
            res = client.post(
                "/api/v1/auth/login",
                json={"username": f"sprayuser{idx}", "password": "Bad!Password123"},
            )
            assert res.status_code == 401
        blocked = client.post(
            "/api/v1/auth/login",
            json={"username": "sprayuser99", "password": "Bad!Password123"},
        )
        assert blocked.status_code == 429
    finally:
        login_ip_rate_limiter.max_requests = orig_ip_max


def test_human_approval_workflow_lifecycle_binding_replay_and_concurrency(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    super_jwt, _ = _bootstrap_and_login(client)
    super_hdr = {"Authorization": f"Bearer {super_jwt}"}
    sec_jwt, sec_op = _create_operator_and_login(client, super_hdr, "secadmin", "SECURITY_ADMIN")
    analyst_jwt, _ = _create_operator_and_login(client, super_hdr, "analyst1", "SECURITY_ANALYST")
    auditor_jwt, _ = _create_operator_and_login(client, super_hdr, "auditor1", "AUDITOR")
    sec_hdr = {"Authorization": f"Bearer {sec_jwt}"}

    agent_id, pep_token, _ = _setup_governed_agent_and_pep(client, super_hdr, "apr-agent")
    pep_hdr = {"X-PEP-Token": pep_token}

    # Unauthenticated approval access fails closed (401)
    assert client.get("/api/v1/approvals").status_code == 401
    assert client.get("/api/v1/approvals/pending").status_code == 401

    # 1. Policy evaluation returning REQUIRE_APPROVAL automatically creates a PENDING ApprovalRequest
    req_body = {
        "agentId": agent_id,
        "toolId": "ledger_writer",
        "requestedAction": "WRITE",
        "requestedResource": "ledger/restricted/q4-journal.csv",
        "requestedScope": "ledger:write",
    }
    eval_pending = client.post("/api/v1/policy/evaluate", headers=pep_hdr, json=req_body)
    assert eval_pending.status_code == 200
    ev = eval_pending.json()
    assert ev["decision"] == "REQUIRE_APPROVAL"
    approval_id = ev["approvalRequestId"]
    assert approval_id is not None and approval_id.startswith("apr_")

    # Pending list and detail visible to AUDITOR / SECURITY_ANALYST (read-only)
    for ro_jwt in (auditor_jwt, analyst_jwt):
        ro_hdr = {"Authorization": f"Bearer {ro_jwt}"}
        pending_list = client.get("/api/v1/approvals/pending", headers=ro_hdr)
        assert pending_list.status_code == 200
        assert any(item["id"] == approval_id for item in pending_list.json())
        assert client.get(f"/api/v1/approvals/{approval_id}", headers=ro_hdr).status_code == 200

        # Read-only roles CANNOT approve, deny, cancel, or create approvals (403)
        assert (
            client.post(
                f"/api/v1/approvals/{approval_id}/approve",
                headers=ro_hdr,
                json={"reason": "Unauthorized escalation attempt"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/v1/approvals/{approval_id}/deny",
                headers=ro_hdr,
                json={"reason": "Unauthorized deny attempt"},
            ).status_code
            == 403
        )

    # 2. Self-approval guard: operator who created manual request cannot approve/deny it (403)
    manual_res = client.post(
        "/api/v1/approvals",
        headers=sec_hdr,
        json={
            "agentId": agent_id,
            "toolId": "ledger_writer",
            "requestedAction": "WRITE",
            "requestedResource": "ledger/restricted/manual.csv",
            "requestedScope": "ledger:write",
            "reason": "Manual operator approval submission",
        },
    )
    assert manual_res.status_code == 201
    manual_id = manual_res.json()["id"]
    assert (
        client.post(
            f"/api/v1/approvals/{manual_id}/approve",
            headers=sec_hdr,
            json={"reason": "Self-approval must fail"},
        ).status_code
        == 403
    )
    # Different admin (SUPER_ADMIN) can deny it cleanly (200) -> denied request never authorizes execution
    denied = client.post(
        f"/api/v1/approvals/{manual_id}/deny",
        headers=super_hdr,
        json={"reason": "Denied manual ledger write"},
    )
    assert denied.status_code == 200
    assert denied.json()["status"] == "DENIED"
    eval_denied = client.post(
        "/api/v1/policy/evaluate",
        headers=pep_hdr,
        json={
            "agentId": agent_id,
            "toolId": "ledger_writer",
            "requestedAction": "WRITE",
            "requestedResource": "ledger/restricted/manual.csv",
            "requestedScope": "ledger:write",
            "approvalRequestId": manual_id,
        },
    )
    assert eval_denied.status_code == 200
    assert eval_denied.json()["decision"] == "DENY"
    assert eval_denied.json()["reasonCode"] == "APPROVAL_DENIED"

    # 3. Approve original PEP-created request as SECURITY_ADMIN -> duplicate decision blocked (409)
    app_ok = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers=sec_hdr,
        json={"reason": "Verified Q4 close journal ticket #SEC-402"},
    )
    assert app_ok.status_code == 200
    app_data = app_ok.json()
    assert app_data["status"] == "APPROVED"
    assert app_data["decidedBy"] == sec_op["id"]
    assert app_data["decidedByUsername"] == "secadmin"

    assert (
        client.post(
            f"/api/v1/approvals/{approval_id}/deny",
            headers=super_hdr,
            json={"reason": "Duplicate decision attempt"},
        ).status_code
        == 409
    )

    # 4. Request binding enforcement: mismatched resource or action fails closed (APPROVAL_BINDING_MISMATCH)
    mismatched_eval = client.post(
        "/api/v1/policy/evaluate",
        headers=pep_hdr,
        json={
            **req_body,
            "requestedResource": "ledger/restricted/other-file.csv",
            "approvalRequestId": approval_id,
        },
    )
    assert mismatched_eval.status_code == 200
    assert mismatched_eval.json()["decision"] == "DENY"
    assert mismatched_eval.json()["reasonCode"] == "APPROVAL_BINDING_MISMATCH"

    # 5. Exact bound request consumes approval ONCE -> ALLOW, replay fails closed!
    ok_eval = client.post(
        "/api/v1/policy/evaluate",
        headers=pep_hdr,
        json={**req_body, "approvalRequestId": approval_id},
    )
    assert ok_eval.status_code == 200
    assert ok_eval.json()["decision"] == "ALLOW"
    assert ok_eval.json()["reasonCode"] == "APPROVED_BY_HUMAN_OPERATOR"

    replay_eval = client.post(
        "/api/v1/policy/evaluate",
        headers=pep_hdr,
        json={**req_body, "approvalRequestId": approval_id},
    )
    assert replay_eval.status_code == 200
    assert replay_eval.json()["decision"] == "DENY"
    assert replay_eval.json()["reasonCode"] == "APPROVAL_REPLAY_OR_EXPIRED"

    # 6. Expired approval fails with 410 on decide and DENY on evaluate
    exp_eval = client.post("/api/v1/policy/evaluate", headers=pep_hdr, json=req_body).json()
    exp_id = exp_eval["approvalRequestId"]
    exp_row = db_session.get(ApprovalRequest, exp_id)
    assert exp_row is not None
    exp_row.expires_at = to_canonical_utc(utc_now()) - timedelta(seconds=10)
    db_session.commit()
    assert (
        client.post(
            f"/api/v1/approvals/{exp_id}/approve",
            headers=sec_hdr,
            json={"reason": "Late approval attempt"},
        ).status_code
        == 410
    )
    assert (
        client.post(
            "/api/v1/policy/evaluate",
            headers=pep_hdr,
            json={**req_body, "approvalRequestId": exp_id},
        ).json()["reasonCode"]
        == "APPROVAL_EXPIRED"
    )

    # 7. Approved request CANNOT bypass explicit DENY rule or agent suspension
    eval_2 = client.post("/api/v1/policy/evaluate", headers=pep_hdr, json=req_body).json()
    apr2 = eval_2["approvalRequestId"]
    assert (
        client.post(
            f"/api/v1/approvals/{apr2}/approve",
            headers=sec_hdr,
            json={"reason": "Valid approval before suspension check"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/suspend",
            headers=sec_hdr,
            json={"reason": "Suspend agent to prove approval cannot bypass identity"},
        ).status_code
        == 200
    )
    susp_eval = client.post(
        "/api/v1/policy/evaluate",
        headers=pep_hdr,
        json={**req_body, "approvalRequestId": apr2},
    ).json()
    assert susp_eval["decision"] == "DENY"
    assert susp_eval["reasonCode"] == "AGENT_SUSPENDED"

    # History endpoint lists decided/expired requests cleanly
    history = client.get("/api/v1/approvals/history", headers=sec_hdr).json()
    assert len(history) >= 3

    # 8. Concurrent approval race allows strictly ONE winner on dedicated engine
    race_engine = build_engine(f"sqlite:///{(Path(test_settings.resolved_database_url.removeprefix('sqlite:///')).parent / 'race_apr.db').as_posix()}")
    Base.metadata.create_all(bind=race_engine)
    RaceFactory = sessionmaker(bind=race_engine, autocommit=False, autoflush=False, expire_on_commit=False)
    # Create agent/tool + pending approval directly in isolated race DB
    with RaceFactory() as rdb:
        from app.models.agent import Agent, AgentTool

        rdb.add(
            Agent(
                id="agt_race01",
                slug="race-agent",
                name="Race Agent",
                owner="SecOps",
                department="Sec",
                model_provider="Ollama",
                model_name="llama3.2:1b",
                model="llama3.2:1b (Ollama)",
                purpose="Concurrency approval race test",
                status="ACTIVE",
                verification_method="ED25519_KEY",
                public_key_pem="pem",
                identity_status="VERIFIED",
                identity_verified=True,
                identity_fingerprint="sha256:" + "a" * 64,
                risk_tier="LOW",
                permissions_summary="summary",
            )
        )
        rdb.add(
            AgentTool(
                id="atl_race01",
                agent_id="agt_race01",
                tool_name="ledger_writer",
                permission_scope="ledger:write",
                authorization_status="AUTHORIZED",
            )
        )
        rdb.flush()
        race_apr = approval_service.create_approval_request_for_decision(
            rdb,
            agent_id="agt_race01",
            tool_id="atl_race01",
            tool_name="ledger_writer",
            requested_action="WRITE",
            requested_resource="ledger/restricted/race.csv",
            requested_scope="ledger:write",
            request_context={},
            policy_decision_id="dec_race01",
            matched_policy_key=None,
            matched_rule_id=None,
            reason="Concurrency test",
            requested_by="pep-gw",
            request_id="req-race",
        )
        race_apr_id = race_apr.id
        rdb.commit()

    def _approve_worker(idx: int) -> int:
        with RaceFactory() as wdb:
            try:
                approval_service.decide_approval(
                    wdb,
                    approval_id=race_apr_id,
                    approve=True,
                    operator=OperatorPrincipal(
                        operator_id=f"opr_w{idx}",
                        username=f"admin{idx}",
                        role=OperatorRole.SECURITY_ADMIN,
                        jti=f"jti_{idx}",
                        expires_at=datetime(2099, 1, 1, tzinfo=timezone.utc),
                    ),
                    reason="Concurrent approval attempt",
                    request_id=f"req-w-{idx}",
                )
                return 200
            except HTTPException as exc:
                return exc.status_code

    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            race_codes = list(pool.map(_approve_worker, range(4)))
        assert race_codes.count(200) == 1
        assert race_codes.count(409) == 3
    finally:
        race_engine.dispose()


def test_tamper_evident_audit_chain_verification_redaction_and_immutability(
    client: TestClient,
    db_session: Session,
) -> None:
    super_jwt, _ = _bootstrap_and_login(client)
    super_hdr = {"Authorization": f"Bearer {super_jwt}"}
    auditor_jwt, _ = _create_operator_and_login(client, super_hdr, "auditor_chain", "AUDITOR")
    auditor_hdr = {"Authorization": f"Bearer {auditor_jwt}"}

    # Unauthenticated audit access denied (401)
    assert client.get("/api/v1/audit/events").status_code == 401
    assert client.get("/api/v1/audit/verify").status_code == 401

    # Trigger failed login and failed PEP auth to verify failure events enter chain without leaking secrets
    assert client.post("/api/v1/auth/login", json={"username": "auditor_chain", "password": "Wrong!Pass1"}).status_code == 401
    assert client.post(
        "/api/v1/policy/evaluate",
        headers={"X-PEP-Token": "agsp_pcr_fake.secretPlaintextMustNotPersist"},
        json={
            "agentId": "agt_unknown_probe",
            "toolId": "web_search",
            "requestedAction": "SEARCH",
            "requestedResource": "docs/public/a",
            "requestedScope": "search:public_web",
        },
    ).status_code == 401

    # Append sensitive event details directly and confirm redaction before SHA-256 hashing
    audit_service.append_audit_event(
        db_session,
        event_type="SECURITY_SENSITIVE_PROBE",
        event_category=AuditEventCategory.SECURITY_CONFIG,
        outcome=AuditOutcome.SUCCESS,
        actor_id="opr_test",
        actor_type="OPERATOR",
        details={
            "password": "ClearTextPassword!123",
            "xPepToken": "agsp_pcr_01.rawSecret99",
            "note": "Authorization: Bearer rawJwtSecretTokenValue",
        },
        commit=True,
    )

    events = client.get("/api/v1/audit/events", headers=auditor_hdr).json()
    assert len(events) >= 5
    event_types = {e["eventType"] for e in events}
    assert {
        "SECURITY_CONFIG_BOOTSTRAPPED",
        "OPERATOR_CREATED",
        "AUTH_LOGIN_SUCCESS",
        "AUTH_LOGIN_FAILED",
        "PEP_AUTH_FAILED",
    }.issubset(event_types)

    probe_ev = next(e for e in events if e["eventType"] == "SECURITY_SENSITIVE_PROBE")
    assert probe_ev["details"]["password"] == "[REDACTED]"
    assert probe_ev["details"]["xPepToken"] == "[REDACTED]"
    assert "rawJwtSecretTokenValue" not in probe_ev["details"]["note"]
    assert "secretPlaintextMustNotPersist" not in str(events)

    # Single-event fetch works
    assert client.get(f"/api/v1/audit/events/{probe_ev['eventId']}", headers=auditor_hdr).status_code == 200

    # Valid hash chain verification passes via AUDITOR role
    verify_ok = client.get("/api/v1/audit/verify", headers=auditor_hdr)
    assert verify_ok.status_code == 200
    v_data = verify_ok.json()
    assert v_data["valid"] is True
    assert v_data["status"] == "VALID"
    assert v_data["anomalies"] == []
    assert "not guarantee absolute protection" in v_data["tamperEvidenceDisclaimer"]

    # Append-only ORM guard blocks normal ORM edit or delete
    first_row = db_session.query(AuditEvent).filter_by(sequence_number=1).one()
    first_row.outcome = "DENIED"
    with pytest.raises(AuditImmutabilityError):
        db_session.flush()
    db_session.rollback()

    row_to_del = db_session.query(AuditEvent).filter_by(sequence_number=1).one()
    db_session.delete(row_to_del)
    with pytest.raises(AuditImmutabilityError):
        db_session.flush()
    db_session.rollback()

    # 1. Detect modified record via raw SQL tampering
    db_session.execute(
        text("UPDATE audit_events SET outcome = 'FAILURE' WHERE sequence_number = 2")
    )
    db_session.commit()
    tampered = client.get("/api/v1/audit/verify", headers=auditor_hdr).json()
    assert tampered["valid"] is False
    assert tampered["status"] == "TAMPERED"
    assert any(a["anomalyType"] == "RECORD_HASH_MISMATCH" and a["sequenceNumber"] == 2 for a in tampered["anomalies"])

    # Restore outcome and test previous_hash mismatch detection
    # Re-verify cleanly by checking a dedicated fresh DB tampering sequence:
    fresh_path = Path(db_session.get_bind().url.database).parent / "tamper_checks.db"
    t_engine = build_engine(f"sqlite:///{fresh_path.as_posix()}")
    Base.metadata.create_all(bind=t_engine)
    TFactory = sessionmaker(bind=t_engine, autocommit=False, autoflush=False, expire_on_commit=False)
    try:
        with TFactory() as tdb:
            for i in range(1, 5):
                audit_service.append_audit_event(
                    tdb,
                    event_type=f"TEST_EVT_{i}",
                    event_category=AuditEventCategory.POLICY_EVALUATION,
                    outcome=AuditOutcome.ALLOWED,
                    details={"step": i},
                    commit=True,
                )
            assert audit_service.verify_audit_chain(tdb).valid is True

            # Test previous-hash mismatch on seq 3
            tdb.execute(text("UPDATE audit_events SET previous_hash = '0000' || substr(previous_hash, 5) WHERE sequence_number = 3"))
            tdb.commit()
            prev_res = audit_service.verify_audit_chain(tdb)
            assert prev_res.valid is False
            assert any(a.anomaly_type == "PREVIOUS_HASH_MISMATCH" and a.sequence_number == 3 for a in prev_res.anomalies)

            # Test missing middle record detection (delete seq 2)
            tdb.execute(text("DELETE FROM audit_events WHERE sequence_number = 2"))
            tdb.commit()
            gap_res = audit_service.verify_audit_chain(tdb)
            assert gap_res.valid is False
            assert any(a.anomaly_type == "MISSING_SEQUENCE_GAP" and a.sequence_number == 3 for a in gap_res.anomalies)
    finally:
        t_engine.dispose()
