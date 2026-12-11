# AgentShield UI Design System

## Design Philosophy

AgentShield is designed as a security operations and AI governance platform rather than a generic admin template. Every visual choice prioritizes clarity, hierarchy, honest data provenance, and low cognitive fatigue across extended SOC/research sessions.

## Color System (`frontend/src/styles/tokens.css`)

### Dark Theme (Default)
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#101824` | Application viewport background |
| `--bg-sidebar` | `#111D2D` | Sidebar and sticky top navigation |
| `--bg-surface` | `#182638` | Primary cards, tables, modals, drawers |
| `--bg-surface-secondary` | `#1D3045` | Nested items, headers, inspection blocks |
| `--accent-primary` | `#35D6D0` | Primary cyan actions, active states, shield identity |
| `--accent-secondary` | `#75A9FF` | Secondary electric blue accents, tool metadata |
| `--text-primary` | `#F2F6FC` | Primary headings and body copy |
| `--text-secondary` | `#9BAFC3` | Subtitles, metadata, descriptions |
| `--border-default` | `#2A3A4F` | Card and control dividers |

### Light Theme
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#F3F6FA` | Application viewport background |
| `--bg-sidebar` | `#FFFFFF` | Sidebar and sticky topbar |
| `--bg-surface` | `#FFFFFF` | Cards, tables, dialogs |
| `--text-primary` | `#172B45` | Primary ink |
| `--text-secondary` | `#66778C` | Secondary labels |
| `--accent-primary` | `#087F9D` | Primary teal-cyan accent |
| `--accent-secondary` | `#356BC7` | Secondary corporate blue |
| `--border-default` | `#DFE7EF` | Card and table borders |

### Semantic Status Tokens
- **Success / ALLOW / PASS / VALID:** Green (`#22c55e` dark / `#059669` light)
- **Warning / REVIEW / UNKNOWN:** Amber (`#f59e0b` dark / `#d97706` light)
- **Critical / BLOCK / FAIL / TAMPERED:** Red (`#ef4444` dark / `#dc2626` light)
- **Informational / DEMO:** Blue (`#3b82f6` dark / `#2563eb` light)

## Typography
- **UI Font:** `Inter` (`14px` root scale)
- **Technical / Monospace Font:** `JetBrains Mono` for event IDs, agent slugs, cryptographic fingerprints, SHA-256 hashes, timestamps, endpoints, and policy expressions.

## Motion & Performance Principles
- CSS keyframes handle continuous lightweight indicators (`shieldPulse`, `scanRing`, `flowDash`, `gatewayBeacon`, `skeletonShimmer`).
- `motion/react` handles route transitions, drawer slide-ins, modal entrance/exit, toast stacks, and the sidebar active indicator (`layoutId`).
- Global `MotionConfig reducedMotion="user"` and `@media (prefers-reduced-motion: reduce)` CSS rules disable non-essential motion for accessibility and low-power efficiency.
