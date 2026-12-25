# AgentShield – Security Secrets & Git Exposure Audit Report

**Audit Date:** December 25, 2026  
**Scope:** `backend/`, `frontend/`, root configuration files, `.env*` templates, `.gitignore` rules, Git index, and full Git commit history (`git log --all`).  
**Audit Rules Followed:** Read-only inspection; no files modified or deleted; no packages installed; **no raw secret or test-credential values printed anywhere in this report**.

---

## 1. Executive Summary

| Risk Tier | Count | Status |
| --- | ---: | --- |
| **Critical Findings** | **0** | No real API keys, AWS credentials, private keys, JWT secrets, or live DB passwords found. |
| **High-Risk Findings** | **0** | No `.env` files, real secrets in `VITE_*` variables, or tracked SQLite databases found in Git. |
| **Medium-Risk Findings** | **3** | Preventive `.gitignore` edge-case gaps (`M-SEC-01`), SQLite host path disclosure (`M-SEC-02`), and logger filter scope (`M-SEC-03`). |
| **False Positives Cleared** | **7 groups** | Placeholders, `(demo)` fingerprints, DLP detection regexes, and `TestClient` mock strings verified harmless. |

**Overall Verdict:** **CLEAN OF ACTIVE SECRET LEAKS.** Three medium-risk preventive hardening items should be addressed prior to Phase 2B implementation and production packaging.

---

## 2. Ten-Category Secret Scan Summary

| # | Secret Category Checked | Result | Evidence / Notes (File & Line References Only) |
| --- | --- | --- | --- |
| 1 | Hardcoded API keys and tokens (`sk-`, `ghp_`, `glpat-`, `xoxb-`, `AIza`) | **0 Real Leaks** | Regex guards exist only in `frontend/scripts/lint-check.mjs:29` and `frontend/src/workspaces/threat-detection/threatConstants.ts:252` |
| 2 | AWS access keys and secret keys (`AKIA`/`ASIA`) | **0 Real Leaks** | Pattern/fixture string only in `frontend/src/workspaces/threat-detection/threatConstants.ts:125,252` |
| 3 | JWT signing secrets & hardcoded JWTs (`eyJ...`) | **0 Real Leaks** | Demo display string only in `frontend/src/services/mock/demoData.ts:81` (`jwt:kid-... (demo)`) |
| 4 | Database passwords & connection strings | **0 Real Leaks** | Comment template only at `backend/.env.example:11` & `backend/README.md:36`; UI masked placeholders in `frontend/src/services/mock/demoData.ts:1805,1870,1935` |
| 5 | OAuth client secrets | **0 Real Leaks** | Zero matches across repository |
| 6 | Private keys & certificates (`.pem`, `.key`, `BEGIN PRIVATE KEY`) | **0 Real Leaks** | Demo public fingerprint labels only in `frontend/src/services/mock/demoData.ts:62,137` |
| 7 | Hardcoded usernames and passwords | **0 Real Leaks** | Synthetic filter test input in `backend/tests/test_database.py:35` and UI demo author/owner names only |
| 8 | Exposed environment variables (`VITE_*`, `.env`) | **0 Real Leaks** | `.env.example` and `frontend/src/services/api/client.ts:23,26` expose only non-secret URL/mode toggles |
| 9 | Secrets in logs or error messages | **Clean (1 hardening note)** | `SensitiveRedactionFilter` present in `backend/app/core/logging.py:6-38`; `health_service.py:69` masks DB exception details; see `M-SEC-03` |
| 10 | Sensitive files excluded by `.gitignore` | **Partially Covered (gap noted)** | Active `backend/data/agentshield.db` is ignored; `.env.*` variants, keys, and non-`data/` DBs lack ignore rules (`M-SEC-01`) |

---

## 3. Git Tracking, `.env`, and SQLite Exclusion Inspection

### 3.1 Files Discovered on Disk (Excluding `node_modules/`, `.venv/`, `.git/`, `dist/`)
- `.env.example` (template only — tracked)
- `backend/.env.example` (template only — tracked)
- `backend/data/agentshield.db` (SQLite Phase 2A database — **untracked & ignored**)
- No `.env`, `.env.local`, `.pem`, `.key`, `.pfx`, or `.p12` files currently exist anywhere on disk.

### 3.2 `git ls-files` & `git log --all` History Check
- Tracked sensitive/config entries: **only** `.env.example`, `.gitignore`, `backend/.env.example`, `backend/.gitignore`.
- Full Git commit history (`git log --all --name-only`): contains **zero** historical commits of `.env`, `.db`, `.sqlite*`, `.pem`, `.key`, `.pfx`, or `.p12` files.

### 3.3 Verification of `.gitignore` Rules (`git check-ignore -v`)
- **Currently Excluded:**
  - `backend/data/agentshield.db` → matched `backend/.gitignore:7:data/*.db`
  - `.env`, `backend/.env`, `frontend/.env` → matched `.gitignore:3:.env` / `backend/.gitignore:6:.env`
  - `.env.local`, `frontend/.env.local`, `backend/.env.local` → matched `.gitignore:5:*.local`
- **Gaps Observed (`git check-ignore` returned unignored):**
  - `.env.production` (root)
  - `backend/.env.production`
  - `test.db` (any `.db` outside `backend/data/`)
  - `data/agentshield.sqlite3` (`.sqlite3` extension)
  - `private.pem`, `server.key` (key/certificate files for Phase 2B Ed25519/SPIFFE work)

---

## 4. Detailed Findings

### Critical Findings
**None (0).**

### High-Risk Findings
**None (0).**

### Medium-Risk Findings

#### `M-SEC-01` — `.gitignore` Coverage Gaps for Environment Variants, Key Files, and General SQLite Paths
- **Affected Files:** `.gitignore` (lines 1–8), `backend/.gitignore` (lines 1–10)
- **Category:** Git Exposure Risk / Sensitive File Exclusion
- **Evidence:** `git check-ignore -v` confirmed `.env.production`, `backend/.env.production`, `test.db`, `data/agentshield.sqlite3`, `private.pem`, and `server.key` are not excluded. Root `.gitignore` ignores only `.env`, `.env.local`, and `*.local`; `backend/.gitignore` ignores `data/*.db`, `data/*.db-shm`, `data/*.db-wal`, `data/*.sqlite` but omits `.env.*`, `*.sqlite3`, `*-journal`, and private key extensions.
- **Recommended Fix:** Add `.env.*` + `!.env.example`, `*.db`, `*.db-*`, `*.sqlite*`, `*.pem`, `*.key`, `*.p12`, `*.pfx` to root `.gitignore` and `backend/.gitignore` before Phase 2B credential/key implementation.

#### `M-SEC-02` — Host Filesystem Path Disclosure in Database Health Endpoint
- **Affected File:** `backend/app/services/health_service.py` (lines 18–24, 57)
- **Category:** Environment / Infrastructure Path Exposure
- **Evidence:** `_sanitized_db_target()` strips credentials after `@` for remote DB URLs, but returns the resolved local SQLite filesystem path (`sqlite:///...` stripped), exposing the host OS user directory in `GET /api/v1/health/database`.
- **Recommended Fix:** Return only the database filename or relative workspace path (e.g., `data/agentshield.db`) in `databaseTarget` when `app_env != "development"`, and restrict verbose health metadata once operator auth is added in Phase 2B.

#### `M-SEC-03` — Log Redaction Filter Scoped Only to `agentshield` Logger
- **Affected File:** `backend/app/core/logging.py` (lines 29–38)
- **Category:** Potential Secret Exposure in Framework Logs
- **Evidence:** `configure_logging()` attaches `SensitiveRedactionFilter` only to `logging.getLogger("agentshield")`. Third-party framework loggers (`uvicorn.error`, `uvicorn.access`, `sqlalchemy.engine`, `alembic`) bypass this filter if query strings with tokens or DB connection exceptions are ever logged at verbose levels.
- **Recommended Fix:** Attach `SensitiveRedactionFilter` to `uvicorn.access`, `uvicorn.error`, and `sqlalchemy.engine` handlers (or root logger handlers) and keep `echo=False` on SQLAlchemy engines in non-local profiles.

---

## 5. False Positives & Cleared Patterns

| File & Line(s) | Category Triggered | Why Cleared (Not a Real Secret) |
| --- | --- | --- |
| `.env.example:1-12` | Exposed env template | Contains only public Vite mode/proxy config (`VITE_DATA_MODE`, `VITE_API_BASE_URL`, `VITE_API_TARGET`, `VITE_ENVIRONMENT_NAME`). |
| `backend/.env.example:11`, `backend/README.md:36` | DB connection string | Commented PostgreSQL connection example template containing dummy placeholder words, not an active DSN. |
| `frontend/src/services/mock/demoData.ts:62,81,137` | Private key / JWT identifier | Clearly labeled `(demo)` display strings for UI demonstration (`AgentIdentity.identityFingerprint`). |
| `frontend/src/services/mock/demoData.ts:1805,1870,1935` | DB password | Explicitly masked UI placeholders (`(backend-only)`, `(vault-managed)`, `(KMS secret)`). |
| `frontend/src/workspaces/integrations/IntegrationConfigModal.tsx:45-60` | Secret input handling | Secret input field clears on close and immediately masks submitted text to `[MASKED_DEMO_PLACEHOLDER]`. |
| `frontend/src/workspaces/threat-detection/threatConstants.ts:125,252` | AWS / API key regex | Synthetic prompt-injection preset text and deterministic DLP regex pattern for demonstrating PII/key detection. |
| `backend/tests/test_database.py:35` | Bearer token / password | Synthetic string constructed inside pytest solely to assert `SensitiveRedactionFilter` scrubs sensitive patterns. |

---

## 6. Recommended Fixes (Prioritized for Review)

1. **Harden `.gitignore` files (`M-SEC-01`):** Update root `.gitignore` and `backend/.gitignore` to ignore `.env.*` (except `!.env.example`), all SQLite artifacts (`*.db`, `*.db-*`, `*.sqlite*`), and private key/certificate extensions (`*.pem`, `*.key`, `*.p12`, `*.pfx`).
2. **Sanitize SQLite Path in `health_service.py` (`M-SEC-02`):** Return relative or basename `databaseTarget` (`data/agentshield.db`) rather than full host user directories.
3. **Extend `SensitiveRedactionFilter` (`M-SEC-03`):** Apply redaction across `uvicorn` and `sqlalchemy` logger namespaces alongside `agentshield`.
4. **Pre-Commit Hook / CI Guard:** Optionally reuse the static pattern check from `frontend/scripts/lint-check.mjs` across both `frontend/` and `backend/` in CI.
