# AgentShield UI Design System

## Design Philosophy

AgentShield is designed as a serious enterprise AI security operations and governance platform rather than a generic admin template. Visual hierarchy prioritizes runtime mediation clarity, honest demonstration provenance, and responsive usability from `375px` mobile screens up to `1440px+` widescreen displays.

## Color System (`frontend/src/styles/tokens.css`)

### Dark Theme (Default)
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#0B121C` | Deep obsidian navy viewport background |
| `--bg-sidebar` | `#0E1724` | Sidebar, mobile nav bar, and sticky top navigation |
| `--bg-surface` | `#142031` | Primary cards, tables, modals, drawers |
| `--bg-surface-secondary` | `#19283D` | Nested items, headers, inspection blocks |
| `--accent-primary` | `#35D6D0` | Primary cyan actions, active states, shield identity |
| `--accent-secondary` | `#75A9FF` | Secondary electric blue accents, tool metadata |
| `--text-primary` | `#F2F6FC` | Primary headings and body copy |
| `--text-secondary` | `#9BAFC3` | Subtitles, metadata, descriptions |
| `--border-default` | `#233349` | Hairline card and control dividers |

### Light Theme
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#F2F5F9` | Crisp enterprise slate background |
| `--bg-sidebar` | `#FFFFFF` | Sidebar and sticky topbar |
| `--bg-surface` | `#FFFFFF` | Cards, tables, dialogs |
| `--text-primary` | `#15273E` | Primary ink |
| `--text-secondary` | `#5C6E84` | Secondary labels |
| `--accent-primary` | `#087F9D` | Primary teal-cyan accent |
| `--accent-secondary` | `#356BC7` | Secondary corporate blue |
| `--border-default` | `#DDE5EE` | Card and table borders |

### Semantic Status Tokens
- **Success / ALLOW / PASS / VALID:** Green (`#22c55e` dark / `#059669` light)
- **Warning / REVIEW / UNKNOWN:** Amber (`#f59e0b` dark / `#d97706` light)
- **Critical / BLOCK / FAIL / TAMPERED:** Red (`#ef4444` dark / `#dc2626` light)
- **Informational / DEMO:** Blue (`#60a5fa` dark / `#2563eb` light)

## Typography & Responsive Rules
- **UI Font:** `Inter` (`14px` root scale, responsive `clamp()` headings)
- **Technical / Monospace Font:** `JetBrains Mono` for event IDs, agent slugs, cryptographic fingerprints, SHA-256 hashes, timestamps, endpoints, and policy expressions.
- **Responsive Breakpoints:**
  - `1440px+` & `1280px`: Full 9-column topology, Posture Gauge + 5-column telemetry ribbon, split Policy/Threat/Architecture panes.
  - `768px`–`1080px`: Adaptive grids (3-column topology, stacked Architecture inspector, drawer-backed Threat investigation).
  - `375px`–`767px`: Slide-out navigation drawer + fixed 5-slot mobile bottom bar, 40px+ touch targets, stacked forms, and `DataTable` mobile card view preventing horizontal overflow.

## Motion & Performance Principles
- CSS keyframes handle continuous lightweight indicators (`shieldPulse`, `scanRing`, `flowDash`, `flowSlide`, `gatewayBeacon`, `skeletonShimmer`).
- `motion/react` handles route transitions, drawer slide-ins, modal entrance/exit, toast stacks, and the sidebar active indicator (`layoutId`).
- Global `MotionConfig reducedMotion="user"` and `@media (prefers-reduced-motion: reduce)` CSS rules disable non-essential motion for accessibility and low-power efficiency.
