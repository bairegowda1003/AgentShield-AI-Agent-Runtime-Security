# AgentShield

**Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents**

*Secure Every Agent. Govern Every Action.*

AgentShield is an enterprise-grade AI cybersecurity and governance platform designed to sit as an independent control plane between autonomous AI agents and the external tools, APIs, and data stores they invoke.

> **Current Milestone:** **Frontend UI Foundation & Responsive Redesign**  
> This repository delivers the complete interactive, responsive React + TypeScript frontend across a dedicated first-visit Welcome & Workflow Walkthrough experience and all eight operational workspaces using centralized, clearly labeled demonstration data. The Python FastAPI control plane and PostgreSQL persistence layer are planned for the next development milestone.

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

## Key Features

### First-Visit Welcome & Workflow Walkthrough (`/welcome`, `/how-it-works`)
- Dedicated **Welcome Screen** shown on initial visit (`localStorage` persisted via `agentshield.welcome.completed`, revisit anytime from the Sidebar, Topbar user menu, or Settings).
- Original SVG shield-and-network visual illustrating autonomous agents mediated by the AgentShield Gateway.
- Primary CTA (**Enter Security Console**) to enter `/dashboard` and secondary CTA (**Explore How It Works**) leading to a 6-step runtime security workflow and tri-state decision matrix (`ALLOW` / `REVIEW` / `BLOCK`).

### Eight Responsive Operational Workspaces (375px Mobile → 1440px+ Desktop)
1. **Command Center (`/dashboard`)**
   - Hero 9-stage **Runtime Security Mediation Topology** with traffic filters (`ALL`, `ALLOW`, `BLOCK`, `REVIEW`), SVG **Security Posture Gauge**, 5-metric telemetry ribbon, Recharts activity chart (`24H`, `7D`, `30D`), threat timeline, responsive events table/cards + drawer, agent health summary, recommendations, and an interactive **Run Security Assessment** demonstration.
2. **Agent Identity Studio (`/agents`)**
   - Identity Cards & Registry Table views, search/status/risk filters, cryptographic fingerprint & bound-tool inspection drawer, Zod-validated registration/editing modal, and activation toggle confirmation.
3. **Policy Enforcement Studio (`/policies`)**
   - Readable `IF Agent AND Tool THEN Verdict` rule cards, enable/disable switches, Zod-validated policy editor, policy change history, and a live in-browser **Policy Evaluation Simulator** with 1-click preset scenarios.
4. **Threat Detection Studio (`/threats`)**
   - Split Investigation Workbench on desktop and slide-over investigation drawer on tablet/mobile across 6 threat categories (Direct Prompt Injection, Indirect Prompt Injection, Unauthorized Tool Invocation, Sensitive Data Exposure, Suspicious Execution Pattern, Privilege Escalation).
5. **Agent Architecture (`/architecture`)**
   - Interactive React Flow (`@xyflow/react`) topology with touch drag/zoom, minimap, `ALLOW`/`BLOCK`/`REVIEW` path highlighting, 10-node Control Plane view, Agent-to-Tool graph view, and Node Inspector.
6. **Approval & Audit Center (`/governance`)**
   - Human-in-the-loop approval queue with mandatory confirmation rationale dialogs, plus a **Tamper-Evident Audit Explorer** featuring a visual **Hash-Chain Timeline** and table view powered by Web Crypto `SHA-256` verification (`Verify Hash Chain` and `Simulate Tamper` controls).
7. **Security Verification Lab (`/verification`)**
   - 8 security verification scenarios (`TEST-01` through `TEST-08`), historical session test runs, live empty-state preview, and explicitly labeled illustrative comparative baseline evaluation (`Baseline A`, `Baseline B`, `Proposed AgentShield`).
8. **Integrations & Environment (`/integrations`)**
   - Connection-management cards for Ollama, Hosted LLM Providers, LangGraph, FastAPI, PostgreSQL, OpenTelemetry, and Sandboxed Tool Connectors—with honest disconnected status reporting and masked secret fields.

---

## Technology Stack

- **UI Framework:** React 18 (`^18.3.1`), TypeScript (`^5.7.2`), Vite (`^6.0.6`)
- **Routing:** React Router (`react-router-dom@^7.1.1`) with route-level `React.lazy` code splitting
- **Styling:** Custom CSS architecture with Dark (`#0B121C` / `#35D6D0`) and Light (`#F2F5F9` / `#087F9D`) theme tokens, `Inter` & `JetBrains Mono` typography, mobile bottom navigation, and responsive card-table transforms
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
        ├── components/              # Reusable shell, mobile nav, cards, tables, drawers, dialogs
        ├── contexts/                # ThemeContext, ToastContext, AppStateContext
        ├── services/
        │   ├── api/                 # Typed API client & service layer for FastAPI integration
        │   └── mock/                # Centralized demonstration fixtures
        ├── styles/                  # Design tokens, base, layout, component, workspace & welcome CSS
        ├── types/                   # Shared TypeScript domain interfaces
        ├── utils/                   # Web Crypto SHA-256 hashing, timestamp & welcome state helpers
        └── workspaces/              # Welcome, How It Works, and all 8 security workspaces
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

- **Implemented:** Dedicated first-visit Welcome & How It Works screens, responsive dark/light design system (`375px`–`1440px+`), mobile bottom bar & slide-out drawer, responsive table-to-card transforms, global search (`Ctrl+K`), notification center, all 8 interactive workspaces, Zod form validation, client-side policy simulator, and browser-based SHA-256 hash-chain demonstration.
- **Not Yet Implemented (Planned Next Milestone):** Python FastAPI backend (`VITE_API_TARGET=http://127.0.0.1:8000`), PostgreSQL storage, live LangGraph / Ollama tool interception proxy, and empirical evaluation benchmark execution.
- **Data Disclaimer:** All metrics, threats, agent telemetry, and baseline comparison numbers displayed in `Sandbox Demo` mode are demonstration fixtures, clearly labeled in the UI.

---

## Planned Backend Integration

The frontend isolates data access inside `frontend/src/services/api/agentshieldApi.ts` and `frontend/src/services/api/client.ts`. Setting `VITE_DATA_MODE=api` in `frontend/.env.local` switches service calls from demonstration fixtures to REST endpoints under `/api/v1` proxied to FastAPI via Vite.
