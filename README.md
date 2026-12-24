# Margin — Voice-First Reading Companion & Book Review App

Built from the **Margin AI Book Companion** design system ([DESIGN.md](DESIGN.md), synced from Stitch) and [.agents/agents.md](.agents/agents.md).

## Current Status: M1 — Design & Skeleton
- `DESIGN.md` synced from Stitch MCP (*Hearth — Margin Editorial* light mode).
- `/mobile`: Expo Router + NativeWind v4 + `react-native-reanimated` scaffold with all **7 screens** running interactive mock state (zero backend required yet).
- `/backend`: FastAPI + SQLAlchemy (`asyncpg`) + `pgvector` schema + Arize Phoenix OpenTelemetry setup + stubbed `/v1/*` API surface and agent/service modules.

## Run Mobile (Expo Go)
```powershell
cd mobile
npm.cmd install
npm.cmd run typecheck
npm.cmd start
```

## Run Backend (Skeleton)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e .
copy .env.example .env
uvicorn app.main:app --reload
```

Initialize PostgreSQL (`pgvector`) with:
```powershell
psql $env:DATABASE_URL -f backend/sql/schema.sql
```
