# Reusable Component Catalog

## Layout & Navigation (`src/components/layout/`, `src/components/navigation/`)
- **`AppShell`**: Sticky topbar, collapsible sidebar, animated `Outlet` viewport, mobile bottom quick-navigation bar, global search modal (`Ctrl+K`), and settings dialog.
- **`Sidebar`**: Clickable `AgentShieldLogo` + brand link navigating to `/welcome`, grouped workspace links with animated active indicator and pending counters, bottom **Settings** and **Help** (`/how-it-works`) controls, `DEVELOPMENT` environment indicator, collapse/expand button, and mobile slide-in drawer.
- **`Topbar`**: Compact workspace title and `AgentShield` breadcrumb (linking to `/welcome`), global search trigger, environment profile popover, notification center with unread badge, light/dark theme switcher, and user profile menu.
- **`AgentShieldLogo`**: Custom geometric SVG shield emblem with CSS-variable glow support (`--logo-glow`) for chrome welcome vs. cyan SOC workspace themes.

## Command Center & Data Display (`src/components/`, `src/workspaces/command-center/`)
- **`MetricCard`** (`cards/MetricCard.tsx`): Reusable KPI card supporting initial-mount count-up animation (respecting `prefers-reduced-motion`), icon badge, explanatory subtitle, optional trend indicator, and click navigation.
- **`SecurityTopology`** (`workspaces/command-center/SecurityTopology.tsx`): 9-stage interactive mediation pipeline (`User Request` → `Audit Logging`) with `ALLOW` / `BLOCK` / `REVIEW` path filters and stage inspector.
- **`DataTable`** (`tables/DataTable.tsx`): Generic typed table supporting column sorting (`sortable` + `sortAccessor`), pagination, row click handlers, `TableSkeleton`, `EmptyState` (with optional action), `ErrorState`, and automatic/custom mobile stacked card rendering below `768px`.
- **`AgentRegistrationModal` & `AgentDetailDrawer`** (`workspaces/agent-identity/`): Modular Zod-validated registration/edit modal and slide-over agent detail drawer with live session event/audit references and status-transition confirmations.
- **`PolicyEditorModal`, `PolicyDetailDrawer` & `PolicyTestingPlayground`** (`workspaces/policy-enforcement/`): Modular React Hook Form + Zod policy create/edit modal, slide-over policy detail drawer (metadata, version history, simulated decision log, duplicate/toggle/delete controls), and deterministic frontend policy testing playground backed by `policyConstants.ts`.
- **`ThreatAnalysisCharts`, `ThreatInvestigationDrawer` & `ThreatDetectionDemoPanel`** (`workspaces/threat-detection/`): Modular 5-chart Recharts threat analytics suite, slide-over threat investigation workbench (agent identity lookup, rule/policy metadata, audit/event references, triage notes, confirmed Resolve/Reopen actions), and non-executing deterministic pattern demonstration panel backed by `threatConstants.ts`.
- **`ArchitectureCanvas`, `NodeInspectorPanel`, `RequestFlowSimulatorPanel` & `TechnologyStackSection`** (`workspaces/agent-architecture/`): Interactive `@xyflow/react` 11-node & 6-layer architecture blueprint with Zoom/Fit/Reset controls, path/layer highlighters, 5-scenario animated Request Flow Simulator, component inspector, and implemented-vs-planned stack matrix backed by `architectureConstants.ts`.
- **`GovernanceWorkflowSection`, `ApprovalDetailDrawer` & `AuditDetailDrawer`** (`workspaces/governance/`): Interactive 7-stage Human-in-the-Loop workflow pipeline, slide-over approval inspector with decision traces and expiry context, and slide-over SHA-256 audit detail drawer with live Web Crypto recomputation and cross-entity relationship inspection backed by `governanceConstants.ts`.
- **`StatusBadge`, `DecisionBadge`, `SeverityBadge`, `AgentStatusBadge`, `IdentityStatusBadge`, `ApprovalStatusBadge`, `ThreatStatusBadge`, `TestStatusBadge`** (`badges/StatusBadge.tsx`): Consistent monospace semantic pills including `PENDING` / `APPROVED` / `REJECTED` / `EXPIRED` approval badges, `SUSPENDED` agent badges, and simulated `VERIFIED (DEMO)` identity badges.
- **`DemoBanner`** (`feedback/DemoBanner.tsx`): Explicit label separating demonstration fixtures from live backend enforcement.

## Overlays & Dialogs (`src/components/drawers/`, `src/components/dialogs/`)
- **`SlideDrawer`**: Accessible right-docked inspection drawer (`Esc` and backdrop dismissal) used across Command Center events, Agent details, Threat investigation, and Verification evidence.
- **`ConfirmDialog`**: Alert-dialog modal supporting optional or mandatory reviewer rationale input (used for Approval/Rejection and Agent activation toggling).
- **`GlobalSearchModal`**: Instant cross-workspace search over pages, agents, policies, and threats (`Ctrl+K`).
- **`SettingsModal`**: Theme switching, environment selection, welcome screen revisit, and session demonstration state reset.
