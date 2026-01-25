# Eval — Start Here

A short checklist to get Eval running locally or in Supabase.

## 1) Supabase (one‑time)
1. Open Supabase SQL editor and run:
   - `backend/supabase/schema.sql`
   - `backend/supabase/RLS.sql`
2. Create a storage bucket: **Eval-artifacts**
   - See `docs/SUPABASE_STORAGE_SETUP.md`

## 2) Environment
Create `.env` in the repo root:
```
SUPABASE_URL=...
SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
CEREBRAS_API_KEY=...   # optional
Eval_STORAGE_BUCKET=Eval-artifacts
Eval_CORS_ORIGINS=http://localhost:3001,http://127.0.0.1:3001
Eval_COOKIE_SECURE=false
Eval_COOKIE_SAMESITE=lax
```

## 3) Backend (FastAPI)
```
python -m venv .venv
.venv\Scripts\activate.bat
pip install -r backend\requirements.txt
set PYTHONPATH=backend
python -m uvicorn server.main:APP --host 0.0.0.0 --port 8000 --reload --env-file .env
```
API: `http://localhost:8000`

## 4) Frontend (Vite)
```
cd Eval_interface
npm install
npm run dev -- --host 0.0.0.0 --port 3001
```
App: `http://localhost:3001`

## 5) Quick check
- Visit `/login`, sign in, and generate a quiz.
- If using Supabase, confirm tables are populating.
