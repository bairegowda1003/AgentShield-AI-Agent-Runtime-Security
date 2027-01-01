import base64
from datetime import datetime, timezone

from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
    PublicFormat,
)
from fastapi.testclient import TestClient

from app.schemas.common import OperatorRole
from app.security.ed25519_identity import (
    build_rotation_bind_message,
    parse_and_canonicalize_ed25519_public_key,
)
from app.security.operator_auth import OperatorPrincipal, get_current_operator
from app.security.rate_limiter import challenge_rate_limiter


def _test_admin_principal() -> OperatorPrincipal:
    return OperatorPrincipal(
        operator_id="test-sec-admin",
        username="secadmin",
        role=OperatorRole.SECURITY_ADMIN,
        jti="jti_test_admin",
        expires_at=datetime(2099, 1, 1, tzinfo=timezone.utc),
    )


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

    # 2. List & Detail require operator authentication (401 without Bearer JWT)
    assert client.get("/api/v1/agents", params={"search": "finops"}).status_code == 401
    assert client.get(f"/api/v1/agents/{created['id']}").status_code == 401

    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
    try:
        list_resp = client.get("/api/v1/agents", params={"search": "finops"})
        assert list_resp.status_code == 200
        assert len(list_resp.json()) == 1

        detail_resp = client.get(f"/api/v1/agents/{created['id']}")
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["toolManifest"][0]["authorizationStatus"] == "REQUESTED"
        assert detail["lifecycleEvents"][0]["action"] == "REGISTERED"
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)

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


def test_admin_endpoints_fail_closed_401_without_operator_auth_and_work_with_admin(
    client: TestClient,
) -> None:
    priv, pub_pem, _ = _gen_keypair_pem()
    created = client.post("/api/v1/agents", json=_base_payload("admin-gated-agent", pub_pem)).json()
    agent_id = created["id"]

    # Unauthenticated admin & sensitive read routes must return fail-closed HTTP 401
    for method, path, body in (
        ("GET", "/api/v1/agents", None),
        ("GET", f"/api/v1/agents/{agent_id}", None),
        ("POST", f"/api/v1/agents/{agent_id}/suspend", {"reason": "Attempt unauthenticated suspend"}),
        ("POST", f"/api/v1/agents/{agent_id}/activate", {"reason": "Attempt unauthenticated activate"}),
        ("POST", f"/api/v1/agents/{agent_id}/revoke", {"reason": "Attempt unauthenticated revoke"}),
        (
            "POST",
            f"/api/v1/agents/{agent_id}/recovery-rotate-key",
            {"newPublicKeyPem": pub_pem, "reason": "Attempt unauthenticated recovery"},
        ),
    ):
        resp = client.request(method, path, json=body)
        assert resp.status_code == 401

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

    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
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
        client.app.dependency_overrides.pop(get_current_operator, None)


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


def test_http_rate_limiters_trigger_429_and_random_ids_stay_bounded(
    client: TestClient,
) -> None:
    priv, pub_pem, _ = _gen_keypair_pem()
    created = client.post("/api/v1/agents", json=_base_payload("rate-limit-agent", pub_pem)).json()
    agent_id = created["id"]

    # Consume 5 challenges sequentially (via valid verify) so DB 3-pending limit is never hit,
    # directly triggering challenge_rate_limiter's 5/60s cap on the 6th POST /challenge.
    for _ in range(5):
        c_res = client.post(f"/api/v1/agents/{agent_id}/challenge")
        assert c_res.status_code == 201
        ch = c_res.json()
        v_res = client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={
                "challengeId": ch["challengeId"],
                "challenge": ch["challenge"],
                "signature": _sign(priv, ch["challenge"]),
            },
        )
        assert v_res.status_code == 200

    limited_ch = client.post(f"/api/v1/agents/{agent_id}/challenge")
    assert limited_ch.status_code == 429
    assert int(limited_ch.headers["Retry-After"]) >= 1

    # Verify rate limiter triggers HTTP 429 on 11th request within 60s (5 verify calls above + 5 more = 10)
    for _ in range(5):
        r = client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={
                "challengeId": "chl_00000000000000000000000000000000",
                "challenge": "agentshield:v1:invalid-challenge-payload",
                "signature": "AAAA" * 16,
            },
        )
        assert r.status_code == 404

    limited_verify = client.post(
        f"/api/v1/agents/{agent_id}/verify",
        json={
            "challengeId": "chl_00000000000000000000000000000000",
            "challenge": "agentshield:v1:invalid-challenge-payload",
            "signature": "AAAA" * 16,
        },
    )
    assert limited_verify.status_code == 429
    assert int(limited_verify.headers["Retry-After"]) >= 1

    # Flooding unknown random agent IDs respects max_buckets bound cleanly
    original_max = challenge_rate_limiter.max_buckets
    challenge_rate_limiter.max_buckets = 12
    try:
        for idx in range(25):
            client.post(f"/api/v1/agents/agt_random_nonexistent_{idx:04d}/challenge")
        assert challenge_rate_limiter.bucket_count <= 12
    finally:
        challenge_rate_limiter.max_buckets = original_max


def test_patch_metadata_validation_whitespace_rejection_and_scope_limits(
    client: TestClient,
) -> None:
    _, pub_pem, _ = _gen_keypair_pem()

    # Non-Ed25519 keys (RSA and ECDSA) rejected on POST /agents (422)
    rsa_pem = rsa.generate_private_key(65537, 2048).public_key().public_bytes(
        Encoding.PEM, PublicFormat.SubjectPublicKeyInfo
    ).decode("ascii")
    ec_pem = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(
        Encoding.PEM, PublicFormat.SubjectPublicKeyInfo
    ).decode("ascii")
    for non_ed_pem in (rsa_pem, ec_pem):
        bad_key_payload = _base_payload("non-ed25519-agent", non_ed_pem)
        assert client.post("/api/v1/agents", json=bad_key_payload).status_code == 422

    # Oversized permission scope (>120 chars packed onto 1 tool) explicitly rejected (422), never truncated
    oversized_post = _base_payload("oversized-scope-agent", pub_pem)
    oversized_post["assignedTools"] = ["web_search"]
    oversized_post["requestedPermissions"] = ["scope:alpha_" + "x" * 55, "scope:beta_" + "y" * 55]
    assert client.post("/api/v1/agents", json=oversized_post).status_code == 422

    # Valid registration
    created = client.post("/api/v1/agents", json=_base_payload("patch-target-agent", pub_pem)).json()
    agent_id = created["id"]

    priv_h03, pub_h03, _ = _gen_keypair_pem()
    h03_agent = client.post("/api/v1/agents", json=_base_payload("h03-protected-agent", pub_h03)).json()
    h03_id = h03_agent["id"]
    ch_h03 = client.post(f"/api/v1/agents/{h03_id}/challenge").json()
    assert (
        client.post(
            f"/api/v1/agents/{h03_id}/verify",
            json={
                "challengeId": ch_h03["challengeId"],
                "challenge": ch_h03["challenge"],
                "signature": _sign(priv_h03, ch_h03["challenge"]),
            },
        ).status_code
        == 200
    )

    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
    try:
        grant_res = client.post(
            f"/api/v1/agents/{h03_id}/tools/web_search/authorize",
            json={"permissionScopes": ["search:public_web"]},
        )
        assert grant_res.status_code == 200
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)

    # H-03: Unauthenticated PATCH must fail closed with 401 and leave attributes, tools, and grants intact
    unauth_patch = client.patch(
        f"/api/v1/agents/{h03_id}",
        json={
            "riskTier": "LOW",
            "department": "Security",
            "modelProvider": "Anthropic",
            "assignedTools": ["malicious_unlisted_tool"],
            "requestedPermissions": ["admin:all"],
        },
    )
    assert unauth_patch.status_code == 401

    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
    try:
        after_unauth = client.get(f"/api/v1/agents/{h03_id}").json()
        assert after_unauth["riskTier"] == "MODERATE"
        assert after_unauth["department"] == "Platform Security"
        assert after_unauth["modelProvider"] == "Ollama"
        assert after_unauth["assignedTools"] == ["kb_public_lookup", "web_search"]
        tools_after = client.get(f"/api/v1/agents/{h03_id}/tools").json()
        ws_tool = next(t for t in tools_after if t["toolName"] == "web_search")
        assert ws_tool["authorization"] is not None
        assert ws_tool["authorization"]["authorizationStatus"] == "AUTHORIZED"

        # Whitespace-only PATCH values must be rejected (422) on all required metadata text fields
        for field in ("name", "owner", "department", "purpose", "permissionsSummary"):
            ws_resp = client.patch(f"/api/v1/agents/{agent_id}", json={field: "          "})
            assert ws_resp.status_code == 422

        # Spoofed/extra immutable fields rejected on PATCH (422)
        for forbidden_patch in ({"identityVerified": True}, {"publicKeyPem": pub_pem}, {"status": "ACTIVE"}):
            assert client.patch(f"/api/v1/agents/{agent_id}", json=forbidden_patch).status_code == 422

        # Oversized PATCH permission scope rejected explicitly (422)
        assert (
            client.patch(
                f"/api/v1/agents/{agent_id}",
                json={
                    "assignedTools": ["web_search"],
                    "requestedPermissions": ["scope:one_" + "a" * 55, "scope:two_" + "b" * 55],
                },
            ).status_code
            == 422
        )

        # Valid authenticated PATCH succeeds and preserves REQUESTED authorization status on tools
        patch_ok = client.patch(
            f"/api/v1/agents/{agent_id}",
            json={
                "name": "  Updated Agent Display  ",
                "owner": "  Arjun Menon ",
                "assignedTools": ["web_search", "siem_query"],
                "requestedPermissions": ["search:public_web", "siem:telemetry_read"],
                "permissionsSummary": "  Updated read-only telemetry scope.  ",
            },
        )
        assert patch_ok.status_code == 200
        body = patch_ok.json()
        assert body["name"] == "Updated Agent Display"
        assert body["owner"] == "Arjun Menon"
        assert body["permissionsSummary"] == "Updated read-only telemetry scope."
        assert body["assignedTools"] == ["web_search", "siem_query"]

        detail = client.get(f"/api/v1/agents/{agent_id}").json()
        assert all(t["authorizationStatus"] == "REQUESTED" for t in detail["toolManifest"])

        # Revoked agent rejects PATCH with 409
        assert (
            client.post(
                f"/api/v1/agents/{agent_id}/revoke",
                json={"reason": "Revoke prior to PATCH block check"},
            ).status_code
            == 200
        )
        assert (
            client.patch(f"/api/v1/agents/{agent_id}", json={"name": "Blocked Edit"}).status_code
            == 409
        )
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)


def test_http_key_rotation_requires_valid_old_and_new_signatures(
    client: TestClient,
) -> None:
    old_priv, old_pem, _ = _gen_keypair_pem()
    new_priv, new_pem, _ = _gen_keypair_pem()
    wrong_priv, _, _ = _gen_keypair_pem()

    created = client.post("/api/v1/agents", json=_base_payload("http-rotate-agent", old_pem)).json()
    agent_id = created["id"]

    # Activate first via challenge-response
    ch_verify = client.post(f"/api/v1/agents/{agent_id}/challenge").json()
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={
                "challengeId": ch_verify["challengeId"],
                "challenge": ch_verify["challenge"],
                "signature": _sign(old_priv, ch_verify["challenge"]),
            },
        ).status_code
        == 200
    )

    rot_ch = client.post(
        f"/api/v1/agents/{agent_id}/challenge",
        json={"purpose": "KEY_ROTATION"},
    ).json()
    _, _, new_fp = parse_and_canonicalize_ed25519_public_key(new_pem)
    bind_msg = build_rotation_bind_message(
        challenge_id=rot_ch["challengeId"],
        agent_id=agent_id,
        previous_fingerprint=created["identityFingerprint"],
        new_fingerprint=new_fp,
        issued_at=datetime.fromisoformat(rot_ch["issuedAt"]),
        expires_at=datetime.fromisoformat(rot_ch["expiresAt"]),
    )

    # Attempt 1: incorrect oldSignature -> 401 and existing key untouched
    bad_old = client.post(
        f"/api/v1/agents/{agent_id}/rotate-key",
        json={
            "challengeId": rot_ch["challengeId"],
            "challenge": rot_ch["challenge"],
            "oldSignature": _sign(wrong_priv, rot_ch["challenge"]),
            "newPublicKeyPem": new_pem,
            "newSignature": _sign(new_priv, bind_msg),
        },
    )
    assert bad_old.status_code == 401
    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
    try:
        assert client.get(f"/api/v1/agents/{agent_id}").json()["identityFingerprint"] == created["identityFingerprint"]
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)

    # Attempt 2: incorrect newSignature -> 401 and existing key untouched
    bad_new = client.post(
        f"/api/v1/agents/{agent_id}/rotate-key",
        json={
            "challengeId": rot_ch["challengeId"],
            "challenge": rot_ch["challenge"],
            "oldSignature": _sign(old_priv, rot_ch["challenge"]),
            "newPublicKeyPem": new_pem,
            "newSignature": _sign(wrong_priv, bind_msg),
        },
    )
    assert bad_new.status_code == 401
    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
    try:
        assert client.get(f"/api/v1/agents/{agent_id}").json()["identityFingerprint"] == created["identityFingerprint"]
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)

    # Attempt 3: valid dual signatures succeed -> 200 and new key becomes authoritative
    ok_rot = client.post(
        f"/api/v1/agents/{agent_id}/rotate-key",
        json={
            "challengeId": rot_ch["challengeId"],
            "challenge": rot_ch["challenge"],
            "oldSignature": _sign(old_priv, rot_ch["challenge"]),
            "newPublicKeyPem": new_pem,
            "newSignature": _sign(new_priv, bind_msg),
        },
    )
    assert ok_rot.status_code == 200
    assert ok_rot.json()["identityFingerprint"] == new_fp
    client.app.dependency_overrides[get_current_operator] = _test_admin_principal
    try:
        assert client.get(f"/api/v1/agents/{agent_id}").json()["identityFingerprint"] == new_fp
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)

    # Old key is no longer accepted on follow-up challenge; new key verifies cleanly
    follow_ch = client.post(f"/api/v1/agents/{agent_id}/challenge").json()
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={
                "challengeId": follow_ch["challengeId"],
                "challenge": follow_ch["challenge"],
                "signature": _sign(old_priv, follow_ch["challenge"]),
            },
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/v1/agents/{agent_id}/verify",
            json={
                "challengeId": follow_ch["challengeId"],
                "challenge": follow_ch["challenge"],
                "signature": _sign(new_priv, follow_ch["challenge"]),
            },
        ).status_code
        == 200
    )


def test_local_test_agent_canonical_utf8_signing_and_crlf_tamper_rejection(
    client: TestClient,
) -> None:
    priv, pub_pem, priv_pem = _gen_keypair_pem()
    _, _, fingerprint = parse_and_canonicalize_ed25519_public_key(pub_pem)
    reg_payload = _base_payload("local-test-verify-agent", pub_pem)

    reg_res = client.post("/api/v1/agents", json=reg_payload)
    assert reg_res.status_code == 201
    created = reg_res.json()
    agent_id = created["id"]
    assert created["identityFingerprint"] == fingerprint
    assert created["status"] == "PENDING_VERIFICATION"
    assert created["identityVerified"] is False

    # Private key material remains strictly rejected by registration schema/crypto guard
    bad_priv_payload = _base_payload("reject-priv-agent", priv_pem)
    assert client.post("/api/v1/agents", json=bad_priv_payload).status_code == 422

    ch_res = client.post(
        f"/api/v1/agents/{agent_id}/challenge",
        json={"purpose": "VERIFY_IDENTITY"},
    )
    assert ch_res.status_code == 201
    ch = ch_res.json()
    canonical_challenge = ch["challenge"]
    assert "\r\n" not in canonical_challenge

    # Signature over mutated CRLF bytes must fail verification (401)
    crlf_sig = base64.b64encode(
        priv.sign(canonical_challenge.replace("\n", "\r\n").encode("utf-8"))
    ).decode("ascii")
    bad_verify = client.post(
        f"/api/v1/agents/{agent_id}/verify",
        json={
            "challengeId": ch["challengeId"],
            "challenge": canonical_challenge,
            "signature": crlf_sig,
        },
    )
    assert bad_verify.status_code == 401

    # Exact UTF-8 bytes signature succeeds (200) and activates agent
    exact_sig = _sign(priv, canonical_challenge)
    ok_verify = client.post(
        f"/api/v1/agents/{agent_id}/verify",
        json={
            "challengeId": ch["challengeId"],
            "challenge": canonical_challenge,
            "signature": exact_sig,
        },
    )
    assert ok_verify.status_code == 200
    verified = ok_verify.json()
    assert verified["identityVerified"] is True
    assert verified["identityStatus"] == "VERIFIED"
    assert verified["status"] == "ACTIVE"

    # Challenge replay remains rejected (409)
    replay_verify = client.post(
        f"/api/v1/agents/{agent_id}/verify",
        json={
            "challengeId": ch["challengeId"],
            "challenge": canonical_challenge,
            "signature": exact_sig,
        },
    )
    assert replay_verify.status_code == 409
