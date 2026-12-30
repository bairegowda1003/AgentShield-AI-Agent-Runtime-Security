# AgentShield Backend (Phases 2A–3)

Runtime Security and Governance Control Plane for Autonomous AI Agents.

## Environment & Requirements

- **OS:** Windows 11 (`8 GB` RAM)
- **Python:** `3.12.4` explicitly (`py -3.12`)
- **Database:** SQLite (`backend/data/agentshield.db`) via SQLAlchemy 2.0 + Alembic migrations (structured for future PostgreSQL migration)
- **Cryptography:** Python 3.12 stdlib `hashlib.scrypt` + `hmac` + PyCA `cryptography` (Ed25519 workload identity, HS256 operator JWTs, SHA-256 hash-chained audit logs)

## Setup

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Copy `.env.example` to `.env` inside `backend/` and set strong local secrets before enabling login/bootstrap:
- `OPERATOR_JWT_SECRET` (minimum 32 characters; login and token checks fail closed without it)
- `OPERATOR_BOOTSTRAP_TOKEN` (optional minimum 32-character token if bootstrapping via HTTP instead of CLI)
- `PEP_SERVICE_CREDENTIALS_JSON` (optional environment-configured PEP credentials alongside DB-managed credentials)

## Database Initialization & Alembic Migrations

Run migrations from `backend\` to initialize or upgrade `backend/data/agentshield.db`:

```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Migrations:
- `20261225_0001`: `system_metadata` foundation table
- `20261226_0002`: `agents`, `agent_identity_challenges`, `agent_tools`, and `agent_lifecycle_events`
- `20261227_0003`: `security_policies`, `policy_assignments`, `tool_authorizations`, and `policy_decisions`
- `20261229_0004`: `operator_accounts`, `revoked_operator_tokens`, and `pep_service_credentials`
- `20261229_0005`: `approval_requests` and `audit_events`
- `20261230_0006`: `registered_tools`, `runtime_gateway_events`, `threat_detection_records`, and `tool_execution_records`

## Initial Admin Bootstrap & Running the Server

Bootstrap the initial `SUPER_ADMIN` interactively (no default password is ever shipped; password requires at least 12 characters with uppercase, lowercase, digit, and special character, and must not contain the username):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.cli bootstrap-admin --username secadmin --email secadmin@example.com --full-name "Security Admin"
```

If an existing `SUPER_ADMIN` password needs to be reset locally (preserving the account, validating complexity, hashing via scrypt, and invalidating prior JWT sessions):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.cli reset-admin-password --username secadmin
```

If generating fresh secrets manually for `backend/.env`:

```powershell
cd backend
.\.venv\Scripts\python.exe -c "import secrets; print('OPERATOR_JWT_SECRET=' + secrets.token_hex(32)); print('OPERATOR_BOOTSTRAP_TOKEN=' + secrets.token_hex(32))"
```

Start FastAPI:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

## Implemented API Endpoints (`/api/v1`)
- **Health (Phase 2A):** `GET /api/v1/health`, `GET /api/v1/health/database`
- **Authentication & Operators (Phase 2D):**
  - `POST /api/v1/auth/bootstrap`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `POST /api/v1/auth/change-password`
  - `POST /api/v1/operators`, `GET /api/v1/operators`, `PATCH /api/v1/operators/{operator_id}` (`SUPER_ADMIN` only)
  - `POST /api/v1/pep-credentials`, `GET /api/v1/pep-credentials`, `POST /api/v1/pep-credentials/{service_id}/rotate`, `POST /api/v1/pep-credentials/{service_id}/revoke` (`SUPER_ADMIN` / `SECURITY_ADMIN`)
- **Agent Identity & Lifecycle (Phase 2B + RBAC):**
  - `POST /api/v1/agents` (rate-limited `10/60s` per IP; creates `PENDING_VERIFICATION` agent only)
  - `POST /api/v1/agents/{agent_id}/challenge`, `POST /api/v1/agents/{agent_id}/verify`, `POST /api/v1/agents/{agent_id}/rotate-key`
  - `GET /api/v1/agents`, `GET /api/v1/agents/{agent_id}` (RBAC reader+)
  - `PATCH /api/v1/agents/{agent_id}`, `POST /suspend`, `POST /activate`, `POST /revoke`, `POST /recovery-rotate-key` (`SUPER_ADMIN` / `SECURITY_ADMIN`)
- **Deterministic Policy Engine & Tool Governance (Phase 2C + PEP Auth):**
  - Policy CRUD/activate/deactivate/assignments & tool `authorize`/`revoke` (`SUPER_ADMIN` / `SECURITY_ADMIN`; reads RBAC reader+)
  - `POST /api/v1/policy/evaluate` (`X-PEP-Token` trusted PEP auth only; rate-limited `120/60s`; binds `request.environment`)
  - `POST /api/v1/policy/operator-evaluate` (authenticated `SUPER_ADMIN` / `SECURITY_ADMIN` / `SECURITY_ANALYST`; keeps PEP credentials server-side for the frontend playground)
  - `GET /api/v1/policy/decisions`, `GET /api/v1/policy/decisions/{decision_id}` (RBAC reader+)
- **Human-in-the-Loop Approvals & Tamper-Evident Audit Chain (Phase 2E):**
  - `POST /api/v1/approvals`, `POST /api/v1/approvals/{approval_id}/approve`, `POST /api/v1/approvals/{approval_id}/deny`, `POST /api/v1/approvals/{approval_id}/cancel` (`SUPER_ADMIN` / `SECURITY_ADMIN`, self-approval blocked)
  - `GET /api/v1/approvals`, `GET /api/v1/approvals/pending`, `GET /api/v1/approvals/history`, `GET /api/v1/approvals/{approval_id}` (RBAC reader+)
  - `GET /api/v1/audit/events`, `GET /api/v1/audit/events/{event_id}`, `GET /api/v1/audit/verify` (RBAC reader+)
- **Controlled Tool Registry, Runtime Security Gateway & Monitoring (Phase 3 + Phase 4 Operator Proxy):**
  - `POST /api/v1/tools`, `PATCH /api/v1/tools/{tool_id}/status` (`SUPER_ADMIN` / `SECURITY_ADMIN`; only allowlisted safe handlers in `SAFE_TOOL_HANDLERS` permitted)
  - `GET /api/v1/tools`, `GET /api/v1/tools/{tool_id}` (RBAC reader+)
  - `POST /api/v1/gateway/execute` (`X-PEP-Token` trusted PEP auth only; 12-step enforcement, DLP, deterministic threat rules, optional advisory Ollama fallback when `OLLAMA_ENABLED=true`, policy PDP, approval consumption, bounded demo tool execution)
  - `POST /api/v1/gateway/operator-execute` (authenticated `SUPER_ADMIN` / `SECURITY_ADMIN` / `SECURITY_ANALYST`; server-side operator proxy keeping PEP credentials out of browser storage)
  - `GET /api/v1/monitoring/metrics`, `GET /api/v1/monitoring/events`, `GET /api/v1/monitoring/threats`, `GET /api/v1/monitoring/executions`, `GET /api/v1/monitoring/integrations` (RBAC reader+; sanitized records without raw secret/PII exposure)

## Running Tests

```powershell
cd C:\Users\BAIRE GOWDA\Downloads\AgentShield
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```
