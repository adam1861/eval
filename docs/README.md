# Eval Docs

Short, up‑to‑date setup and operations docs for Eval.

## Quick start
- Start here: `docs/START_HERE.md`

## Local dev (current repo structure)
- Frontend: `Eval_interface/` (Vite)
- Backend: `backend/` (FastAPI)
- Default ports:
  - Backend: `http://localhost:8000`
  - Frontend: `http://localhost:3001`

## Supabase setup
- Apply schema: `backend/supabase/schema.sql`
- Apply RLS: `backend/supabase/RLS.sql`
- Create storage bucket: `Eval-artifacts`
- Key docs: `docs/SUPABASE_STORAGE_SETUP.md`

## Deploy (summary)
- Backend (Render): uses `render.yaml` in repo root
- Frontend (Vercel): deploy `Eval_interface/` as a static Vite app
  - Uses `Eval_interface/vercel.json` for SPA rewrites + output dir

## Reference
- `docs/START_HERE.md` — first‑time setup checklist
- `docs/VERCEL.md` — Vercel frontend deploy checklist
- `docs/SUPABASE_STORAGE_SETUP.md` — bucket + storage policies
- `docs/EVALUATION_METRICS.md` — answer evaluation details
- `docs/SUPPORT_SERVICE.md` — support ticket flows
- `docs/TESTING_CHECKLIST.md` — regression checklist
