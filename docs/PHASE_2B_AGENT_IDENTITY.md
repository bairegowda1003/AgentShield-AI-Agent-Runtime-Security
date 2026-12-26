# AgentShield – Phase 2B Implementation Notes: Agent Identity & Cryptographic Verification

**Milestone:** Phase 2B  
**Migration Revision:** `20261226_0002` (`down_revision = 20261225_0001`)  
**Status:** Implemented & Verified (Phase 2C Policy Engine & Operator Auth RBAC Deferred)

---

## 1. Database Schema & Migration (`backend/app/models/agent.py`, `alembic/versions/20261226_0002_agent_identity_tables.py`)

- **`agents`:** Server-minted 128-bit CSPRNG primary key (`agt_<32 hex>`), normalized unique `slug`, normalized Ed25519 SPKI `public_key_pem`, canonical raw-32-byte SHA-256 `identity_fingerprint` (`UNIQUE`), lifecycle `status` (`PENDING_VERIFICATION` | `ACTIVE` | `SUSPENDED` | `REVOKED`), `identity_status` (`PENDING` | `VERIFIED` | `UNVERIFIED`), `identity_verified` boolean, metadata, telemetry counters, and UTC timestamps.
- **`agent_identity_challenges`:** Stores `chl_<32 hex>`, `purpose` (`VERIFY_IDENTITY` | `KEY_ROTATION`), internal digests `challenge_sha256` (`UNIQUE`) and `nonce_sha256`, `expected_fingerprint`, `status` (`PENDING` | `CONSUMED` | `EXPIRED` | `REJECTED`), `failed_attempts`, `max_attempts` (`3`), `issued_at`, `expires_at`, and `consumed_at`. Plaintext nonces and challenges are never stored at rest.
- **`agent_tools`:** Normalized manifest linked `ON DELETE CASCADE` to `agents.id` with `UniqueConstraint(agent_id, tool_name)` and `authorization_status = 'REQUESTED'` on registration.
- **`agent_lifecycle_events`:** Append-only lifecycle event log recording `from_status`, `to_status`, `action`, `reason`, `actor`, and `created_at`.

## 2. Security Controls Implemented

1. **Public-Key Only Registration (`app/security/ed25519_identity.py`):** Accepts `ED25519_KEY` SPKI PEM only (`SPIFFE_X509` and `SIGNED_JWT` fail with HTTP `422`), rejects private-key PEM markers and unknown fields (`extra="forbid"`), and hashes canonical raw 32-byte public keys.
2. **Atomic SQLite Consumption & Error Persistence (`app/services/agent_service.py`):** Uses SQL conditional `UPDATE ... WHERE status='PENDING' AND consumed_at IS NULL AND expires_at >= :now` checked via `rowcount` to guarantee single-use consumption across concurrent workers, while explicitly committing `EXPIRED` (`410`) and bounded `failed_attempts` / `REJECTED` (`401` after `3` failures) before raising errors.
3. **Challenge-Denial Protection (`app/security/rate_limiter.py`):** Enforces sliding-window limits (`5 / 60s` on challenge issuance, `10 / 60s` on verify/rotate) plus `MAX_ACTIVE_PENDING_CHALLENGES = 3` per agent without invalidating existing active challenges.
4. **Dual-Proof Key Rotation (`rotate_agent_key`):** Requires valid Ed25519 `oldSignature` over the `KEY_ROTATION` challenge and valid `newSignature` over a domain-separated binding payload signed by the replacement private key.
5. **Fail-Closed Identity Execution Gate (`app/security/identity_guard.py`):** `verify_agent_identity_for_execution()` immediately denies missing, `PENDING_VERIFICATION`, `SUSPENDED`, `REVOKED`, `INACTIVE`, unverified, or fingerprint-mismatched agents and always returns `tool_authorized=False`.
6. **Admin Authorization Boundary (`app/security/operator_auth.py`):** `suspend`, `activate`, `revoke`, and `recovery-rotate-key` HTTP endpoints depend on `require_operator_admin()`, failing closed with HTTP `501 Not Implemented` until Operator Auth/RBAC is added.

## 3. Deferred Outside Phase 2B

- **Operator Authentication & RBAC:** Required before exposing `/suspend`, `/activate`, `/revoke`, and `/recovery-rotate-key` over HTTP in production/staging.
- **Additional Identity Verifiers:** `SPIFFE_X509` and `SIGNED_JWT` remain rejected at registration until their verifier modules are implemented.
- **Policy Enforcement Engine & Runtime Gateway:** Phase 2C scope (`ALLOW` / `BLOCK` / `REVIEW` decision engine).
