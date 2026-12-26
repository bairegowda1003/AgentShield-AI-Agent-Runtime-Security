# AgentShield – Phase 2B Implementation Plan: Agent Identity and Registration (Final Security Revision)

**Phase:** 2B — Cryptographic Agent Identity, Public-Key Registration, Anti-Replay Verification & Lifecycle Enforcement  
**Date:** December 26, 2026  
**Target Stack:** Python `3.12.4`, FastAPI, Pydantic v2 (`CamelCaseModel`), SQLAlchemy 2.0, SQLite (`backend/data/agentshield.db`), Alembic, Pytest.  
**Preconditions Verified:** Phase 2A foundation (`system_metadata`, `20261225_0001`, `/api/v1/health`, `/api/v1/health/database`) and security hardening (`M-SEC-01`–`M-SEC-03`) are complete (`10 passed` in `pytest`).

---

## 1. Dependency Assessment & Runtime Boundaries

Inspection of `backend/.venv` confirms **only stdlib crypto and web packages are installed** (`cryptography` is not present), and Python `3.12` stdlib lacks native Ed25519 signing/verification primitives.

- **Required New Dependency (Phase 2B Implementation Only):** **`cryptography>=43.0.0,<47.0.0`**
  - **Justification:** Provides audited, constant-time `Ed25519PublicKey` verification, strict SPKI PEM parsing (`load_pem_public_key`), and canonical raw 32-byte key export (`Encoding.Raw, PublicFormat.Raw`). Ships pre-built `cp312-win_amd64` wheels (`~3 MB`), fitting the `8 GB` RAM Windows 11 host cleanly without compiler toolchains or Docker.
- **Zero Unnecessary Credential Systems:** Phase 2B introduces no static API keys, shared secrets, or hardcoded operator passwords. Rate-limiting state uses a lightweight in-memory bounded token-bucket/sliding-window dependency (no Redis required locally).

---

## 2. Cryptographic Identity, Encoding & Verification Support

### 2.1 Supported Verification Methods at Registration
- **Operational in Phase 2B:** `ED25519_KEY` **only**.
- **Unsupported in Phase 2B (`SPIFFE_X509`, `SIGNED_JWT`):** `POST /api/v1/agents` **explicitly rejects** registration attempts specifying `SPIFFE_X509` or `SIGNED_JWT` with **HTTP `422 Unprocessable Entity`** (`"Only ED25519_KEY is supported in Phase 2B; SPIFFE_X509 and SIGNED_JWT remain planned for future phases"`). Unsupported methods are never accepted as if operational.

### 2.2 ≥128-Bit CSPRNG Identifiers
- `agents.id` (`agt_<32 hex>`), `agent_identity_challenges.id` (`chl_<32 hex>`), `agent_tools.id` (`tool_<32 hex>`), and `agent_lifecycle_events.id` (`alc_<32 hex>`) are generated strictly server-side using `secrets.token_hex(16)` (**128 bits** of CSPRNG entropy). Client-supplied IDs are rejected (`422` via `extra="forbid"`).

### 2.3 Canonical Public Key & SHA-256 Fingerprint
- Clients register an Ed25519 public key in standard PEM `SubjectPublicKeyInfo` (`-----BEGIN PUBLIC KEY-----...`) format (`publicKeyPem`).
- Payloads carrying `PRIVATE KEY` PEM markers or extra credential fields (`privateKey`, `secret`, `identityVerified`, etc.) fail immediately with HTTP `422` without logging submitted bodies.
- Normalized canonical raw 32-byte public key (`Encoding.Raw, PublicFormat.Raw`) yields a deterministic, formatting-independent fingerprint:
  ```python
  raw_pub = public_key.public_bytes(Encoding.Raw, PublicFormat.Raw)
  identity_fingerprint = f"sha256:{hashlib.sha256(raw_pub).hexdigest()}"
  ```
- SQL `UNIQUE` constraints on both `agents.slug` (lowercased `[a-z0-9-]+`) and `agents.identity_fingerprint` prevent duplicate agent names and key reuse across agents (`409 Conflict`).

### 2.4 Canonical UTC Timestamp Serialization & Signing-Message Encoding
- **Canonical UTC Serialization:** Every timestamp used inside signed challenge payloads, challenge records, and SQLite comparisons is normalized to UTC and formatted identically with second precision and `Z` suffix:
  ```python
  def to_canonical_utc_z(dt: datetime) -> str:
      aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
      return aware.strftime("%Y-%m-%dT%H:%M:%SZ")
  ```
  *(Helper explicitly normalizes SQLite's naive returned datetimes with `tzinfo=timezone.utc` before comparisons so expiry checks never raise `TypeError` or suffer timezone skew.)*
- **Canonical Signing-Message Encoding (`UTF-8`, `\n` LF lines, zero trailing whitespace):**
  - **Identity & Key-Rotation Challenge Message (`VERIFY_IDENTITY` / `KEY_ROTATION`):**
    ```text
    agentshield:v1:challenge
    purpose={purpose}
    challengeId={challenge_id}
    agentId={agent_id}
    fingerprint={expected_fingerprint}
    issuedAt={issued_at_utc_z}
    expiresAt={expires_at_utc_z}
    nonce={nonce}
    ```
    Encoded strictly as `message.encode("utf-8")`.
  - **Replacement Key-Binding Message (`newSignature` during key rotation):**
    ```text
    agentshield:v1:rotate-key-bind
    challengeId={challenge_id}
    agentId={agent_id}
    previousFingerprint={current_fingerprint}
    newFingerprint={new_fingerprint}
    issuedAt={issued_at_utc_z}
    expiresAt={expires_at_utc_z}
    ```
    Encoded strictly as `message.encode("utf-8")`. Binding both fingerprints, `agentId`, `challengeId`, and timestamps prevents cross-agent or cross-context signature replay.

---

## 3. Atomic Challenge Consumption & Challenge-Denial Protection

### 3.1 Challenge Schema & Non-Exposure
`agent_identity_challenges` stores:
- `id` (`chl_<32 hex>`), `agent_id` FK (`ON DELETE CASCADE`), `purpose` (`VERIFY_IDENTITY` \| `KEY_ROTATION`)
- `challenge_sha256` (`UNIQUE`, `String(64)` — SHA-256 of canonical UTF-8 challenge message), `nonce_sha256` (`String(64)`) — **never returned in public API responses**
- `expected_fingerprint` (`String(71)`), `status` (`PENDING` \| `CONSUMED` \| `EXPIRED` \| `REJECTED`), `failed_attempts` (`Integer`, default `0`), `max_attempts` (`Integer`, default `3`), `issued_at`, `expires_at`, `consumed_at`

### 3.2 Atomic SQLite-Compatible Conditional Consumption
Because SQLite does not enforce row-level `SELECT ... FOR UPDATE` across concurrent sessions, verification uses atomic conditional `UPDATE` statements (`db.execute(stmt).rowcount`) rather than check-then-act reads, committing error state mutations **before** raising HTTP errors:

1. **Pre-check & Atomic Expiry Persistence:**
   - Execute:
     ```sql
     UPDATE agent_identity_challenges
     SET status = 'EXPIRED'
     WHERE id = :cid AND agent_id = :aid AND status = 'PENDING' AND expires_at < :now
     ```
   - If `rowcount == 1`, execute **`db.commit()` immediately** before returning **HTTP `410 Gone`** (so `EXPIRED` status is durably persisted).
2. **Lookup & Deterministic Pre-Validation:**
   - Fetch row (`404`/`403` if absent or mismatched `agent_id`); if `status == 'EXPIRED'` return `410`; if `status in ('CONSUMED', 'REJECTED')` return **HTTP `409 Conflict`** (replay/exhausted).
   - Compare `hmac.compare_digest(sha256(challenge.encode("utf-8")), row.challenge_sha256)` (`401` on mismatch).
   - Reject (`409`) if `agent.status == "REVOKED"` or `expected_fingerprint` differs from `agent.identity_fingerprint`.
3. **Verify Signature & Atomic Conditional State Finalization:**
   - **On Invalid Signature:** Execute atomic bounded attempt increment:
     ```sql
     UPDATE agent_identity_challenges
     SET failed_attempts = failed_attempts + 1,
         status = CASE WHEN failed_attempts + 1 >= max_attempts THEN 'REJECTED' ELSE status END,
         consumed_at = CASE WHEN failed_attempts + 1 >= max_attempts THEN :now ELSE consumed_at END
     WHERE id = :cid AND agent_id = :aid AND status = 'PENDING' AND expires_at >= :now
     ```
     Execute **`db.commit()` immediately** before returning **HTTP `401 Unauthorized`** (so both incremented `failed_attempts` and terminal `REJECTED` states persist across error responses).
   - **On Valid Signature:** Execute atomic single-use conditional consume:
     ```sql
     UPDATE agent_identity_challenges
     SET status = 'CONSUMED', consumed_at = :now
     WHERE id = :cid
       AND agent_id = :aid
       AND status = 'PENDING'
       AND consumed_at IS NULL
       AND expires_at >= :now
     ```
     - If `rowcount == 1`: Atomically update agent (`identity_status = 'VERIFIED'`, `identity_verified = True`, `PENDING_VERIFICATION -> ACTIVE`, `verified_at = now`), invalidate other pending challenges for that agent, log lifecycle event, `db.commit()`, and return **`200 OK`**.
     - If `rowcount == 0`: Another concurrent worker already consumed or expired the challenge -> `db.rollback()`, re-read row, and return **HTTP `410 Gone`** (if expired) or **HTTP `409 Conflict`** (concurrent replay rejected).

### 3.3 Challenge-Denial Protection, Rate Limiting & Recovery
1. **Bounded Verification Attempts (`max_attempts = 3`):** A single malformed signature does not instantly destroy an agent's active challenge; 3 failed attempts transition the challenge to `REJECTED`.
2. **Isolation Against Unauthenticated Invalidation DoS:**
   - Issuing a challenge does **not** revoke previously issued unexpired `PENDING` challenges; up to **`MAX_ACTIVE_PENDING_CHALLENGES = 3`** concurrent unexpired challenges may exist per agent (`expires_at >= now`). Attempts beyond 3 return **HTTP `429 Too Many Requests`** rather than deleting the legitimate agent's active challenge.
3. **Sliding-Window Rate Limits (In-Memory Limiter Dependency):**
   - `POST /agents/{id}/challenge`: max **5 requests / 60s** per `(client_ip, agent_id)` -> `429` + `Retry-After`.
   - `POST /agents/{id}/verify` & `rotate-key`: max **10 attempts / 60s** per `(client_ip, agent_id)` -> `429` + `Retry-After`.
   - *(Phase 2C Auth Hardening Note: Once authenticated workload/operator sessions are added, challenge issuance will additionally require caller authorization.)*
4. **Recovery & Reissuance:** Once expired (`120s` TTL) or `REJECTED`, challenges drop out of the active unexpired count (`status == 'PENDING' AND expires_at >= now`), allowing immediate recovery via `POST /agents/{id}/challenge`.

---

## 4. Administrative Authorization & Secure Key Rotation

### 4.1 Operator Authentication Requirement (`suspend`, `activate`, `revoke`, Recovery)
- **Strict Security Rule:** Administrative lifecycle operations (`POST /agents/{id}/suspend`, `/activate`, `/revoke`, `/recovery-rotate-key`) **must never be exposed without authenticated operator authorization** (`ADMIN` role), and **no hardcoded administrator password or static bypass secret** is permitted anywhere in code or `.env`.
- **Phase 2B Fail-Closed Boundary:** Operator authentication/RBAC sits outside Phase 2B's cryptographic agent identity scope. Therefore, FastAPI routes requiring operator admin rights inject `require_operator_admin`, which **fails closed with HTTP `501 Not Implemented`** (`"Operator authentication required; administrative lifecycle endpoints remain unavailable until operator auth RBAC is enabled"`) in runtime until Operator Auth is implemented.
- Internal domain transition logic inside `app/services/agent_service.py` is fully built cleanly so: (a) unit tests verify service-layer transitions, (b) FastAPI tests verify unauthenticated HTTP callers receive `501` by default and can test authorized `200`/`409` behavior strictly via `app.dependency_overrides[require_operator_admin]`, and (c) Phase 2C Operator Auth enables live admin endpoints by replacing one dependency provider.

### 4.2 Secure Key Rotation & Lost / Compromised Key Handling
1. **Self-Service Agent-Signed Key Rotation (`POST /api/v1/agents/{agent_id}/rotate-key`):**
   - Rejected (`409`) if `status == "REVOKED"` or `status == "SUSPENDED"` or `not identity_verified`.
   - Requires `{ challengeId, challenge, oldSignature, newPublicKeyPem, newSignature }` (`extra="forbid"`):
     - Validates `newPublicKeyPem` is valid Ed25519 SPKI, non-duplicate, and distinct from current key (`409`/`422`).
     - Verifies `oldSignature` against the **currently registered** public key over the `KEY_ROTATION` canonical challenge message (`401` on invalid signature).
     - Verifies `newSignature` against **`newPublicKeyPem`** over the canonical `rotate-key-bind` message (proving possession of the replacement key before mutation!).
     - Atomically consumes challenge (`rowcount == 1`), updates `public_key_pem` + `identity_fingerprint`, expires prior `PENDING` challenges, logs `KEY_ROTATED`, commits, and returns `AgentResponse`.
2. **Lost Private Key Recovery (`POST /api/v1/agents/{agent_id}/recovery-rotate-key`):**
   - Requires **`require_operator_admin`** (fail-closed `501` until Operator Auth lands) + mandatory `reason`; permanently blocked (`409`) if `status == "REVOKED"`. Replaces public key and resets `status="PENDING_VERIFICATION"`, `identity_status="PENDING"`, `identity_verified=False` until Ed25519 challenge-response `/verify` succeeds.
3. **Compromised Private Key:**
   - Operator invokes `revoke` -> agent transitions terminally to **`REVOKED`** (`identity_verified=False`, `identity_status="UNVERIFIED"`), all pending challenges are invalidated, and recovery via key rotation is permanently blocked (`409`). Compromised workloads must register a new agent identity (`POST /agents`).

---

## 5. Lifecycle Matrix & Authorization Separation

### 5.1 Explicit State Transition Matrix
| From \ Target | `PENDING_VERIFICATION` | `ACTIVE` | `SUSPENDED` | `REVOKED` |
| --- | --- | --- | --- | --- |
| **New Registration** | Allowed (`POST /agents`, `ED25519_KEY` only) | **Rejected** | **Rejected** | **Rejected** |
| **`PENDING_VERIFICATION`** | Allowed (operator recovery `501` without auth) | Allowed **only** via `POST /verify` with atomic Ed25519 proof (`activate` -> `409`) | Allowed (admin-gated `require_operator_admin`) | Allowed (admin-gated `require_operator_admin`, **terminal**) |
| **`ACTIVE`** | Allowed on admin recovery rotation (`require_operator_admin`) | `POST /rotate-key` preserves `ACTIVE` only with **dual** `oldSignature` + `newSignature` | Allowed (admin-gated `require_operator_admin`, gate immediately fails) | Allowed (admin-gated `require_operator_admin`, **terminal**) |
| **`SUSPENDED`** | Allowed on admin recovery rotation (`identityVerified=False`) | Allowed **only** via admin-gated `activate` when `identityVerified == True` (`409` if unverified) | **Rejected (`409`)** | Allowed (admin-gated `require_operator_admin`, **terminal**) |
| **`REVOKED`** *(Terminal)* | **Rejected (`409`)** | **Rejected (`409`)** | **Rejected (`409`)** | **Rejected (`409`)** — never recovers via key rotation |

### 5.2 Identity vs. Tool Authorization Separation
- `verify_agent_identity_for_execution(agent, presented_fingerprint=None)` (`app/security/identity_guard.py`) proves identity authenticity only, failing closed (`DENY`) whenever `agent is None`, `status != ACTIVE` (`PENDING_VERIFICATION`, `SUSPENDED`, `REVOKED`, `INACTIVE`), `not identity_verified`, or fingerprint mismatches.
- `agent_tools` persists requested manifests strictly as `authorization_status = 'REQUESTED'` (`POST /agents` never grants tool authorization). Authoritative tool decisions (`ALLOW` / `BLOCK` / `REVIEW`) remain governed separately by Phase 2C's deterministic Policy Engine.

---

## 6. Database Schema, Migration & API Summary

- **Alembic Migration `20261226_0002_agent_identity_tables.py` (`down_revision = "20261225_0001"`):** Creates `agents`, `agent_identity_challenges`, `agent_tools`, and `agent_lifecycle_events` using SQLAlchemy 2.0 `Mapped` types compatible with both SQLite (`render_as_batch=True`, `PRAGMA foreign_keys=ON`) and PostgreSQL.
- **API Contracts (`CamelCaseModel`, `extra="forbid"`):**
  - **Available in Phase 2B:** `POST /api/v1/agents`, `GET /api/v1/agents`, `GET /api/v1/agents/{id}`, `PATCH /api/v1/agents/{id}`, `POST /api/v1/agents/{id}/challenge`, `POST /api/v1/agents/{id}/verify`, `POST /api/v1/agents/{id}/rotate-key`.
  - **Gated by `require_operator_admin` (`501 Not Implemented` until Operator Auth lands):** `POST /api/v1/agents/{id}/suspend`, `/activate`, `/revoke`, `/recovery-rotate-key`.

---

## 7. Revised Implementation Order & Test Plan

### 7.1 Implementation Order
1. Add `cryptography>=43.0.0,<47.0.0` to `backend/requirements.txt` and install in `backend/.venv`.
2. Add `REVOKED` to `AgentStatus` in `app/schemas/common.py`.
3. Create `app/models/agent.py` + migration `20261226_0002_agent_identity_tables.py`.
4. Implement `app/security/ed25519_identity.py` (canonical UTC `Z`, UTF-8 signing strings, raw SHA-256 fingerprint), `app/security/identity_guard.py`, `app/security/operator_auth.py` (fail-closed `501`), and `app/security/rate_limiter.py`.
5. Implement `app/schemas/agent.py`, `app/services/agent_service.py` (atomic SQLite conditional `UPDATE`s + `db.commit()` before error returns), and `app/api/v1/agents.py`.
6. Execute `pytest -v`, Alembic round-trip, concurrency tests, and `/api/v1/health*` regression checks.

### 7.2 Mandatory Test Plan
| Test Suite | Covered Assertions |
| --- | --- |
| `tests/test_agent_crypto_and_lifecycle.py` | (1) 128-bit CSPRNG IDs; (2) Canonical raw-byte SHA-256 fingerprint stability + UTC `Z` message determinism; (3) **Unsupported `SPIFFE_X509`/`SIGNED_JWT` rejected (`422`)**; (4) Invalid Ed25519 signatures -> **`401` + `failed_attempts` persisted**, 3rd failure marks **`REJECTED` & committed before `401`**; (5) **Expired challenges -> `410` + `EXPIRED` persisted before response**; (6) Replayed/exhausted challenges -> `409`; (7) **Concurrent verification tests** (`ThreadPoolExecutor` racing 2+ valid `POST /verify` calls on same SQLite challenge -> strictly one `200`, others `409`); (8) **Dual-proof key rotation** (`oldSignature` + `newSignature` required, bad `oldSignature` or bad `newSignature` rejected, `REVOKED` blocked `409`); (9) Fail-closed `verify_agent_identity_for_execution` rejecting `SUSPENDED` & `REVOKED`; (10) `agent_tools.authorization_status == 'REQUESTED'` |
| `tests/test_agents_api.py` | (11) Private-key PEM / extra field rejection (`422`) & zero leakage of `challenge_sha256`/`nonce_sha256`; (12) Duplicate `slug` / duplicate `identityFingerprint` -> `409`; (13) **Unauthenticated `/suspend`, `/activate`, `/revoke`, `/recovery-rotate-key` return fail-closed `501`**, while dependency-overridden test admin enforces full transition matrix & terminal `REVOKED` (`409`); (14) **Challenge rate limiting (`429`)** and `MAX_ACTIVE_PENDING_CHALLENGES = 3` protecting existing active challenges from invalidation DoS + recovery after expiry/rejection; (15) `/api/v1/health*` regression check |
| `tests/test_agent_models.py` | SQLite `PRAGMA foreign_keys=ON` cascade cleanup + Alembic `0002` `upgrade head` -> `downgrade -1` -> `upgrade head` verification |

---

## 8. Remaining Limitations (Honest Scope Boundaries)
1. **Administrative HTTP Endpoints Wait on Operator Auth:** `suspend`, `activate`, `revoke`, and `recovery-rotate-key` HTTP endpoints intentionally fail closed (`501`) until Phase 2B.5/2C adds authenticated operator RBAC.
2. **In-Memory Rate Limiter Scope:** The local token-bucket/sliding-window limiter suits a single-process Windows 11 development instance (`127.0.0.1`); horizontal scaling later requires shared store backing.
3. **SPIFFE X.509 & JWT Verifiers Deferred:** Only Ed25519 is active at registration in Phase 2B.
