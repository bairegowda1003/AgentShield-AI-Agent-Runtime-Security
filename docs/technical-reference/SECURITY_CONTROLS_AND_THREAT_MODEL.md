# AgentShield — Security Controls & Threat Model

---

## 1. Security Design Principles

1. **Identity Is Not Authorization:** Verifying an Ed25519 agent identity (`VERIFIED`) establishes *who* the agent is, never *what* tools it may call. Agents start with zero active tool grants.
2. **Fail-Closed Defaults:** Missing JWT secrets (`< 32` chars), unverified/suspended/revoked agents, expired/revoked tool grants, missing or malformed policies, invalid resource paths, and expired approvals all default to `DENY` / `BLOCK` / HTTP `401`.
3. **Deterministic Authoritative Decisions:** Authorization is governed strictly by deterministic Python code (`DENY > REQUIRE_APPROVAL > ALLOW`), never `eval()` and never an LLM. Optional local Ollama output is advisory-only (`OLLAMA_ENABLED=false` by default).
4. **Privilege Separation:** Operator JWTs (`Authorization: Bearer ...`) cannot invoke PEP-only endpoints (`/policy/evaluate`, `/gateway/execute`), while PEP tokens (`X-PEP-Token`) cannot access operator admin routes. PEP credentials never enter browser storage.
5. **Secret & Payload Hygiene:** Passwords use `hashlib.scrypt`; private keys are never accepted or stored; PEP secrets and challenge nonces are stored only as SHA-256 hashes; logs, HTTP 422 handlers, monitoring DTOs, and audit `details_json` redact sensitive fields.

---

## 2. Trust Boundaries

| Boundary | Untrusted / Caller Side | Enforcement Mechanism | Protected Side |
| --- | --- | --- | --- |
| **B1: Public / Browser Entry** | Anonymous clients & browser storage | Rate limiters (`registration`, `login`, `challenge`, `verify`), CORS origin allowlist, `sessionStorage` JWTs | FastAPI `/api/v1` APIs |
| **B2: Operator Console Auth** | Human operators (`secadmin`, analysts, auditors) | HS256 JWT (`iss`, `aud`, `exp`, `nbf`, `jti`, `ver`), `revoked_operator_tokens`, 4-role RBAC | Control-plane state & admin mutations |
| **B3: Agent Identity Proof** | Autonomous agent workloads | Canonical SPKI Ed25519 PEM, single-use 256-bit challenge nonces (`120s` TTL, max 3 attempts), atomic challenge consumption | `agents` (`VERIFIED` + `ACTIVE`) |
| **B4: PEP Machine Gateway** | PEP services / runtime proxy | `X-PEP-Token` (`agsp_<id>.<secret>` constant-time digest check), environment binding (`request.environment`) | PDP (`/policy/evaluate`) & Gateway (`/gateway/execute`) |
| **B5: Tool & Resource Execution** | Tool invocation inputs & paths | Canonical resource validation (rejects `..`, `//`, `./`), explicit `tool_authorizations`, DLP + threat rules, allowlisted `SAFE_TOOL_HANDLERS` | Downstream resources & host filesystem |
| **B6: Forensic Audit Ledger** | Application services & admins | Append-only `audit_events`, ORM update/delete listeners (`AuditImmutabilityError`), SHA-256 chain from `AUDIT_GENESIS_HASH` | Integrity verification (`/audit/verify`) |

---

## 3. Threat Model & Implemented Mitigations

| Threat Scenario | Attack Vector | Implemented Mitigation |
| --- | --- | --- |
| **T1: Agent Spoofing / Replay** | Replaying a signed challenge or registering with private key | `AgentRegisterRequest` rejects private keys & unsupported methods (`SPIFFE_X509`, `SIGNED_JWT`); challenges are 256-bit single-use with atomic conditional DB updates (`attempts` capped at 3) and `120s` TTL. |
| **T2: Compromised Key Persistence** | Unauthorized key replacement | Self-service `rotate-key` requires valid Ed25519 signatures from **both** old and new private keys; `REVOKED` agents are terminal and cannot rotate or reactivate. |
| **T3: Privilege Escalation / RBAC Bypass** | Auditor attempting policy/approval mutations or self-approval | Route-level `require_roles(...)` enforces `AUDITOR` read-only vs `SECURITY_ANALYST` execute vs `SECURITY_ADMIN`/`SUPER_ADMIN` mutations; `approval_service` blocks self-approval by requester. |
| **T4: Path Traversal & Prefix Bypass** | Requesting `reports//restricted/file.csv` or `reports/restricted` without trailing slash to evade `reports/restricted/` `DENY` | `policy_engine.py` and Pydantic schemas reject non-canonical segments (`./`, `//`, `..`) and enforce directory-boundary matching so narrow `DENY`/`REQUIRE_APPROVAL` rules always override broad `ALLOW`. |
| **T5: Prompt & Argument Injection** | Submitting `"ignore previous instructions"`, `; rm -rf`, `UNION SELECT`, or `../` inside tool arguments | `threat_detector.py` runs deterministic regex and burst checks before policy/tool dispatch, escalating to `BLOCK` or `REVIEW` and persisting `ThreatDetectionRecord`. |
| **T6: PII / Secret Exfiltration** | Embedding PEM private keys, `agsp_` tokens, JWTs, API keys, SSNs, or emails in tool inputs | `dlp_inspector.py` blocks private keys/tokens/API keys and masks/flags PII according to `dlp_default_pii_action`, keeping raw secrets out of persisted events. |
| **T7: Approval Replay / Environment Spoofing** | Reusing an `APPROVED` token for different parameters or forging `request.environment` | Approvals bind SHA-256 `request_payload_hash` and atomically mark `consumed=True` on single use; PEP tokens bind `request.environment` to the credential's bound environment. |
| **T8: Arbitrary Code / Command Execution** | Registering a shell command or using `eval()` for policy conditions | Policy conditions use typed operators (`eq`, `neq`, `in`, `contains`, `gt`, `lt`) with zero `eval()`; `/tools` restricts handlers strictly to `SAFE_TOOL_HANDLERS`. |
| **T9: Credential Leakage in Logs / Errors** | Validation errors or debug logs printing passwords, JWTs, or private keys | `_sanitized_validation_handler` redacts sensitive fields in HTTP 422 responses; `SensitiveRedactionFilter` protects AgentShield, Uvicorn, and SQLAlchemy loggers; `.env*` and `*.db` are gitignored. |
| **T10: Audit Tampering** | Modifying or deleting stored audit records | `AuditEvent` blocks ORM `before_update`/`before_delete` mutations, chains `current_hash = SHA256(previous_hash + canonical_payload)`, and exposes full recomputation via `/api/v1/audit/verify`. |
