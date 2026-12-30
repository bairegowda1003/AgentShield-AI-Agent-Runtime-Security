# AgentShield Frontend (React + TypeScript + Vite)

Runtime Security and Governance Operator Console for Autonomous AI Agents.

## Configuration

Copy `.env.example` to `.env` inside `frontend/`:

```env
VITE_DATA_MODE=api
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

- `VITE_DATA_MODE=api` connects all workspaces to the local FastAPI control plane (`http://127.0.0.1:8000`).
- `VITE_DATA_MODE=demo` enables standalone offline demonstration mode with clearly labeled simulated fixtures.
- Never place backend secrets (`OPERATOR_JWT_SECRET`, `OPERATOR_BOOTSTRAP_TOKEN`, `X-PEP-Token`, PEP credentials, database credentials, or private keys) in `frontend/.env*` or browser storage.

## Running in Development

Start the FastAPI backend first (`http://127.0.0.1:8000`), then start Vite (`http://127.0.0.1:5173`):

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Navigate to `/` for the Welcome screen, click **Enter Security Console**, and sign in at `/login` using a backend operator account created via `python -m app.cli bootstrap-admin`.

## Verification Commands

```powershell
cd frontend
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```
