# AgentShield — MCA Major Project Final Report

**Project Title:** Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents  
**Platform Name:** AgentShield  
**Technology Stack:** Python 3.12, FastAPI, SQLAlchemy 2.0, SQLite, Alembic, PyCA `cryptography`, React 18, TypeScript, Vite 6, React Flow, Recharts

---

## 1. Abstract

Autonomous AI agents increasingly interact with enterprise tools, APIs, filesystems, and sensitive data stores. When agents hold implicit credentials or invoke external capabilities directly, vulnerabilities such as prompt injection, overly broad tool bindings, unverified agent identity, lack of human oversight, and absent forensic trails expose organizations to unauthorized actions and data leakage.

**AgentShield** is an independent runtime security and governance control plane that mediates autonomous agent tool requests before execution. It separates reasoning principals from privileged tool execution through six architectural layers: (1) Agent Layer, (2) Identity & Security Layer (`Ed25519` SPKI proof-of-possession and central PEP Gateway), (3) Policy & Threat Inspection Layer (deterministic priority Policy Decision Point, path canonicalization, heuristic threat rules, and pattern DLP), (4) Governance Layer (request-bound single-use Human-in-the-Loop approvals), (5) Tool & Infrastructure Layer (allowlisted bounded tool handlers), and (6) Audit & Observability Layer (append-only SHA-256 hash-chained `audit_events` stored in SQLite via SQLAlchemy 2.0 ORM, plus operator telemetry).

An accompanying responsive React + TypeScript Security Operations Center (SOC) web console provides live FastAPI integration (`VITE_DATA_MODE=api`) with HS256 JWT authentication and 4-role RBAC (`SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR`), alongside a clearly labeled offline demonstration mode (`VITE_DATA_MODE=demo`). The implemented platform passes 61 backend pytest cases across 12 test modules, 6 Alembic database migrations (`20261230_0006` head), and 11 frontend unit tests with clean TypeScript lint and Vite production builds.

---

## 2. Introduction

Modern AI agent architectures connect Large Language Models (LLMs) to external functions—searching knowledge bases, reading repositories, generating reports, or dispatching alerts. Unlike traditional deterministic microservices, LLM-driven agents process untrusted natural-language prompts and retrieved third-party documents inside the same reasoning loop that selects tool calls and arguments.

Security controls embedded solely inside LLM system prompts are inherently probabilistic and bypassable via direct or indirect prompt injection. AgentShield treats the autonomous agent as an untrusted execution principal and places deterministic identity, authorization, threat inspection, human approval, and cryptographic auditability in an out-of-band control plane built with FastAPI and SQLite/SQLAlchemy.

---

## 3. Problem Statement

Direct agent-to-tool execution without a dedicated runtime security gateway suffers from five critical weaknesses:
1. **Unverified Workload Identity:** Client-supplied agent names or static identifiers can be spoofed without cryptographic proof of possession.
2. **Coarse or Non-Deterministic Authorization:** Relying on LLM judgment or static broad API keys violates least privilege and allows narrow restrictions to be bypassed via non-canonical resource paths (`./`, `//`, `../`, trailing-slash mismatches).
3. **Prompt & Argument Injection + Data Leakage:** Malicious instructions or injected tool arguments (`; rm -rf`, `UNION SELECT`, traversal) and sensitive secrets/PII can pass unchecked into external connectors.
4. **Missing Human-in-the-Loop Governance:** High-risk actions lack replay-safe, time-bounded approval gates bound cryptographically to the exact request payload.
5. **Insufficient Forensic Non-Repudiation:** Standard application logs can leak secrets or be silently altered without tamper-evident integrity verification.

---

## 4. Objectives

1. Design and implement cryptographic workload identity registration and single-use `Ed25519` challenge-response verification (`PENDING_VERIFICATION` → `VERIFIED`, `ACTIVE` / `SUSPENDED` / terminal `REVOKED`).
2. Build a deterministic, fail-closed Policy Decision Point (PDP) enforcing `DENY > REQUIRE_APPROVAL > ALLOW`, explicit scoped tool grants, and path canonicalization.
3. Implement a 12-step Runtime Security Gateway (PEP) separating trusted machine PEP credentials (`X-PEP-Token`) from human operator JWTs and restricting execution to allowlisted safe tool handlers (`SAFE_TOOL_HANDLERS`).
4. Enforce inline pattern DLP redaction/blocking and deterministic threat detection, keeping any optional local LLM advisor (`Ollama`) strictly non-authoritative.
5. Implement a replay-safe Human-in-the-Loop (HITL) approval queue and an append-only SHA-256 hash-chained audit ledger with automated verification.
6. Deliver a responsive React + TypeScript operator console integrating live FastAPI endpoints with clear distinction between implemented backend controls, simulated UI demos, and future deployment options.

---

## 5. Existing System and Proposed System

### Existing System Limitations
- Typical agent wrappers invoke Python functions directly with shared environment API keys.
- Access control, if present, relies on system-prompt guardrails ("do not delete files") or static allowlists without path normalization, approval expiry, or cryptographic audit chains.
- Administrative dashboards in prototype tools frequently rely on hardcoded mock states without real authentication, RBAC, or replay protection.

### Proposed System (AgentShield)
- **Decoupled Control Plane:** Agents never possess raw downstream credentials; requests traverse `/api/v1/gateway/execute` (PEP-authenticated) or `/api/v1/gateway/operator-execute` (RBAC operator proxy).
- **Cryptographic & Deterministic Enforcement:** Identity relies on SPKI `Ed25519` signatures; authorization relies exclusively on deterministic Python policy/grant/DLP/threat logic.
- **Full-Stack Governance Console:** Eight specialized SOC workspaces connected to FastAPI + SQLite via typed TypeScript API modules and `sessionStorage`-scoped JWT sessions.

---

## 6. System Requirements

### Hardware Environment (Verified Development Target)
- **Processor / Memory:** Modern x64 laptop with 8 GB RAM
- **Operating System:** Windows 11

### Software Environment
- **Backend Runtime:** Python `3.12.4`, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy `2.0`, Alembic, `cryptography`, `httpx`, `pytest 8.4.2`
- **Database:** Local SQLite (`backend/data/agentshield.db`) with `PRAGMA foreign_keys=ON` (designed via SQLAlchemy ORM for future PostgreSQL portability)
- **Frontend Runtime:** Node.js `20+`, React `18.3.1`, TypeScript `5.7.2`, Vite `6.4.6`, React Router `7.1.1`, `@xyflow/react`, `recharts`, `react-hook-form`, `zod`, `lucide-react`, `motion`

---

## 7. Architecture and Module Descriptions

AgentShield organizes responsibilities across six security layers:
1. **Agent Layer:** Operator UI and autonomous reasoning principals (untrusted execution boundary).
2. **Identity & Security Layer:**
   - `ed25519_identity.py`, `identity_guard.py`, `agent_service.py`: Registers 128-bit `agt_*` IDs, computes canonical raw 32-byte SHA-256 fingerprints, issues 256-bit single-use challenges (`120s` TTL, max 3 retries), enforces atomic consumption, supports dual-proof self-service rotation, and blocks suspended/revoked agents fail-closed.
   - `operator_auth.py`, `auth_tokens.py`, `auth_service.py`: Password hashing via `scrypt`, HS256 JWT validation (`iss`, `aud`, `exp`, `nbf`, `jti`, `ver`), `revoked_operator_tokens`, 4-role RBAC (`SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR`), and `X-PEP-Token` verification.
3. **Policy & Threat Inspection Layer:**
   - `policy_engine.py`, `tool_authorization.py`, `policy_service.py`: Deterministic priority evaluator (`DENY > REQUIRE_APPROVAL > ALLOW`), canonical path validation (rejects `./`, `//`, `..`), directory-boundary matching, condition evaluation, and explicit scoped grants with expiry.
   - `threat_detector.py`, `dlp_inspector.py`: Regex-based prompt injection, privilege escalation, command/SQL injection, traversal, 60-second request burst detection, and DLP masking/blocking of private keys, JWTs, API keys, PEP tokens, emails, phones, and SSNs. Optional Ollama triage (`OLLAMA_ENABLED=false` default) is strictly advisory.
4. **Governance Layer:**
   - `approval_service.py`: Creates SHA-256 payload-bound `ApprovalRequest` entries (`REQUIRE_APPROVAL`), prevents self-approval, enforces `approval_ttl_seconds`, and atomically consumes `APPROVED` decisions once.
5. **Tool & Infrastructure Layer:**
   - `tool_registry.py`: Maps registered tools solely to allowlisted `SAFE_TOOL_HANDLERS` (`doc_lookup`, `security_status`, `sample_report`, `sim_notify`) under timeout bounds (`tool_execution_timeout_seconds`).
6. **Audit & Observability Layer:**
   - `audit_service.py`, `audit.py`: Appends serialized events chained via `SHA-256(previous_hash + canonical_payload)` starting from `AUDIT_GENESIS_HASH`, guards ORM updates/deletes (`AuditImmutabilityError`), redacts sensitive fields, and exposes `/api/v1/audit/verify` and `/api/v1/monitoring/*`.

### Frontend Modules (`frontend/src/`)
- **Public & Auth Views:** Welcome Page (`/`, `/welcome`), How It Works (`/how-it-works`), Operator Login (`/login`).
- **Authenticated Workspaces (`AppShell` + `ProtectedRoute`):**
  1. Command Center (`/dashboard`) — Telemetry KPIs, Security Posture, Recharts analytics, Runtime Security Gateway Console.
  2. Agent Identity Studio (`/agents`) — Agent registry, lifecycle/recovery actions, bound tools drawer.
  3. Policy Enforcement Studio (`/policies`) — Rule editor, assignments, grants, live PDP playground.
  4. Threat Detection Studio (`/threats`) — Threat findings, severity charts, heuristic demo analyzer.
  5. Agent Architecture (`/architecture`) — 6-layer interactive React Flow graph, Agent-to-Tool view, Request Flow Simulator.
  6. Approval & Audit Center (`/governance`) — Pending/historical approvals, rationale confirmation, SHA-256 audit hash-chain verifier.
  7. Security Verification Lab (`/verification`) — 8 scripted demo benchmarks + Live Backend Security Probes against `/gateway/operator-execute` and `/audit/verify`.
  8. Integrations & Environment (`/integrations`) — Honest backend probe cards and environment status.

---

## 8. Implementation Details

- **Database Schema:** 18 SQLAlchemy 2.0 tables managed across 6 Alembic migrations (`20261225_0001` to `20261230_0006`) in `backend/data/agentshield.db`.
- **API Versioning & Serialization:** All REST routes reside under `/api/v1` with Pydantic v2 `alias_generator=to_camel` compatibility matching frontend TypeScript DTOs.
- **CLI Administration (`backend/app/cli.py`):** Interactive `bootstrap-admin` and `reset-admin-password` commands enforce 12+ character mixed password complexity, hash via `scrypt`, and invalidate old JWT sessions without storing or printing plaintext passwords.
- **Theming & Responsive Layout:** Pre-paint script in `frontend/index.html` and `ThemeContext` default first-time visitors to Midnight Obsidian Dark Mode while preserving explicit user Light Mode preferences across `375px` mobile, tablet, and `1440px+` desktop layouts.

---

## 9. Security Mechanisms Summary

- **Fail-Closed Secret & Auth Handling:** Missing `OPERATOR_JWT_SECRET` or `OPERATOR_BOOTSTRAP_TOKEN` denies auth/bootstrap rather than falling back to hardcoded defaults.
- **Atomic Concurrency Safeguards:** Challenge verification and single-use approval consumption use conditional SQL updates so parallel replay requests yield strictly one winner.
- **Rate Limiting:** Bounded sliding-window rate limiters (`rate_limiter.py`) protect registration (`10/60s`), challenge (`5/60s`), verification (`10/60s`), login (`10/60s` user+IP, `30/60s` IP), and PEP/operator evaluation (`120/60s`).
- **Sensitive Data Redaction:** Validation handlers (`main.py`), audit detail sanitizers (`audit_service.py`), DLP masks (`dlp_inspector.py`), and `SensitiveRedactionFilter` (`logging.py`) prevent secret leakage.

---

## 10. Testing Methodology and Results

Testing combined automated backend unit/API/migration/concurrency tests with frontend static analysis, unit tests, and production bundle verification:
- **Backend Pytest Suite:** `backend\.venv\Scripts\python.exe -m pytest backend\tests -q` covers 12 test modules (`61` tests total) validating cryptographic Ed25519 lifecycle, concurrent challenge/approval races, RBAC matrices, PEP token binding, policy canonicalization, threat/DLP behavior, audit hash-chain verification, CLI password resets, and camelCase schema parity.
- **Alembic Migration State:** Verified at head revision `20261230_0006 (head)` alongside explicit upgrade/downgrade roundtrip tests (`0002`–`0006`).
- **Frontend Verification:** Verified `npm.cmd run lint` (TypeScript `tsc --noEmit` + `scripts/lint-check.mjs` across 84 `.ts`/`.tsx` files and CSS), `npm.cmd run test` (11 unit tests across 5 suites via Node test runner), and `npm.cmd run build` (Vite production bundle).

---

## 11. Results and Discussion

The resulting platform demonstrates end-to-end deterministic control-plane enforcement from a single operator console: unverified or revoked agents are denied fail-closed; path-obfuscated attempts cannot evade narrow `DENY` policies; sensitive payloads trigger redaction or blocking; `REQUIRE_APPROVAL` calls remain blocked until an authorized administrator approves with rationale (and cannot be replayed twice); and every security decision appends to a verifiable SHA-256 audit chain.

---

## 12. Limitations

1. Uses single-node SQLite (`agentshield.db`) rather than clustered PostgreSQL.
2. Sliding-window rate limiters operate in single-process memory rather than distributed Redis.
3. Threat and DLP inspectors use deterministic regex/burst heuristics and cannot detect arbitrary semantic obfuscation.
4. `SAFE_TOOL_HANDLERS` executes bounded in-process demonstration tools rather than live external enterprise APIs or OS containers.
5. Hash-chained `audit_events` provide tamper-evidence rather than protection against full host/database root compromise.

---

## 13. Future Scope

- Migrate persistence to PostgreSQL using existing SQLAlchemy/Alembic schemas and introduce Redis-backed rate limiting/revocation caches.
- Integrate external agent runtimes (such as LangGraph workflows) via a PEP middleware SDK calling `/api/v1/gateway/execute`.
- Run real tool connectors inside isolated Docker/MicroVM sandboxes with egress network policies.
- Export OpenTelemetry traces and externalize cryptographic audit root anchors for enterprise SIEM compliance.

---

## 14. Conclusion

AgentShield establishes a practical, modular architecture for governing autonomous AI agent tool usage through deterministic authorization, cryptographic workload verification, inline DLP/threat checks, human approval gates, and tamper-evident audit logging. By combining a security-hardened Python FastAPI + SQLite control plane with an accessible React + TypeScript operator console—and maintaining clear honesty boundaries between tested controls, simulated demos, and future infrastructure—it fulfills the academic and engineering objectives of the MCA Major Project.

---

## 15. References

1. FastAPI Documentation — https://fastapi.tiangolo.com/
2. SQLAlchemy 2.0 Documentation — https://docs.sqlalchemy.org/
3. Alembic Migration Documentation — https://alembic.sqlalchemy.org/
4. PyCA `cryptography` (Ed25519 / SHA-256 / scrypt) — https://cryptography.io/
5. Pydantic v2 Documentation — https://docs.pydantic.dev/
6. React 18 & TypeScript Documentation — https://react.dev/ and https://www.typescriptlang.org/
7. OWASP Top 10 for Large Language Model Applications — https://owasp.org/www-project-top-10-for-large-language-model-applications/
8. NIST AI Risk Management Framework (AI RMF 1.0) — https://www.nist.gov/itl/ai-risk-management-framework
