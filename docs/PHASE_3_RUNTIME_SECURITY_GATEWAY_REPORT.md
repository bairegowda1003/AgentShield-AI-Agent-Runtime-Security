# AgentShield — Phase 3 Runtime Security Gateway & Agent–Tool Execution Integration Report

**Milestone:** Prompt 3 of 5 — Runtime Security Gateway, Controlled Tool Execution, Threat Detection, DLP & Monitoring  
**Database Revision:** `20261230_0006` (`alembic upgrade head`)  
**Frontend Status:** Untouched (`frontend/` unmodified)

---

## 1. Architecture Summary

Phase 3 integrates AgentShield's completed Phase 2A–2E security controls into a single runtime Policy Enforcement Point (`POST /api/v1/gateway/execute`) sitting between autonomous AI agents and an allowlisted catalog of controlled demonstration tools:

1. **Request & Input Validation:** Pydantic v2 `StrictRequestModel` (`extra="forbid"`) enforces identifier formats, canonical resources, scope syntax, bounded `toolInput` keys, and strict `context` attribute allowlists.
2. **Trusted PEP Authentication & Anti-Spoofing:** Requires valid `X-PEP-Token` via `require_pep_service_auth`; rejects mismatched `request.environment` claims with HTTP 403 and binds `request.environment` from the verified credential.
3. **Replay / Idempotency Protection:** Duplicate `idempotencyKey` submissions are rejected with HTTP 409 Conflict and recorded in the audit log.
4. **Agent Identity & Lifecycle Gate (Phase 2B):** `verify_agent_identity_for_execution()` denies missing, `PENDING_VERIFICATION`, `SUSPENDED`, `REVOKED`, unverified, or fingerprint-mismatched agents fail-closed.
5. **Tool Grant Authorization (Phase 2C):** `verify_tool_authorization()` enforces bound `AgentTool` membership, active/unrevoked/unexpired `ToolAuthorization`, and exact scope membership.
6. **Controlled Tool Catalog & Schema Gate:** `RegisteredTool` enforces `is_active=True`, `supported_actions`, `required_scope`, allowlisted `SAFE_TOOL_HANDLERS`, and strict JSON `validate_tool_input()` (`additionalProperties: false`).
7. **Input DLP Inspection:** `inspect_payload_for_dlp()` scans `toolInput` recursively before threat/LLM/tool execution; blocks credentials, private-key PEM blocks, JWTs, API keys, PEP tokens, and sensitive secret fields (`DlpAction.BLOCK`), or masks PII (`EMAIL`, `PHONE`, `GOVT_ID_PAN_LIKE`, `GOVT_ID_AADHAAR_LIKE`) according to `dlp_default_pii_action`.
8. **Threat Detection:** `inspect_request_for_threats()` applies deterministic rules for `DIRECT_PROMPT_INJECTION`, `PRIVILEGE_ESCALATION`, `MALICIOUS_TOOL_ARGUMENTS`, `SUSPICIOUS_EXECUTION_PATTERN` (chaining + repeated-block burst window), plus optional `classify_with_ollama_optional()` (`OLLAMA_ENABLED=false` by default). Ollama only receives DLP-sanitized text, fails safely when unavailable, and can never override deterministic `DENY` or `BLOCK` controls.
9. **Deterministic Policy Engine (Phase 2C):** `evaluate_policies_deterministically()` enforces `DENY > REQUIRE_APPROVAL > ALLOW` with fail-closed default deny; threat/DLP `REVIEW` findings can escalate `ALLOW` to `REQUIRE_APPROVAL`, never bypass `DENY`.
10. **Human-in-the-Loop Approval Integration (Phase 2E):** `REQUIRE_APPROVAL` automatically creates `ApprovalRequest` or consumes a matching single-use `APPROVED` request via `consume_approved_request_for_evaluation()`, enforcing strict tuple binding (`agent_id`, `tool_id`, `requested_action`, `requested_resource`, `requested_scope`) and replay/expiry protection.
11. **Bounded Tool Execution & Output DLP:** `execute_registered_tool()` invokes allowlisted handlers only (`doc_lookup_v1`, `security_status_v1`, `sample_report_v1`, `sim_notify_v1`, `custom_demo_lookup_v1`) under `tool_execution_timeout_seconds`, then runs `inspect_payload_for_dlp()` on the output before delivery.
12. **Sanitized Monitoring & Tamper-Evident Audit Chain:** Persists `RuntimeGatewayEvent`, `ThreatDetectionRecord`, `ToolExecutionRecord`, and SHA-256 hash-chained `AuditEvent` records (`RUNTIME_GATEWAY_ENFORCED`), never storing raw secrets or unsanitized PII.

---

## 2. Files Implemented or Updated

| File | Purpose |
| :--- | :--- |
| `backend/app/core/config.py` & `backend/.env.example` | Added `OLLAMA_ENABLED=false`, `OLLAMA_MODEL`, `OLLAMA_TIMEOUT_SECONDS`, `TOOL_EXECUTION_TIMEOUT_SECONDS`, and `DLP_DEFAULT_PII_ACTION`. |
| `backend/app/schemas/common.py` | Added `GatewayOutcome`, `ToolExecutionStatus`, `DlpAction`, `ThreatRecommendedAction`, `DetectionSource`, and `RUNTIME_GATEWAY` / `THREAT_DETECTION` `AuditEventCategory` members. |
| `backend/app/models/gateway.py` & `backend/app/models/__init__.py` | SQLAlchemy 2.0 models `RegisteredTool`, `RuntimeGatewayEvent`, `ThreatDetectionRecord`, and `ToolExecutionRecord`. |
| `backend/alembic/versions/20261230_0006_runtime_gateway_tables.py` | Alembic migration `20261230_0006` creating the four Phase 3 tables and indexes. |
| `backend/app/schemas/gateway.py` | Strict request/response schemas for tool registry, gateway execution, DLP/threat findings, runtime metrics, and monitoring lists. |
| `backend/app/security/tool_registry.py` | Allowlisted demo tool handlers, idempotent demo seeding (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`), strict JSON input validator, and timeout-bounded executor. |
| `backend/app/security/dlp_inspector.py` | Recursive pattern-based DLP inspector with secret blocking, PII redaction, masked previews, and explicit regex limitation disclaimer. |
| `backend/app/security/threat_detector.py` | Deterministic threat-detection rules, repeated-block burst rule, and fail-safe optional Ollama classifier adapter. |
| `backend/app/services/gateway_service.py` | Tool registry management, 12-step `execute_via_runtime_gateway()`, and sanitized monitoring query services. |
| `backend/app/api/v1/tools.py` & `backend/app/api/v1/gateway.py` & `backend/app/api/v1/router.py` | RBAC-protected `/api/v1/tools*`, `/api/v1/monitoring/*`, and PEP-gated `/api/v1/gateway/execute` endpoints. |
| `backend/tests/test_runtime_gateway.py` & `backend/tests/test_approval_and_audit.py` | End-to-end Phase 3 test suite (`test_runtime_gateway.py`) and pinned `0005` Alembic roundtrip test. |
| `backend/README.md` | Updated API inventory and migration history through Phase 3. |

---

## 3. Verification Results

- **Alembic Migration:** `backend\.venv\Scripts\python.exe -m alembic upgrade head` succeeded -> current head is `20261230_0006 (head)`. Upgrade/downgrade roundtrip tested cleanly for both `20261229_0005` and `20261230_0006`.
- **Full Backend Test Suite:** `backend\.venv\Scripts\python.exe -m pytest backend\tests -q` -> **59 passed, 0 failed** (including 8 new Phase 3 integration/security test suites in `backend/tests/test_runtime_gateway.py`).
- **Live Uvicorn HTTP Verification:**
  - Verified `GET /api/v1/health` (`200`, `status="ok"`) and `GET /api/v1/health/database` (`200`, `databaseTarget="data/agentshield.db"`) against the live local SQLite database.
  - Verified full end-to-end live workflow on an isolated upgraded database (bootstrap -> login -> PEP credential -> agent registration & Ed25519 challenge verification -> tool authorization -> active policy assignment -> allowed `doc_lookup` execution -> blocked prompt-injection -> `sim_notify` `REQUIRE_APPROVAL` -> operator approve -> tampered resource `APPROVAL_BINDING_MISMATCH` -> exact approved retry `ALLOWED`/`SUCCESS` -> `/monitoring/metrics` (`totalRequests=5, allowedCount=2, blockedCount=2, requireApprovalCount=1`) -> `/audit/verify` (`valid=True`, `totalRecords=19`, `anomalies=[]`)).

---

## 4. Honest Security Boundaries & Limitations

- **Controlled Demonstration Tools:** Built-in tools (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`) execute local deterministic read/simulation handlers (`isDemo=True`, `executionModeLabel="CONTROLLED_DEMONSTRATION_TOOL"`). AgentShield never executes arbitrary user-supplied Python, eval/exec, or OS shell commands.
- **DLP Pattern Limits:** Regex-based DLP catches common credential, private key, email, phone, PAN-like, and Aadhaar-like formats deterministically, but cannot guarantee 100% recall on arbitrary unstructured or obfuscated data.
- **Optional Local LLM Classification:** `OLLAMA_ENABLED` defaults to `false`; even when enabled, Ollama is non-authoritative telemetry only and cannot override deterministic identity, grant, DLP, or `DENY` policy controls.
- **Known Uvicorn Default Access-Log Note:** Uvicorn's standard `AccessFormatter` expects a 5-tuple in `record.args`, whereas `SensitiveRedactionFilter` (`M-SEC-03` from Phase 2A) string-formats log records. Running Uvicorn with `--no-access-log` avoids formatter noise while preserving all structured `agentshield.*` application logs.
