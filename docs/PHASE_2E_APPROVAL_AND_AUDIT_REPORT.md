# AgentShield — Phase 2E: Human Approval Workflow, Tamper-Evident Audit Logs & Auth Security Review

**Project:** AgentShield — Design and Development of a Runtime Security and Governance Framework for Autonomous AI Agents  
**Milestone:** Prompt 2 of 5 (Phase 2D Auth Review + Phase 2E Approval & Tamper-Evident Audit)  
**Scope:** Backend only (`backend/` + `docs/`); `frontend/` untouched.

---

## 1. Architecture & Implementation Summary

Phase 2E hardens the Phase 2D authentication/RBAC/PEP controls and introduces two core governance pillars:
1. **Phase 2D Authentication Security Review & Fixes:** Eliminated initial bootstrap concurrency races, blocked single-IP multi-username login spraying, fixed Python `bool`-vs-`int` type handling in JWT claim validation, blocked operator self-deactivation, and wired authentication/PEP rejection failures into the audit chain.
2. **Human-in-the-Loop Approval Workflow:** Integrates `ApprovalRequest` directly with deterministic `REQUIRE_APPROVAL` policy decisions, enforcing strict `(agent, tool, action, resource, scope)` request binding, self-approval separation, single-use replay prevention, atomic expiration/decision transitions, and zero bypasses of agent identity verification, tool authorization grants, or `DENY` rules.
3. **Tamper-Evident Hash-Chained Audit Log:** Records security-critical events across all 10 required categories in an append-only `audit_events` ledger linked via deterministic canonical JSON + SHA-256 hashes from a fixed genesis digest, complete with recursive secret redaction and an authenticated `/api/v1/audit/verify` integrity verifier.

---

## 2. Database Changes & Migration Revision

- **Migration:** [20261229_0005_approval_and_audit_tables.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/alembic/versions/20261229_0005_approval_and_audit_tables.py) (`down_revision = "20261229_0004"`)
- **Current Head:** `20261229_0005 (head)` on SQLite `backend/data/agentshield.db` (existing data preserved).

| Table | Purpose | Key Integrity Controls |
| --- | --- | --- |
| `approval_requests` ([approval.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/models/approval.py)) | Human governance requests & single-use execution binding | FK `CASCADE` to `agents.id` & `agent_tools.id`; unique `policy_decision_id`; indexed `status` (`PENDING`, `APPROVED`, `DENIED`, `EXPIRED`, `CANCELLED`) & `expires_at`; tracks `requested_by`, `decided_by`, `consumed_by_decision_id`, `consumed_at` |
| `audit_events` ([audit.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/models/audit.py)) | Append-only SHA-256 hash-chained audit ledger | Unique monotonic `sequence_number`, unique `event_id`, unique `current_hash`, `previous_hash`, canonical UTC timestamp `occurred_at`, SQLAlchemy `before_flush` ORM guard blocking updates/deletes |

---

## 3. Authentication Security Review Findings & Fixes (Part 1)

| Finding Reviewed | Resolution Implemented |
| --- | --- |
| **Bootstrap Race Condition (TOCTOU)** | `bootstrap_super_admin()` ([auth_service.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/services/auth_service.py)) now inserts an atomic primary-key sentinel row in `system_metadata` (`key="bootstrap_super_admin_done"`) in the same transaction as creating the initial `SUPER_ADMIN`, preventing concurrent bootstrap calls from creating multiple super admins (`409 Conflict`). |
| **Single-IP Password Spraying** | `enforce_login_rate_limit()` ([rate_limiter.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/security/rate_limiter.py)) now enforces both per-`ip:username` (`10/60s`) and per-`ip` (`30/60s`) sliding windows. |
| **Python `bool`-is-`int` & JWT Header Strictness** | `decode_and_verify_operator_jwt()` ([auth_tokens.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/security/auth_tokens.py)) validates `set(header.keys()) == {"alg", "typ"}` and checks `type(x) is int` instead of `isinstance(x, int)` on `exp`, `nbf`, `iat`, and `ver`. |
| **Self-Deactivation & Failure Audit Visibility** | `update_operator()` blocks an operator from deactivating their own account (`409`). Failed logins (`AUTH_LOGIN_FAILED`), failed bootstrap attempts, and rejected `X-PEP-Token` checks (`PEP_AUTH_FAILED`) persist sanitized audit events via isolated sessions ([operator_auth.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/security/operator_auth.py)). |

Verified controls confirmed intact: Scrypt (`n=16384, r=8, p=1`) salted hashing, constant-time comparisons (`hmac.compare_digest`), HS256 JWT validation, `jti` revocation + `token_version` invalidation, fail-closed unconfigured secrets (`503`/`401`), PEP `request.environment` binding, and registration rate limiting (`10/60s`).

---

## 4. Human-in-the-Loop Approval Workflow & Endpoints

### Lifecycle & Enforcement
1. **Creation:** When `POST /api/v1/policy/evaluate` evaluates an active `REQUIRE_APPROVAL` rule without an `approvalRequestId`, [policy_service.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/services/policy_service.py) creates a `PENDING` `ApprovalRequest` (`apr_<32hex>`) expiring after `approval_ttl_seconds` (default `900s`) and returns `approvalRequestId` in `PolicyEvaluationResponse`. Operators with admin privileges can also create manual requests via `POST /api/v1/approvals`.
2. **Decision (`approve` / `deny` / `cancel`):**
   - Only `SUPER_ADMIN` and `SECURITY_ADMIN` may decide or cancel (`SECURITY_ANALYST` and `AUDITOR` receive `403 Forbidden`).
   - Self-approval is rejected (`apr.requested_by == operator.operator_id` -> `403 Forbidden`).
   - Expired `PENDING` requests transition atomically to `EXPIRED` and return `410 Gone`.
   - Conditional `UPDATE ... WHERE id=:id AND status='PENDING' AND expires_at > :now` prevents concurrent approval races and duplicate decisions (`409 Conflict`).
3. **Execution / Re-Evaluation Binding:**
   - Re-evaluating with `approvalRequestId` still runs **Gate 1 (Identity)**, **Gate 2 (ToolAuthorization & Scope)**, and **Gate 3/4 (`DENY` Policy Precedence)** first — approvals **never** override agent suspension/revocation, expired/revoked tool grants, or explicit `DENY` rules.
   - `consume_approved_request_for_evaluation()` ([approval_service.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/services/approval_service.py)) verifies exact equality of `(agentId, toolId, requestedAction, requestedResource, requestedScope)` (`APPROVAL_BINDING_MISMATCH` -> `DENY`), rejects `DENIED`/`CANCELLED`/`EXPIRED`, and atomically stamps `consumed_at` + `consumed_by_decision_id` `WHERE status='APPROVED' AND consumed_at IS NULL AND expires_at > :now`, preventing single-use replay (`APPROVAL_REPLAY_OR_EXPIRED` -> `DENY`).

### Approval & Audit Endpoints (`/api/v1`)

| Method | Path | Allowed Roles |
| --- | --- | --- |
| `POST` | `/api/v1/approvals` | `SUPER_ADMIN`, `SECURITY_ADMIN` |
| `GET` | `/api/v1/approvals` (`?status=&agentId=`) | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |
| `GET` | `/api/v1/approvals/pending` | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |
| `GET` | `/api/v1/approvals/history` | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |
| `GET` | `/api/v1/approvals/{approval_id}` | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |
| `POST` | `/api/v1/approvals/{approval_id}/approve` | `SUPER_ADMIN`, `SECURITY_ADMIN` (non-requester) |
| `POST` | `/api/v1/approvals/{approval_id}/deny` | `SUPER_ADMIN`, `SECURITY_ADMIN` (non-requester) |
| `POST` | `/api/v1/approvals/{approval_id}/cancel` | `SUPER_ADMIN`, `SECURITY_ADMIN` |
| `GET` | `/api/v1/audit/events` | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |
| `GET` | `/api/v1/audit/events/{event_id}` | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |
| `GET` | `/api/v1/audit/verify` | `SUPER_ADMIN`, `SECURITY_ADMIN`, `SECURITY_ANALYST`, `AUDITOR` |

---

## 5. Tamper-Evident Audit Hash-Chain Design

Implemented in [audit_service.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/services/audit_service.py) and [models/audit.py](file:///c:/Users/BAIRE%20GOWDA/Downloads/AgentShield/backend/app/models/audit.py):
- **Genesis Value:** `AUDIT_GENESIS_HASH = sha256("agentshield:v1:audit-log:genesis")` (`64` hex characters).
- **Canonical Serialization:** `json.dumps(..., sort_keys=True, separators=(",", ":"), ensure_ascii=True)` over `{sequenceNumber, eventId, eventType, eventCategory, occurredAt (UTC Z), actorId, actorType, agentId, resource, requestId, outcome, details, previousHash}` before computing SHA-256 (`current_hash`).
- **Secret Redaction:** `sanitize_audit_details()` recursively redacts sensitive keys (`password`, `passwordHash`, `secret`, `secretHash`, `token`, `accessToken`, `issuedToken`, `jwt`, `privateKey`, `signature`, `challenge`, `nonce`, `authorization`, `xPepToken`, `xBootstrapToken`) and masks JWT/`agsp_`/Scrypt/PEM strings prior to hashing and DB persistence.
- **Verification (`GET /api/v1/audit/verify`):** Checks genesis linkage, contiguous `sequence_number` (detects deleted/missing records as `MISSING_SEQUENCE_GAP`), `previous_hash` continuity (`PREVIOUS_HASH_MISMATCH`), and per-record canonical SHA-256 recomputation (`RECORD_HASH_MISMATCH`).
- **Append-Only Guard & Honest Limitation:** SQLAlchemy `before_flush` raises `AuditImmutabilityError` on ORM modifications or deletions of `AuditEvent`. However, hash chaining provides **tamper-evidence** rather than absolute prevention against a privileged attacker who has direct database write access and rewrites the entire table plus every downstream hash.

---

## 6. Verification & Observed Results

- **Alembic upgrade (`alembic upgrade head`):** `20261229_0004 -> 20261229_0005` applied cleanly to `backend/data/agentshield.db`.
- **Full Backend Pytest (`backend\.venv\Scripts\python.exe -m pytest backend\tests -q`):** `51 passed, 13 warnings` (`exit code 0`), covering:
  - Alembic roundtrips (`0002`, `0003`, `0004`, `0005`)
  - Phase 2D security review fixes (concurrent bootstrap race, per-IP login spraying, JWT bool/header validation)
  - Approval workflow lifecycle, self-approval blocks, expiry (`410`), duplicate prevention (`409`), 4-thread race safety, request binding, single-use replay prevention, and non-bypass of identity/policy `DENY`
  - Audit hash-chain verification, modified-record detection, previous-hash mismatch, deleted-record sequence gap detection, secret redaction, and ORM immutability
  - Full existing Phase 2A–2D identity, policy engine, RBAC, and PEP tests.

---

## 7. Remaining Limitations & Risks

1. **Privileged Database Rewrite Risk:** Hash chaining inside SQLite detects partial tampering or deletions, but cannot prevent a host/DBA attacker from rewriting the entire `audit_events` table and recomputing hashes from genesis unless hashes are anchored externally (WORM/syslog/external signer).
2. **In-Memory Rate Limiting:** `SlidingWindowRateLimiter` uses process-local memory and assumes a single FastAPI worker; multi-worker deployments require Redis or an external rate limiter.
3. **PEP Gateway Context Trust:** While `request.environment` is server-bound to `PepPrincipal.environment`, `request.sensitivity` and `request.impactLevel` remain trusted inputs from authenticated PEP gateways.
4. **Threat Detection & Experiment Execution Pending:** Runtime prompt-injection/DLP inspection and Prompt 3–5 capabilities remain deferred to subsequent phases.
