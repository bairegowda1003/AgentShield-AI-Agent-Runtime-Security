# AgentShield UI Design System

## Design Philosophy

AgentShield is designed as a serious enterprise AI security operations and governance platform rather than a generic admin template. Visual hierarchy prioritizes runtime mediation clarity, honest demonstration provenance, and responsive usability from `375px` mobile screens up to `1440px+` widescreen displays.

## Color System (`frontend/src/styles/tokens.css` & `welcome.css`)

### Welcome Experience (Black & Metallic Chrome Scope)
| Token | Value | Usage |
|---|---|---|
| `--bg-main` | `#050608` | Deep obsidian black welcome background |
| `--bg-sidebar` | `#090C11` | Secondary welcome backdrop |
| `--bg-surface` | `#10141B` | Feature cards & perimeter security nodes |
| `--bg-surface-secondary` | `#171D26` | Elevated icon containers & subtle hovers |
| `--border-default` | `#252C36` | Subtle silver-charcoal card borders |
| Chrome / Silver | `#F5F7FA`, `#D6DCE5`, `#9AA6B5`, `#394452` | 3D metallic shield armor, crest, holographic platform & CTA |
| White Glow | `rgba(225, 239, 255, 0.45)` | Soft spotlight & core illumination |

### Application Workspaces (Default — Midnight Titanium & Electric Cyan)
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#0B1020` | Midnight Titanium viewport background |
| `--bg-sidebar` | `#10182B` | Secondary background, sidebar, mobile nav bar, and topbar |
| `--bg-surface` | `#151F35` | Card, table, modal, and drawer surfaces |
| `--bg-surface-secondary` | `#1C2942` | Elevated surfaces, nested items, inspection blocks |
| `--accent-primary` | `#36E4D3` | Electric Cyan primary security actions & shield identity |
| `--accent-violet` | `#8B7CFF` | Deep Violet secondary highlight accents |
| `--accent-secondary` | `#5B9BFF` | Blue accent & tool metadata |
| `--text-primary` | `#F4F7FF` | Primary headings and body copy |
| `--text-secondary` | `#A6B4CA` | Subtitles, metadata, descriptions |
| `--border-default` | `#293953` | Hairline card and control dividers |

### Light Theme
| Token | Hex | Usage |
|---|---|---|
| `--bg-main` | `#F2F5FA` | Crisp enterprise slate background |
| `--bg-sidebar` | `#FFFFFF` | Sidebar and sticky topbar |
| `--bg-surface` | `#FFFFFF` | Cards, tables, dialogs |
| `--text-primary` | `#122038` | Primary ink |
| `--text-secondary` | `#556680` | Secondary labels |
| `--accent-primary` | `#087F9D` | Primary teal-cyan accent |
| `--accent-violet` | `#6D5CE7` | Secondary violet accent |
| `--accent-secondary` | `#356BC7` | Secondary corporate blue |
| `--border-default` | `#DCE4EF` | Card and table borders |

### Semantic Status Tokens
- **Success / ALLOW / PASS / VALID:** `#35D39A` (`#059669` light)
- **Warning / REVIEW / UNKNOWN:** `#F5B84B` (`#D97706` light)
- **Danger / BLOCK / FAIL / TAMPERED:** `#FF647C` (`#DC2626` light)
- **Information / DEMO:** `#5B9BFF` (`#2563EB` light)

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
