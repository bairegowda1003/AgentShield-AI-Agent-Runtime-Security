import base64
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR
from app.models.auth import PepServiceCredential
from app.schemas.common import OperatorRole
from app.security.auth_tokens import (
    JwtVerificationError,
    decode_and_verify_operator_jwt,
    hash_password,
    issue_operator_jwt,
    verify_password,
)
from app.security.ed25519_identity import sha256_hex, to_canonical_utc
from app.security.rate_limiter import pep_evaluate_rate_limiter, registration_rate_limiter


def _gen_agent_payload(slug: str) -> tuple[Ed25519PrivateKey, dict]:
    priv = Ed25519PrivateKey.generate()
    pub_pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    return priv, {
        "name": f"Phase2D Agent {slug}",
        "slug": slug,
        "purpose": "Test Phase 2D RBAC, PEP auth, and registration throttling.",
        "owner": "SecOps",
        "department": "Security",
        "modelProvider": "Ollama",
        "modelName": "llama3.2:1b",
        "verificationMethod": "ED25519_KEY",
        "publicKeyPem": pub_pem,
        "assignedTools": ["web_search"],
        "requestedPermissions": ["search:public_web"],
        "permissionsSummary": "Read-only public web search.",
        "riskTier": "LOW",
    }


def _bootstrap_super_admin(client: TestClient) -> dict:
    res = client.post(
        "/api/v1/auth/bootstrap",
        headers={"X-Bootstrap-Token": client.app.state.settings.operator_bootstrap_token},
        json={
            "username": "superadmin",
            "email": "superadmin@agentshield.local",
            "fullName": "Root Security Admin",
            "password": "Super!Admin#2026Strong",
        },
    )
    assert res.status_code == 201
    return res.json()


def _login(client: TestClient, username: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return res.json()["accessToken"]


def test_alembic_0004_upgrade_downgrade_roundtrip(tmp_path: Path, monkeypatch) -> None:
    temp_db = tmp_path / "alembic_phase2d.db"
    db_url = f"sqlite:///{temp_db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", db_url)

    import app.core.config as cfg_mod

    monkeypatch.setattr(cfg_mod.settings, "database_url", db_url)

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))

    command.upgrade(alembic_cfg, "20261229_0004")
    with sqlite3.connect(temp_db) as conn:
        tables = {
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert {
            "operator_accounts",
            "revoked_operator_tokens",
            "pep_service_credentials",
        }.issubset(tables)
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("20261229_0004",)

    command.downgrade(alembic_cfg, "20261227_0003")
    with sqlite3.connect(temp_db) as conn:
        tables_down = {
            r[0]
            for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert "security_policies" in tables_down
        assert "operator_accounts" not in tables_down
        assert "pep_service_credentials" not in tables_down

    command.upgrade(alembic_cfg, "20261229_0004")
    with sqlite3.connect(temp_db) as conn:
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("20261229_0004",)


def test_scrypt_password_hashing_and_jwt_tampering_expiration_controls() -> None:
    pw = "SecAdmin#2026!Valid"
    h1 = hash_password(pw)
    h2 = hash_password(pw)
    assert h1.startswith("scrypt$16384$8$1$")
    assert h1 != h2  # unique CSPRNG salt
    assert verify_password(pw, h1) is True
    assert verify_password("Wrong!Password123", h1) is False
    assert verify_password(pw, "plaintext-malformed") is False

    secret = "test-signing-key-with-at-least-32-chars!"
    now = datetime(2026, 12, 29, 12, 0, 0, tzinfo=timezone.utc)
    token, jti, _ = issue_operator_jwt(
        secret=secret,
        issuer="agentshield-control-plane",
        audience="agentshield-operator-api",
        ttl_seconds=300,
        operator_id="opr_abc",
        username="secadmin",
        role=OperatorRole.SECURITY_ADMIN,
        token_version=1,
        now=now,
    )
    claims = decode_and_verify_operator_jwt(
        token,
        secret=secret,
        issuer="agentshield-control-plane",
        audience="agentshield-operator-api",
        now=now + timedelta(seconds=60),
    )
    assert claims.jti == jti
    assert claims.role == OperatorRole.SECURITY_ADMIN

    # Expired token fails
    with pytest.raises(JwtVerificationError):
        decode_and_verify_operator_jwt(
            token,
            secret=secret,
            issuer="agentshield-control-plane",
            audience="agentshield-operator-api",
            now=now + timedelta(seconds=301),
        )

    # Wrong signature / tampered payload / alg=none rejected
    header_b64, payload_b64, sig_b64 = token.split(".")
    tampered_sig = sig_b64[:-2] + ("AA" if sig_b64[-2:] != "AA" else "BB")
    with pytest.raises(JwtVerificationError):
        decode_and_verify_operator_jwt(
            f"{header_b64}.{payload_b64}.{tampered_sig}",
            secret=secret,
            issuer="agentshield-control-plane",
            audience="agentshield-operator-api",
            now=now,
        )

    alg_none = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode("ascii")
    with pytest.raises(JwtVerificationError):
        decode_and_verify_operator_jwt(
            f"{alg_none}.{payload_b64}.{sig_b64}",
            secret=secret,
            issuer="agentshield-control-plane",
            audience="agentshield-operator-api",
            now=now,
        )


def test_operator_bootstrap_login_logout_password_rotation_and_rbac_matrix(
    client: TestClient,
) -> None:
    # Unconfigured bootstrap token returns 503 fail closed; wrong token returns 403
    wrong_boot = client.post(
        "/api/v1/auth/bootstrap",
        headers={"X-Bootstrap-Token": "wrong-bootstrap-token"},
        json={
            "username": "superadmin",
            "email": "superadmin@agentshield.local",
            "fullName": "Root Security Admin",
            "password": "Super!Admin#2026Strong",
        },
    )
    assert wrong_boot.status_code == 403

    super_admin = _bootstrap_super_admin(client)
    assert "passwordHash" not in super_admin
    assert "password" not in super_admin

    # Duplicate bootstrap blocked cleanly (409)
    dup_boot = client.post(
        "/api/v1/auth/bootstrap",
        headers={"X-Bootstrap-Token": client.app.state.settings.operator_bootstrap_token},
        json={
            "username": "super2",
            "email": "super2@agentshield.local",
            "fullName": "Second Admin",
            "password": "Super!Admin#2026Strong",
        },
    )
    assert dup_boot.status_code == 409

    # Invalid login -> 401
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "superadmin", "password": "Wrong!Password99"},
        ).status_code
        == 401
    )

    super_jwt = _login(client, "superadmin", "Super!Admin#2026Strong")
    super_hdr = {"Authorization": f"Bearer {super_jwt}"}
    assert client.get("/api/v1/auth/me", headers=super_hdr).json()["role"] == "SUPER_ADMIN"

    # Create SECURITY_ADMIN, SECURITY_ANALYST, and AUDITOR accounts
    for uname, role in (
        ("secadmin", "SECURITY_ADMIN"),
        ("secanalyst", "SECURITY_ANALYST"),
        ("auditor01", "AUDITOR"),
    ):
        c_res = client.post(
            "/api/v1/operators",
            headers=super_hdr,
            json={
                "username": uname,
                "email": f"{uname}@agentshield.local",
                "fullName": f"Operator {uname}",
                "password": "Role!User#2026Strong",
                "role": role,
            },
        )
        assert c_res.status_code == 201
        assert "passwordHash" not in c_res.json()

    sec_jwt = _login(client, "secadmin", "Role!User#2026Strong")
    analyst_jwt = _login(client, "secanalyst", "Role!User#2026Strong")
    auditor_jwt = _login(client, "auditor01", "Role!User#2026Strong")

    # Register & verify an agent (Phase 2B public crypto flow still works without operator auth)
    priv, payload = _gen_agent_payload("rbac-probe-agent")
    reg_res = client.post("/api/v1/agents", json=payload)
    assert reg_res.status_code == 201
    agent_id = reg_res.json()["id"]
    ch = client.post(f"/api/v1/agents/{agent_id}/challenge").json()
    sig = base64.b64encode(priv.sign(ch["challenge"].encode("utf-8"))).decode("ascii")
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={"challengeId": ch["challengeId"], "challenge": ch["challenge"], "signature": sig},
        ).status_code
        == 200
    )

    # AUDITOR & SECURITY_ANALYST can READ (200) but CANNOT mutate agents, policies, tools, PEP creds, or operators (403)
    for ro_jwt in (auditor_jwt, analyst_jwt):
        hdr = {"Authorization": f"Bearer {ro_jwt}"}
        assert client.get("/api/v1/agents", headers=hdr).status_code == 200
        assert client.get(f"/api/v1/agents/{agent_id}", headers=hdr).status_code == 200
        assert client.get("/api/v1/policies", headers=hdr).status_code == 200
        assert client.get(f"/api/v1/agents/{agent_id}/tools", headers=hdr).status_code == 200
        assert client.get("/api/v1/policy/decisions", headers=hdr).status_code == 200

        assert client.patch(f"/api/v1/agents/{agent_id}", headers=hdr, json={"name": "Nope"}).status_code == 403
        assert client.post(f"/api/v1/agents/{agent_id}/suspend", headers=hdr, json={"reason": "Privilege escalation"}).status_code == 403
        assert client.post(f"/api/v1/agents/{agent_id}/tools/web_search/authorize", headers=hdr, json={"permissionScopes": ["search:public_web"]}).status_code == 403
        assert client.post("/api/v1/operators", headers=hdr, json={
            "username": "rogue",
            "email": "rogue@agentshield.local",
            "fullName": "Rogue User",
            "password": "Rogue!User#2026Strong",
            "role": "SUPER_ADMIN",
        }).status_code == 403
        assert client.get("/api/v1/pep-credentials", headers=hdr).status_code == 403

    # SECURITY_ADMIN can manage agents/policies/tools/PEP creds, CANNOT create/promote operators (403)
    sec_hdr = {"Authorization": f"Bearer {sec_jwt}"}
    assert client.patch(f"/api/v1/agents/{agent_id}", headers=sec_hdr, json={"owner": "SecLead"}).status_code == 200
    assert client.get("/api/v1/operators", headers=sec_hdr).status_code == 403
    assert (
        client.post(
            "/api/v1/operators",
            headers=sec_hdr,
            json={
                "username": "escalated",
                "email": "esc@agentshield.local",
                "fullName": "Escalated",
                "password": "Esc!User#2026Strong",
                "role": "SUPER_ADMIN",
            },
        ).status_code
        == 403
    )

    # Logout immediately invalidates that JWT
    assert client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {auditor_jwt}"}).status_code == 204
    assert client.get("/api/v1/agents", headers={"Authorization": f"Bearer {auditor_jwt}"}).status_code == 401

    # Role change by SUPER_ADMIN immediately invalidates analyst's active JWT via token_version bump
    analyst_profile = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {analyst_jwt}"}).json()
    assert (
        client.patch(
            f"/api/v1/operators/{analyst_profile['id']}",
            headers=super_hdr,
            json={"role": "AUDITOR"},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/agents", headers={"Authorization": f"Bearer {analyst_jwt}"}).status_code == 401

    # Password change immediately invalidates current JWT and rejects old password
    assert (
        client.post(
            "/api/v1/auth/change-password",
            headers=super_hdr,
            json={
                "currentPassword": "Super!Admin#2026Strong",
                "newPassword": "Super!Admin#2026Rotated",
            },
        ).status_code
        == 204
    )
    assert client.get("/api/v1/auth/me", headers=super_hdr).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "superadmin", "password": "Super!Admin#2026Strong"},
        ).status_code
        == 401
    )
    rotated_jwt = _login(client, "superadmin", "Super!Admin#2026Rotated")
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {rotated_jwt}"}).status_code == 200

    # Login rate limiting triggers HTTP 429 with Retry-After (1 successful + 9 failed = 10, 11th -> 429)
    for _ in range(9):
        r_bad = client.post("/api/v1/auth/login", json={"username": "secadmin", "password": "Bad!Password123"})
        assert r_bad.status_code == 401
    r_limited = client.post("/api/v1/auth/login", json={"username": "secadmin", "password": "Bad!Password123"})
    assert r_limited.status_code == 429
    assert int(r_limited.headers["Retry-After"]) >= 1


def test_trusted_pep_auth_rotation_revocation_expiry_context_binding_and_rate_limit(
    client: TestClient,
    db_session: Session,
) -> None:
    _bootstrap_super_admin(client)
    super_jwt = _login(client, "superadmin", "Super!Admin#2026Strong")
    super_hdr = {"Authorization": f"Bearer {super_jwt}"}

    # Register + verify agent, authorize tool, assign active policy
    priv, payload = _gen_agent_payload("pep-auth-agent")
    agent_id = client.post("/api/v1/agents", json=payload).json()["id"]
    ch = client.post(f"/api/v1/agents/{agent_id}/challenge").json()
    sig = base64.b64encode(priv.sign(ch["challenge"].encode("utf-8"))).decode("ascii")
    client.post(
        f"/api/v1/agents/{agent_id}/verify",
        json={"challengeId": ch["challengeId"], "challenge": ch["challenge"], "signature": sig},
    )
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/tools/web_search/authorize",
            headers=super_hdr,
            json={"permissionScopes": ["search:public_web"]},
        ).status_code
        == 200
    )
    pol = client.post(
        "/api/v1/policies",
        headers=super_hdr,
        json={
            "policyKey": "pep-env-policy",
            "name": "PEP Env Bound Policy",
            "description": "Allow public docs search only in production PEP environment.",
            "priority": 10,
            "policyDefinition": {
                "schemaVersion": "1.0",
                "rules": [
                    {
                        "ruleId": "allow-prod-pep",
                        "effect": "ALLOW",
                        "description": "Allow search from production PEP",
                        "agents": ["pep-auth-agent"],
                        "tools": ["web_search"],
                        "actions": ["SEARCH"],
                        "resources": ["docs/public/"],
                        "scopes": ["search:public_web"],
                        "conditions": [
                            {
                                "field": "request.environment",
                                "operator": "EQUALS",
                                "value": "production",
                            }
                        ],
                    }
                ],
            },
        },
    ).json()
    assert client.post(f"/api/v1/policies/{pol['id']}/activate", headers=super_hdr).status_code == 200
    assert client.post(f"/api/v1/policies/{pol['id']}/assignments", headers=super_hdr, json={"agentId": agent_id}).status_code == 201

    eval_body = {
        "agentId": agent_id,
        "toolId": "web_search",
        "requestedAction": "SEARCH",
        "requestedResource": "docs/public/index",
        "requestedScope": "search:public_web",
    }

    # 1. Operator JWT CANNOT access /policy/evaluate (strict separation -> 401)
    assert client.post("/api/v1/policy/evaluate", headers=super_hdr, json=eval_body).status_code == 401

    # 2. Issue PEP credential bound to environment='production'
    issued = client.post(
        "/api/v1/pep-credentials",
        headers=super_hdr,
        json={
            "serviceId": "pep-prod-gw",
            "description": "Production API gateway enforcement service",
            "environment": "production",
        },
    )
    assert issued.status_code == 201
    token_v1 = issued.json()["issuedToken"]
    assert token_v1.startswith("agsp_pcr_")
    # Listing NEVER exposes issuedToken or secretHash
    listed = client.get("/api/v1/pep-credentials", headers=super_hdr).json()
    assert len(listed) == 1
    assert "issuedToken" not in listed[0]
    assert "secretHash" not in listed[0]

    # 3. Trusted PEP auth succeeds and binds request.environment='production' automatically
    ok_eval = client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": token_v1}, json=eval_body)
    assert ok_eval.status_code == 200
    assert ok_eval.json()["decision"] == "ALLOW"

    # 4. Spoofing a different request.environment in JSON context rejected with 403
    spoof_env = client.post(
        "/api/v1/policy/evaluate",
        headers={"X-PEP-Token": token_v1},
        json={**eval_body, "context": {"request.environment": "sandbox"}},
    )
    assert spoof_env.status_code == 403

    # 5. Rotation invalidates token_v1 immediately and accepts token_v2
    rot = client.post("/api/v1/pep-credentials/pep-prod-gw/rotate", headers=super_hdr, json={})
    assert rot.status_code == 200
    token_v2 = rot.json()["issuedToken"]
    assert token_v2 != token_v1
    assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": token_v1}, json=eval_body).status_code == 401
    assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": token_v2}, json=eval_body).status_code == 200

    # 6. Expired PEP credential rejected (401)
    cred_row = db_session.query(PepServiceCredential).filter_by(service_id="pep-prod-gw").one()
    cred_row.expires_at = to_canonical_utc(datetime.now(timezone.utc)) - timedelta(seconds=5)
    db_session.commit()
    assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": token_v2}, json=eval_body).status_code == 401

    # 7. Revocation rejects credential cleanly (401)
    rot2 = client.post("/api/v1/pep-credentials/pep-prod-gw/rotate", headers=super_hdr, json={})
    token_v3 = rot2.json()["issuedToken"]
    assert client.post("/api/v1/pep-credentials/pep-prod-gw/revoke", headers=super_hdr).status_code == 200
    assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": token_v3}, json=eval_body).status_code == 401

    # 8. Environment-configured PEP credential works & rate limiting triggers 429
    env_secret = "env-pep-secret-value-001"
    client.app.state.settings.pep_service_credentials_json = json.dumps(
        [
            {
                "serviceId": "pep-env-gw",
                "credentialId": "pcr_env_gw_01",
                "secretSha256": sha256_hex(env_secret),
                "environment": "production",
                "enabled": True,
            }
        ]
    )
    env_token = f"agsp_pcr_env_gw_01.{env_secret}"
    assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": env_token}, json=eval_body).status_code == 200
    assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": "agsp_pcr_env_gw_01.wrong"}, json=eval_body).status_code == 401

    orig_max = pep_evaluate_rate_limiter.max_requests
    pep_evaluate_rate_limiter.max_requests = 3
    pep_evaluate_rate_limiter.reset()
    try:
        for _ in range(3):
            assert client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": env_token}, json=eval_body).status_code == 200
        limited = client.post("/api/v1/policy/evaluate", headers={"X-PEP-Token": env_token}, json=eval_body)
        assert limited.status_code == 429
        assert int(limited.headers["Retry-After"]) >= 1
    finally:
        pep_evaluate_rate_limiter.max_requests = orig_max


def test_agent_registration_rate_limiting_protects_against_flooding(
    client: TestClient,
) -> None:
    orig_max = registration_rate_limiter.max_requests
    orig_buckets = registration_rate_limiter.max_buckets
    registration_rate_limiter.max_requests = 3
    registration_rate_limiter.max_buckets = 5
    registration_rate_limiter.reset()
    try:
        for idx in range(3):
            _, payload = _gen_agent_payload(f"reg-rate-{idx}")
            res = client.post("/api/v1/agents", json=payload)
            assert res.status_code == 201
            assert res.json()["status"] == "PENDING_VERIFICATION"

        _, blocked_payload = _gen_agent_payload("reg-rate-blocked")
        blocked = client.post("/api/v1/agents", json=blocked_payload)
        assert blocked.status_code == 429
        assert int(blocked.headers["Retry-After"]) >= 1
    finally:
        registration_rate_limiter.max_requests = orig_max
        registration_rate_limiter.max_buckets = orig_buckets


def test_logging_redaction_and_unconfigured_auth_fail_closed(client: TestClient) -> None:
    import logging
    from app.core.logging import SensitiveRedactionFilter

    filt = SensitiveRedactionFilter()
    rec = logging.LogRecord(
        name="agentshield.auth",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg=(
            "jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJvcHJfMSJ9.sigvalue1234 "
            "pep=agsp_pcr_123456.superSecretVal hash=scrypt$16384$8$1$salt$digest"
        ),
        args=(),
        exc_info=None,
    )
    assert filt.filter(rec) is True
    assert "sigvalue1234" not in str(rec.msg)
    assert "superSecretVal" not in str(rec.msg)
    assert "salt$digest" not in str(rec.msg)

    # Unconfigured JWT secret fails closed cleanly (503 login, 401 protected endpoints)
    orig_secret = client.app.state.settings.operator_jwt_secret
    client.app.state.settings.operator_jwt_secret = None
    try:
        assert client.post("/api/v1/auth/login", json={"username": "secadmin", "password": "Valid!Password123"}).status_code == 503
        assert client.get("/api/v1/agents", headers={"Authorization": "Bearer any.fake.jwt"}).status_code == 401
    finally:
        client.app.state.settings.operator_jwt_secret = orig_secret


def test_cli_reset_admin_password_updates_existing_super_admin_and_invalidates_tokens(
    client: TestClient, db_session, monkeypatch
) -> None:
    import app.cli as cli_mod
    from app.models.auth import OperatorAccount
    from sqlalchemy import func, select
    from sqlalchemy.orm import sessionmaker

    admin_body = _bootstrap_super_admin(client)
    admin_token = _login(client, "superadmin", "Super!Admin#2026Strong")
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {admin_token}"}).status_code
        == 200
    )

    # Create a non-SUPER_ADMIN user to confirm reset-admin-password rejects non-SUPER_ADMIN roles
    assert (
        client.post(
            "/api/v1/operators",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "username": "nonadmin_user",
                "email": "nonadmin@agentshield.local",
                "fullName": "Analyst User",
                "password": "Analyst!User#2026Strong",
                "role": "SECURITY_ANALYST",
            },
        ).status_code
        == 201
    )

    sf = sessionmaker(bind=db_session.get_bind(), expire_on_commit=False)
    monkeypatch.setattr(cli_mod, "SessionLocal", sf)

    # 1. Mismatched password confirmation rejected
    prompts = iter(["NewReset!Admin#2026A", "Mismatch!Admin#2026B"])
    monkeypatch.setattr(cli_mod.getpass, "getpass", lambda _p="": next(prompts))
    assert cli_mod.main(["reset-admin-password", "--username", "superadmin"]) == 1

    # 2. Weak password rejected
    weak_prompts = iter(["short", "short"])
    monkeypatch.setattr(cli_mod.getpass, "getpass", lambda _p="": next(weak_prompts))
    assert cli_mod.main(["reset-admin-password", "--username", "superadmin"]) == 1

    # 3. Non-SUPER_ADMIN account and unknown account rejected
    nonadmin_prompts = iter(["ValidReset!Admin#2026Strong", "ValidReset!Admin#2026Strong"])
    monkeypatch.setattr(cli_mod.getpass, "getpass", lambda _p="": next(nonadmin_prompts))
    assert cli_mod.main(["reset-admin-password", "--username", "nonadmin_user"]) == 1

    unknown_prompts = iter(["ValidReset!Admin#2026Strong", "ValidReset!Admin#2026Strong"])
    monkeypatch.setattr(cli_mod.getpass, "getpass", lambda _p="": next(unknown_prompts))
    assert cli_mod.main(["reset-admin-password", "--username", "ghostadmin"]) == 1

    # 4. Valid password reset updates existing SUPER_ADMIN only & increments token_version
    ok_prompts = iter(["ValidReset!Admin#2026Strong", "ValidReset!Admin#2026Strong"])
    monkeypatch.setattr(cli_mod.getpass, "getpass", lambda _p="": next(ok_prompts))
    assert cli_mod.main(["reset-admin-password", "--username", "superadmin"]) == 0

    with sf() as check_db:
        admins = (
            check_db.execute(
                select(OperatorAccount).where(OperatorAccount.role == "SUPER_ADMIN")
            )
            .scalars()
            .all()
        )
        assert len(admins) == 1
        assert admins[0].id == admin_body["id"]
        assert admins[0].is_active is True
        assert admins[0].token_version >= 2

    # Pre-reset JWT immediately fails (token_version incremented)
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {admin_token}"}).status_code
        == 401
    )
    # Old password fails, new password succeeds, and logout revokes new session
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "superadmin", "password": "Super!Admin#2026Strong"},
        ).status_code
        == 401
    )
    new_login = client.post(
        "/api/v1/auth/login",
        json={"username": "superadmin", "password": "ValidReset!Admin#2026Strong"},
    )
    assert new_login.status_code == 200
    new_tok = new_login.json()["accessToken"]
    assert new_login.json()["operator"]["role"] == "SUPER_ADMIN"
    assert (
        client.post(
            "/api/v1/auth/logout",
            headers={"Authorization": f"Bearer {new_tok}"},
            json={"allSessions": False},
        ).status_code
        == 204
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {new_tok}"}).status_code
        == 401
    )

