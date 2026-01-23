# Queue + Worker + Supabase Storage (What Changed)

This document explains the changes introduced by the commit:

> `feat(queue): enqueue generation jobs, run async worker, and upload course files to Supabase Storage`

## Why this change was needed

Before, quiz generation ran **inside the API process** (FastAPI). Generation is CPU/network heavy (LLM calls + file parsing + pipeline steps), so:

- While a quiz was generating, the API couldn’t reliably serve other requests (login, auth checks, listing tests, etc.).
- Under traffic, requests timed out and the frontend showed **“Failed to fetch”**.
- Large course uploads were being sent as **base64 JSON**, causing large request bodies, slow parsing, and memory pressure.

The goal is to make the system:

- **Non-blocking** for normal API requests.
- Able to handle **multiple users concurrently**.
- More stable under traffic spikes.

## High-level architecture (after)

### Paid-plan architecture (ideal)

Two backend processes:

1. **API service** (`EFAIX-backend`): validates requests, writes minimal rows, and **enqueues** a generation job.
2. **Worker service** (`EFAIX-worker`): continuously **claims** queued jobs from Supabase and runs the generation pipeline.

### Render Free plan architecture (what we run)

Render Free Blueprints do **not** allow `type: worker`, so we run an **embedded worker**:

- The **API web service** starts background worker threads at startup when `EFAIX_EMBED_WORKER=1`.
- The API still enqueues into Supabase, and the embedded worker consumes from the same queue.

Important consequence on Free:

- When the web service sleeps, **jobs stop processing** (they stay queued in Supabase until the backend wakes up again).

**Supabase** is used for:

- **Job queue tables** (so API and worker can communicate via the DB).
- **Storage bucket** (`EFAIX-artifacts`) for course uploads + generated outputs (PDF/JSON), so worker/API don’t rely on local disk.

## Backend changes

### 1) Supabase job queue schema

File: `backend/supabase/schema.sql`

Added:

- `public.EFAIX_generation_jobs`
  - One row per generation request.
  - Stores parameters as **real columns** (no JSON payload required): `kind`, `model`, `question_limit`, `raw_bank_questions`, `quiz_language`, etc.
  - Tracks status: `queued` → `running` → `done` / `failed`.
  - Tracks retries: `attempts`, `max_attempts`, `error`, `worker_id`.

- `public.EFAIX_generation_job_files`
  - Normalized list of course files to use for a job.
  - Each file row stores `{bucket, object_key, filename, content_type, size_bytes}`.

Added an atomic “claim the next job” RPC:

- `public.EFAIX_claim_generation_job(p_worker_id text)`
  - Uses `FOR UPDATE SKIP LOCKED` so multiple worker instances can claim jobs safely.

Added Supabase Storage policies to allow users (authenticated) to upload/select/delete objects under:

- `bucket_id = 'EFAIX-artifacts'`
- `name LIKE 'courses/<auth.uid()>/...'`

This enables direct browser uploads while keeping the bucket private.

### 2) SupabaseStore queue helpers

File: `backend/server/supabase_store.py`

Added methods to interact with the new queue tables via PostgREST:

- `enqueue_generation_job(...)`
- `claim_generation_job(worker_id=...)` (uses the RPC first)
- `list_generation_job_files(queue_id)`
- `update_generation_job(queue_id, patch)`
- `count_active_generation_jobs(owner_id)` for API-side backpressure
- `list_generation_job_files_for_job(job_id)` used by rerun logic

Also added REST helpers:

- `SupabaseRest.select_where(...)`
- `SupabaseRest.rpc(...)`
- plus lightweight test writes: `insert_test(...)` and high-frequency `patch_test(...)`

Why `patch_test` matters: pipeline updates happen frequently; rewriting full store data would stall the API.

### 3) Worker process (async generation)

File: `backend/server/worker.py`

Worker loop that:

1. Claims a job from Supabase: `claim_generation_job(...)`
2. Loads job files (`EFAIX_generation_job_files`)
3. Calls the pipeline (`run_generation_job(...)`)
4. Updates job status to `done`/`failed`

Concurrency:

- `EFAIX_GENERATION_MAX_WORKERS` controls how many worker threads run in the worker process.

Retries for upstream 429 rate limits:

- `EFAIX_PROVIDER_MAX_RETRIES` (default 2)
- `EFAIX_PROVIDER_BACKOFF_SECONDS` (default 8)

Embedded worker (Render Free):

- `backend/server/main.py` starts worker threads automatically at server startup when:
  - `EFAIX_USE_WORKER=1` and `EFAIX_EMBED_WORKER=1`

### 4) API endpoint now enqueues (instead of generating inline)

File: `backend/server/main.py`

Endpoint: `POST /api/tests`

In worker mode (`EFAIX_USE_WORKER=1` + Supabase configured):

- Create the test row quickly (`insert_test`)
- Enqueue a job in `EFAIX_generation_jobs`
- Store course file references in `EFAIX_generation_job_files`

Backpressure:

- Limits queued/running jobs per user (currently capped at 3) using `count_active_generation_jobs(...)`.

Important behavior:

- In worker mode, the API **does not accept a per-request Cerebras key** (because the worker is separate).
- The server must have `CEREBRAS_API_KEY` set.

### 5) Rerun now works in worker mode too

File: `backend/server/main.py`

Endpoint: `POST /api/tests/{test_id}/rerun`

In worker mode:

- Reuses stored file references (via `list_generation_job_files_for_job(...)`)
- If the only files are local (rare), it uploads them to Supabase Storage
- Enqueues the rerun as a new generation job

### 6) Storage references supported by the pipeline

File: `backend/server/pipeline_runner.py`

`decode_files_payload(...)` supports:

- `sb://bucket/key` URIs
- `{ bucket, key }` references (recommended)
- base64 files (fallback/backward compatibility)

The pipeline also uploads generated outputs (quiz JSON/PDF) to Supabase Storage and stores `sb://...` paths.

## Frontend changes

### 1) Supabase client

File: `EFAIX_interface/src/utils/supabaseClient.ts`

Adds:

- `getSupabase()` using `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`
- `uploadCourseFiles(files, userId)` uploads files to:
  - `courses/<uid>/<uuid>/<filename>`
  - returns `{ bucket, key, name, size_bytes, content_type }`

### 2) Practice + Teacher studio upload via Storage (no base64)

Files:

- `EFAIX_interface/src/components/student/Practice.tsx`
- `EFAIX_interface/src/components/teacher/QuizStudio.tsx`

Now the course upload flow is:

1. Upload course files directly to Supabase Storage.
2. Send `{ bucket, key }` references to the backend in `/api/tests`.

Fallback:

- If Storage isn’t configured, it can still send base64 (for local dev).

### 3) Auth resilient to backend downtime

Files:

- `EFAIX_interface/src/auth/AuthContext.tsx`
- `EFAIX_interface/src/pages/LoginPage.tsx`
- `EFAIX_interface/src/pages/SignupPage.tsx`

Now auth uses **Supabase Auth** directly:

- Email/password login: `supabase.auth.signInWithPassword`
- Signup: `supabase.auth.signUp` + `user_metadata` (`role`, `full_name`, etc.)
- Google login: `supabase.auth.signInWithOAuth({ provider: "google" })`

AuthContext prefers Supabase `getSession()` and keeps `EFAIX.access_token` in sync for backend calls.

### 4) “Failed to fetch” improvements (client-side)

File: `EFAIX_interface/src/utils/api.ts`

Added:

- request timeout (default 30s; configurable via `VITE_API_TIMEOUT_MS`)
- small retries for GET/HEAD on transient errors (502/503/504)

This reduces UI breakage when the backend is cold-starting or briefly overloaded.

## Render deployment changes

File: `render.yaml`

### Render Free (recommended)

Defines 2 services:

- `EFAIX-backend` (Python web)
- `EFAIX-frontend` (static)

Key env vars:

Backend + Worker:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_PUBLISHABLE_KEY` (needed for token validation in backend auth)
- `CEREBRAS_API_KEY` (required for worker mode)
- `EFAIX_USE_WORKER=1`
- `EFAIX_EMBED_WORKER=1` (required on Render Free)
- `EFAIX_STORAGE_BUCKET=EFAIX-artifacts`
- `EFAIX_PIPELINE_STORE_LOGS=0` (reduces write load)

Frontend (build-time):

- `VITE_API_BASE_URL=https://EFAIX-backend.onrender.com`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_STORAGE_BUCKET=EFAIX-artifacts`

### Suggested Free-plan tuning

Render Free has limited CPU/RAM and the instance sleeps when idle. Recommended conservative settings:

- `EFAIX_GENERATION_MAX_WORKERS=1` (don’t overload the single instance)
- `EFAIX_GENERATION_QUEUE_LIMIT=3` (fail fast instead of OOM/timeouts)
- `EFAIX_PIPELINE_STORE_LOGS=0` (avoid frequent DB writes)
- Optional: `EFAIX_MAX_UPLOAD_BYTES=20000000` (20MB) for base64 fallback safety

If you need real parallelism and uninterrupted processing, you’ll need either:

- a paid worker service on Render, or
- a separate worker host elsewhere.

## Operational impact

What should be better now:

- The API stays responsive while generation runs.
- Multiple users can use the platform without “everyone gets logged out” behavior caused by request starvation.
- Uploads are smaller/faster (no base64 JSON).
- Worker can retry on rate limits without taking down the API.

Tradeoffs:

- You must apply `backend/supabase/schema.sql` in Supabase.
- You must configure env vars correctly in Render for all services.
- On Render Free, when the backend sleeps, queued jobs wait until the service wakes up again.

## Quick verification checklist

1. Backend meta endpoint:
   - Open `https://<your-backend>/api/system/meta`
   - Confirm:
     - `"storage_backend": "supabase"`
     - `"worker_mode": true`
     - `"supabase_configured": true`
     - `"supabase_auth_configured": true`

2. Storage uploads:
   - Create a practice quiz and confirm course files appear in Supabase Storage under:
     - `EFAIX-artifacts/courses/<uid>/...`

3. Queue processing:
   - Check `EFAIX_generation_jobs` in Supabase:
     - jobs move `queued` → `running` → `done/failed`
