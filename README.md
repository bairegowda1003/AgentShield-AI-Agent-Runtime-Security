# AgentShield – AI Agent Security & Governance

**Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents**

> **MCA Major Project** — **Baire Gowda** (`25PG00157`) · **Chanakya University**

*Secure Every Agent. Govern Every Action.*

---

## 1. Project Overview

Autonomous AI agents rely on Large Language Models (LLMs) to decide dynamically which external tools, APIs, and data resources to call. Without an independent control plane, tool-calling agents remain exposed to spoofed identities, prompt injection, over-privileged access, secret exposure, and unverified execution.

**AgentShield** acts as an out-of-band **Runtime Security and Governance Control Plane** standing between autonomous AI agents and downstream tools. Rather than relying on probabilistic LLM guardrails to authorize themselves, AgentShield verifies Ed25519 workload identity, evaluates deterministic security policies, scans arguments for threats and sensitive data (DLP), requires replay-safe human approvals when warranted, and records every event to an append-only SHA-256 hash-chained SQLite audit ledger paired with an interactive React 18 Security Operations Center (SOC) console.

---

## 2. Problem Statement

Conventional AI agent prototypes often share static environment credentials across tools and rely solely on natural-language system prompts for safety boundaries, causing five key security failures:

1. **Unverified Agent Identity:** Self-reported caller IDs cannot stop spoofing without asymmetric cryptographic proof of key ownership.
2. **Non-Deterministic Access Control:** Allowing an LLM or loose string match to evaluate permissions invites inconsistent decisions and path-traversal bypasses (`./`, `//`, `..`).
3. **Prompt Injection & Malicious Tool Arguments:** Adversarial instructions inside user prompts or retrieved files can hijack tool invocations or inject SQL and shell commands.
4. **Sensitive Data & Secret Exposure:** Agents can leak private keys, JWTs, API keys, or Personally Identifiable Information (PII) into downstream connectors, logs, or API error traces.
5. **Missing Human Governance & Audit Integrity:** High-risk actions run without bounded operator approval, and plain logs cannot verify whether audit records were tampered with.

---

## 3. Key Features

- **Ed25519 Cryptographic Agent Identity (`PENDING_VERIFICATION` → `ACTIVE` → `SUSPENDED` → `REVOKED`):** 128-bit `agt_*` IDs, SPKI public-key registration, SHA-256 fingerprints, single-use challenges (256-bit nonce hashes, 120s TTL, max 3 attempts), and dual-proof key rotation.
- **Separated Operator RBAC & Machine PEP Authentication:** Human operators authenticate via `hashlib.scrypt` passwords and HS256 JWTs (`jti` revocation + 4 roles: `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR`), while runtime gateway calls authenticate via separate environment-bound `X-PEP-Token` credentials (`agsp_<id>.<secret>`).
- **Deterministic Policy Decision Point (PDP) & Policy Enforcement Point (PEP):** Strict `DENY > REQUIRE_APPROVAL > ALLOW` precedence, fail-closed missing-policy defaults, canonical path boundary checks, and scoped non-expired `ToolAuthorization` grants.
- **12-Step Runtime Security Gateway (`/api/v1/gateway/execute`):** Mediates identity verification, tool grants, threat detection, DLP scanning, HITL approval checks, timeout-bounded allowlisted safe handlers (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`), and immutable audit writes.
- **Inline Threat Detection & DLP:** Deterministic scanning for prompt/SQL/command injection, traversal attempts, and 60-second bursts, plus automatic redaction/blocking of PEM keys, JWTs, secrets, and PII (with optional disabled-by-default Ollama advisory context that never authorizes execution).
- **Replay-Safe Human Approvals & SHA-256 Audit Ledger:** Single-use `ApprovalRequest` tokens bound to SHA-256 request payload hashes, SQLAlchemy ORM mutation prevention, and on-demand chain verification via `GET /api/v1/audit/verify`.
- **Enterprise SOC Console:** Metallic 3D Welcome experience plus 8 Midnight Obsidian dark-default (and Light-mode toggleable) workspaces responsive from `375px` mobile to desktop.

---

## 4. System Architecture Diagram

AgentShield mediates requests along an explicit fail-closed pipeline (`User / AI Agent → React Frontend → FastAPI Backend → Runtime Security Gateway → Identity Verification → Policy Engine → Threat Detection / DLP → Approval Workflow → Tool Execution → Audit Logging → SQLite Database`):

![AgentShield Complete System Architecture & Request Flow](docs/diagrams/system_architecture.png)

---

## 5. Backend Architecture Diagram

Inside `backend/app/`, fast API routing, RBAC/PEP checks, Ed25519 identity validation, PDP rule evaluation, threat/DLP scanners, HITL approval state, SHA-256 audit chaining, and SQLAlchemy 2.0 + SQLite persistence remain modularly separated:

![AgentShield Backend Architecture & Control-Plane Modules](docs/diagrams/backend_architecture.png)

Architecture reference documents:
- [System Architecture Reference](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Frontend Architecture](docs/architecture/FRONTEND_ARCHITECTURE.md)
- [Backend Architecture Assessment](docs/architecture/BACKEND_ARCHITECTURE_ASSESSMENT.md)

---

## 6. Technology Stack

| Layer | Technologies | Role in AgentShield |
| :--- | :--- | :--- |
| **Frontend UI** | React 18.3, TypeScript 5.7, Vite 6.4, React Router 7 | Public landing flow, Login, and 8 responsive SOC workspaces |
| **Visualization & Validation** | `@xyflow/react`, Recharts, Lucide Icons, Motion, React Hook Form, Zod | Interactive 6-layer architecture graph, analytics charts, DTO validation |
| **Backend API** | Python 3.12, FastAPI (`/api/v1`), Uvicorn, Pydantic v2 | Versioned REST API control plane with camelCase JSON serialization |
| **Cryptography & Auth** | PyCA `cryptography` (Ed25519 SPKI), `hashlib.scrypt`, HS256 JWT | Agent challenge-response identity, operator RBAC, PEP tokens |
| **Database & ORM** | SQLite (`backend/data/agentshield.db`), SQLAlchemy 2.0, Alembic | 18 normalized relational tables across 6 Alembic migrations |
| **Optional Local Advisor** | Ollama HTTP API (`OLLAMA_ENABLED=false`) | Optional non-authoritative risk triage only |
| **Testing & Quality** | Pytest 8.4, Node test runner, TypeScript `tsc`, static lint | 62 backend tests, 12 frontend unit tests, clean production builds |

---

## 7. Project Structure

```text
AgentShield/
├── backend/                          # FastAPI control plane, SQLAlchemy ORM, Alembic & pytest
│   ├── alembic/                      # 6 database migrations (20261225_0001 -> 20261230_0006 head)
│   ├── app/
│   │   ├── api/v1/                   # Versioned REST endpoints (/auth, /agents, /policy, /gateway, /approvals, /audit)
│   │   ├── core/                     # Environment settings, logging redaction filter, startup lifespan
│   │   ├── db/                       # SQLite session management with PRAGMA foreign_keys=ON
│   │   ├── middleware/               # X-Request-ID correlation & sanitized 422 handlers
│   │   ├── models/                   # 18 SQLAlchemy 2.0 database models
│   │   ├── schemas/                  # Pydantic v2 camelCase schemas & canonical path validators
│   │   ├── security/                 # Ed25519, PDP engine, Threat/DLP scanners, RBAC, PEP, rate limits
│   │   └── services/                 # 12-step runtime gateway, HITL approvals, SHA-256 audit service
│   ├── tests/                        # 12 automated pytest modules (62 test cases)
│   ├── .env.example                  # Backend configuration template
│   └── requirements.txt              # Python dependencies
├── frontend/                         # React + TypeScript + Vite SOC console
│   ├── scripts/                      # Custom lint-check.mjs & Node unit test runner
│   ├── src/
│   │   ├── components/               # Reusable cards, tables, drawers, badges, 3D HeroShieldEmblem
│   │   ├── contexts/                 # AuthContext, ThemeContext (dark default), AppStateContext
│   │   ├── services/api/             # Typed API client & DTO mappers
│   │   ├── utils/                    # Audit chain verifier, DLP helpers, local dev Ed25519 keygen
│   │   └── workspaces/               # Welcome, How It Works, Login & 8 security workspaces
│   ├── .env.example                  # Frontend Vite environment template
│   └── package.json                  # npm scripts & dependencies
├── docs/
│   ├── architecture/                 # System, frontend & backend architecture docs
│   ├── diagrams/                     # System & Backend Architecture PNG diagrams
│   ├── screenshots/                  # Verified application UI screenshots & university logo
│   └── technical-reference/        # API reference, schema, threat model, phase & audit reports
├── presentation/
│   └── AgentShield_MCA_Project_Presentation.pptx   # 10-slide MCA presentation deck
├── reports/
│   ├── AgentShield_MCA_Project_Report.docx         # Formal MCA project report (Word)
│   └── AgentShield_MCA_Project_Report.pdf          # Formal MCA project report (PDF)
├── .gitignore                        # Excludes .env*, *.db, *.pem, *.key, venvs & build outputs
└── README.md                         # Project documentation & setup guide
```

---

## 8. Main Modules

### Backend Modules (`backend/app/`)
- **Authentication, RBAC & PEP (`auth_service.py`, `auth_tokens.py`, `operator_auth.py`, `pep.py`, `cli.py`):** One-time admin bootstrap, `scrypt` password hashing, HS256 JWT issuance/revocation, least-privilege RBAC, interactive password reset CLI, and `X-PEP-Token` verification.
- **Agent Identity (`ed25519_identity.py`, `identity_guard.py`, `agent_service.py`):** Cryptographic SPKI validation, SHA-256 fingerprints, single-use challenges, and dual-signature key rotation.
- **Policy Engine & Tool Grants (`policy_engine.py`, `tool_authorization.py`, `policy_service.py`):** Priority-sorted rules, canonical resource boundaries, and scoped tool authorizations.
- **Runtime Gateway, Threat & DLP (`gateway_service.py`, `threat_detector.py`, `dlp_inspector.py`, `tool_registry.py`):** Central 12-step enforcement, injection/burst detection, secret/PII redaction, and safe tool dispatch.
- **Approvals & Audit (`approval_service.py`, `audit_service.py`, `models/audit.py`):** Payload-hash-bound HITL queue, self-approval/replay prevention, and SHA-256 hash-chained ledger.

### Frontend Workspaces (`frontend/src/`)
- **Welcome & Walkthrough:** `/welcome`, `/how-it-works`, `/login`
- **8 Security Operations Workspaces:** Command Center (`/dashboard`), Agent Identity Studio (`/agents`), Policy Enforcement Studio (`/policies`), Threat Detection Studio (`/threats`), Agent Architecture (`/architecture`), Approval & Audit Center (`/governance`), Security Verification Lab (`/verification`), and Integrations & Environment (`/integrations`).

---

## 9. Database Overview

AgentShield uses SQLite (`backend/data/agentshield.db`) managed by SQLAlchemy 2.0 and **6 Alembic migrations** (`20261225_0001` through `20261230_0006 (head)`), defining **18 tables** with `PRAGMA foreign_keys=ON`:

- **Control Metadata:** `system_metadata`
- **Agent Identity:** `agents`, `agent_identity_challenges`, `agent_tools`, `agent_lifecycle_events`
- **Policies & Decisions:** `security_policies`, `policy_assignments`, `tool_authorizations`, `policy_decisions`
- **Operator Auth & PEP:** `operator_accounts`, `revoked_operator_tokens`, `pep_service_credentials`
- **Approvals & Audit:** `approval_requests`, `audit_events`
- **Runtime Gateway:** `registered_tools`, `runtime_gateway_events`, `threat_detection_records`, `tool_execution_records`

See [Database Schema Reference](docs/technical-reference/DATABASE_SCHEMA.md) for full details.

---

## 10. Installation & Setup Instructions (Windows)

### Prerequisites
- **Python 3.12+** (`py -3.12 --version`)
- **Node.js 20+** and **npm** (`node -v`, `npm.cmd -v`)
- No Docker, Redis, or external PostgreSQL server required.

### Backend Setup
```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate strong random local secrets (`OPERATOR_JWT_SECRET` and `OPERATOR_BOOTSTRAP_TOKEN`) and add them to `backend/.env` (never commit `.env`):
```powershell
.\.venv\Scripts\python.exe -c "import secrets; print('OPERATOR_JWT_SECRET=' + secrets.token_urlsafe(32)); print('OPERATOR_BOOTSTRAP_TOKEN=' + secrets.token_urlsafe(32))"
```

Apply SQLite database migrations:
```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
```

### Frontend Setup
```powershell
cd frontend
npm.cmd install
Copy-Item .env.example .env
```

---

## 11. Backend & Frontend Execution Commands

Run each component in its own PowerShell terminal from the repository root:

**Backend Control Plane (`http://127.0.0.1:8000`):**
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Frontend Console (`http://localhost:5173`):**
```powershell
cd frontend
npm.cmd run dev
```

**Operator Bootstrap & CLI Password Reset:**
- Bootstrap the initial `SUPER_ADMIN` via `POST /api/v1/auth/bootstrap-admin` using the one-time `OPERATOR_BOOTSTRAP_TOKEN` from `backend/.env`.
- Reset the administrator password safely without echoing plaintext:
  ```powershell
  cd backend
  .\.venv\Scripts\python.exe -m app.cli reset-admin-password --username secadmin
  ```

---

## 12. Testing Instructions

**Backend Pytest Suite & Alembic Check:**
```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
cd backend; .\.venv\Scripts\python.exe -m alembic current
```
- **Observed Outcome:** `62 passed` across `12` test modules (`test_agent_crypto_and_lifecycle.py`, `test_agent_models.py`, `test_agents_api.py`, `test_approval_and_audit.py`, `test_auth_rbac_pep.py`, `test_database.py`, `test_health.py`, `test_policy_api.py`, `test_policy_engine.py`, `test_policy_models.py`, `test_runtime_gateway.py`, `test_schemas_compatibility.py`) and Alembic head `20261230_0006 (head)`.

**Frontend Lint, Unit Tests & Production Build:**
```powershell
cd frontend
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```
- **Observed Outcome:** `0` lint errors across `85` files, `12 passed` across `6` Node test suites, and clean `vite build` output in `frontend/dist/`.

---

## 13. Security Features

- **Fail-Closed Identity & Authorization Boundaries:** Unverified, suspended, revoked, or grant-less agents cannot execute tools.
- **Canonical Resource Path Protection:** Rejects `./`, `//`, trailing `/.`, and `..` traversal attempts across schemas and policy evaluation.
- **Automated Log & Error Redaction:** Custom HTTP 422 handlers and `SensitiveRedactionFilter` strip credentials, keys, and tokens from logs and responses.
- **Process-Local Sliding-Window Rate Limiters:** Bound registration, challenge issuance/verification, login, and PEP calls with `Retry-After` responses.
- **Browser Test-Key Safety:** `frontend/src/utils/ed25519TestKeys.ts` keeps local test keys strictly inside non-production browser session memory and never transmits private keys to the backend.

---

## 14. Current Limitations

- **Single-Host SQLite Persistence:** Local deployment uses SQLite (`PRAGMA foreign_keys=ON`); multi-worker clustered scale targets PostgreSQL 16.
- **In-Process Rate Limiting:** Sliding-window buckets run in single-process Python memory rather than distributed Redis.
- **Allowlisted In-Process Tool Handlers:** Currently executes four safe demonstration handlers (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`) rather than external container-sandboxed tools.
- **Deterministic Rules & Labeled UI Demos:** Pattern rules catch known signatures; offline demo fixtures (`VITE_DATA_MODE=demo`), Flow Simulator scenarios, and benchmark comparison targets are explicitly labeled demonstrations.

---

## 15. Future Scope

- Migrate persistence and caching to **PostgreSQL 16** and **Redis** for horizontal FastAPI scaling.
- Release an **Agent SDK / LangGraph middleware hook** to mediate real external autonomous workflows out of the box.
- Isolate downstream file/API execution inside **ephemeral Docker or MicroVM tool sandboxes** with strict egress rules.
- Export **OpenTelemetry** traces and anchor periodic SHA-256 audit digests to external Write-Once-Read-Many (WORM) storage.

---

## 16. Application Screenshots

### Welcome Page & Security Command Center

| Welcome Page (`/welcome`) | Security Command Center (`/dashboard`) |
| :---: | :---: |
| ![Welcome Page](docs/screenshots/01-welcome-page.png) | ![Security Command Center](docs/screenshots/02-command-center.png) |

### Agent Identity & Policy Enforcement Studios

| Agent Identity Studio (`/agents`) | Policy Enforcement Studio (`/policies`) |
| :---: | :---: |
| ![Agent Identity Studio](docs/screenshots/03-agent-identity.png) | ![Policy Enforcement Studio](docs/screenshots/04-policy-studio.png) |

### Threat Detection & Agent Architecture Overview

| Threat Detection Studio (`/threats`) | Agent Architecture – Flow Simulator (`/architecture`) |
| :---: | :---: |
| ![Threat Detection Studio](docs/screenshots/05-threat-detection.png) | ![Agent Architecture Overview](docs/screenshots/06-architecture-overview.png) |

### Interactive 6-Layer Architecture & Approval/Audit Center

| Agent Architecture – 6-Layer Graph (`/architecture`) | Approval & Audit Center (`/governance`) |
| :---: | :---: |
| ![Agent Architecture Graph](docs/screenshots/07-architecture-detail.png) | ![Approval & Audit Center](docs/screenshots/08-approval-audit.png) |

### Security Verification Lab & Integrations

| Security Verification Lab (`/verification`) | Integrations & Environment (`/integrations`) |
| :---: | :---: |
| ![Security Verification Lab](docs/screenshots/09-verification-lab.png) | ![Integrations & Environment](docs/screenshots/10-integrations.png) |

---

## 17. Project Report, Presentation & Technical Docs

- **MCA Major Project Report (Word):** [AgentShield_MCA_Project_Report.docx](reports/AgentShield_MCA_Project_Report.docx)
- **MCA Major Project Report (PDF):** [AgentShield_MCA_Project_Report.pdf](reports/AgentShield_MCA_Project_Report.pdf)
- **MCA Major Project Presentation (10 Slides):** [AgentShield_MCA_Project_Presentation.pptx](presentation/AgentShield_MCA_Project_Presentation.pptx)
- **Technical Reference Library:**
  - [Backend API Reference](docs/technical-reference/BACKEND_API_REFERENCE.md)
  - [Database Schema](docs/technical-reference/DATABASE_SCHEMA.md)
  - [Security Controls & Threat Model](docs/technical-reference/SECURITY_CONTROLS_AND_THREAT_MODEL.md)
  - [Testing & Verification Report](docs/technical-reference/TESTING_AND_VERIFICATION_REPORT.md)
  - [Known Limitations & Future Work](docs/technical-reference/KNOWN_LIMITATIONS_AND_FUTURE_WORK.md)
