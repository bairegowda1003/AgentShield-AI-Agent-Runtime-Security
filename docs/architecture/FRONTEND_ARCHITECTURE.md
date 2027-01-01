# Frontend Architecture

## Overview

The AgentShield frontend is built as a modular React 18 + TypeScript single-page application bundled with Vite 6 and routed via React Router v7.

## Layer Responsibilities

1. **Entry & Providers (`src/app/`)**
   - `providers.tsx`: Composes `MotionConfig reducedMotion="user"`, `ThemeProvider`, `ToastProvider`, and `AppStateProvider`.
   - `router.tsx`: Renders `WelcomePage` directly at `/` and `/welcome`, `HowItWorksPage` at `/how-it-works`, and maps all 8 operational workspaces under `AppShell` using `React.lazy` and `Suspense` for secondary routes (`/agents`, `/policies`, `/threats`, `/architecture`, `/governance`, `/verification`, `/integrations`). The `/architecture` module isolates `@xyflow/react` inside `ReactFlowProvider` with declarative layer zones, path filters, and deterministic flow simulation state.

2. **Theme Isolation & Design Tokens (`src/styles/`)**
   - `tokens.css`: Defines the **Midnight Obsidian + Platinum** SOC palette (`#090C12`, `#0E121B`, `#131924`, `#252E3F`, `#32D9CA`, `#8B7CFF`) and crisp Light theme across all workspace views.
   - `welcome.css`: Scopes the **Black & Chrome** palette (`#050608`, `#090C11`, `#10141B`, `#F5F7FA`, `#D6DCE5`, `#9AA6B5`) strictly to `.welcome-page` so the approved Welcome screen and Command Center retain distinct visual identities.

3. **State & Contexts (`src/contexts/`)**
   - `ThemeContext`: Persists Dark/Light mode in `localStorage` under `agentshield.theme` and toggles `html.dark` / `html.light`.
   - `ToastContext`: Non-blocking notification queue with auto-dismiss and accessible region semantics.
   - `AppStateContext`: Synchronizes session state across workspaces using React StrictMode-safe pure state transitions backed by synchronized refs (`policiesRef`, `scenariosRef`, `integrationsRef`, `approvalsRef`, `auditRecordsRef`), and supports asynchronous `AbortController`-managed hydration (`dataMode`, `isHydrating`, `hydrationError`, `retryHydration`) when `VITE_DATA_MODE=api` while keeping `demo` mode synchronous.
     - Registering/updating/suspending agents in `/agents` updates Command Center KPIs, Agent Health cards, Policy Simulator options, `LangGraph Runtime` agent counts in `/integrations`, and agent detail activity/audit views.
     - Creating, editing, toggling, duplicating, or deleting policies in `/policies` updates `policyHistory` and the Policy Testing Playground.
     - Updating threat triage status in `/threats` recalculates active threat counts and status charts across Command Center and Threat Studio.
     - Approving or rejecting pending requests in `/governance` updates pending counts, prepends a `SecurityEvent` to Command Center, and appends a SHA-256 chained `AuditRecord`.
     - Executing or resetting tests in `/verification` updates scenario outcomes, evaluation dashboard counters, and session `historicalRuns`.
     - Managing deployment env profiles, diagnostics, and integration toggles in `/integrations` persists strictly in browser session demo state without touching host `.env` files.

4. **Domain Models & Services (`src/types/`, `src/services/`)**
   - `domain.ts`: Strict TypeScript interfaces for every domain entity (`AgentIdentity`, `SecurityPolicy`, `ThreatDetection`, `SecurityEvent`, `ApprovalRequest`, `AuditRecord`, `VerificationScenario`, `BaselineComparisonRow`, `IntegrationConfig`).
   - `services/mock/demoData.ts`: Single source of truth for demonstration fixtures (`DEMO_AGENTS`, `DEMO_POLICIES`, `DEMO_THREATS`, `DEMO_EVENTS`, `DEMO_ACTIVITY_24H`/`7D`/`30D`, etc.).
   - `services/api/client.ts` & `agentshieldApi.ts`: Typed HTTP abstraction (`VITE_DATA_MODE=demo|api`, `hydrateWorkspaceState(signal)` + resource endpoints) targeting `/api/v1/*` endpoints for future FastAPI integration.

5. **Cryptographic & Formatting Utilities (`src/utils/hash.ts`, `src/utils/welcome.ts`, `src/utils/__tests__/coreLogic.test.ts`)**
   - `computeSha256Hex`: Uses browser Web Crypto (`crypto.subtle.digest('SHA-256', ...)`) to compute deterministic audit chain hashes in the Audit Explorer.
   - `buildAuditPayloadString`: Canonical pipe-delimited serialization linking sequence, timestamp, agent, tool, action, decision, and previous hash.
   - `verifyAuditRecordsChain`: Verifies sequential content hashes and `previousHash` links, invalidating any tampered block and all downstream dependent blocks.
   - Verified via zero-dependency Node test & lint scripts (`npm run lint`, `npm run test`).
