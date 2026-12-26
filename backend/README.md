# AgentShield Backend (Phase 2A + Phase 2B Identity)

Runtime Security and Governance Control Plane for Autonomous AI Agents.

## Environment & Requirements

- **OS:** Windows 11 (`8 GB` RAM)
- **Python:** `3.12.4` explicitly (`py -3.12` — do not use bare `py` if Python `3.14` is default)
- **Database:** SQLite (`backend/data/agentshield.db`) via SQLAlchemy 2.0 + Alembic migrations (structured for future PostgreSQL migration)
- **Cryptography:** PyCA `cryptography` (Ed25519 public-key identity verification)

## Setup

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Optional environment overrides: copy `.env.example` to `.env` inside `backend/`.

## Database Initialization & Alembic Migrations

Run migrations to initialize or upgrade `backend/data/agentshield.db`:

```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Current migrations:
- `20261225_0001`: `system_metadata` foundation table
- `20261226_0002`: `agents`, `agent_identity_challenges`, `agent_tools`, and `agent_lifecycle_events` tables

**SQLite Inspection (DB Browser for SQLite):**
Open `backend/data/agentshield.db` in DB Browser for SQLite to inspect `alembic_version`, `system_metadata`, `agents`, `agent_identity_challenges`, `agent_tools`, and `agent_lifecycle_events`.

## Running the FastAPI Server

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Implemented API Endpoints (`/api/v1`)
- **Health (Phase 2A):** `GET /api/v1/health`, `GET /api/v1/health/database`
- **Agent Identity & Registration (Phase 2B):**
  - `POST /api/v1/agents` — Register agent with Ed25519 SPKI public key (`PENDING_VERIFICATION`)
  - `GET /api/v1/agents` — List/filter registered agents
  - `GET /api/v1/agents/{agent_id}` — Detailed agent identity, requested tools, and lifecycle history
  - `PATCH /api/v1/agents/{agent_id}` — Update non-identity metadata
  - `POST /api/v1/agents/{agent_id}/challenge` — Issue single-use 256-bit anti-replay challenge (`120s` TTL)
  - `POST /api/v1/agents/{agent_id}/verify` — Verify Ed25519 signature atomically and activate agent
  - `POST /api/v1/agents/{agent_id}/rotate-key` — Self-service dual-proof key rotation
- **Admin-Gated Lifecycle Endpoints (Fail-Closed `501` Until Operator Auth RBAC):**
  - `POST /api/v1/agents/{agent_id}/suspend`
  - `POST /api/v1/agents/{agent_id}/activate`
  - `POST /api/v1/agents/{agent_id}/revoke`
  - `POST /api/v1/agents/{agent_id}/recovery-rotate-key`

### Explicit Scope Boundaries
- Only `ED25519_KEY` is operational in Phase 2B (`SPIFFE_X509` and `SIGNED_JWT` fail validation cleanly).
- Registration stores tools as `REQUESTED` only — deterministic tool authorization belongs to Phase 2C Policy Enforcement.
- Administrative lifecycle HTTP routes fail closed (`501 Not Implemented`) until Operator Authentication / RBAC is implemented.

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
