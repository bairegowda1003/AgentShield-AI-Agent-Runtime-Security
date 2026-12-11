# Reusable Component Catalog

## Layout & Navigation (`src/components/layout/`, `src/components/navigation/`)
- **`AppShell`**: Sticky topbar, collapsible sidebar, animated `Outlet` viewport, global search modal (`Ctrl+K`), and settings dialog.
- **`Sidebar`**: Brand header with `AgentShieldLogo`, environment status indicator, grouped workspace links with animated active indicator and pending counters, collapse toggle, and mobile slide-in backdrop.
- **`Topbar`**: Dynamic route breadcrumb, global search trigger, environment profile popover, notification center with unread badge, theme switcher, and user profile menu.
- **`AgentShieldLogo`**: Custom geometric SVG shield emblem with subtle cyan pulse and scanning ring.

## Data Display & Feedback (`src/components/`)
- **`MetricCard`** (`cards/MetricCard.tsx`): KPI card with initial-mount count-up animation (skipping animation if `prefers-reduced-motion` is enabled).
- **`DataTable`** (`tables/DataTable.tsx`): Generic typed table supporting pagination, row click handlers, loading skeletons (`TableSkeleton`), `EmptyState`, and `ErrorState`.
- **`StatusBadge`, `DecisionBadge`, `SeverityBadge`, `AgentStatusBadge`, `ThreatStatusBadge`, `TestStatusBadge`** (`badges/StatusBadge.tsx`): Consistent monospace semantic pills.
- **`DemoBanner`** (`feedback/DemoBanner.tsx`): Explicit label separating demonstration fixtures from live backend enforcement.

## Overlays & Dialogs (`src/components/drawers/`, `src/components/dialogs/`)
- **`SlideDrawer`**: Accessible right-docked inspection drawer (`Esc` and backdrop dismissal) used across Command Center events, Agent details, Threat investigation, and Verification evidence.
- **`ConfirmDialog`**: Alert-dialog modal supporting optional or mandatory reviewer rationale input (used for Approval/Rejection and Agent activation toggling).
- **`GlobalSearchModal`**: Instant cross-workspace search over pages, agents, policies, and threats (`Ctrl+K`).
- **`SettingsModal`**: Theme switching, environment selection, and session demonstration state reset.
