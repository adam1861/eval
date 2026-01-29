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
EVAL_STORAGE_BUCKET=Eval-artifacts
EVAL_CORS_ORIGINS=https://eval.efaix.com,https://www.eval.efaix.com
EVAL_COOKIE_SECURE=false
EVAL_COOKIE_SAMESITE=lax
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

## 6) Production deploy (Render backend + Vercel frontend)
Backend (Render):
- Deploy `backend/` using `render.yaml`
- Set env:
  - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - `EVAL_STORAGE_BUCKET=Eval-artifacts`
  - `EVAL_CORS_ORIGINS=https://eval.efaix.com,https://www.eval.efaix.com`
  - `EVAL_COOKIE_SECURE=true`
  - `EVAL_COOKIE_SAMESITE=lax`

Frontend (Vercel):
- Deploy `Eval_interface/` with output dir `build`
- Set env:
  - `VITE_API_BASE_URL=https://eval-backend-ei9a.onrender.com`
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
  - `VITE_STORAGE_BUCKET=Eval-artifacts`
