
## Running the code (Windows CMD)

This frontend expects the Python backend in `../backend` to be running and proxies all `/api/*` calls to it.

### 1) Start backend (from repo root)
1) Create `.env` in repo root (do not commit it). Use `.env.example` as a template.
   - If you want Supabase persistence: apply `backend/supabase/schema.sql` in Supabase SQL editor and set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
   - If you want Supabase Auth (email + Google): in Supabase Dashboard enable Email + Google providers and add `http://localhost:3000` to the allowed Redirect URLs / Site URL.
     - Also set `SUPABASE_PUBLISHABLE_KEY` in `.env` (publishable/anon key used by Supabase Auth).
   - Optional: set `CEREBRAS_API_KEY` in `.env` (or enter it in the UI per quiz).

2) Create/activate venv:
- `python -m venv .venv`
- `.venv\\Scripts\\activate.bat`

3) Install deps:
- `python -m pip install --upgrade pip`
- `pip install -r backend\\requirements.txt`

4) Run backend (loads `.env`):
- `set PYTHONPATH=backend`
- `python -m uvicorn server.main:APP --host 0.0.0.0 --port 8001 --reload --env-file .env`

### 2) Start frontend
From `Eval_interface`:
- `npm install`
- `npm run dev -- --host 0.0.0.0 --port 3000`

Vite runs on `http://localhost:3000` and proxies `/api` to `http://localhost:8001`.

## Production / Static hosting (Vercel)
When deploying the frontend as a static site (no Vite dev proxy), set:
- `VITE_API_BASE_URL=https://api.eval.efaix.com`
- `VITE_SUPABASE_URL=...`
- `VITE_SUPABASE_PUBLISHABLE_KEY=...`
- `VITE_STORAGE_BUCKET=Eval-artifacts`

If using a custom domain like `https://eval.efaix.com`, ensure the backend
`EVAL_CORS_ORIGINS` includes it.
  
