# AgentShield Backend (Phase 2A Foundation)

Runtime Security and Governance Control Plane for Autonomous AI Agents.

## Environment & Requirements

- **OS:** Windows 11
- **Python:** `3.12.4` explicitly (`py -3.12` — do not use bare `py` if Python `3.14` is default)
- **Database:** SQLite (`backend/data/agentshield.db`) via SQLAlchemy 2.0 + Alembic migrations (structured for future PostgreSQL migration)

## Setup

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Optional environment overrides: copy `.env.example` to `.env` inside `backend/`.

## Database Initialization & Alembic Migrations

Run migrations to initialize `backend/data/agentshield.db`:

```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
```

**SQLite Inspection (DB Browser for SQLite):**
Open `backend/data/agentshield.db` in DB Browser for SQLite. After `alembic upgrade head`, you will see `alembic_version` and `system_metadata`.

**Future PostgreSQL Migration:**
1. Install PostgreSQL and uncomment `psycopg[binary]` in `requirements.txt`.
2. Set `DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/agentshield` in `backend/.env`.
3. Run `alembic upgrade head`.

## Running the FastAPI Server

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Endpoints in Phase 2A:
- `GET http://127.0.0.1:8000/api/v1/health`
- `GET http://127.0.0.1:8000/api/v1/health/database`
- Swagger OpenAPI docs: `http://127.0.0.1:8000/api/v1/docs`

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
