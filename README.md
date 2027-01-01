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

## 4. Technology Stack

| Layer | Technologies | Role in AgentShield |
| :--- | :--- | :--- |
| **Frontend UI** | React 18.3, TypeScript 5.7, Vite 6.4, React Router 7 | Public landing flow, Login, and 8 responsive SOC workspaces |
| **Visualization & Validation** | `@xyflow/react`, Recharts, Lucide Icons, Motion, React Hook Form, Zod | Interactive 6-layer architecture graph, analytics charts, DTO validation |
| **Backend API** | Python 3.12, FastAPI (`/api/v1`), Uvicorn, Pydantic v2 | Versioned REST API control plane with camelCase JSON serialization |
| **Cryptography & Auth** | PyCA `cryptography` (Ed25519 SPKI), `hashlib.scrypt`, HS256 JWT | Agent challenge-response identity, operator RBAC, PEP tokens |
| **Database & ORM** | SQLite (`backend/data/agentshield.db`), SQLAlchemy 2.0, Alembic | 18 normalized relational tables across 6 Alembic migrations |
| **Optional Local Advisor** | Ollama HTTP API (`OLLAMA_ENABLED=false`) | Optional non-authoritative risk triage only |
| **Testing & Quality** | Pytest, Node test runner, TypeScript `tsc`, static lint | Automated backend pytest suite, frontend unit tests, static hygiene lint & builds |

---

## 5. Project Structure

```text
AgentShield/
├── backend/                          # FastAPI control plane, SQLAlchemy ORM, Alembic & pytest
│   ├── alembic/                      # 6 database migrations (20261225_0001 -> 20261230_0006 head)
│   ├── app/
│   │   ├── api/v1/                   # Versioned REST endpoints (/auth, /agents, /policies, /gateway, /approvals, /audit, /tools, /pep, /health)
│   │   ├── core/                     # Environment settings, logging redaction filter
│   │   ├── db/                       # SQLite session management with PRAGMA foreign_keys=ON
│   │   ├── middleware/               # X-Request-ID correlation context middleware
│   │   ├── models/                   # SQLAlchemy 2.0 database models
│   │   ├── schemas/                  # Pydantic v2 camelCase schemas & canonical path validators
│   │   ├── security/                 # Ed25519, PDP engine, Threat/DLP scanners, RBAC, rate limits, tool registry
│   │   └── services/                 # 12-step runtime gateway, HITL approvals, SHA-256 audit service
│   ├── data/                         # Local runtime SQLite database directory
│   ├── tests/                        # 12 automated pytest modules (62 test cases)
│   ├── alembic.ini                   # Alembic migration configuration
│   ├── .env.example                  # Backend configuration template
│   ├── README.md                     # Backend-specific setup documentation
│   └── requirements.txt              # Python dependencies
├── frontend/                         # React + TypeScript + Vite SOC console
│   ├── public/                       # Static vector branding mark
│   ├── scripts/                      # Custom lint-check.mjs & Node unit test runner
│   ├── src/
│   │   ├── app/                      # App entry, providers & React Router configuration
│   │   ├── components/               # Reusable cards, tables, drawers, badges, layout & dialogs
│   │   ├── contexts/                 # AuthContext, ThemeContext (dark default), AppStateContext, ToastContext
│   │   ├── services/api/             # Typed API client, auth, gateway & governance mappers
│   │   ├── services/mock/            # Labeled demonstration fixture data
│   │   ├── styles/                   # Design tokens, base, layout, welcome & workspace CSS
│   │   ├── types/                    # Domain & backend TypeScript definitions
│   │   ├── utils/                    # Audit hash verifier, unit tests & dev Ed25519 keygen helper
│   │   └── workspaces/               # Welcome, How It Works, Login & 8 security workspaces
│   ├── .env.example                  # Frontend Vite environment template
│   ├── README.md                     # Frontend-specific documentation
│   └── package.json                  # npm scripts & dependencies
├── docs/
│   ├── architecture/                 # System, frontend & backend architecture docs
│   ├── diagrams/                     # System & Backend Architecture PNG diagrams
│   ├── screenshots/                  # Application UI screenshots & inventory README
│   └── technical-reference/        # API reference, schema, threat model, phase & audit reports
├── .env.example                      # Root environment template
├── .gitignore                        # Excludes .env*, *.db, *.pem, *.key, venvs & build outputs
├── LICENSE                           # Project license
├── package.json                      # Root workspace metadata
└── README.md                         # Project documentation & setup guide
```

---

## 6. Main Modules

### Backend Modules (`backend/app/`)
- **Authentication, RBAC & PEP (`services/auth_service.py`, `security/auth_tokens.py`, `security/operator_auth.py`, `api/v1/pep.py`, `cli.py`):** One-time admin bootstrap, `scrypt` password hashing, HS256 JWT issuance/revocation, least-privilege RBAC, interactive password reset CLI, and `X-PEP-Token` verification.
- **Agent Identity (`security/ed25519_identity.py`, `security/identity_guard.py`, `services/agent_service.py`):** Cryptographic SPKI validation, SHA-256 fingerprints, single-use challenges, and dual-signature key rotation.
- **Policy Engine & Tool Grants (`security/policy_engine.py`, `security/tool_authorization.py`, `services/policy_service.py`):** Priority-sorted rules, canonical resource boundaries, and scoped tool authorizations.
- **Runtime Gateway, Threat & DLP (`services/gateway_service.py`, `security/threat_detector.py`, `security/dlp_inspector.py`, `security/tool_registry.py`):** Central 12-step enforcement, injection/burst detection, secret/PII redaction, and safe tool dispatch.
- **Approvals & Audit (`services/approval_service.py`, `services/audit_service.py`, `models/audit.py`):** Payload-hash-bound HITL queue, self-approval/replay prevention, and SHA-256 hash-chained ledger.

### Frontend Workspaces (`frontend/src/workspaces/`)
- **Welcome & Walkthrough:** `/welcome`, `/how-it-works`, `/login`
- **8 Security Operations Workspaces:** Command Center (`/dashboard`), Agent Identity Studio (`/agents`), Policy Enforcement Studio (`/policies`), Threat Detection Studio (`/threats`), Agent Architecture (`/architecture`), Approval & Audit Center (`/governance`), Security Verification Lab (`/verification`), and Integrations & Environment (`/integrations`).

---

## 7. Database Overview

AgentShield uses SQLite (`backend/data/agentshield.db`) managed by SQLAlchemy 2.0 and **6 Alembic migrations** (`20261225_0001` through `20261230_0006 (head)`), defining **18 tables** with `PRAGMA foreign_keys=ON`:

- **Control Metadata:** `system_metadata`
- **Agent Identity:** `agents`, `agent_identity_challenges`, `agent_tools`, `agent_lifecycle_events`
- **Policies & Decisions:** `security_policies`, `policy_assignments`, `tool_authorizations`, `policy_decisions`
- **Operator Auth & PEP:** `operator_accounts`, `revoked_operator_tokens`, `pep_service_credentials`
- **Approvals & Audit:** `approval_requests`, `audit_events`
- **Runtime Gateway:** `registered_tools`, `runtime_gateway_events`, `threat_detection_records`, `tool_execution_records`

See [Database Schema Reference](docs/technical-reference/DATABASE_SCHEMA.md) for full details.

---

## 8. Application Screenshots

### Welcome Page (`/welcome`)

![Welcome Page](docs/screenshots/01-welcome-page.png)

<details>
<summary><strong>View More Screenshots</strong></summary>

### Security Command Center & Agent Identity Studio

| Security Command Center (`/dashboard`) | Agent Identity Studio (`/agents`) |
| :---: | :---: |
| ![Security Command Center](docs/screenshots/02-command-center.png) | ![Agent Identity Studio](docs/screenshots/03-agent-identity.png) |

### Policy Enforcement & Threat Detection Studios

| Policy Enforcement Studio (`/policies`) | Threat Detection Studio (`/threats`) |
| :---: | :---: |
| ![Policy Enforcement Studio](docs/screenshots/04-policy-studio.png) | ![Threat Detection Studio](docs/screenshots/05-threat-detection.png) |

### Agent Architecture Views

| Agent Architecture – Flow Simulator (`/architecture`) | Agent Architecture – 6-Layer Graph (`/architecture`) |
| :---: | :---: |
| ![Agent Architecture Overview](docs/screenshots/06-architecture-overview.png) | ![Agent Architecture Graph](docs/screenshots/07-architecture-detail.png) |

### Governance, Verification Lab & Integrations

| Approval & Audit Center (`/governance`) | Security Verification Lab (`/verification`) |
| :---: | :---: |
| ![Approval & Audit Center](docs/screenshots/08-approval-audit.png) | ![Security Verification Lab](docs/screenshots/09-verification-lab.png) |

### Integrations & Environment (`/integrations`)

![Integrations & Environment](docs/screenshots/10-integrations.png)

</details>

---

## 9. System Architecture

AgentShield enforces a fail-closed, five-layer architecture separating the React browser console, FastAPI control plane, runtime enforcement pipeline, HITL approval & safe execution, and SQLite audit persistence:

```mermaid
flowchart TB
    classDef navyNode fill:#11223B,stroke:#14F1D9,stroke-width:1.5px,color:#F1F5F9
    classDef coreNode fill:#132948,stroke:#14F1D9,stroke-width:2.5px,color:#F1F5F9
    classDef authNode fill:#11223B,stroke:#A78BFA,stroke-width:1.5px,color:#F1F5F9
    classDef guardNode fill:#11223B,stroke:#FBBF24,stroke-width:1.5px,color:#F1F5F9
    classDef allowNode fill:#11223B,stroke:#34D399,stroke-width:1.5px,color:#F1F5F9

    subgraph L1["1. User & Presentation Layer"]
        direction LR
        USR["User / Security Administrator & AI Agent"]:::navyNode
        UI["React + TypeScript Frontend"]:::navyNode
        MON["Security Monitoring and Dashboard"]:::navyNode
        USR -->|"Interactive Action"| UI
        UI -->|"Live Telemetry Views"| MON
    end

    subgraph L2["2. FastAPI API, Auth & Agent Identity Layer"]
        direction LR
        API["FastAPI Backend and REST API (/api/v1)"]:::navyNode
        AUTH["Authentication and RBAC (scrypt, JWT, X-PEP-Token)"]:::authNode
        ID["Agent Identity and Ed25519 Verification"]:::navyNode
        API -->|"Token & Role Check"| AUTH
        AUTH -->|"Verify Key & Lifecycle"| ID
    end

    subgraph L3["3. Runtime Security Gateway, Policy, Threat & DLP Layer"]
        direction LR
        GW["Runtime Security Gateway (12-Step Mediator)"]:::coreNode
        PEP["Policy Enforcement Point (PEP)"]:::navyNode
        PDP["Policy Engine (DENY > REVIEW > ALLOW)"]:::allowNode
        THR["Threat Detection and Prompt Injection Detection"]:::guardNode
        DLP["Sensitive Data Detection and Redaction"]:::guardNode
        GW -->|"Active Grant Check"| PEP
        PEP -->|"Rule Evaluation"| PDP
        PDP -->|"Payload Scan"| THR
        THR -->|"Secret & PII Check"| DLP
    end

    subgraph L4["4. Governance & Safe Execution Layer"]
        direction LR
        HITL["Human Approval Workflow (SHA-256 Bound)"]:::guardNode
        TOOLS["Safe Tool Registry and Execution"]:::allowNode
        HITL -->|"Approved Once"| TOOLS
    end

    subgraph L5["5. Audit Logging & Persistence Layer"]
        direction LR
        AUD["Tamper-Evident Audit Logging (SHA-256 Chain)"]:::navyNode
        DB["SQLite Database (SQLAlchemy 2.0 + 18 Tables)"]:::authNode
        AUD -->|"ORM Append-Only Commit"| DB
    end

    UI -->|"HTTPS + JWT Bearer"| API
    ID -->|"X-PEP-Token / Operator Context"| GW
    DLP -->|"REQUIRE_APPROVAL"| HITL
    DLP -->|"ALLOW & Clean"| TOOLS
    HITL -->|"Decision Record"| AUD
    TOOLS -->|"Execution Record"| AUD
    DB -->|"Metrics, Events & Health"| MON
```

![AgentShield System Architecture Diagram](docs/diagrams/system_architecture.png)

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
- **Test Modules (`12` files, `62` tests):** `test_agent_crypto_and_lifecycle.py`, `test_agent_models.py`, `test_agents_api.py`, `test_approval_and_audit.py`, `test_auth_rbac_pep.py`, `test_database.py`, `test_health.py`, `test_policy_api.py`, `test_policy_engine.py`, `test_policy_models.py`, `test_runtime_gateway.py`, `test_schemas_compatibility.py` (Alembic target revision: `20261230_0006 (head)`).

**Frontend Lint, Unit Tests & Production Build:**
```powershell
cd frontend
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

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
