# AgentShield — Known Limitations & Future Enhancements

This document distinguishes what is **implemented and tested today** from **simulated capabilities** and **planned future work** so academic evaluators and engineers have an accurate view of system boundaries.

---

## 1. Tested vs. Simulated vs. Future Boundaries

| Category | Current Reality in Repository |
| --- | --- |
| **Implemented & Tested** | FastAPI `/api/v1` control plane, SQLite + SQLAlchemy 2.0 + 6 Alembic migrations, operator scrypt/JWT/RBAC auth, PEP credentials, Ed25519 challenge-response, deterministic PDP, single-use HITL approvals, SHA-256 hash-chained audit logs, bounded allowlisted demo tool execution, and React + TypeScript console. |
| **Simulated / Demonstration** | `VITE_DATA_MODE=demo` seed fixtures, Architecture Flow Simulator scenarios, Verification Lab comparative baseline metrics (`Baseline A`, `Baseline B`, `Proposed AgentShield`), and the four controlled demo tool handlers (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`). |
| **Future Work (Not Implemented)** | External LangGraph agent runtime connectors, live multi-container Docker sandboxing, multi-worker PostgreSQL deployment, distributed Redis rate limiting, and OpenTelemetry trace export. |

---

## 2. Known Technical Limitations

1. **Single-Host SQLite Persistence:**
   - Local storage (`backend/data/agentshield.db`) avoids Docker/PostgreSQL overhead for 8 GB Windows development laptops, but SQLite has single-writer lock contention under heavy multi-process concurrency.
2. **In-Memory Sliding-Window Rate Limiter:**
   - `SlidingWindowRateLimiter` (`backend/app/security/rate_limiter.py`) is thread-safe within one Uvicorn worker process (`max_buckets` bounded), but counters are not shared across multiple horizontal API workers and reset on process restart.
3. **Pattern-Based Threat & DLP Boundaries:**
   - `threat_detector.py` and `dlp_inspector.py` rely on deterministic regular expressions and 60-second request burst thresholds. They provide strong deterministic protection for known injection/secret signatures, but—as explicitly stated in `DLP_LIMITATION_DISCLAIMER`—cannot catch every obfuscated, encoded, or novel natural-language jailbreak without deeper semantic/sandbox controls.
4. **Tamper-Evidence vs. Root Compromise:**
   - The SQLite SHA-256 `audit_events` chain detects partial record tampering, deletion gaps, or unchained edits via `/api/v1/audit/verify`, but does not protect against an attacker with OS/filesystem root privileges rewriting the entire SQLite file and recomputing every digest from `AUDIT_GENESIS_HASH`.
5. **Bounded Demonstration Tools Only:**
   - `tool_registry.py` enforces an allowlist (`SAFE_TOOL_HANDLERS`) of four safe in-process Python handlers rather than arbitrary OS, network, or external SaaS connectors.
6. **Optional Advisory Ollama Not Required:**
   - `OLLAMA_ENABLED` defaults to `false`; even when enabled, LLM output is advisory only and requires a local Ollama instance (`http://127.0.0.1:11434`).
7. **Live Browser Rendering Check:**
   - Frontend TypeScript typechecking, static hygiene linting, unit tests, and Vite production builds ran cleanly in this workspace; interactive browser checks in Chrome/Edge depend on manual verification with both servers running locally.

---

## 3. Recommended Future Enhancements

1. **PostgreSQL & Multi-Worker Deployment:** Configure `DATABASE_URL` with PostgreSQL 16 + `psycopg` and Alembic migrations for concurrent multi-node production control planes.
2. **Distributed Rate Limiting & Token Revocation Cache:** Move sliding-window rate limits and active JTI revocation lookups to Redis for multi-worker FastAPI deployments.
3. **External Agent Framework SDK & Interceptor Middleware:** Build lightweight Python/LangGraph tool-wrapper decorators calling `POST /api/v1/gateway/execute` with `X-PEP-Token` credentials.
4. **Isolated Container / MicroVM Tool Sandboxes:** Execute real external tools (Git, SQL read replicas, HTTP connectors) in ephemeral network-restricted containers with strict egress policies.
5. **External WORM / Cryptographic Anchoring & OTel Export:** Anchor periodic audit root digests to external append-only object storage or syslog, and export OpenTelemetry spans to Prometheus/Jaeger.
