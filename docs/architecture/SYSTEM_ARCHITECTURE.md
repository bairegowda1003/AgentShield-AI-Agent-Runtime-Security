# AgentShield — System Architecture Documentation

**Project Title:** Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents

---

## 1. Architectural Overview

AgentShield separates **autonomous reasoning** from **tool authorization and persistence**. Instead of allowing an AI agent to hold direct service credentials or execute external capabilities unchecked, tool invocation requests are routed through the AgentShield FastAPI control plane acting as the Policy Enforcement Point (PEP) and Policy Decision Point (PDP).

### Implemented vs. Simulated vs. Planned Scope

- **Implemented & Verified:**
  - React + TypeScript + Vite operator console (`/`, `/welcome`, `/how-it-works`, `/login`, and 8 workspaces).
  - FastAPI REST control plane (`/api/v1`) with HS256 JWT operator auth, 4-role RBAC, and `X-PEP-Token` service authentication.
  - Local SQLite persistence (`backend/data/agentshield.db`) via SQLAlchemy 2.0 ORM and 6 Alembic migrations (`0001`–`0006`).
  - Ed25519 workload identity registration, challenge-response verification, and dual-proof key rotation.
  - Deterministic policy evaluation (`DENY > REQUIRE_APPROVAL > ALLOW`), scoped tool grants, pattern DLP, deterministic threat rules, single-use human approvals, bounded allowlisted demo tool execution (`SAFE_TOOL_HANDLERS`), and SHA-256 hash-chained audit logging.
- **Simulated (Browser Demo / Controlled Tool Handlers):**
  - `VITE_DATA_MODE=demo` offline fixtures, Architecture workspace Flow Simulator scenarios, Verification Lab comparative baseline metrics, and the four controlled demo tool handlers (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`).
- **Optional Advisory / Future Scope:**
  - Optional local Ollama advisory threat triage (`OLLAMA_ENABLED=false` by default; never makes authorization decisions).
  - Future migration from SQLite to PostgreSQL, external LangGraph runtime hooks, distributed Redis rate limiting, containerized tool isolation, and OpenTelemetry trace export.

---

## 2. Six Security & Governance Layers

```mermaid
flowchart LR
  subgraph L1["1. Agent Layer"]
    U["User / Operator Console"] --> A["Autonomous AI Agent (Untrusted Principal)"]
  end

  subgraph L2["2. Identity & Security Layer"]
    ID["Agent Identity Verification (Ed25519 SPKI)"]
    GW["AgentShield Security Gateway (Central PEP)"]
    GW --> ID
  end

  subgraph L3["3. Policy & Threat Inspection Layer"]
    POL["Policy Enforcement Engine (Deterministic PDP)"]
    THR["Threat & DLP Inspection Engine"]
    POL --> THR
  end

  subgraph L4["4. Governance Layer"]
    APR["Human Approval Manager (HITL Queue + TTL)"]
  end

  subgraph L5["5. Tool & Infrastructure Layer"]
    TOOLS["Allowlisted Safe Tool Handlers"]
  end

  subgraph L6["6. Audit & Observability Layer"]
    AUD["Audit & Event Engine (SHA-256 Chain)"]
    DB["SQLite + SQLAlchemy ORM (Future: PostgreSQL)"]
    OBS["Monitoring API & Console Charts"]
    AUD --> DB --> OBS
  end

  A -->|"Tool Call"| GW
  ID -->|"Verified Context"| POL
  GW -->|"Payload Scan"| THR
  POL -->|"REQUIRE_APPROVAL"| APR
  THR -->|"ALLOW Clean Call"| TOOLS
  APR -->|"Approved Release"| TOOLS
  GW -->|"Audit Event"| AUD
```

---

## 3. Runtime Security Gateway Lifecycle (12-Step Pipeline)

Executed in `backend/app/services/gateway_service.py` (`execute_via_runtime_gateway`) for every request reaching `POST /api/v1/gateway/execute` (PEP-authenticated) or `POST /api/v1/gateway/operator-execute` (RBAC operator proxy):

1. **Request Validation (`GatewayExecuteRequest`):** Validates IDs, action enum (`READ`, `WRITE`, `EXECUTE`, `EXPORT`, `NETWORK`), canonicalized resource path, scope, and `toolInput` JSON bounds.
2. **Caller Authentication & Environment Binding:** Verifies `X-PEP-Token` (or authenticated `SECURITY_ANALYST+` operator proxy) and binds `request.environment` server-side so callers cannot spoof environment context.
3. **Agent Identity & Lifecycle Gate (`identity_guard.py`):** Confirms the agent exists, is `ACTIVE`, has `identity_status == VERIFIED`, and preserves a valid public key SHA-256 fingerprint. Unverified, pending, suspended, or revoked agents fail closed (`BLOCK`).
4. **Registered Tool Lookup:** Confirms the target tool exists in `registered_tools`, is `is_active`, and supports the requested action.
5. **Explicit Scoped Tool Authorization (`tool_authorization.py`):** Checks `tool_authorizations` for an `ACTIVE`, non-expired, non-revoked grant matching the agent, tool, action, and scope.
6. **Deterministic Threat Detection (`threat_detector.py`):** Scans prompt context and serialized tool arguments for direct/indirect prompt injection, privilege escalation phrases, command/SQL injection tokens, path traversal, and rapid 60-second request bursts (`>= 12` events).
7. **Optional Advisory Ollama Classification:** Only when `OLLAMA_ENABLED=true`, queries local Ollama with a bounded timeout (`3.0s` default); unavailable or slow Ollama falls back gracefully without authorizing or blocking solely via LLM output.
8. **Pattern-Based DLP Inspection (`dlp_inspector.py`):** Scans request text and tool arguments for PEM private keys, PEP tokens, JWTs, API key patterns, emails, phone numbers, SSNs, and sensitive field keys; enforces `BLOCK`, `REDACT` (masks tool input), or `REVIEW`.
9. **Deterministic Policy Evaluation (`policy_engine.py`):** Evaluates active, assigned/wildcard rules by ascending priority (`DENY > REQUIRE_APPROVAL > ALLOW`), canonical resource prefix/exact matching, and operator conditions (`eq`, `neq`, `in`, `contains`, `gt`, `lt`).
10. **Human Approval Gate (`approval_service.py`):** For `REQUIRE_APPROVAL` verdicts, either creates a new TTL-bound `ApprovalRequest` bound to the SHA-256 request payload hash or atomically consumes a matching, unexpired `APPROVED` request exactly once (`single-use` replay protection).
11. **Bounded Tool Execution (`tool_registry.py`):** Only on `ALLOWED` verdicts, dispatches the sanitized input to an allowlisted handler in `SAFE_TOOL_HANDLERS` inside a timeout-bounded worker (`tool_execution_timeout_seconds`) and records `ToolExecutionRecord`.
12. **Tamper-Evident Audit & Telemetry (`audit_service.py`):** Persists `RuntimeGatewayEvent`, any `ThreatDetectionRecord` entries, and an append-only SHA-256 hash-chained `AuditEvent` with sensitive fields redacted.

---

## 4. Frontend Integration Architecture

- **Data Modes (`frontend/src/services/api/client.ts`):**
  - `VITE_DATA_MODE=api` (default in `frontend/.env.example`): Requires JWT login via `/login` (`AuthContext`), hydrates live state in `AppStateContext`, and dispatches mutating actions to FastAPI.
  - `VITE_DATA_MODE=demo`: Uses `frontend/src/services/mock/demoData.ts` for offline UI inspection without running FastAPI.
- **Session & Credential Hygiene:**
  - Operator JWTs are kept in `sessionStorage` (`agentshield.auth.token`)—never `localStorage`—and cleared on sign-out or HTTP `401`.
  - PEP service credentials never enter browser storage; operator-triggered evaluations from the UI go through `/api/v1/policy/operator-evaluate` and `/api/v1/gateway/operator-execute` using the operator's JWT.
