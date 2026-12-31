# AgentShield

**Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents**

*Secure Every Agent. Govern Every Action.*

AgentShield is a full-stack AI cybersecurity and governance control plane built as an MCA Major Project. It acts as an independent security mediation boundary between autonomous AI agents and controlled downstream tools, enforcing cryptographic workload identity, deterministic authorization policies, threat/DLP inspection, human-in-the-loop approvals, and tamper-evident audit logging.

---

## Project Implementation Boundaries (Honest Status)

| Layer / Capability | Current Implementation Status | Notes |
| --- | --- | --- |
| **Frontend Operator Console** (`React 18`, `TypeScript`, `Vite 6`) | **Implemented** | Welcome & How-It-Works screens, Login, and 8 responsive Midnight Obsidian Dark / Enterprise Light workspaces (`375px`–`1440px+`). |
| **Backend Control Plane** (`FastAPI`, `Python 3.12`) | **Implemented** | Versioned `/api/v1` REST API with HS256 JWT operator authentication, 4-role RBAC, PEP credential auth, and CORS protection. |
| **Database & Migrations** (`SQLite`, `SQLAlchemy 2.0`, `Alembic`) | **Implemented (Local)** | 18 relational tables in `backend/data/agentshield.db` managed via 6 Alembic migrations (`20261225_0001` through `20261230_0006`). PostgreSQL is a future deployment option. |
| **Agent Identity & Verification** (`Ed25519` SPKI + SHA-256 fingerprints) | **Implemented** | Single-use 256-bit challenge nonces, bounded retry lockouts, atomic replay protection, dual-signature self-rotation, and admin recovery. |
| **Deterministic Policy Engine (PDP)** | **Implemented** | Priority-sorted rules, `DENY > REQUIRE_APPROVAL > ALLOW` precedence, canonical resource path matching, explicit tool grants, fail-closed defaults. |
| **Runtime Security Gateway (PEP)** | **Implemented (Controlled Tools)** | 12-step enforcement pipeline (`POST /api/v1/gateway/execute` & `/gateway/operator-execute`) mediating allowlisted safe tool handlers (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`). |
| **Threat & DLP Inspection** | **Implemented (Deterministic Rules + Optional Ollama)** | Heuristic prompt-injection/argument-injection rules and regex DLP redaction/blocking. Optional local Ollama advisory triage is disabled by default (`OLLAMA_ENABLED=false`) and never authorizes tool calls. |
| **Human Approval & Tamper-Evident Audit** | **Implemented** | Request-hash-bound `ApprovalRequest` lifecycle with TTL expiry, single-use replay prevention, and SHA-256 hash-chained `audit_events` + `/api/v1/audit/verify`. |
| **Frontend Sandbox Demo & Flow Simulators** | **Simulated (In-Browser)** | Offline `VITE_DATA_MODE=demo` fixtures, Architecture Request Flow Simulator, and Verification Lab benchmark comparison tables (`Baseline A`, `Baseline B`, `Proposed AgentShield`). |
| **External Orchestration & Production Hardening** | **Planned / Future Scope** | External LangGraph runtime hooks, PostgreSQL migration, Redis distributed rate limiting, container tool sandboxing, and OpenTelemetry trace export. |

---

## Architecture Overview

```text
  [Operator UI / Console]          [External Caller / PEP]
            │                                 │
     Bearer JWT (RBAC)                 X-PEP-Token (agsp_...)
            ▼                                 ▼
  ┌───────────────────────────────────────────────────────────┐
  │            AgentShield FastAPI Control Plane              │
  │                                                           │
  │  1. Request Context & Sanitized Validation                │
  │  2. Ed25519 Agent Identity & Lifecycle Gate               │
  │  3. Explicit Scoped Tool Grant Verification               │
  │  4. Deterministic Threat + Pattern DLP Inspection         │
  │     (Optional Ollama Advisory Only — Never Authoritative) │
  │  5. Deterministic PDP (DENY > REQUIRE_APPROVAL > ALLOW)   │
  │  6. Single-Use Human Approval Gate (TTL + Payload Binding)│
  │  7. Allowlisted Safe Tool Handler Execution               │
  │  8. SHA-256 Hash-Chained Audit Log & Metrics              │
  └─────────────────────────────┬─────────────────────────────┘
                                │
                                ▼
             [SQLite + SQLAlchemy 2.0 + Alembic]
              (backend/data/agentshield.db, 18 tables)
```

---

## Repository Structure

```text
AgentShield/
├── README.md
├── package.json                 # Workspace root forwarding dev/build/typecheck to frontend
├── backend/
│   ├── .env.example             # Safe backend environment template
│   ├── alembic.ini              # Alembic migration configuration
│   ├── alembic/versions/        # 6 incremental schema migrations (0001–0006)
│   ├── app/
│   │   ├── api/v1/              # health, auth, pep, agents, policies, approvals, audit, tools, gateway
│   │   ├── core/                # Pydantic settings & sensitive-data log redaction
│   │   ├── db/                  # SQLAlchemy 2.0 engine, PRAGMA foreign_keys=ON, SessionLocal
│   │   ├── middleware/          # Request-ID & sanitized HTTP context middleware
│   │   ├── models/              # 18 ORM models across 7 modules
│   │   ├── schemas/             # Pydantic v2 camelCase-aliased request/response DTOs
│   │   ├── security/            # JWT/scrypt, RBAC, PEP auth, Ed25519, PDP, DLP, threats, rate limits
│   │   ├── services/            # Transactional business logic & gateway orchestration
│   │   ├── cli.py               # bootstrap-admin & reset-admin-password commands
│   │   └── main.py              # FastAPI app factory & sanitized validation error handler
│   ├── data/                    # Runtime SQLite DB directory (agentshield.db gitignored)
│   └── tests/                   # 11 pytest suites (61 test cases)
├── frontend/
│   ├── .env.example             # Safe frontend environment template (VITE_DATA_MODE=api)
│   ├── index.html               # Pre-paint dark theme loader
│   ├── scripts/                 # lint-check.mjs & Node test runner
│   └── src/
│       ├── app/                 # App.tsx, providers.tsx, ProtectedRoute router
│       ├── components/          # Shell, Topbar, Sidebar, DataTable, modals, drawers, badges
│       ├── contexts/            # ThemeContext, ToastContext, AuthContext, AppStateContext
│       ├── services/api/        # Typed HTTP client, DTO mappers & endpoint modules
│       ├── services/mock/       # Clearly labeled offline demonstration fixtures
│       ├── styles/              # Midnight Obsidian Dark / Light Enterprise CSS tokens & layouts
│       ├── types/               # Frontend domain & backend DTO TypeScript interfaces
│       └── workspaces/          # Welcome, How It Works, Login & all 8 operational workspaces
└── docs/                        # Architecture, API, DB schema, security, verification & MCA report
```

---

## Windows Setup & Execution Guide

### Prerequisites
- **OS:** Windows 11 (verified on 8 GB RAM hardware)
- **Python:** `3.12.4` (`py -3.12`)
- **Node.js:** `20+` (`npm.cmd`)

### 1. Backend Setup (FastAPI + SQLite)

```powershell
cd C:\Users\BAIRE GOWDA\Downloads\AgentShield\backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate strong secrets (`>= 32` characters) and add `OPERATOR_JWT_SECRET` (and optionally `OPERATOR_BOOTSTRAP_TOKEN`) to `backend\.env`:

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print('OPERATOR_JWT_SECRET=' + secrets.token_hex(32)); print('OPERATOR_BOOTSTRAP_TOKEN=' + secrets.token_hex(32))"
```

Apply SQLite database migrations and create the initial `SUPER_ADMIN` interactively:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.cli bootstrap-admin --username secadmin --email secadmin@example.com --full-name "Security Admin"
```

*(If an existing `SUPER_ADMIN` password needs resetting later, run `.\.venv\Scripts\python.exe -m app.cli reset-admin-password --username secadmin`.)*

Start the backend server:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup (React + Vite)

```powershell
cd C:\Users\BAIRE GOWDA\Downloads\AgentShield\frontend
Copy-Item .env.example .env
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173`, navigate from the Welcome screen (`Enter Security Console`), and sign in at `/login` with your bootstrapped operator account.

*(To inspect UI-only offline fixtures without starting the backend, set `VITE_DATA_MODE=demo` in `frontend\.env`.)*

### 3. Running Verification Suites

```powershell
# Backend tests (from repo root)
cd C:\Users\BAIRE GOWDA\Downloads\AgentShield
backend\.venv\Scripts\python.exe -m pytest backend\tests -q

# Check current Alembic revision (from backend\)
cd C:\Users\BAIRE GOWDA\Downloads\AgentShield\backend
.\.venv\Scripts\python.exe -m alembic current

# Frontend lint, unit tests, and production build (from frontend\)
cd C:\Users\BAIRE GOWDA\Downloads\AgentShield\frontend
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

---

## Documentation Index

- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Backend API Reference](docs/BACKEND_API_REFERENCE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Security Controls & Threat Model](docs/SECURITY_CONTROLS_AND_THREAT_MODEL.md)
- [Testing & Verification Report](docs/TESTING_AND_VERIFICATION_REPORT.md)
- [Known Limitations & Future Enhancements](docs/KNOWN_LIMITATIONS_AND_FUTURE_WORK.md)
- [Final MCA Major Project Report](docs/MCA_MAJOR_PROJECT_REPORT.md)
