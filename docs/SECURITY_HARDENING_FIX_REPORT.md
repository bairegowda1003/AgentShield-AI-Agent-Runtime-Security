# AgentShield – Security Hardening Fix Report (M-SEC-01, M-SEC-02, M-SEC-03)

**Date:** December 25, 2026  
**Scope:** Preventive hardening findings identified in `docs/SECURITY_SECRETS_AUDIT.md` (`M-SEC-01`, `M-SEC-02`, `M-SEC-03` only).  
**Constraints Respected:** Zero frontend files modified; zero packages installed; existing `/api/v1` JSON contracts preserved; no changes committed or pushed.

---

## 1. Changes Implemented

### `M-SEC-01` — Strengthen `.gitignore` Exclusions
- Updated root `.gitignore` and `backend/.gitignore` to exclude `.env.*` while explicitly preserving `!.env.example` templates across the repository.
- Added exclusions for `*.local`, `*.db`, `*.db-*`, `*.sqlite`, `*.sqlite3`, `data/*.sqlite3`, `*.pem`, `*.key`, `*.p12`, and `*.pfx` while retaining all existing `.venv/`, `__pycache__/`, `node_modules/`, `dist/`, and `data/*.db` rules.

### `M-SEC-02` — Remove Absolute Filesystem Path Disclosure in Database Health Endpoint
- Updated `_sanitized_db_target()` in `backend/app/services/health_service.py`:
  - For SQLite targets inside `backend/`, returns only the safe relative identifier (e.g., `data/agentshield.db`).
  - For external SQLite targets (such as temporary test DB paths), returns only the database filename (`test_agentshield.db`), or `:memory:` for in-memory SQLite.
  - For remote database URLs (using `sqlalchemy.engine.make_url`), strips username, password, and query parameters so only `driver://host[:port]/database` is returned.

### `M-SEC-03` — Expand Logger Redaction Across Framework Handlers
- Updated `backend/app/core/logging.py`:
  - Expanded `SensitiveRedactionFilter` to also redact `scheme://user:password@` DSN credential pairs in addition to Bearer tokens and `password`/`secret`/`api_key`/`token` key-value assignments.
  - Added `install_redaction_filters()` and `_attach_filter_once()` to attach `SensitiveRedactionFilter` idempotently (no duplicate filters) across the root logger, `agentshield`, `uvicorn`, `uvicorn.error`, `uvicorn.access`, `sqlalchemy`, and `sqlalchemy.engine` loggers and all of their handlers (protecting propagated and direct log records alike).

---

## 2. Files Modified

- `.gitignore`
- `backend/.gitignore`
- `backend/app/services/health_service.py`
- `backend/app/core/logging.py`
- `backend/tests/test_health.py`
- `backend/tests/test_database.py`
- Created report: `docs/SECURITY_HARDENING_FIX_REPORT.md`

---

## 3. Tests & Verification Executed

All verification commands ran after the final code edit inside Python `3.12.4` (`backend/.venv`):

1. **Backend Pytest Suite (`.\.venv\Scripts\python.exe -m pytest -v`):**
   - **Result:** **`10 passed`** in `0.28s` (`test_database.py` 4/4, `test_health.py` 4/4, `test_schemas_compatibility.py` 2/2).
   - Verified `GET /api/v1/health/database` returns `databaseTarget: "test_agentshield.db"` (non-absolute), `_sanitized_db_target` strips local absolute paths and remote DSN credentials, and `SensitiveRedactionFilter` attaches once per logger/handler while scrubbing Bearer tokens, key/password assignments, and DSN credentials across `agentshield.child`, `uvicorn.error`, `uvicorn.access`, and `sqlalchemy.engine`.
2. **Gitignore Verification (`git check-ignore -v`):**
   - `.env.example` and `backend/.env.example` returned empty (not ignored — remain trackable).
   - `.env`, `.env.production`, `frontend/.env.staging`, `backend/.env`, `backend/.env.production`, `test.db`, `backend/data/agentshield.db`, `data/agentshield.sqlite3`, `agentshield.db-wal`, `private.pem`, `server.key`, `cert.p12`, and `cert.pfx` all matched explicit ignore rules.
3. **Live FastAPI Health Probe (`uvicorn app.main:app --host 127.0.0.1 --port 8000`):**
   - `GET http://127.0.0.1:8000/api/v1/health/database` returned HTTP `200` with `"databaseTarget": "data/agentshield.db"` (no absolute Windows path exposed), `"dialect": "sqlite"`, `"alembicRevision": "20261225_0001"`, `"tablesReady": ["alembic_version", "system_metadata"]`.
4. **Repository Hygiene (`git status --short` & `git diff`):**
   - Confirmed only the 6 intended files were modified, zero frontend files were touched, and changes remain uncommitted for review.

---

## 4. Remaining Limitations

- **Runtime Handler Creation Order:** If external code dynamically attaches a brand-new handler directly to a non-propagating child logger *after* FastAPI lifespan startup without calling `install_redaction_filters()`, that custom handler will not inherit `SensitiveRedactionFilter` automatically.
- **Unauthenticated Phase 2A Health Endpoints:** `GET /api/v1/health` and `GET /api/v1/health/database` remain unauthenticated foundation probes; operator RBAC/auth gating and PostgreSQL migration remain scheduled for Phase 2B+.
