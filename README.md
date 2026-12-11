# AgentShield

**Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents**

AgentShield is an enterprise-grade AI cybersecurity and governance platform designed to sit as an independent control plane between autonomous AI agents and the external tools, APIs, and data stores they invoke.

> **Current Milestone:** **Frontend UI Foundation**  
> This repository currently delivers the complete interactive React + TypeScript frontend foundation across all eight operational workspaces using centralized, clearly labeled demonstration data. The Python FastAPI control plane and PostgreSQL persistence layer are planned for the next development milestone.

---

## Problem Being Addressed

Autonomous AI agents invoke external tools, query databases, read untrusted external documents, and trigger state-changing APIs. Without an independent mediation layer:
- Prompt injection (direct or indirect) can hijack an agent into calling unintended tools.
- Over-privileged tool bindings allow lateral movement or unauthorized database access.
- Sensitive PII or confidential records can leak through outbound emails, exports, or webhooks.
- Unverified agent identities cannot be reliably attributed or audited.
- High-risk actions execute without human-in-the-loop governance or tamper-evident logs.

AgentShield addresses these gaps by modeling a 9-stage runtime mediation flow:
`User Request → AI Agent → AgentShield Gateway → Policy Engine → Threat Inspection → Authorization Decision (ALLOW / BLOCK / REVIEW) → Controlled Tool Execution → Audit Logging`.

---

## Key Features (Frontend UI Foundation)

1. **Command Center (`/dashboard`)**
   - Live-style posture KPIs with initial mount counters, animated 9-stage Security Topology with traffic path filters (`ALLOW`, `BLOCK`, `REVIEW`), Recharts activity chart (`24H`, `7D`, `30D`), threat timeline, recent security events table with inspection drawer, agent health summary, recommendations, and an interactive frontend **Run Security Assessment** demonstration.
2. **Agent Identity Studio (`/agents`)**
   - Searchable, filterable registry of AI agents with owner, model, risk tier, verification method (`SPIFFE_X509`, `ED25519_KEY`, `SIGNED_JWT`), bound tools, detailed inspection drawer, Zod-validated registration/editing modal, and activation toggle confirmation.
3. **Policy Enforcement Studio (`/policies`)**
   - Priority-ordered authorization policies (`ALLOW`, `BLOCK`, `REVIEW`), enable/disable switches, Zod-validated policy editor, session policy change history, and a live in-browser **Policy Evaluation Simulator**.
4. **Threat Detection Studio (`/threats`)**
   - Categorized inspection across 6 threat classes (Direct Prompt Injection, Indirect Prompt Injection, Unauthorized Tool Invocation, Sensitive Data Exposure, Suspicious Execution Pattern, Privilege Escalation), severity/triage filters, and evidence investigation drawer.
5. **Agent Architecture (`/architecture`)**
   - Interactive React Flow (`@xyflow/react`) topology with zoom, pan, minimap, path highlighting, a 10-node Control Plane view, an Agent-to-Tool permission graph view, and a Node Inspector panel.
6. **Approval & Audit Center (`/governance`)**
   - Human-in-the-loop approval queue with mandatory confirmation rationale dialogs, plus a **Tamper-Evident Audit Explorer** using Web Crypto `SHA-256` hash chaining (`Verify Hash Chain` and `Simulate Tamper` academic demo).
7. **Security Verification Lab (`/verification`)**
   - 8 structured security verification scenarios (`TEST-01` through `TEST-08`), historical session test runs, an empty-state preview for unconnected live backends, and an explicitly labeled illustrative comparative baseline evaluation (`Baseline A`, `Baseline B`, `Proposed AgentShield`).
8. **Integrations & Environment (`/integrations`)**
   - Environment readiness cards for Ollama, Hosted LLM Providers, LangGraph, FastAPI, PostgreSQL, OpenTelemetry, and Sandboxed Tool Connectors—with honest disconnected status reporting and masked secret fields.

---

## Technology Stack

- **UI Framework:** React 18 (`^18.3.1`), TypeScript (`^5.7.2`), Vite (`^6.0.6`)
- **Routing:** React Router (`react-router-dom@^7.1.1`) with route-level `React.lazy` code splitting
- **Styling:** Custom CSS architecture with Dark (`#101824` / `#35D6D0`) and Light (`#F3F6FA` / `#087F9D`) theme tokens, `Inter` & `JetBrains Mono` typography
- **Icons & Motion:** `lucide-react`, `motion` (`MotionConfig reducedMotion="user"`)
- **Visualization & Forms:** `recharts`, `@xyflow/react`, `react-hook-form`, `zod`, `@hookform/resolvers`

---

## Project Structure

```text
AgentShield/
├── .env.example
├── package.json                     # Workspace root scripts forwarding to frontend
├── docs/
│   ├── UI_DESIGN.md
│   ├── FRONTEND_ARCHITECTURE.md
│   ├── COMPONENTS.md
│   └── DEVELOPMENT_STATUS.md
└── frontend/
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    └── src/
        ├── app/                     # App.tsx, router.tsx, providers.tsx
        ├── components/              # Reusable shell, cards, tables, drawers, dialogs, badges
        ├── contexts/                # ThemeContext, ToastContext, AppStateContext
        ├── services/
        │   ├── api/                 # Typed API client & service layer for FastAPI integration
        │   └── mock/                # Centralized demonstration fixtures
        ├── styles/                  # Design tokens, base, layout, component & workspace CSS
        ├── types/                   # Shared TypeScript domain interfaces
        ├── utils/                   # Web Crypto SHA-256 hashing & timestamp formatters
        └── workspaces/              # Dedicated modules for all 8 workspaces
```

---

## Installation & Running Locally

**Prerequisites:** Node.js 20+ (verified on Node.js `v22.13.0` and npm `10.9.2`).

```sh
# Install dependencies
npm install

# Start development server (default http://localhost:5173)
npm run dev

# Run TypeScript typechecking
npm run typecheck

# Build production bundle
npm run build

# Preview production bundle locally
npm run preview
```

On Windows PowerShell, use `npm.cmd` if execution policy restricts `npm`.

---

## Current Implementation Status & Known Limitations

- **Implemented:** Complete frontend UI foundation, light/dark themes, responsive shell, global search (`Ctrl+K`), notification center, all 8 interactive workspaces, Zod form validation, client-side policy simulator, and browser-based SHA-256 hash-chain demonstration.
- **Not Yet Implemented (Planned Next Milestone):** Python FastAPI backend (`VITE_API_TARGET=http://127.0.0.1:8000`), PostgreSQL storage, live LangGraph / Ollama tool interception proxy, and empirical evaluation benchmark execution.
- **Data Disclaimer:** All metrics, threats, agent telemetry, and baseline comparison numbers displayed in `Sandbox Demo` mode are demonstration fixtures, clearly labeled in the UI.

---

## Planned Backend Integration

The frontend isolates data access inside `frontend/src/services/api/agentshieldApi.ts` and `frontend/src/services/api/client.ts`. Setting `VITE_DATA_MODE=api` in `frontend/.env.local` switches service calls from demonstration fixtures to REST endpoints under `/api/v1` proxied to FastAPI via Vite.
