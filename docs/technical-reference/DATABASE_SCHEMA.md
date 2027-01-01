# AgentShield — Database Schema Documentation

AgentShield currently persists runtime governance state in a **local SQLite database** (`backend/data/agentshield.db`) accessed via **SQLAlchemy 2.0 ORM** and versioned with **Alembic** migrations (`0001` through `0006`). Foreign keys are enforced on every SQLite connection via `PRAGMA foreign_keys=ON` (`backend/app/db/session.py`), and ORM models avoid SQLite-locked constructs so the schema can later migrate to PostgreSQL without application redesign.

---

## Migration History (`backend/alembic/versions/`)

| Revision | Description | Tables Created |
| --- | --- | --- |
| `20261225_0001` | Foundation metadata | `system_metadata` |
| `20261226_0002` | Agent identity & challenges | `agents`, `agent_identity_challenges`, `agent_tools`, `agent_lifecycle_events` |
| `20261227_0003` | Deterministic policy engine | `security_policies`, `policy_assignments`, `tool_authorizations`, `policy_decisions` |
| `20261229_0004` | Operator auth, RBAC & PEP | `operator_accounts`, `revoked_operator_tokens`, `pep_service_credentials` |
| `20261229_0005` | Human approvals & audit chain | `approval_requests`, `audit_events` |
| `20261230_0006` | Runtime gateway & tools | `registered_tools`, `runtime_gateway_events`, `threat_detection_records`, `tool_execution_records` |

---

## Entity-Relationship Overview

```mermaid
erDiagram
  agents ||--o{ agent_identity_challenges : "challenges"
  agents ||--o{ agent_tools : "requests"
  agents ||--o{ agent_lifecycle_events : "transitions"
  agents ||--o{ policy_assignments : "assigned_to"
  agents ||--o{ tool_authorizations : "granted"
  agents ||--o{ approval_requests : "gated_for"
  agents ||--o{ runtime_gateway_events : "invokes"
  agents ||--o{ threat_detection_records : "flagged_on"

  security_policies ||--o{ policy_assignments : "scopes"
  security_policies ||--o{ policy_decisions : "matches"

  agent_tools ||--o{ tool_authorizations : "scoped_by"
  registered_tools ||--o{ runtime_gateway_events : "executes"
  registered_tools ||--o{ tool_execution_records : "records"
  approval_requests ||--o| runtime_gateway_events : "consumes"
  runtime_gateway_events ||--o{ threat_detection_records : "emits"
  runtime_gateway_events ||--o| tool_execution_records : "produces"
```

---

## Table Specifications (18 Tables)

### 1. System & Authentication (`system_metadata`, `auth.py`)
- **`system_metadata`**: Key-value schema and environment markers (`key` PK, `value`, `updated_at`).
- **`operator_accounts`**: Human SOC console users (`id` PK, unique `username`, unique `email`, `full_name`, `role` [`SUPER_ADMIN` | `SECURITY_ADMIN` | `SECURITY_ANALYST` | `AUDITOR`], `password_hash` scrypt string, `is_active`, `token_version`, `last_login_at`, timestamps).
- **`revoked_operator_tokens`**: Revoked JWT IDs (`jti` PK, `operator_id` FK, `expires_at`, `revoked_at`).
- **`pep_service_credentials`**: Gateway PEP credentials (`id` PK, unique `credential_id`, `service_id`, `environment`, `secret_hash` SHA-256, `status` [`ACTIVE` | `REVOKED` | `EXPIRED`], `expires_at`, `last_used_at`, `issued_by`, timestamps).

### 2. Agent Identity (`agent.py`)
- **`agents`**: Registered autonomous agents (`id` PK e.g. `agt_<hex32>`, unique `slug`, `name`, `owner`, `department`, `model`, `identity_method` [`ED25519_KEY`], `public_key_pem`, unique `public_key_fingerprint` SHA-256, `identity_status` [`PENDING_VERIFICATION` | `VERIFIED` | `FAILED` | `REVOKED`], `status` [`ACTIVE` | `SUSPENDED` | `REVOKED`], `risk_tier`, `trust_score`, `verified_at`, `revoked_at`, timestamps).
- **`agent_identity_challenges`**: Single-use Ed25519 challenges (`id` PK, `agent_id` FK cascade, `nonce_hash` SHA-256, `purpose`, `status` [`PENDING` | `VERIFIED` | `EXPIRED` | `REJECTED`], `attempts`, `max_attempts`, `expires_at`, `consumed_at`, `created_at`).
- **`agent_tools`**: Requested tool manifest per agent (`id` PK, `agent_id` FK cascade, `tool_name`, `scope`, `risk_level`, `granted`, timestamps).
- **`agent_lifecycle_events`**: Immutable identity verification, key rotation, suspension, activation, and revocation records (`id` PK, `agent_id` FK cascade, `event_type`, `previous_status`, `new_status`, `actor`, `reason`, `created_at`).

### 3. Policy & Authorization (`policy.py`)
- **`security_policies`**: Deterministic rules (`id` PK, unique `name`, `description`, `decision` [`ALLOW` | `DENY` | `REQUIRE_APPROVAL`], `priority`, `status` [`ACTIVE` | `INACTIVE`], `version`, `target_scope`, `tool_pattern`, `resource_pattern`, `conditions_json`, `created_by`, timestamps).
- **`policy_assignments`**: Explicit agent bindings (`id` PK, `policy_id` FK cascade, `agent_id` FK cascade, `assigned_by`, `created_at`).
- **`tool_authorizations`**: Explicit scoped permission grants (`id` PK, `agent_id` FK cascade, `tool_id` FK cascade, `scope`, `allowed_actions_json`, `status` [`ACTIVE` | `REVOKED` | `EXPIRED`], `expires_at`, `granted_by`, `revoked_by`, `revoked_reason`, timestamps).
- **`policy_decisions`**: Recorded PDP verdicts (`id` PK, `request_id`, `agent_id`, `tool_name`, `action`, `resource`, `decision`, `matched_policy_id`, `matched_policy_version`, `reason`, `identity_verified`, `grant_verified`, `environment`, `evaluated_at`).

### 4. Approvals & Tamper-Evident Audit (`approval.py`, `audit.py`)
- **`approval_requests`**: Single-use HITL approval queue (`id` PK, `agent_id`, `requested_by`, `tool_name`, `action`, `resource`, `scope`, `request_payload_hash` SHA-256, `policy_id`, `risk_level`, `justification`, `status` [`PENDING` | `APPROVED` | `DENIED` | `EXPIRED` | `CANCELLED`], `consumed`, `consumed_at`, `decided_by`, `decision_reason`, `decided_at`, `expires_at`, timestamps).
- **`audit_events`**: Append-only hash-chained forensic ledger (`sequence` unique integer, `event_id` PK, `timestamp`, `event_type`, `event_category`, `actor_id`, `actor_type`, `agent_id`, `request_id`, `outcome`, `details_json`, `previous_hash`, `current_hash` SHA-256). ORM event listeners raise `AuditImmutabilityError` on update/delete attempts, and SQLite triggers / service-level verification check continuity against `AUDIT_GENESIS_HASH`.

### 5. Runtime Gateway & Controlled Tools (`gateway.py`)
- **`registered_tools`**: Allowlisted demonstration tool catalog (`id` PK, unique `tool_name`, `handler_key`, `supported_actions_json`, `required_scope`, `risk_tier`, `is_active`, `description`, timestamps).
- **`runtime_gateway_events`**: End-to-end 12-step gateway decision records (`id` PK, `request_id`, `agent_id`, `tool_name`, `action`, `resource`, `scope`, `outcome`, `identity_passed`, `grant_passed`, `threat_detected`, `dlp_detected`, `policy_decision`, `approval_request_id`, `caller_service_id`, `caller_environment`, `total_duration_ms`, `created_at`).
- **`threat_detection_records`**: Sanitized prompt-injection, DLP, and burst findings (`id` PK, `gateway_event_id` FK, `agent_id`, `tool_name`, `threat_category`, `severity`, `confidence_score`, `detection_source`, `rule_id`, `explanation`, `recommended_action`, `created_at`).
- **`tool_execution_records`**: Bounded execution records for allowlisted handlers (`id` PK, `gateway_event_id` FK, `agent_id`, `tool_name`, `action`, `resource`, `execution_status`, `duration_ms`, `output_summary_json`, `error_code`, `error_message`, `executed_at`).

---

## Portability to PostgreSQL (Future Scope)

SQLAlchemy 2.0 `Mapped` columns, explicit `DateTime(timezone=True)` normalization helpers, explicit `JSON` storage, and Alembic migrations are decoupled from SQLite-specific raw SQL outside `PRAGMA foreign_keys=ON`. Switching `DATABASE_URL` to a PostgreSQL driver in a future deployment requires provisioning PostgreSQL, adding `psycopg` / `asyncpg`, and running `alembic upgrade head`.
