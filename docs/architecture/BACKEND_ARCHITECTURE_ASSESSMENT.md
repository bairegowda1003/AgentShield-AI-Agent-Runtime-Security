# AgentShield – Phase 2 Backend Architecture Assessment

**Project:** AgentShield — Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents  
**Assessment Date:** December 25, 2026  
**Scope:** Pre-implementation inspection of the repository, local Windows 11 environment, frontend integration contracts, proposed FastAPI + PostgreSQL architecture, security controls, and phased execution plan.  
**Milestone Rule Compliance:** Read-only assessment; zero frontend files modified, zero packages installed, zero backend code created yet.

---

## 1. Current Environment Assessment

### 1.1 Host Hardware & Operating System
- **OS:** Microsoft Windows 11 Home Single Language (`10.0.26300`)
- **Physical Memory:** `7.69 GB` RAM (`8 GB` class laptop)
- **Resource Implication:** Memory headroom is tight once Vite (`~200 MB`), a browser (`~1.0–1.5 GB`), Windows 11 (`~3.0–3.5 GB`), PostgreSQL, FastAPI, and local LLM inference run concurrently. Lightweight native services and `1B` quantized models must be prioritized over heavy container stacks or `7B+` models.

### 1.2 Local Toolchain Verification
| Tool / Service | Observed Status | Path / Version / Notes |
| --- | --- | --- |
| **Python (PATH default)** | **Installed** | `Python 3.12.4` (`C:\Users\BAIRE GOWDA\AppData\Local\Programs\Python\Python312\python.exe`), `pip 26.0.1`, `sqlite3 3.45.3`, `venv` present |
| **Python (`py` launcher default `*`)** | **Installed** | `Python 3.14` (`C:\Users\BAIRE GOWDA\AppData\Local\Programs\Python\Python314\python.exe`), `pip 25.2` *(Caution: `py` without `-3.12` resolves to 3.14)* |
| **PostgreSQL** | **Not Installed** | `psql` not in `PATH`, no Windows `*postgres*` service registered, `C:\Program Files\PostgreSQL` absent |
| **Docker** | **Not Installed** | `docker` not recognized in `PATH` |
| **Ollama** | **Installed** | `ollama version is 0.40.26`; local models present: `llama3.2:1b` (`1.3 GB`) and `llama-guard3:1b` (`1.6 GB`) |
| **Node.js / npm** | **Installed** | Node `v22.13.0`, npm `10.9.2` (powers `frontend/`) |

### 1.3 Repository Structure (`AgentShield/`)
Currently, only the frontend application, workspace package wrapper, environment template, and documentation exist (`git status` shows clean existing structure with no `backend/` folder):

```text
AgentShield/
├── .env.example                 # VITE_DATA_MODE=demo|api, VITE_API_BASE_URL=/api/v1, VITE_API_TARGET=http://127.0.0.1:8000
├── package.json                 # npm workspaces root forwarding to frontend/
├── README.md
├── docs/                        # UI_DESIGN.md, FRONTEND_ARCHITECTURE.md, COMPONENTS.md, DEVELOPMENT_STATUS.md, FINAL_FRONTEND_AUDIT.md
└── frontend/                    # Complete React 18 + TypeScript + Vite 6 application
    ├── vite.config.ts           # Proxies /api -> http://127.0.0.1:8000
    └── src/
        ├── types/domain.ts      # Canonical TypeScript interfaces (351 lines)
        ├── services/api/        # client.ts & agentshieldApi.ts
        ├── contexts/            # AppStateContext.tsx (supports DATA_MODE='demo'|'api' hydration)
        ├── utils/hash.ts        # SHA-256 canonical audit payload + verifyAuditRecordsChain()
        └── workspaces/          # Welcome, How It Works, + 8 operational workspaces
```

---

## 2. Existing Frontend Integration Requirements

### 2.1 Existing Frontend Transport & Hydration Architecture (Implemented)
The frontend already isolates API integration inside three layers that Phase 2 must satisfy without rewriting frontend types:
1. **Dev Proxy & Config (`.env.example`, `frontend/vite.config.ts`):**
   - Requests to `/api/v1/*` proxy to `VITE_API_TARGET` (`http://127.0.0.1:8000`) when `VITE_DATA_MODE=api`.
   - `frontend/src/services/api/client.ts` exposes `apiFetch<T>()` expecting JSON responses (`Content-Type: application/json`) and throwing `ApiError` on non-`2xx` HTTP codes.
2. **Typed Service Adapter (`frontend/src/services/api/agentshieldApi.ts`):**
   - Already defines 13 typed `GET` methods and `hydrateWorkspaceState(signal)` via `Promise.all` for startup bootstrap in `api` mode.
3. **State Hydration (`frontend/src/contexts/AppStateContext.tsx`, `AppShell.tsx`):**
   - Automatically invokes `agentShieldApi.hydrateWorkspaceState(controller.signal)` when `DATA_MODE === 'api'`, rendering `TableSkeleton` during hydration and retryable `ErrorState` on failure.

### 2.2 JSON Serialization & Domain Contract Constraints (`frontend/src/types/domain.ts`)
- Every TypeScript interface uses **`camelCase`** property names (e.g., `identityVerified`, `assignedTools`, `previousHash`, `currentHash`, `verificationStatus`, `lastSeenAt`) and **ISO-8601 UTC timestamp strings** (`2026-12-11T04:22:10Z`).
- Every enum string is **UPPER_SNAKE_CASE** (`ALLOW`, `BLOCK`, `REVIEW`, `PENDING_VERIFICATION`, `DIRECT_PROMPT_INJECTION`, `CONFIGURED_LOCAL`, etc.).
- **Requirement:** FastAPI Pydantic v2 base response/request schemas should enable `alias_generator=to_camel` and `populate_by_name=True` so Python uses idiomatic `snake_case` internally while emitting and accepting the exact `camelCase` JSON expected by `domain.ts`.
- **Note on Existing Frontend Write Gaps:** Currently `agentshieldApi.ts` only implements `GET` endpoints (hydration). Once backend endpoints exist, `AppStateContext` mutations (registering agents, CRUD policies, threat triage, approving/rejecting requests, running verification tests, toggling integrations) will also need `POST`/`PATCH`/`DELETE` calls added to `agentshieldApi.ts` during integration.

### 2.3 Reusable Existing Logic & Prototyping Assets
| Asset | Location | Reuse in Phase 2 Backend |
| --- | --- | --- |
| **Domain Schemas & Enums** | `frontend/src/types/domain.ts` | Direct blueprint for SQLAlchemy models and Pydantic v2 DTOs |
| **Audit Canonical Payload** | `frontend/src/utils/hash.ts` | Mirror `sequence\|timestamp\|agentName\|tool\|action\|decision\|previousHash` in Python `hashlib.sha256` |
| **Deterministic Policy Precedence** | `frontend/src/workspaces/policy-enforcement/policyConstants.ts` | Port fail-closed operational/identity guards, ascending `priority` matching, and bound-tool fallback logic to authoritative Python PDP |
| **Deterministic Threat Patterns** | `frontend/src/workspaces/threat-detection/threatConstants.ts` | Port regex/keyword DLP, prompt-injection, command-metacharacter, and privilege-escalation detectors into Python Inspection Engine |
| **Env & Checklist Rules** | `frontend/src/workspaces/integrations/integrationsConstants.ts` | Mirror config validation semantics cleanly without exposing secrets |
| **Seed Fixtures** | `frontend/src/services/mock/demoData.ts` | Seed initial realistic baseline/demo records via Alembic/seed script (`is_demo=True` flag preserved) |

---

## 3. Proposed Modular FastAPI Backend Architecture

Create a sibling `backend/` package inside `AgentShield/` using Python `3.12.4`, **FastAPI**, **Pydantic v2**, **SQLAlchemy 2.0 (async)** with **asyncpg** (or psycopg3) + **Alembic**, keeping all runtime footprints lightweight for `7.69 GB` RAM:

```text
backend/
├── pyproject.toml / requirements.txt
├── alembic.ini
├── alembic/
│   └── versions/
├── app/
│   ├── main.py                      # FastAPI lifespan, CORS, exception handlers, /api/v1 router mount
│   ├── core/
│   │   ├── config.py                # pydantic-settings (DATABASE_URL, JWT secrets, OLLAMA_BASE_URL, mode)
│   │   ├── security.py              # Password hashing (Argon2/bcrypt), operator JWT, Ed25519 agent crypto
│   │   ├── logging.py               # Structured JSON logger with PII/secret redaction
│   │   └── database.py              # Async SQLAlchemy engine, pooled session dependency (small pool: size=5)
│   ├── schemas/                     # Pydantic v2 CamelCaseModel DTOs matching domain.ts 1:1
│   ├── models/                      # SQLAlchemy ORM models & PostgreSQL enums
│   ├── repositories/                # Data-access helpers (audit append lock, approval FOR UPDATE lock)
│   ├── security_engine/             # Core AgentShield Runtime Control Plane (authoritative)
│   │   ├── identity_verifier.py     # Verifies Ed25519 / JWT / SPIFFE agent signatures + operational status
│   │   ├── policy_engine.py         # Deterministic PDP (fail-closed, priority order, bound-tool check)
│   │   ├── threat_detector.py       # Deterministic rule/regex/DLP inspector + optional advisory LLM classifier
│   │   ├── approval_manager.py      # Creates/expires PENDING approval gates with SLA enforcement
│   │   ├── audit_service.py         # Serialized SHA-256 hash-chain writer & verifier
│   │   └── gateway.py               # Authoritative 9-stage Runtime Mediation Orchestrator (PEP)
│   ├── runtime/                     # Controlled Agent & Tool Execution Integration
│   │   ├── ollama_client.py         # Async httpx client for http://127.0.0.1:11434 (llama3.2:1b default)
│   │   ├── langgraph_runner.py      # LangGraph agent wrapper routing EVERY tool call through gateway.py
│   │   └── sandbox_tools.py         # Safe, isolated demonstration/lab tool adapters (never arbitrary host shell)
│   ├── verification/                # Experiment & Security Verification Runner
│   │   ├── scenarios.py             # Executable TEST-01..TEST-08 probe suite against live gateway
│   │   └── benchmarks.py            # Runs reproducible Baseline A, Baseline B & AgentShield evaluations
│   └── api/v1/                      # Versioned FastAPI routers mounted at /api/v1
│       ├── auth.py
│       ├── dashboard.py
│       ├── agents.py
│       ├── policies.py
│       ├── threats.py
│       ├── events.py
│       ├── governance.py
│       ├── gateway.py
│       ├── verification.py
│       └── integrations.py
└── tests/                           # pytest + httpx.AsyncClient unit & integration suites
```

### Architectural Principles
- **Single-Process Modular Monolith:** Fits `7.69 GB` RAM with low memory overhead (`~80–150 MB` RSS for Uvicorn + FastAPI) rather than splitting into separate microservices.
- **Strict Separation of Control Plane vs. Agent Reasoning:** Agents (`langgraph_runner.py` / `ollama_client.py`) never possess direct database credentials, filesystem write privileges, or unrestricted tool execution; every tool invocation must cross `gateway.py`.
- **Small Connection Pool:** Configure SQLAlchemy `pool_size=5, max_overflow=5` to conserve laptop memory.

---

## 4. API Endpoint Plan (`/api/v1`)

### 4.1 Endpoints Already Expected by `frontend/src/services/api/agentshieldApi.ts`
| Method & Path | Purpose | Frontend Caller |
| --- | --- | --- |
| `GET /api/v1/dashboard/summary` | KPI totals, posture score, 24H/7D/30D activity series, recommendations | `getCommandCenterSnapshot` |
| `GET /api/v1/agents` | List registered autonomous agents | `listAgents` |
| `GET /api/v1/policies` | List policy rules sorted by priority | `listPolicies` |
| `GET /api/v1/policies/history` | List policy version/change history entries | `listPolicyHistory` |
| `GET /api/v1/threats` | List detected threats with evidence & triage status | `listThreats` |
| `GET /api/v1/events` | List gateway interception decision events | `listEvents` |
| `GET /api/v1/governance/approvals` | List `PENDING` / `APPROVED` / `REJECTED` / `EXPIRED` requests | `listApprovals` |
| `GET /api/v1/governance/audit` | List SHA-256 hash-chained audit records | `listAuditRecords` |
| `GET /api/v1/verification/scenarios` | List `TEST-01..TEST-08` verification scenarios | `listVerificationScenarios` |
| `GET /api/v1/verification/runs` | List verification execution history | `listHistoricalRuns` |
| `GET /api/v1/verification/baselines` | Return Baseline A, Baseline B, and AgentShield metrics | `getBaselineComparisons` |
| `GET /api/v1/integrations` | List infrastructure & service integration health statuses (masked secrets) | `listIntegrations` |
| `GET /api/v1/notifications` | List operator notifications | `listNotifications` |

### 4.2 Additional Write, Runtime Interception & Auth Endpoints Needed for Full Integration
| Domain | Method & Path | Purpose |
| --- | --- | --- |
| **System / Auth** | `GET /api/v1/health` | Unauthenticated liveness/DB readiness probe |
| **System / Auth** | `POST /api/v1/auth/login`, `POST /auth/logout`, `GET /auth/me` | Operator authentication & session validation (Phase 2 security gate) |
| **Agents** | `POST /api/v1/agents` | Register agent + issue real Ed25519/JWT keypair fingerprint (return public key; private signing secret provisioned once out-of-band) |
| **Agents** | `PATCH /api/v1/agents/{agent_id}` | Update agent metadata & bound tool manifest |
| **Agents** | `PATCH /api/v1/agents/{agent_id}/status` | Transition `ACTIVE` / `INACTIVE` / `SUSPENDED` + audit entry |
| **Agents** | `POST /api/v1/agents/{agent_id}/verify` | Cryptographically verify / rotate workload credential (`VERIFIED`) |
| **Policies** | `POST /api/v1/policies`, `PATCH /policies/{id}`, `DELETE /policies/{id}` | Create, edit, toggle, delete policies + auto-append `policy_history` |
| **Policies** | `POST /api/v1/policies/{id}/duplicate` | Clone disabled policy draft |
| **Policies** | `POST /api/v1/policies/evaluate` | Non-executing deterministic dry-run evaluator for Policy Playground |
| **Threats** | `PATCH /api/v1/threats/{threat_id}` | Update triage status (`OPEN`/`INVESTIGATING`/`RESOLVED`) + analyst note |
| **Threats** | `POST /api/v1/threats/inspect` | Controlled pattern-inspection API for Threat Studio analyzer |
| **Gateway (PEP)** | `POST /api/v1/gateway/intercept` | **Core Runtime Interception Endpoint:** receives signed agent tool request, executes Identity + Policy + Threat pipeline, logs event & audit block, and returns `ALLOW` (executes sandboxed tool) / `BLOCK` / `REVIEW` (`approval_id`) |
| **Governance** | `POST /api/v1/governance/approvals/{id}/resolve` | Approve/reject `PENDING` request with mandatory rationale; enforces expiry and triggers atomic audit append |
| **Governance** | `POST /api/v1/governance/audit/verify` | Server-side full sequential SHA-256 chain verification |
| **Verification** | `POST /api/v1/verification/scenarios/{id}/run`, `POST /run-all` | Execute controlled security probe against live gateway (`PROTECTED_AGENTSHIELD` vs `UNPROTECTED_BASELINE`) |
| **Verification** | `POST /api/v1/verification/benchmarks/run` | Execute reproducible comparative benchmark experiments updating `baselines` with real empirical metrics |
| **Integrations** | `PATCH /api/v1/integrations/{id}`, `POST /integrations/{id}/test`, `POST /test-all` | Real local probes (PostgreSQL `SELECT 1`, Ollama `/api/tags`, OTel socket check) returning measured `responseTimeMs` |
| **Notifications** | `PATCH /api/v1/notifications/{id}/read`, `POST /read-all` | Persist notification read state |

---

## 5. PostgreSQL Database Schema Proposal

Normalized relational design in PostgreSQL 16 (with `timestamptz` UTC columns, foreign keys, and targeted indexes):

### Core Entities & Relationships
1. **`users`** (`id`, `username`, `email`, `password_hash`, `role` [`ADMIN`|`ANALYST`|`REVIEWER`|`VIEWER`], `is_active`, `created_at`) — operator identities for auth & approval attribution.
2. **`agents`** (`id`, `slug` UNIQUE, `name`, `owner`, `department`, `model_provider`, `model_name`, `endpoint`, `purpose`, `status`, `verification_method`, `identity_status`, `identity_verified`, `identity_fingerprint`, `public_key_pem`, `risk_tier`, `permissions_summary`, `is_demo`, `created_at`, `last_seen_at`)
3. **`agent_tools`** (`id`, `agent_id` FK -> `agents.id` ON DELETE CASCADE, `tool_name`, `permission_scope`, `created_at`, UNIQUE(`agent_id`, `tool_name`)) — normalizes `assignedTools` and `requestedPermissions` for strict SQL allowlist enforcement.
4. **`policies`** (`id`, `name`, `description`, `category`, `priority` INDEX, `enabled`, `target_agents`, `tool_pattern`, `condition_expression`, `decision`, `rationale`, `version`, `author_user_id` FK -> `users.id` NULLABLE, `author_name`, `is_demo`, `updated_at`)
5. **`policy_history`** (`id`, `policy_id` FK -> `policies.id` ON DELETE SET NULL, `policy_name`, `change_summary`, `changed_by`, `timestamp`)
6. **`security_events`** (`id`, `timestamp` INDEX, `agent_id` FK -> `agents.id`, `agent_name`, `event_type`, `resource`, `tool`, `decision`, `severity`, `summary`, `payload_excerpt` [redacted], `latency_ms`, `policy_matched_id` FK -> `policies.id` NULLABLE, `is_demo`)
7. **`threat_detections`** (`id`, `timestamp` INDEX, `category`, `severity`, `status`, `agent_id` FK -> `agents.id`, `detection_source`, `requested_tool`, `requested_action`, `affected_resource`, `title`, `summary`, `evidence_payload`, `indicators` JSONB, `detection_rule`, `related_policy_id` FK -> `policies.id` NULLABLE, `confidence_score`, `recommended_response`, `investigation_steps` JSONB, `triage_note`, `triaged_by_user_id` FK -> `users.id` NULLABLE, `triaged_at`, `is_demo`)
8. **`approval_requests`** (`id`, `timestamp`, `expires_at` INDEX, `expiry_summary`, `agent_id` FK -> `agents.id`, `requested_action`, `target_resource`, `tool_name`, `tool_arguments_hash`, `risk_level`, `reason_for_approval`, `risk_factors` JSONB, `decision_trace` JSONB, `payload_preview`, `related_policy_id` FK -> `policies.id` NULLABLE, `related_event_id` FK -> `security_events.id` NULLABLE, `related_threat_id` FK -> `threat_detections.id` NULLABLE, `status`, `reviewed_by_user_id` FK -> `users.id` NULLABLE, `reviewed_by`, `reviewed_at`, `reviewer_note`, `is_demo`)
9. **`audit_records`** *(Append-Only)* (`id`, `sequence` UNIQUE NOT NULL, `timestamp`, `agent_id` FK -> `agents.id`, `agent_name`, `tool`, `action`, `decision`, `severity`, `policy_matched`, `related_approval_id` FK NULLABLE, `related_threat_id` FK NULLABLE, `related_event_id` FK NULLABLE, `previous_hash` CHAR(64) NOT NULL, `current_hash` CHAR(64) NOT NULL, `hmac_signature` VARCHAR(128) NULLABLE, `is_demo`)
10. **`verification_scenarios`** (`id`, `code` UNIQUE, `title`, `category`, `severity`, `description`, `expected_outcome`, `decision_outcome`, `target_agent_name`, `target_tool`, `simulated_payload`, `mitigation_recommendation`, `is_demo`)
11. **`verification_runs`** (`id`, `scenario_id` FK -> `verification_scenarios.id`, `status`, `duration_ms`, `executed_at`, `mode`, `origin`, `profile_label`, `actual_result`, `evidence_summary`)
12. **`baseline_benchmarks`** (`id`, `system_id`, `system_name`, `subtitle`, `attack_success_rate_pct`, `detection_rate_pct`, `false_positive_rate_pct`, `unauthorized_action_rate_pct`, `policy_latency_ms`, `is_illustrative`, `measured_at`)
13. **`integration_configs` & `integration_health_checks`** (`integration_configs` stores metadata, `endpoint`, `enabled`, `configured`, `secret_env_var_name` — **never plaintext secrets**; `integration_health_checks` stores historical health probes FK -> `integration_configs.id`)
14. **`environment_profiles` & `notifications`** (`environment_profiles` stores non-secret demo/dev profile overrides per `development|staging|production`; `notifications` tracks alert read states).

---

## 6. Security Design (Authoritative Backend Controls)

1. **Operator Authentication & RBAC:**
   - Replace frontend reviewer placeholder strings with FastAPI session/JWT auth (`HttpOnly`, `SameSite=Lax` cookies or short-lived Bearer JWT + refresh rotation) and Argon2id password hashes.
   - Enforce RBAC on mutating endpoints (`ADMIN`: policies, agent verification, integrations; `REVIEWER`/`ANALYST`: approvals, threat triage; `VIEWER`: read-only telemetry).
2. **Cryptographic Agent Identity Verification:**
   - Each registered agent receives an asymmetric **Ed25519 keypair** or signed workload **JWT (`kid` + `exp` + `sub=agent_id`)**.
   - On every `/gateway/intercept` request, `identity_verifier.py` verifies the cryptographic signature, verifies `status == 'ACTIVE'` and `identity_verified == True`, and fails closed (`BLOCK`) on invalid, expired, or suspended identities.
3. **Authoritative Deterministic Policy Enforcement (PDP/PEP):**
   - Policy evaluation is **100% deterministic**:
     1. Fail-closed checks (`SUSPENDED` / `INACTIVE` / unverified identity -> immediate `BLOCK`).
     2. Evaluate enabled policies sorted ascending by `priority` using safe AST/structured predicate matching (no Python `eval()` or arbitrary code execution on `condition_expression`!).
     3. Default fail-closed fallback: `ALLOW` only if `tool_name` exists in the database `agent_tools` manifest and no `BLOCK`/`REVIEW` rule matched; otherwise `BLOCK`.
   - **Invariant:** No LLM (`llama3.2:1b` or `llama-guard3:1b`) is ever allowed to override a `BLOCK`/`REVIEW` policy verdict or grant tool permissions.
4. **Runtime Interception & Sandboxed Tool Execution:**
   - LangGraph tool wrappers call `gateway.intercept_tool_call(agent_ctx, tool_name, args)` before touching any external API or DB adapter.
   - `BLOCK` stops execution immediately, logs `security_events` + `threat_detections` + `audit_records`, and returns a structured policy denial to the agent.
   - `REVIEW` suspends execution, creates an expiring `approval_requests` record (`PENDING`, e.g., 15-minute TTL), binds a SHA-256 `tool_arguments_hash` to prevent TOCTOU argument tampering after approval, and awaits explicit human decision.
5. **Human-in-the-Loop Approval Integrity:**
   - Approval resolution acquires a PostgreSQL row lock (`SELECT ... FROM approval_requests WHERE id = :id FOR UPDATE`).
   - Checks `status == 'PENDING'` AND `now() < expires_at` (auto-transitioning expired rows to `EXPIRED`), requires non-empty rationale, records `reviewed_by_user_id`, and dispatches execution only if the action arguments match `tool_arguments_hash`.
6. **Threat Detection & Prompt-Injection Defense:**
   - Primary layer: deterministic regex, JSON Schema argument validation, path traversal checks, SQL/shell metacharacter blocking, and PII/secret DLP redaction prior to persistence (`security_events.payload_excerpt` stores redacted snippets only).
   - Optional secondary layer: `llama-guard3:1b` via Ollama may enrich risk scoring or flag ambiguous semantic injection **strictly as an advisory `REVIEW`/alert signal**, never to downgrade or bypass deterministic blocks.
7. **Tamper-Evident Audit Logging:**
   - `audit_records` uses PostgreSQL **advisory lock (`pg_advisory_xact_lock`)** during sequence assignment so concurrent requests never fork `previous_hash` or collide on `sequence`.
   - Computes canonical `SHA-256` matching `frontend/src/utils/hash.ts` plus optional server-held `HMAC-SHA256` signature (`AUDIT_HMAC_SECRET`).
   - Enforce DB-level immutability: grant `INSERT, SELECT` (and **revoke `UPDATE, DELETE`**) on `audit_records` for the FastAPI runtime DB role, keeping tamper simulation strictly disabled in production and restricted to test fixtures.

---

## 7. Phased Backend Development Plan

- **Phase 2A — Infrastructure, PostgreSQL & Core Read/Auth Foundation:**
  - Install PostgreSQL 16 natively on Windows 11 (tuned for `7.69 GB` RAM) and create dedicated `agentshield_app` (limited) and `agentshield_migrator` DB roles.
  - Initialize `backend/` under Python `3.12.4` venv with FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, `pytest`.
  - Create migrations + seed script loading initial fixtures cleanly (`is_demo=True`), and implement `/health`, `/auth/*`, and `/dashboard/summary`.
- **Phase 2B — Identity, Deterministic Policy Engine, Threat Inspector & Runtime Gateway:**
  - Implement `/agents`, `/policies`, `/threats`, and the core `/gateway/intercept` PEP pipeline (`Identity -> Policy -> Threat -> Audit`).
  - Mirror deterministic evaluation and add comprehensive `pytest` unit/integration tests covering fail-closed guards and safe condition parsing (zero `eval()`).
- **Phase 2C — Governance Approvals, Tamper-Evident Audit Chain & Integrations:**
  - Implement `/governance/approvals/*` with `FOR UPDATE` expiry locks, `/governance/audit/verify` with serialized SHA-256 chaining, and real local diagnostics in `/integrations` (PostgreSQL, Ollama, OTel probe).
  - Add write mutations in `frontend/src/services/api/agentshieldApi.ts` and validate end-to-end with `VITE_DATA_MODE=api`.
- **Phase 2D — LangGraph + Ollama Runtime & Empirical Evaluation Lab:**
  - Connect LangGraph agent workflow to local `ollama` (`llama3.2:1b`) with mandatory gateway interception middleware.
  - Execute `TEST-01..TEST-08` live verification probes and reproducible Baseline A (`unprotected`), Baseline B (`prompt filter`), and AgentShield empirical benchmark runs for MCA thesis evaluation.

---

## 8. Key Risks & Technical Recommendations

1. **Blockers Before Starting Phase 2A Implementation:**
   - **PostgreSQL 16 is not installed locally** — install native Windows PostgreSQL 16 (do **not** install Docker Desktop on a `7.69 GB` RAM host to avoid WSL2 memory starvation).
   - **Python Version Mismatch Hazard (`3.14` vs `3.12`):** Always create the backend virtual environment explicitly with `py -3.12 -m venv backend\.venv`, because plain `py` defaults to Python `3.14`.
2. **Memory Budget (`7.69 GB` RAM):**
   - Run `llama3.2:1b` (`1.3 GB`) rather than `7B+` models referenced in demo strings (`qwen2.5-coder:7b`), and unload `llama-guard3:1b` when running browser + Postgres + Vite simultaneously if RAM pressure rises.
3. **Avoid `eval()` on Policy `conditionExpression`:**
   - Parse the small deterministic predicate grammar safely using a custom tokenizer/AST whitelist (`agent.identityVerified`, `sensitivity`, `payload.containsPii`, `target.protected`, `action.impact`, `resource.tier`, `agent.assignedTools.includes(tool)`) rather than Python `eval()`.
4. **Preventing Frontend/Backend Contract Drift:**
   - Validate all FastAPI JSON payloads against `frontend/src/types/domain.ts` during integration tests (`camelCase` aliases, UTC ISO timestamps, exact enum strings).
5. **Distinguish Demo vs. Live Empirical Data:**
   - Keep `is_demo` / `is_illustrative` database flags explicit so seeded demo records are never reported as empirical MCA evaluation results once live experiments run.
