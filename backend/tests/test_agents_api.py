import base64

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
    PublicFormat,
)
from fastapi.testclient import TestClient

from app.security.operator_auth import OperatorPrincipal, require_operator_admin


def _gen_keypair_pem() -> tuple[Ed25519PrivateKey, str, str]:
    priv = Ed25519PrivateKey.generate()
    pub_pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")
    priv_pem = priv.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()).decode("ascii")
    return priv, pub_pem, priv_pem


def _sign(priv: Ed25519PrivateKey, msg: str) -> str:
    return base64.b64encode(priv.sign(msg.encode("utf-8"))).decode("ascii")


def _base_payload(slug: str, public_key_pem: str) -> dict:
    return {
        "name": f"Agent {slug}",
        "slug": slug,
        "purpose": "Execute scoped document retrieval via AgentShield security gateway.",
        "owner": "Priya Nair",
        "department": "Platform Security",
        "modelProvider": "Ollama",
        "modelName": "llama3.2:1b",
        "verificationMethod": "ED25519_KEY",
        "publicKeyPem": public_key_pem,
        "endpoint": "http://127.0.0.1:11434/agent",
        "assignedTools": ["web_search", "kb_public_lookup"],
        "requestedPermissions": ["search:public_web", "kb:public_read"],
        "permissionsSummary": "Read-only public web search and KB retrieval.",
        "riskTier": "MODERATE",
    }


def test_agent_registration_rejects_private_key_spoofing_and_unsupported_methods(
    client: TestClient,
) -> None:
    _, pub_pem, priv_pem = _gen_keypair_pem()

    # Unsupported SPIFFE_X509 / SIGNED_JWT rejected with 422
    for unsupported in ("SPIFFE_X509", "SIGNED_JWT"):
        payload = _base_payload("unsupported-method", pub_pem)
        payload["verificationMethod"] = unsupported
        resp = client.post("/api/v1/agents", json=payload)
        assert resp.status_code == 422

    # Private key material rejected cleanly without echoing PEM back
    priv_payload = _base_payload("leaked-priv-agent", priv_pem)
    priv_resp = client.post("/api/v1/agents", json=priv_payload)
    assert priv_resp.status_code == 422
    assert "PRIVATE KEY" not in priv_resp.text

    # Client-spoofed id / status / identityVerified / privateKey rejected via extra='forbid'
    spoof_payload = _base_payload("spoofed-agent", pub_pem)
    spoof_payload["identityVerified"] = True
    spoof_payload["status"] = "ACTIVE"
    spoof_resp = client.post("/api/v1/agents", json=spoof_payload)
    assert spoof_resp.status_code == 422


def test_agent_api_full_lifecycle_duplicate_checks_and_no_secret_leakage(
    client: TestClient,
) -> None:
    priv, pub_pem, _ = _gen_keypair_pem()
    _, pub_pem_2, _ = _gen_keypair_pem()

    # 1. Register (201)
    create_resp = client.post("/api/v1/agents", json=_base_payload("finops-agent", pub_pem))
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["id"].startswith("agt_")
    assert created["status"] == "PENDING_VERIFICATION"
    assert created["identityStatus"] == "PENDING"
    assert created["identityVerified"] is False
    assert created["identityFingerprint"].startswith("sha256:")
    assert "challengeSha256" not in created
    assert "nonceSha256" not in created

    # Duplicate slug (409) & duplicate public key fingerprint (409)
    dup_slug = client.post("/api/v1/agents", json=_base_payload("finops-agent", pub_pem_2))
    assert dup_slug.status_code == 409

    dup_key = client.post("/api/v1/agents", json=_base_payload("other-slug-agent", pub_pem))
    assert dup_key.status_code == 409

    # 2. List & Detail (camelCase compatibility with domain.ts)
    list_resp = client.get("/api/v1/agents", params={"search": "finops"})
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    detail_resp = client.get(f"/api/v1/agents/{created['id']}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["toolManifest"][0]["authorizationStatus"] == "REQUESTED"
    assert detail["lifecycleEvents"][0]["action"] == "REGISTERED"

    # 3. Challenge & Verify
    ch_resp = client.post(f"/api/v1/agents/{created['id']}/challenge", json={"purpose": "VERIFY_IDENTITY"})
    assert ch_resp.status_code == 201
    ch = ch_resp.json()
    assert ch["algorithm"] == "Ed25519"
    assert "nonceSha256" not in ch

    verify_resp = client.post(
        f"/api/v1/agents/{created['id']}/verify",
        json={
            "challengeId": ch["challengeId"],
            "challenge": ch["challenge"],
            "signature": _sign(priv, ch["challenge"]),
        },
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["status"] == "ACTIVE"
    assert verify_resp.json()["identityVerified"] is True

    # Replay of consumed challenge fails with 409
    replay_resp = client.post(
        f"/api/v1/agents/{created['id']}/verify",
        json={
            "challengeId": ch["challengeId"],
            "challenge": ch["challenge"],
            "signature": _sign(priv, ch["challenge"]),
        },
    )
    assert replay_resp.status_code == 409

    # Cross-agent misuse fails cleanly
    reg_b = client.post("/api/v1/agents", json=_base_payload("agent-b", pub_pem_2)).json()
    ch_b = client.post(f"/api/v1/agents/{reg_b['id']}/challenge").json()
    cross_resp = client.post(
        f"/api/v1/agents/{created['id']}/verify",
        json={
            "challengeId": ch_b["challengeId"],
            "challenge": ch_b["challenge"],
            "signature": _sign(priv, ch_b["challenge"]),
        },
    )
    assert cross_resp.status_code == 404


def test_admin_endpoints_fail_closed_501_without_operator_auth_and_work_with_override(
    client: TestClient,
) -> None:
    priv, pub_pem, _ = _gen_keypair_pem()
    created = client.post("/api/v1/agents", json=_base_payload("admin-gated-agent", pub_pem)).json()
    agent_id = created["id"]

    # Unauthenticated admin routes must return fail-closed HTTP 501
    for path, body in (
        (f"/api/v1/agents/{agent_id}/suspend", {"reason": "Attempt unauthenticated suspend"}),
        (f"/api/v1/agents/{agent_id}/activate", {"reason": "Attempt unauthenticated activate"}),
        (f"/api/v1/agents/{agent_id}/revoke", {"reason": "Attempt unauthenticated revoke"}),
        (
            f"/api/v1/agents/{agent_id}/recovery-rotate-key",
            {"newPublicKeyPem": pub_pem, "reason": "Attempt unauthenticated recovery"},
        ),
    ):
        resp = client.post(path, json=body)
        assert resp.status_code == 501

    # Verify first so suspend -> activate -> revoke transitions can be tested via DI override
    ch = client.post(f"/api/v1/agents/{agent_id}/challenge").json()
    client.post(
        f"/api/v1/agents/{agent_id}/verify",
        json={
            "challengeId": ch["challengeId"],
            "challenge": ch["challenge"],
            "signature": _sign(priv, ch["challenge"]),
        },
    )

    client.app.dependency_overrides[require_operator_admin] = lambda: OperatorPrincipal(
        operator_id="test-sec-admin",
        role="ADMIN",
    )
    try:
        susp = client.post(
            f"/api/v1/agents/{agent_id}/suspend",
            json={"reason": "Pause workload during scheduled audit"},
        )
        assert susp.status_code == 200
        assert susp.json()["status"] == "SUSPENDED"

        act = client.post(
            f"/api/v1/agents/{agent_id}/activate",
            json={"reason": "Resume workload after audit clearance"},
        )
        assert act.status_code == 200
        assert act.json()["status"] == "ACTIVE"

        rev = client.post(
            f"/api/v1/agents/{agent_id}/revoke",
            json={"reason": "Decommission workload permanently"},
        )
        assert rev.status_code == 200
        assert rev.json()["status"] == "REVOKED"
        assert rev.json()["identityVerified"] is False

        # Terminal revocation blocks reactivation
        retry_act = client.post(
            f"/api/v1/agents/{agent_id}/activate",
            json={"reason": "Attempt illegal reactivation"},
        )
        assert retry_act.status_code == 409
    finally:
        client.app.dependency_overrides.pop(require_operator_admin, None)


def test_challenge_rate_limit_and_active_pending_cap_protect_availability(
    client: TestClient,
) -> None:
    _, pub_pem, _ = _gen_keypair_pem()
    created = client.post("/api/v1/agents", json=_base_payload("dos-guarded-agent", pub_pem)).json()
    agent_id = created["id"]

    # Up to 3 concurrent active pending challenges succeed without invalidating earlier ones
    issued_ids: list[str] = []
    for _ in range(3):
        res = client.post(f"/api/v1/agents/{agent_id}/challenge")
        assert res.status_code == 201
        issued_ids.append(res.json()["challengeId"])
    assert len(set(issued_ids)) == 3

    # 4th active pending challenge blocked cleanly (429) without canceling the first 3
    capped = client.post(f"/api/v1/agents/{agent_id}/challenge")
    assert capped.status_code == 429
    assert "Retry-After" in capped.headers
