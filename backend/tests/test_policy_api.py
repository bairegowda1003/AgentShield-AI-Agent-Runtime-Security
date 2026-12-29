import base64
from datetime import datetime, timezone
from uuid import UUID

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi.testclient import TestClient

from app.schemas.common import OperatorRole
from app.security.operator_auth import (
    OperatorPrincipal,
    PepPrincipal,
    get_current_operator,
    require_pep_service_auth,
)


def _admin_principal() -> OperatorPrincipal:
    return OperatorPrincipal(
        operator_id="admin-op-01",
        username="admin01",
        role=OperatorRole.SECURITY_ADMIN,
        jti="jti_admin_01",
        expires_at=datetime(2099, 1, 1, tzinfo=timezone.utc),
    )


def _register_and_verify_via_api(client: TestClient, slug: str) -> tuple[str, str]:
    priv = Ed25519PrivateKey.generate()
    pub_pem = priv.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode("ascii")

    reg = client.post(
        "/api/v1/agents",
        json={
            "name": f"API Policy Agent {slug}",
            "slug": slug,
            "purpose": "Verify policy management and PDP API contracts.",
            "owner": "Priya Nair",
            "department": "Platform Security",
            "modelProvider": "Ollama",
            "modelName": "llama3.2:1b",
            "verificationMethod": "ED25519_KEY",
            "publicKeyPem": pub_pem,
            "assignedTools": ["web_search", "export_csv_report"],
            "requestedPermissions": ["search:public_web", "egress:csv_review_gated"],
            "permissionsSummary": "Public search and gated CSV exports.",
            "riskTier": "MODERATE",
        },
    )
    assert reg.status_code == 201
    agent = reg.json()

    ch = client.post(f"/api/v1/agents/{agent['id']}/challenge").json()
    sig = base64.b64encode(priv.sign(ch["challenge"].encode("utf-8"))).decode("ascii")
    ver = client.post(
        f"/api/v1/agents/{agent['id']}/verify",
        json={"challengeId": ch["challengeId"], "challenge": ch["challenge"], "signature": sig},
    )
    assert ver.status_code == 200
    return agent["id"], agent["identityFingerprint"]


def _valid_policy_payload(policy_key: str, agent_slug: str) -> dict:
    return {
        "policyKey": policy_key,
        "name": "Scoped Public Search Policy",
        "description": "Allow verified agent to query public docs and block confidential dumps.",
        "priority": 10,
        "policyDefinition": {
            "schemaVersion": "1.0",
            "rules": [
                {
                    "ruleId": "allow-docs-search",
                    "effect": "ALLOW",
                    "description": "Allow SEARCH and READ on docs/public/",
                    "agents": [agent_slug],
                    "tools": ["web_search"],
                    "actions": ["SEARCH", "READ"],
                    "resources": ["docs/public/"],
                    "scopes": ["search:public_web"],
                }
            ],
        },
    }


def test_policy_evaluation_and_decision_routes_fail_closed_401_without_auth(
    client: TestClient,
) -> None:
    agent_id, _ = _register_and_verify_via_api(client, "mgmt-auth-agent")

    unauth_calls = [
        ("POST", "/api/v1/policies", _valid_policy_payload("pol-unauth", "mgmt-auth-agent")),
        ("GET", "/api/v1/policies", None),
        ("GET", "/api/v1/policies/pol_dummy", None),
        ("PATCH", "/api/v1/policies/pol_dummy", {"name": "Blocked Patch"}),
        ("POST", "/api/v1/policies/pol_dummy/activate", None),
        ("POST", "/api/v1/policies/pol_dummy/deactivate", None),
        ("POST", "/api/v1/policies/pol_dummy/assignments", {"agentId": agent_id}),
        ("GET", "/api/v1/policies/pol_dummy/assignments", None),
        (
            "POST",
            f"/api/v1/agents/{agent_id}/tools/web_search/authorize",
            {"permissionScopes": ["search:public_web"]},
        ),
        ("GET", f"/api/v1/agents/{agent_id}/tools", None),
        (
            "POST",
            f"/api/v1/agents/{agent_id}/tools/web_search/revoke",
            {"reason": "Unauthenticated revoke probe"},
        ),
        (
            "POST",
            "/api/v1/policy/evaluate",
            {
                "agentId": agent_id,
                "toolId": "web_search",
                "requestedAction": "SEARCH",
                "requestedResource": "docs/public/index",
                "requestedScope": "search:public_web",
            },
        ),
        ("GET", "/api/v1/policy/decisions", None),
        ("GET", "/api/v1/policy/decisions/dec_00000000000000000000000000000000", None),
    ]

    for method, path, body in unauth_calls:
        res = client.request(method, path, json=body)
        assert res.status_code == 401, f"Expected 401 for {method} {path}, got {res.status_code}"

    # Verify failed-closed unauthenticated POST /policy/evaluate created ZERO PolicyDecision rows
    client.app.dependency_overrides[get_current_operator] = _admin_principal
    try:
        assert client.get("/api/v1/policy/decisions").json() == []
        # Operator admin override alone must NOT bypass separate PEP auth on /policy/evaluate
        pep_blocked = client.post(
            "/api/v1/policy/evaluate",
            json={
                "agentId": agent_id,
                "toolId": "web_search",
                "requestedAction": "SEARCH",
                "requestedResource": "docs/public/index",
                "requestedScope": "search:public_web",
            },
        )
        assert pep_blocked.status_code == 401
        assert client.get("/api/v1/policy/decisions").json() == []
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)


def test_policy_api_end_to_end_management_evaluation_validation_and_audit(
    client: TestClient,
) -> None:
    agent_id, fingerprint = _register_and_verify_via_api(client, "api-e2e-agent")

    client.app.dependency_overrides[get_current_operator] = _admin_principal
    client.app.dependency_overrides[require_pep_service_auth] = lambda: PepPrincipal(
        service_id="pep-gateway-01",
        environment="development",
        credential_id="pcr_test_01",
        auth_source="db",
    )
    try:
        # Validation checks (wildcards, unsupported actions, extra fields, non-canonical resource paths)
        bad_wildcard = _valid_policy_payload("bad-wild", "api-e2e-agent")
        bad_wildcard["policyDefinition"]["rules"][0]["tools"] = ["*"]
        assert client.post("/api/v1/policies", json=bad_wildcard).status_code == 422

        bad_action = _valid_policy_payload("bad-act", "api-e2e-agent")
        bad_action["policyDefinition"]["rules"][0]["actions"] = ["SHELL_EXEC"]
        assert client.post("/api/v1/policies", json=bad_action).status_code == 422

        for non_canon in ("reports/./secret.csv", "reports//secret.csv", "reports/public/."):
            bad_res = _valid_policy_payload("bad-res-path", "api-e2e-agent")
            bad_res["policyDefinition"]["rules"][0]["resources"] = [non_canon]
            assert client.post("/api/v1/policies", json=bad_res).status_code == 422

        # Create policy (INACTIVE v1)
        create_res = client.post(
            "/api/v1/policies",
            json=_valid_policy_payload("e2e-search-policy", "api-e2e-agent"),
        )
        assert create_res.status_code == 201
        pol = create_res.json()
        assert pol["status"] == "INACTIVE"
        assert pol["version"] == 1
        assert pol["policyKey"] == "e2e-search-policy"

        # Duplicate policyKey -> 409
        dup_res = client.post(
            "/api/v1/policies",
            json=_valid_policy_payload("e2e-search-policy", "api-e2e-agent"),
        )
        assert dup_res.status_code == 409

        # List, Get, Patch (v2), Activate, Assign
        assert len(client.get("/api/v1/policies").json()) == 1
        assert client.get(f"/api/v1/policies/{pol['id']}").status_code == 200

        patch_res = client.patch(
            f"/api/v1/policies/{pol['id']}",
            json={"priority": 5, "description": "Updated high-priority deterministic search policy."},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["version"] == 2
        assert patch_res.json()["priority"] == 5

        act_res = client.post(f"/api/v1/policies/{pol['id']}/activate")
        assert act_res.status_code == 200
        assert act_res.json()["status"] == "ACTIVE"

        assign_res = client.post(
            f"/api/v1/policies/{pol['id']}/assignments",
            json={"agentId": agent_id},
        )
        assert assign_res.status_code == 201
        assert len(client.get(f"/api/v1/policies/{pol['id']}/assignments").json()) == 1

        # Authorize tool explicitly
        tools_before = client.get(f"/api/v1/agents/{agent_id}/tools").json()
        web_search_tool = next(t for t in tools_before if t["toolName"] == "web_search")
        assert web_search_tool["manifestStatus"] == "REQUESTED"
        assert web_search_tool["authorization"] is None

        auth_res = client.post(
            f"/api/v1/agents/{agent_id}/tools/{web_search_tool['toolId']}/authorize",
            json={"permissionScopes": ["search:public_web"]},
        )
        assert auth_res.status_code == 200
        assert auth_res.json()["authorizationStatus"] == "AUTHORIZED"
        assert auth_res.json()["grantedBy"] == "admin-op-01"

        # M-03: Invalid identifiers, CRLF/whitespace injection, and non-canonical paths rejected cleanly (422)
        for bad_agent in ("bad id", "agt_1\ninjected", "agt_1\r\n", "bad!agent"):
            r_bad_agent = client.post(
                "/api/v1/policy/evaluate",
                json={
                    "agentId": bad_agent,
                    "toolId": "web_search",
                    "requestedAction": "SEARCH",
                    "requestedResource": "docs/public/getting-started",
                    "requestedScope": "search:public_web",
                },
            )
            assert r_bad_agent.status_code == 422

        for bad_tool in ("web search", "web_search\n", "tool$bad", "web_search\x00"):
            r_bad_tool = client.post(
                "/api/v1/policy/evaluate",
                json={
                    "agentId": agent_id,
                    "toolId": bad_tool,
                    "requestedAction": "SEARCH",
                    "requestedResource": "docs/public/getting-started",
                    "requestedScope": "search:public_web",
                },
            )
            assert r_bad_tool.status_code == 422

        for bad_resource in ("docs/public/./getting-started", "docs//public/getting-started", "docs/public/."):
            r_bad_res = client.post(
                "/api/v1/policy/evaluate",
                json={
                    "agentId": agent_id,
                    "toolId": "web_search",
                    "requestedAction": "SEARCH",
                    "requestedResource": bad_resource,
                    "requestedScope": "search:public_web",
                },
            )
            assert r_bad_res.status_code == 422

        # M-03: Malformed / oversized X-Request-ID header must be replaced with valid UUID
        sanitized_eval = client.post(
            "/api/v1/policy/evaluate",
            headers={"X-Request-ID": "bad request id; drop table"},
            json={
                "agentId": agent_id,
                "toolId": "web_search",
                "requestedAction": "SEARCH",
                "requestedResource": "docs/public/getting-started",
                "requestedScope": "search:public_web",
                "presentedFingerprint": fingerprint,
            },
        )
        assert sanitized_eval.status_code == 200
        returned_req_id = sanitized_eval.json()["requestId"]
        assert returned_req_id != "bad request id; drop table"
        assert str(UUID(returned_req_id)) == returned_req_id
        assert sanitized_eval.headers["X-Request-ID"] == returned_req_id

        # Evaluate via authenticated PEP with valid X-Request-ID -> ALLOW
        eval_res = client.post(
            "/api/v1/policy/evaluate",
            headers={"X-Request-ID": "req-http-e2e-001"},
            json={
                "agentId": agent_id,
                "toolId": "web_search",
                "requestedAction": "SEARCH",
                "requestedResource": "docs/public/getting-started",
                "requestedScope": "search:public_web",
                "presentedFingerprint": fingerprint,
            },
        )
        assert eval_res.status_code == 200
        ev = eval_res.json()
        assert ev["decision"] == "ALLOW"
        assert ev["policyVersion"] == 2
        assert ev["requestId"] == "req-http-e2e-001"
        assert ev["reasonCode"] == "EXPLICIT_POLICY_ALLOW"

        # Decision audit lookup
        decisions = client.get("/api/v1/policy/decisions", params={"agentId": agent_id}).json()
        assert len(decisions) == 2
        assert client.get(f"/api/v1/policy/decisions/{ev['decisionId']}").status_code == 200

        # Revoke tool & deactivate policy
        rev_res = client.post(
            f"/api/v1/agents/{agent_id}/tools/{web_search_tool['toolId']}/revoke",
            json={"reason": "Rotating authorization grants"},
        )
        assert rev_res.status_code == 200
        assert rev_res.json()["authorizationStatus"] == "REVOKED"

        deact_res = client.post(f"/api/v1/policies/{pol['id']}/deactivate")
        assert deact_res.status_code == 200
        assert deact_res.json()["status"] == "INACTIVE"
    finally:
        client.app.dependency_overrides.pop(get_current_operator, None)
        client.app.dependency_overrides.pop(require_pep_service_auth, None)
