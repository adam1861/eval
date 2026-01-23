# Generation Time Optimizations (Quality-Preserving)

This document explains the optimizations applied to quiz generation to reduce end‑to‑end latency **without reducing question quality**, and without producing **partial quizzes**.

It focuses on what was changed, what it replaced, and why each change improves time while preserving quality.

## 1) Core Pipeline Overview (Before vs After)

### Pipeline (conceptually)
The backend generation pipeline runs these major stages:

1. **Extract text** from uploaded files (`pdf/docx/pptx`) into `merged_raw.txt`
2. **Rewrite/clean** extracted text into `cleaned_text.txt`
3. **Chunk** text into `chunks.json`
4. **Build structure** (`structure.json`) with mini‑concepts + evidence
5. **Generate questions** (`quiz.json`)
6. **Review/repair/regenerate** if needed (to avoid invalid or missing questions)
7. **Annotate difficulty** (optional)
8. **Translate** (optional)
9. **Render PDF** (`quiz.pdf`)

### What we optimized
The time bottlenecks were mostly:
- Extra LLM calls that don’t directly create questions (especially chunking)
- Overhead from many LLM round trips (small batches + artificial delays)
- Waiting for PDF generation during the “ready” path
- Reprocessing the same course files repeatedly (retry/re‑generate)
- Sending noisy tokens (page markers, repeated headers/footers) to the model

## 2) Removed LLM Chunking → Replaced with Deterministic Chunking

### What existed before
Chunking was performed by an LLM call:
- Script: `backend/questions generator/text_to_chunks.Py`
- Behavior: send the full text to the model and ask it to insert a delimiter at semantic boundaries.

**Why it was slow**
That’s one extra full “large prompt” LLM request per generation (and per retry), with a lot of tokens.

### What we replaced it with
We replaced the pipeline chunk step with a fast deterministic chunker:
- File: `backend/pipeline/nodes/chunk_text.py`
- Behavior:
  - Splits on paragraph boundaries (`\n\n`)
  - Merges paragraphs until ~2000 characters
  - Hard‑splits very large paragraphs safely (prefers splitting on whitespace)
  - Outputs the same schema as before: `chunks.json` with `total_chunks` and `chunks[]` items.

### Why this preserves quality
Chunking quality matters only insofar as it enables the structure step to see the content in manageable pieces.

The **actual “semantic intelligence”** for course understanding and question creation happens in later stages:
- `chunks_to_structure.py` (LLM builds course hierarchy + mini‑concepts + evidence)
- `structure_to_questions.Py` (LLM generates MCQ bank)
- `review_questions` and regeneration/repair logic prevents partial/invalid quizzes

So deterministic chunking preserves quality because:
- Content order and content text are preserved (no paraphrase/translation)
- The LLM still performs the semantic extraction where it matters (structure/questions)
- Deterministic chunking is stable and avoids LLM “format drift” or inconsistent boundaries

### Why this improves time
It removes one complete LLM request and its latency from every generation.

## 3) Shared Pipeline Cache Across Jobs (Big Win for Retries)

### What existed before
Caching existed but was effectively **per job folder** (e.g., `job_dir/.cache`), so retries and re-generations still recomputed everything.

### What we changed
We enabled a **shared cache directory across jobs** on the same server instance:
- Cache helper extended:
  - `backend/pipeline/cache.py` now supports `EFAIX_PIPELINE_CACHE_DIR`
- Pipeline sets:
  - `backend/server/pipeline_runner.py` sets:
    - `EFAIX_PIPELINE_CACHE=1`
    - `EFAIX_PIPELINE_CACHE_DIR=<jobs_parent>/.pipeline_cache`

### Why this preserves quality
Cache keys are derived from **inputs + prompt versions + model**, so reuse happens only when the same course content and generation settings apply.
This does not change output quality; it only avoids recomputation.

### Why this improves time
When a student/teacher retries generation on the same course:
- Extract/rewrite/structure (and other cached stages) become instant cache hits
- The pipeline spends time only where the request differs (e.g., question limit, language)

## 3b) Persistent Remote Cache in Supabase Storage (Fast Retries Across Deploys)

### Why we added it
The shared local cache helps only while generation happens on the **same server instance**. In production (especially on Render/free plans), instances can restart and local caches can be lost.

### What we changed
We added a **remote cache layer** backed by Supabase Storage:
- File: `backend/pipeline/cache.py`
  - `read_cached(...)` now:
    1) checks the local cache file
    2) if missing, downloads it from Supabase Storage (best‑effort)
  - `write_cached(...)` now:
    1) writes locally
    2) uploads to Supabase Storage (best‑effort, never fails the pipeline)

Remote cache objects are stored under:
- `sb://<bucket>/pipeline_cache/<cache_filename>` (prefix is configurable)

The pipeline enables this by default:
- `backend/server/pipeline_runner.py` sets:
  - `EFAIX_PIPELINE_REMOTE_CACHE=1`
  - `EFAIX_PIPELINE_REMOTE_CACHE_UPLOAD=1`
  - `EFAIX_PIPELINE_REMOTE_CACHE_PREFIX=pipeline_cache`

### Why this preserves quality
This is still the same caching logic—only the storage location changed:
- Cache keys are still based on **inputs + prompt versions + model**
- If the inputs differ, the cache key differs and we recompute
- Cache download/upload is best‑effort and never masks real generation errors

### Why this improves time
It makes retries fast even when:
- the server restarts
- a job is handled by a different worker/instance
- the local filesystem is ephemeral

## 4) Extraction Normalization: Remove Noisy Tokens (Without Removing Meaning)

### What we changed
After extraction we now normalize the raw text to remove:
- Page/slide markers like `--- Page N ---` and `--- Slide N ---`
- File separators like `===== filename =====`
- Repeated headers/footers detected across many pages (common in PDFs)

File:
- `backend/pipeline/nodes/extract_text.py`

### Why this preserves quality
These lines are usually boilerplate (page numbers, titles repeated on every page) and provide **no educational content**.
Removing them:
- Reduces noise (improves signal-to-noise)
- Often **improves** the structure/questions quality because the model is less distracted.

### Why this improves time
Less token volume means:
- Faster model inference
- Lower risk of hitting context limits
- More reliable downstream JSON generation

## 5) Reduce LLM Round Trips (Batching + Lower Delay)

Several legacy scripts include:
- `--batch-size`: how many items per request
- `--delay`: sleep time between requests (historically added to reduce rate limit risk)

### What we changed
We tuned these parameters via pipeline env defaults (can be overridden):
- `backend/pipeline/nodes/generate_questions.py`:
  - passes `--batch-size` and `--delay` to `structure_to_questions.Py`
- `backend/pipeline/nodes/annotate_difficulty.py`:
  - passes `--batch-size` and `--delay` to `difficulty_assessor.py`
- `backend/pipeline/nodes/translate_quiz.py`:
  - increases translator `--batch-size` to reduce round trips

Defaults are set in:
- `backend/server/pipeline_runner.py` via:
  - `EFAIX_QUESTIONS_BATCH_SIZE=30`
  - `EFAIX_QUESTIONS_DELAY=0.05`
  - `EFAIX_DIFFICULTY_BATCH_SIZE=40`
  - `EFAIX_DIFFICULTY_DELAY=0.05`
  - `EFAIX_TRANSLATE_BATCH_SIZE=10`

### Why this preserves quality
Batching/delay affect **transport and scheduling**, not the prompt content or the rules the model follows.
We do **not** change:
- Prompt templates
- Question schema rules (4 options, correct answer validation)
- Review/regeneration/repair logic that prevents partial quizzes

So the same quality constraints remain; we simply do fewer requests and avoid unnecessary sleeps.

### Why this improves time
- Fewer requests = lower total network overhead and latency
- Smaller or near-zero delay reduces artificial waiting

## 6) Lazy PDF Generation (Don’t Block “Quiz Ready”)

### What existed before
`Render PDF` ran inside the pipeline and generation would only finish when the PDF was produced and stored.

### What we changed
We made PDF generation **lazy/on-demand**:
- Pipeline default now skips PDF:
  - `backend/server/pipeline_runner.py` sets `EFAIX_RENDER_PDF=0`
  - `backend/pipeline/nodes/render_pdf.py` skips when disabled

When the UI requests the PDF:
- Endpoint: `GET /api/tests/{test_id}/quiz?format=pdf`
  - If no PDF exists yet, the server generates it **on demand** from the quiz JSON,
    then stores the resulting path for future requests.
- File: `backend/server/main.py`

We also updated UI pages that previously required an existing `quizPdfPath` so they treat a test as downloadable/previewable as long as quiz JSON exists.

### Why this preserves quality
The PDF is a presentation layer for the same quiz JSON. It does not affect:
- Question content
- Review/regeneration logic
- Correct answers

So quality remains identical; we just avoid blocking the “quiz ready” status on PDF rendering.

### Why this improves time
Users can start the quiz immediately after JSON is ready.
PDF generation happens only when someone actually downloads it.

## 7) Safeguards Against Partial Quizzes

We did not remove the safeguards that prevent partial quizzes.
The pipeline already has:
- quiz validation
- review and regeneration
- repair paths

Additionally:
- deterministic chunker includes a fallback to ensure `chunks.json` is never empty when input text exists.

## 7b) Reviewer Result Caching (Skip Re-Review When Identical)

### What existed before
The reviewer step always called the LLM reviewer, even when the exact same set of questions was being re-reviewed due to a retry or regeneration path.

### What we changed
We cache reviewer results keyed by:
- the reviewer payload (`flat_payload`), plus
- model, plus
- prompt version

File:
- `backend/pipeline/nodes/review_questions.py`

### Why this preserves quality
If the questions are identical, the review outcome is identical. We do not change review rules; we only skip repeating the same expensive call.
If the quiz content changes, the payload hash changes and the reviewer runs normally.

### Why this improves time
It can remove a full LLM round trip during retries/regeneration when the quiz content is unchanged.

## 8) How to Control/Override the New Defaults (Optional)

These defaults are set by the server for performance, but can be overridden via environment variables:

- `EFAIX_PIPELINE_CACHE` (`1`/`0`): enable/disable caching
- `EFAIX_PIPELINE_CACHE_DIR`: shared cache folder
- `EFAIX_QUESTIONS_BATCH_SIZE`, `EFAIX_QUESTIONS_DELAY`
- `EFAIX_DIFFICULTY_BATCH_SIZE`, `EFAIX_DIFFICULTY_DELAY`
- `EFAIX_TRANSLATE_BATCH_SIZE`
- `EFAIX_RENDER_PDF` (`0` skips PDF in pipeline; PDF generated on download)
- `EFAIX_PIPELINE_REMOTE_CACHE` (`1` enables remote cache in Supabase Storage)
- `EFAIX_PIPELINE_REMOTE_CACHE_UPLOAD` (`1` uploads to remote cache; best-effort)
- `EFAIX_PIPELINE_REMOTE_CACHE_PREFIX` (storage prefix, default `pipeline_cache`)

## 9) Summary: Why This Is Better

**Time wins**
- Removes a full LLM chunking call
- Reduces LLM request count and artificial sleeps
- Stops blocking on PDF
- Reuses work across retries via shared caching
- Reuses work across retries via persistent remote caching (even after redeploys)
- Skips redundant reviewer LLM calls when reviewing identical payloads
- Sends fewer noisy tokens to the LLM

**Quality preserved**
- Semantic extraction and question generation still happen in the same LLM stages
- Review/repair/regeneration still enforces question validity and completeness
- Noise removal targets boilerplate, improving signal-to-noise
- PDF is generated from the same validated quiz JSON
