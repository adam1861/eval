# EFAIX

This repo contains:
- `backend/`: Python backend (EFAIX model pipeline + API server)
- `EFAIX_interface/`: React/Vite frontend

## Run locally (Windows CMD)

### 0) Prerequisites
- Install Python 3.11+ and ensure `python` is on PATH.
- Install Node.js 20+ and ensure `node`/`npm` are on PATH.
- Optional (recommended): Git.

### 1) Configure environment (.env)
Create `.env` in the repo root (do not commit it). Example keys are in `.env.example`.

If you want Supabase persistence:
1) Apply `backend/supabase/schema.sql` in the Supabase SQL editor.
2) Create the `EFAIX-artifacts` storage bucket in Supabase Dashboard → Storage (see `docs/SUPABASE_STORAGE_SETUP.md`).
3) Put `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
4) Optional (recommended): apply `backend/supabase/RLS.sql` to enable RLS and remove “UNRESTRICTED” warnings in the Supabase UI.

If you want Supabase Auth (email + Google):
1) In Supabase Dashboard → Authentication → Providers: enable Email and Google.
2) Set Redirect URLs / Site URL to include `http://localhost:3000`.
3) Put `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env` (publishable key is the public/anon key).
4) Run the app and use “Continue with Google” on the login/signup screen.

Optional:
- Put `CEREBRAS_API_KEY` in `.env` to avoid typing it in the UI each time.

### 2) Backend (FastAPI)
From repo root in **CMD**:
1) Create venv:
- `python -m venv .venv`

2) Activate venv:
- `.venv\\Scripts\\activate.bat`

3) Install deps:
- `python -m pip install --upgrade pip`
- `pip install -r backend\\requirements.txt`

4) Run backend (loads `.env`):
- `set PYTHONPATH=backend`
- `python -m uvicorn server.main:APP --host 0.0.0.0 --port 8001 --reload --env-file .env`

Open:
- API root: `http://localhost:8001/`
- Swagger docs: `http://localhost:8001/docs`

### 3) Frontend (Vite)
Open a second **CMD** window, from repo root:
1) `cd EFAIX_interface`
2) `npm install`
3) `npm run dev -- --host 0.0.0.0 --port 3000`

Open:
- App: `http://localhost:3000`

In local dev, Vite proxies `/api/*` to the backend (`http://localhost:8001`).
In production (static hosting), set `VITE_API_BASE_URL` so the frontend calls the backend by absolute URL.

### 4) Stop servers (CMD)
- Backend: press `CTRL+C` in the backend window.
- Frontend: press `CTRL+C` in the frontend window.

## Troubleshooting

### `git add .` fails on `.venv/bin/python` (Windows)
If you created the venv from WSL, it may contain symlinks that Windows Git can’t index.
- Delete `.venv` and recreate it from **Windows CMD/PowerShell** using `python -m venv .venv`.
- `.venv/` is already ignored by `.gitignore`.

## Deploy on Render (Split: Static Frontend + Web Service Backend)

Target URLs:
- Frontend: `https://EFAIX-frontend.onrender.com`
- Backend: `https://EFAIX-backend.onrender.com`

This repo includes `render.yaml` to create both services.

### 1) Create the Backend (Render Web Service)
In Render:
1) New → **Web Service** → connect your GitHub repo.
2) Set **Root Directory** to `backend`.
3) Build Command: `pip install -r requirements.txt`
4) Start Command: `python -m uvicorn server.main:APP --host 0.0.0.0 --port $PORT`

Set Environment Variables (Render dashboard → Environment):
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY` (publishable/anon key)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never put this in the frontend)
- `EFAIX_STORAGE_BUCKET=EFAIX-artifacts` (must create this bucket in Supabase → Storage → Create bucket with "Public bucket" enabled; see `docs/SUPABASE_STORAGE_SETUP.md` for details)
- Optional: `CEREBRAS_API_KEY`
- `EFAIX_CORS_ORIGINS=https://EFAIX-frontend.onrender.com,http://localhost:3000`
- `EFAIX_COOKIE_SECURE=true`
- `EFAIX_COOKIE_SAMESITE=none`

After deploy, verify backend is up:
- `https://EFAIX-backend.onrender.com/` should return JSON with `"ok": true`
- `https://EFAIX-backend.onrender.com/api/system/meta` should show `"auth_backend": "supabase"` and `supabase_*_configured: true`

### 2) Create the Frontend (Render Static Site)
In Render:
1) New → **Static Site** → connect the same GitHub repo.
2) Set **Root Directory** to `EFAIX_interface`.
3) Build Command: `npm ci && npm run build`
4) Publish Directory: `build`

Set Environment Variables (Render dashboard → Environment):
- `VITE_API_BASE_URL=https://EFAIX-backend.onrender.com`

After deploy, open:
- `https://EFAIX-frontend.onrender.com`

### 3) Supabase Auth settings (Google + Email)
In Supabase Dashboard:
1) Authentication → Providers: enable **Email** and **Google**.
2) Authentication → URL Configuration:
   - Site URL: `https://EFAIX-frontend.onrender.com`
   - Redirect URLs: add:
     - `https://EFAIX-frontend.onrender.com/`
     - `http://localhost:3000/` (for local dev)

### 4) Quick end-to-end check
1) Open the frontend and sign in (email or Google).
2) In browser DevTools → Network:
   - Requests should go to `https://EFAIX-backend.onrender.com/api/...`
   - Requests should include `Authorization: Bearer ...`
3) Generate a quiz and confirm records are being written in Supabase tables.

Note: On Render free plan, the backend web service can sleep. The first request after inactivity may take a bit longer while it wakes up.
