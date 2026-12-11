# Frontend Architecture

## Overview

The AgentShield frontend is built as a modular React 18 + TypeScript single-page application bundled with Vite 6 and routed via React Router v7.

## Layer Responsibilities

1. **Entry & Providers (`src/app/`)**
   - `providers.tsx`: Composes `MotionConfig`, `ThemeProvider`, `ToastProvider`, and `AppStateProvider`.
   - `router.tsx`: Maps all 8 workspace routes under `AppShell`. Uses `React.lazy` and `Suspense` for secondary workspaces (`/agents`, `/policies`, `/threats`, `/architecture`, `/governance`, `/verification`, `/integrations`) to keep initial dashboard bundle overhead minimal.

2. **State & Contexts (`src/contexts/`)**
   - `ThemeContext`: Persists Dark/Light mode in `localStorage` under `agentshield.theme` and toggles `html.dark` / `html.light`.
   - `ToastContext`: Non-blocking notification queue with auto-dismiss and accessible region semantics.
   - `AppStateContext`: Manages session-synchronized state across workspaces (e.g., resolving an approval in `/governance` updates pending counts in the sidebar and appends a SHA-256 hash-chained audit record; registering an agent in `/agents` updates Command Center totals and Policy Simulator options).

3. **Domain Models & Services (`src/types/`, `src/services/`)**
   - `domain.ts`: Strict TypeScript interfaces for every domain entity (`AgentIdentity`, `SecurityPolicy`, `ThreatDetection`, `SecurityEvent`, `ApprovalRequest`, `AuditRecord`, `VerificationScenario`, `BaselineComparisonRow`, `IntegrationConfig`).
   - `services/mock/demoData.ts`: Single source of truth for demonstration fixtures.
   - `services/api/client.ts` & `agentshieldApi.ts`: Typed HTTP abstraction (`VITE_DATA_MODE=demo|api`) targeting `/api/v1/*` endpoints for future FastAPI integration.

4. **Cryptographic & Formatting Utilities (`src/utils/hash.ts`)**
   - `computeSha256Hex`: Uses browser Web Crypto (`crypto.subtle.digest('SHA-256', ...)`) to compute deterministic audit chain hashes in the Audit Explorer.
   - `buildAuditPayloadString`: Canonical pipe-delimited serialization linking sequence, timestamp, agent, tool, action, decision, and previous hash.
