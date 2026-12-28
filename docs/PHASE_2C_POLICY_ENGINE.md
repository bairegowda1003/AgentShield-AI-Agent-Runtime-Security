# AgentShield — Phase 2C: Deterministic Policy Engine & Tool Authorization

**Project:** AgentShield — Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents  
**Milestone:** Phase 2C Backend Security & Governance Core  
**Status:** Implemented and Verified (`backend/` only; `frontend/` untouched)  

---

## 1. Architecture Overview

Phase 2C adds a deterministic **Policy Enforcement Point (PEP)** and **Policy Decision Point (PDP)** cleanly layered on top of Phase 2B's cryptographic agent identity controls:

1. **Identity Layer (`backend/app/security/identity_guard.py`) — Phase 2B (Preserved):**
   - Verifies that the agent exists, has `ACTIVE` lifecycle status and `VERIFIED` identity status, holds a registered Ed25519 `identityFingerprint`, and matches any `presentedFingerprint`.
   - `PENDING_VERIFICATION`, `SUSPENDED`, and `REVOKED` agents fail closed immediately.
   - **Strict separation:** Cryptographic identity proves *who* the agent is, never *what tools it may call*.
2. **Tool Authorization PEP (`backend/app/security/tool_authorization.py`) — Phase 2C:**
   - Confirms the requested tool is explicitly bound to the agent (`AgentTool`), holds an explicit `ToolAuthorization` grant (`AUTHORIZED`), has not been revoked (`REVOKED`), has not expired (`expires_at`), and explicitly contains the requested `permission_scope`.
   - Expired grants detected during evaluation transition persisted `authorization_status` from `AUTHORIZED` to `EXPIRED`.
3. **Deterministic PDP (`backend/app/security/policy_engine.py`) — Phase 2C:**
   - Evaluates **only** `ACTIVE` `SecurityPolicy` records explicitly linked to the agent through `ACTIVE` `PolicyAssignment` rows, sorted deterministically by `(priority ASC, policy_key ASC)`.
   - Uses pure structured Python rule matching and predicate comparisons (`EQUALS`, `NOT_EQUALS`, `IN`, `NOT_IN`, `STARTS_WITH`) against validated agent/context fields. **Zero `eval()`, `exec()`, dynamic expression strings, or LLM calls** are used.
4. **Audit Persistence (`PolicyDecision`) — Phase 2C:**
   - Every executed evaluation—including identity denials, missing grants, policy denials, approval holds, allows, and caught internal evaluation failures—persists a `PolicyDecision` record tagged with `requestId` (`X-Request-ID`).
   - **Planned Phase 2D Integrity Upgrade:** Phase 2C `PolicyDecision` records do **not yet** carry a cryptographic SHA-256 hash chain; tamper-evident hash-chained audit logs remain a planned Phase 2D milestone, and current records must not be claimed tamper-evident.

---

## 2. Database Schema & Alembic Migration

Migration revision `20261227_0003` ([20261227_0003_policy_engine_tables.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/alembic/versions/20261227_0003_policy_engine_tables.py), `down_revision = "20261226_0002"`) adds four tables in SQLite ([policy.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/models/policy.py)):

| Table | Key Columns | Integrity & Relationships |
| --- | --- | --- |
| `security_policies` | `id`, `policy_key` (unique), `name`, `description`, `version`, `status`, `priority`, `policy_definition` (JSON), `created_at`, `updated_at` | `status` in `DRAFT \| ACTIVE \| INACTIVE`; indexed on `(status, priority)` |
| `policy_assignments` | `id`, `policy_id` (FK), `agent_id` (FK), `assignment_status`, `assigned_at` | Unique `(policy_id, agent_id)`; FK `CASCADE` to `security_policies.id` and `agents.id` |
| `tool_authorizations` | `id`, `agent_id` (FK), `tool_id` (FK), `authorization_status`, `permission_scope`, `granted_by`, `granted_at`, `expires_at`, `revoked_at` | Unique `(agent_id, tool_id)`; FK `CASCADE` to `agents.id` and Phase 2B `agent_tools.id` |
| `policy_decisions` | `id`, `decision_id` (unique), `agent_id`, `tool_id`, `requested_action`, `requested_resource`, `decision`, `reason_code`, `reason`, `policy_version`, `evaluated_at`, `request_id` | Plain indexed `agent_id` & `tool_id` (no FK) so fail-closed denials for unknown agents/tools persist reliably under SQLite `PRAGMA foreign_keys=ON` |

---

## 3. Policy Definition Schema & Examples

Validated by [policy.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/schemas/policy.py) with `extra="forbid"` (`StrictRequestModel`) and strict sanitization:

- **Forbidden & Non-Canonical Resource Patterns:** Implicit wildcards (`*`, `?`, `%`, `.*`), unsafe catch-all tokens (`all`, `any`, `global`), leading `/`, `./` dot segments, duplicate slashes (`//`), trailing `/.`, `..` traversal segments, whitespace/CR/LF/control characters, and unsupported actions or context keys are rejected cleanly with HTTP `422` (never silently normalized into allowed paths).
- **Strict Identifiers & Request Correlation:** `PolicyEvaluateRequest` enforces strict Phase 2B-aligned `agentId` (`^[a-z0-9_-]{3,64}$`), `toolId` (`^[a-z0-9_:-]{2,100}$`), and `presentedFingerprint` (`^sha256:[0-9a-f]{64}$`) patterns without silent trimming/truncation, rejecting CR/LF/whitespace injection. `RequestContextMiddleware` validates incoming `X-Request-ID` against `^[A-Za-z0-9._-]{1,64}$` and substitutes a fresh UUID whenever invalid or malformed.
- **Supported `requestedAction` values:** `READ`, `SEARCH`, `QUERY`, `EXPORT`, `SEND`, `WRITE`, `EXECUTE`, `DELETE`, `QUARANTINE`.
- **Supported condition fields:** `agent.riskTier`, `agent.department`, `agent.modelProvider`, `request.environment`, `request.sensitivity`, `request.impactLevel`.
- **Supported condition operators:** `EQUALS`, `NOT_EQUALS`, `IN`, `NOT_IN`, `STARTS_WITH`.
- **Resource matching:** Exact case-sensitive match (`finance/q4-summary.csv`) or segment-aware directory prefix ending with `/` (`reports/` matches `reports`, `reports/`, and `reports/q4/summary.csv`, never `reports-old/summary.csv`). Non-canonical paths also fail closed inside `policy_engine.py` (`INVALID_RESOURCE_PATH`).

### Example Policy Definition (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`)

```json
{
  "policyKey": "finance-tool-governance",
  "name": "Finance Agent Tool Controls",
  "description": "Explicit scoped access with strict export block and approval gate.",
  "priority": 100,
  "policyDefinition": {
    "schemaVersion": "1.0",
    "rules": [
      {
        "ruleId": "allow-public-reports-read",
        "effect": "ALLOW",
        "description": "Allow read-only search within public reports.",
        "agents": ["finance-analyst-01"],
        "tools": ["report-search"],
        "actions": ["READ", "SEARCH"],
        "resources": ["reports/public/"],
        "scopes": ["read_only"]
      },
      {
        "ruleId": "review-restricted-write",
        "effect": "REQUIRE_APPROVAL",
        "description": "Require human review for restricted ledger writes in production.",
        "agents": ["finance-analyst-01"],
        "tools": ["ledger-writer"],
        "actions": ["WRITE"],
        "resources": ["ledger/restricted/"],
        "scopes": ["ledger_write"],
        "conditions": [
          {
            "field": "request.environment",
            "operator": "EQUALS",
            "value": "production"
          }
        ]
      },
      {
        "ruleId": "deny-high-sensitivity-export",
        "effect": "DENY",
        "description": "Block any export of restricted financial data.",
        "agents": ["finance-analyst-01"],
        "tools": ["report-search", "ledger-writer"],
        "actions": ["EXPORT"],
        "resources": ["reports/public/", "ledger/restricted/"],
        "scopes": ["read_only", "export_data"],
        "conditions": [
          {
            "field": "request.sensitivity",
            "operator": "IN",
            "value": ["confidential", "restricted"]
          }
        ]
      }
    ]
  }
}
```

---

## 4. Deterministic Evaluation Decision Flow

`POST /api/v1/policy/evaluate` ([policy_service.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/services/policy_service.py)) executes these ordered gates:

1. **Gate 1 — Identity & Lifecycle Check (Phase 2B):**
   - Unknown `agentId` -> `DENY` (`AGENT_NOT_FOUND`)
   - `SUSPENDED` agent -> `DENY` (`AGENT_SUSPENDED`)
   - `REVOKED` agent -> `DENY` (`AGENT_REVOKED`)
   - Unverified / missing fingerprint -> `DENY` (`AGENT_NOT_VERIFIED`)
   - Mismatched `presentedFingerprint` -> `DENY` (`FINGERPRINT_MISMATCH`)
2. **Gate 2 — Agent-to-Tool Authorization PEP:**
   - Unbound tool -> `DENY` (`UNKNOWN_TOOL`)
   - No explicit `ToolAuthorization` grant -> `DENY` (`TOOL_NOT_AUTHORIZED`)
   - Revoked grant -> `DENY` (`TOOL_AUTHORIZATION_REVOKED`)
   - Past or exact-boundary (`expiresAt <= now`) or `EXPIRED` grant -> persists `EXPIRED`, returns `DENY` (`TOOL_AUTHORIZATION_EXPIRED`)
   - Requested scope not in `grant.permission_scope` -> `DENY` (`SCOPE_MISMATCH`)
3. **Gate 3 — Explicit Policy Assignment Lookup:**
   - Zero `ACTIVE` assigned policies -> `DENY` (`NO_ACTIVE_POLICY`)
4. **Gate 4 — Deterministic Rule Precedence & Missing Context Fail-Closed (`DENY > REQUIRE_APPROVAL > ALLOW`):**
   - Evaluates all rules across active assigned policies ordered by `(priority ASC, policy_key ASC)`:
     - Any matching `DENY` rule wins unconditionally -> `DENY` (`EXPLICIT_POLICY_DENY`)
     - Absent required context on an active restrictive (`DENY` / `REQUIRE_APPROVAL`) or `ALLOW` rule whose target/action/resource/scope matched never falls back to `ALLOW` (and never treats `None` as a successful `NOT_EQUALS`/`NOT_IN` match) -> fails closed with `DENY` (`MISSING_REQUIRED_CONTEXT`)
     - Otherwise any matching `REQUIRE_APPROVAL` rule wins -> `REQUIRE_APPROVAL` (`APPROVAL_REQUIRED_BY_POLICY`)
     - Otherwise first matching `ALLOW` rule wins -> `ALLOW` (`EXPLICIT_POLICY_ALLOW`)
     - Otherwise fail-closed -> `DENY` (`ACTION_MISMATCH` / `RESOURCE_MISMATCH` / `SCOPE_MISMATCH` / `CONDITION_MISMATCH` / `NO_MATCHING_POLICY_RULE`)
5. **Gate 5 — Exception Fail-Closed Guarantee:**
   - Any unexpected exception inside evaluation rolls back partial state, persists a `PolicyDecision` (`EVALUATION_INTERNAL_ERROR`), and returns `DENY`.

---

## 5. API Endpoints (`/api/v1`)

All JSON payloads use camelCase aliases (`CamelCaseModel`). All administrative policy, assignment, tool-grant, agent read/mutation (`GET /api/v1/agents`, `GET /api/v1/agents/{agent_id}`, `PATCH /api/v1/agents/{agent_id}`), and decision-history read routes depend on `require_operator_admin`, while runtime policy evaluation (`POST /api/v1/policy/evaluate`) depends on `require_pep_service_auth` ([operator_auth.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/security/operator_auth.py)). Every protected endpoint fails closed with HTTP `501` until Operator RBAC / PEP service authentication is implemented.

| Method | Path | Access | Summary |
| --- | --- | --- | --- |
| `POST` | `/api/v1/policies` | Admin-gated (`501`) | Create policy (`version=1`, `INACTIVE`) |
| `GET` | `/api/v1/policies` | Admin-gated (`501`) | List policies (`?status=`) |
| `GET` | `/api/v1/policies/{policy_id}` | Admin-gated (`501`) | Fetch policy by `id` |
| `PATCH` | `/api/v1/policies/{policy_id}` | Admin-gated (`501`) | Update metadata/rules (`version += 1`) |
| `POST` | `/api/v1/policies/{policy_id}/activate` | Admin-gated (`501`) | Transition policy to `ACTIVE` |
| `POST` | `/api/v1/policies/{policy_id}/deactivate` | Admin-gated (`501`) | Transition policy to `INACTIVE` |
| `POST` | `/api/v1/policies/{policy_id}/assignments` | Admin-gated (`501`) | Assign policy explicitly to agent |
| `GET` | `/api/v1/policies/{policy_id}/assignments` | Admin-gated (`501`) | List explicit assignments for policy |
| `POST` | `/api/v1/agents/{agent_id}/tools/{tool_id}/authorize` | Admin-gated (`501`) | Grant scoped/expiring tool authorization |
| `GET` | `/api/v1/agents/{agent_id}/tools` | Admin-gated (`501`) | List agent tools & grant status |
| `POST` | `/api/v1/agents/{agent_id}/tools/{tool_id}/revoke` | Admin-gated (`501`) | Revoke an agent tool grant |
| `GET` | `/api/v1/agents` | Admin-gated (`501`) | List registered AI agents |
| `GET` | `/api/v1/agents/{agent_id}` | Admin-gated (`501`) | Fetch agent identity details and lifecycle history |
| `PATCH` | `/api/v1/agents/{agent_id}` | Admin-gated (`501`) | Mutate agent attributes/tools (protected to prevent policy condition tampering) |
| `POST` | `/api/v1/policy/evaluate` | PEP-gated (`501`) | Deterministic evaluation + `PolicyDecision` persistence |
| `GET` | `/api/v1/policy/decisions` | Admin-gated (`501`) | Query audit decisions (`?agentId=&decision=&limit=`) |
| `GET` | `/api/v1/policy/decisions/{decision_id}` | Admin-gated (`501`) | Fetch single `PolicyDecision` by `decisionId` |

---

## 6. Verification & Observed Results

- **Alembic revision:** `20261227_0003 (head)` on `backend/data/agentshield.db` (non-destructive; no migration rewrite performed).
- **Backend pytest suite (`backend\.venv\Scripts\python.exe -m pytest -q`):** All Phase 2A, Phase 2B, and Phase 2C tests pass after remediation (including `H-01` path canonicalization, `H-02`/`M-02` `501` PEP & decision-read protection, `H-03` `PATCH /agents/{id}` `501` protection, `M-01` missing context fail-closed precedence, `M-03` identifier & `X-Request-ID` validation, and `L-01` exact expiration boundary `expires_at == now`).
- **Live FastAPI verification (`uvicorn app.main:app`):**
  - `GET /api/v1/health` -> HTTP `200`, `status: "ok"`.
  - `GET /api/v1/health/database` -> HTTP `200`, `alembicRevision: "20261227_0003"`, 10 tables ready.
  - `POST /api/v1/policies`, `POST /api/v1/policy/evaluate`, `GET /api/v1/policy/decisions`, and `PATCH /api/v1/agents/{agent_id}` all fail closed with HTTP `501` when unauthenticated, and unauthenticated evaluation writes zero `PolicyDecision` rows.

---

## 7. Remaining Limitations & Future PEP Requirements

1. **Operator Authentication / RBAC Deferred:** All policy management, assignment, tool-authorization, decision-audit read, and `PATCH /api/v1/agents/{agent_id}` endpoints return HTTP `501` until an authenticated Operator Auth / RBAC layer replaces `require_operator_admin` (intentionally zero hardcoded secrets/tokens).
2. **Future Authenticated PEP / Gateway Service Requirements (`require_pep_service_auth`):** When enabling `POST /api/v1/policy/evaluate` for live runtime gateways, the PEP authentication layer MUST:
   - Authenticate the calling gateway/service (mTLS / signed service credential / HMAC).
   - Apply request rate limiting to protect against evaluation and audit-table exhaustion.
   - Supply or derive trusted security `context` server-side so callers cannot spoof `request.environment`, `request.sensitivity`, or `request.impactLevel`.
   - Return only the minimum enforcement response needed by the caller, keeping detailed rule keys/descriptions restricted to protected operator audit logs.
3. **Cryptographic Audit Hash Chain Planned for Phase 2D:** Phase 2C `PolicyDecision` records do not yet form a SHA-256 hash chain and should not be considered tamper-evident until Phase 2D audit integrity is implemented alongside interactive human approval queues.
4. **Frontend Unchanged:** `frontend/` remains untouched and continues in demo mode until future backend integration milestones.
