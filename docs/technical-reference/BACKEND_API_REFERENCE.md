# AgentShield — Backend API Documentation (`/api/v1`)

All endpoints are served under `/api/v1` (OpenAPI interactive docs available when running at `http://127.0.0.1:8000/api/v1/docs`). JSON payloads use camelCase aliases compatible with `frontend/src/types/backend.ts`.

---

## Authentication Mechanisms

1. **Operator JWT (`Authorization: Bearer <token>`):**
   - HS256 JWT issued by `POST /api/v1/auth/login` with claims `sub`, `jti`, `iss`, `aud`, `iat`, `nbf`, `exp`, `token_type="operator_access"`, `role`, and `ver` (`token_version`).
   - Verified on every protected route against active `operator_accounts`, matching `token_version`, and `revoked_operator_tokens`.
2. **Operator RBAC Roles (`require_roles`):**
   - `SUPER_ADMIN`: Full operator management (`/operators*`), admin actions, read/execute access.
   - `SECURITY_ADMIN`: Agent lifecycle management, policy/tool/PEP management, approval decisions, read/execute access.
   - `SECURITY_ANALYST`: Read access across all operational telemetry + operator-proxied gateway/policy execution (`/gateway/operator-execute`, `/policy/operator-evaluate`).
   - `AUDITOR`: Read-only access to agents, policies, decisions, approvals, audit logs, tools, and monitoring endpoints.
3. **Trusted PEP Credential (`X-PEP-Token: agsp_<credentialId>.<secret>`):**
   - Dedicated service authentication for machine-to-machine PEP callers on `/policy/evaluate` and `/gateway/execute`.
   - Operator Bearer JWTs are explicitly rejected on PEP-only endpoints.

---

## Endpoint Reference

### 1. Health (`backend/app/api/v1/health.py`)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Control plane liveness, version, environment, and uptime. |
| `GET` | `/api/v1/health/database` | Public | SQLite connectivity probe, table count, latency, and sanitized target identifier (never leaks absolute path or remote credentials). |

### 2. Operator Auth & Account Management (`backend/app/api/v1/auth.py`)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/bootstrap` | `X-Bootstrap-Token` | One-time HTTP bootstrap of initial `SUPER_ADMIN` when zero operators exist (fails closed if unset or already bootstrapped). |
| `POST` | `/api/v1/auth/login` | Public (Rate-limited `10/60s` user+IP, `30/60s` IP) | Verify scrypt password hash and issue HS256 JWT. |
| `POST` | `/api/v1/auth/logout` | Any Authenticated Operator | Revoke current JTI (or increment `token_version` with `allSessions=true`). |
| `GET` | `/api/v1/auth/me` | Any Authenticated Operator | Return current operator profile and role. |
| `POST` | `/api/v1/auth/change-password` | Any Authenticated Operator | Verify current password, enforce complexity, rotate password, revoke sessions. |
| `POST` | `/api/v1/operators` | `SUPER_ADMIN` | Create operator account with assigned RBAC role. |
| `GET` | `/api/v1/operators` | `SUPER_ADMIN` | List operator accounts (without password hashes). |
| `PATCH` | `/api/v1/operators/{operator_id}` | `SUPER_ADMIN` | Update operator role or `isActive` status; invalidates sessions when changed. |

### 3. PEP Service Credentials (`backend/app/api/v1/pep.py`)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/pep-credentials` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Issue `agsp_<id>.<secret>` (returned once; only SHA-256 hash stored). |
| `GET` | `/api/v1/pep-credentials` | `SUPER_ADMIN`, `SECURITY_ADMIN` | List PEP credential metadata (no secret hashes). |
| `POST` | `/api/v1/pep-credentials/{service_id}/rotate` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Revoke prior credential and issue replacement secret. |
| `POST` | `/api/v1/pep-credentials/{service_id}/revoke` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Immediately revoke active PEP credential. |

### 4. Agent Identity & Lifecycle (`backend/app/api/v1/agents.py`)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/agents` | Public registration (Rate-limited `10/60s` per IP) | Register agent with Ed25519 SPKI public key (`PENDING_VERIFICATION`; grants no tool permissions). |
| `GET` | `/api/v1/agents` | Reader+ (`AUDITOR`+) | List agents with search, operational status, identity status, and risk filters. |
| `GET` | `/api/v1/agents/{agent_id}` | Reader+ | Detailed agent profile, bound tool manifest, and lifecycle event history. |
| `PATCH` | `/api/v1/agents/{agent_id}` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Update non-identity metadata and requested manifest. |
| `POST` | `/api/v1/agents/{agent_id}/challenge` | Rate-limited `5/60s` | Issue single-use 256-bit challenge nonce (TTL 120s default; SHA-256 stored). |
| `POST` | `/api/v1/agents/{agent_id}/verify` | Rate-limited `10/60s` | Verify canonical Ed25519 signature atomically; activates `VERIFIED` agent. |
| `POST` | `/api/v1/agents/{agent_id}/rotate-key` | Rate-limited `10/60s` | Self-service Ed25519 rotation requiring valid signatures from both old and new private keys. |
| `POST` | `/api/v1/agents/{agent_id}/recovery-rotate-key` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Admin-authorized key replacement (prohibited on `REVOKED` agents). |
| `POST` | `/api/v1/agents/{agent_id}/suspend` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Suspend agent immediately. |
| `POST` | `/api/v1/agents/{agent_id}/activate` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Reactivate a verified suspended agent. |
| `POST` | `/api/v1/agents/{agent_id}/revoke` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Terminal revocation; cannot be reactivated or rotated. |

### 5. Policies, Assignments, Tool Grants & PDP (`backend/app/api/v1/policies.py`)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/policies` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Create versioned deterministic security policy. |
| `GET` | `/api/v1/policies` | Reader+ | List policies with optional status filter. |
| `GET` | `/api/v1/policies/{policy_id}` | Reader+ | Get single policy definition. |
| `PATCH` | `/api/v1/policies/{policy_id}` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Update policy and increment version. |
| `POST` | `/api/v1/policies/{policy_id}/activate` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Activate policy (`ACTIVE`). |
| `POST` | `/api/v1/policies/{policy_id}/deactivate` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Deactivate policy (`INACTIVE`). |
| `POST` | `/api/v1/policies/{policy_id}/assignments` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Assign policy explicitly to an agent. |
| `GET` | `/api/v1/policies/{policy_id}/assignments` | Reader+ | List agent assignments for policy. |
| `POST` | `/api/v1/agents/{agent_id}/tools/{tool_id}/authorize` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Grant explicit scoped tool permission (`ACTIVE` grant with optional expiry). |
| `GET` | `/api/v1/agents/{agent_id}/tools` | Reader+ | List requested tools and authorization grants for agent. |
| `POST` | `/api/v1/agents/{agent_id}/tools/{tool_id}/revoke` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Revoke tool authorization immediately. |
| `POST` | `/api/v1/policy/evaluate` | `X-PEP-Token` (`120/60s`) | Deterministic PDP evaluation binding `request.environment` to PEP credential environment. |
| `POST` | `/api/v1/policy/operator-evaluate` | `SECURITY_ANALYST`+ (`120/60s`) | Operator-authenticated deterministic PDP evaluation proxy (binds `settings.app_env`). |
| `GET` | `/api/v1/policy/decisions` | Reader+ | List recorded `policy_decisions`. |
| `GET` | `/api/v1/policy/decisions/{decision_id}` | Reader+ | Inspect single policy decision record. |

### 6. Human Approvals & Audit (`backend/app/api/v1/approvals.py`, `audit.py`)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/approvals` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Create manual pending approval bound to request payload hash. |
| `GET` | `/api/v1/approvals` | Reader+ | List approval requests with status/agent filters. |
| `GET` | `/api/v1/approvals/pending` | Reader+ | List `PENDING` approvals awaiting decision. |
| `GET` | `/api/v1/approvals/history` | Reader+ | List decided, expired, and cancelled approvals. |
| `GET` | `/api/v1/approvals/{approval_id}` | Reader+ | Inspect specific approval request and rationale. |
| `POST` | `/api/v1/approvals/{approval_id}/approve` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Approve pending request with mandatory rationale (blocks self-approval). |
| `POST` | `/api/v1/approvals/{approval_id}/deny` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Deny pending request with mandatory rationale. |
| `POST` | `/api/v1/approvals/{approval_id}/cancel` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Cancel pending request. |
| `GET` | `/api/v1/audit/events` | Reader+ | Query sanitized SHA-256 hash-chained `audit_events`. |
| `GET` | `/api/v1/audit/verify` | Reader+ | Recompute and verify full hash chain from `AUDIT_GENESIS_HASH`. |
| `GET` | `/api/v1/audit/events/{event_id}` | Reader+ | Retrieve single audit record. |

### 7. Controlled Tools, Runtime Gateway & Monitoring (`backend/app/api/v1/tools.py`, `gateway.py`)

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/tools` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Register tool mapped strictly to an allowlisted handler in `SAFE_TOOL_HANDLERS`. |
| `GET` | `/api/v1/tools` | Reader+ | List controlled tools. |
| `GET` | `/api/v1/tools/{tool_id}` | Reader+ | Inspect single controlled tool. |
| `PATCH` | `/api/v1/tools/{tool_id}/status` | `SUPER_ADMIN`, `SECURITY_ADMIN` | Enable or disable registered tool. |
| `POST` | `/api/v1/gateway/execute` | `X-PEP-Token` | Full 12-step runtime gateway interception + safe tool execution. |
| `POST` | `/api/v1/gateway/operator-execute` | `SECURITY_ANALYST`+ (`120/60s`) | Operator-proxied runtime gateway execution for the console. |
| `GET` | `/api/v1/monitoring/integrations` | Reader+ | Honest connectivity probe for FastAPI, SQLite, Gateway, Tools, and optional Ollama. |
| `GET` | `/api/v1/monitoring/metrics` | Reader+ | Aggregated runtime gateway metrics. |
| `GET` | `/api/v1/monitoring/events` | Reader+ | List `runtime_gateway_events`. |
| `GET` | `/api/v1/monitoring/threats` | Reader+ | Sanitized threat summary and recent `threat_detection_records`. |
| `GET` | `/api/v1/monitoring/executions` | Reader+ | Bounded `tool_execution_records`. |
