from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import time
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from server.pipeline_runner import run_generation_job
from server.storage import default_paths, get_store, iso_utc_now


def _env_int(name: str, default: int, *, min_value: int = 1, max_value: int = 300) -> int:
    raw = str(os.environ.get(name) or "").strip()
    if not raw:
        return default
    try:
        value = int(float(raw))
    except (TypeError, ValueError):
        return default
    return max(min_value, min(max_value, value))


def _default_raw_bank_questions(*, question_limit: int, kind: str) -> int:
    q = max(1, int(question_limit or 1))
    k = str(kind or "practice").strip().lower()
    if k == "practice":
        return min(120, max(20, q * 3))
    return min(200, max(60, q * 3))


def _should_retry(error: str) -> bool:
    msg = str(error or "").lower()
    return any(token in msg for token in ["429", "too_many_requests", "queue_exceeded", "rate limit", "rate_limit"])


def _worker_id() -> str:
    wid = str(os.environ.get("EFAIX_WORKER_ID") or "").strip()
    if wid:
        return wid
    host = socket.gethostname()
    return host or "worker"


def _env_bool(name: str, default: bool = False) -> bool:
    raw = str(os.environ.get(name) or "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "y", "on"}


def _run_generation_job_in_subprocess(
    *,
    job_id: str,
    job_dir: Any,
    payload: Dict[str, Any],
    test_id: str,
    timeout_seconds: int,
) -> Dict[str, Any]:
    """
    Run the (potentially heavy) generation job in a fresh Python process to avoid:
    - starving the web server (GIL / CPU-heavy steps)
    - crashing the web server on native crashes/OOM in pipeline dependencies
    """
    resolved_dir = Path(str(job_dir))
    resolved_dir.mkdir(parents=True, exist_ok=True)
    payload_path = resolved_dir / "payload.json"
    payload_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    cmd = [
        sys.executable,
        "-m",
        "server.worker_job",
        "--job-id",
        str(job_id),
        "--job-dir",
        str(resolved_dir),
        "--test-id",
        str(test_id),
        "--payload",
        str(payload_path),
    ]

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=max(1, int(timeout_seconds)),
            env=os.environ.copy(),
        )
    except subprocess.TimeoutExpired:
        return {"status": "failed", "error": f"Generation timed out after {timeout_seconds}s"}
    except Exception as exc:  # noqa: BLE001
        return {"status": "failed", "error": str(exc) or "Failed to launch generation subprocess"}

    stdout = (proc.stdout or "").strip()
    if proc.returncode != 0:
        stderr = (proc.stderr or "").strip()
        msg = stderr or stdout or f"Generation subprocess failed (code={proc.returncode})"
        return {"status": "failed", "error": msg[:2000]}

    try:
        parsed = json.loads(stdout) if stdout else {}
        if isinstance(parsed, dict) and parsed.get("status"):
            return parsed
    except Exception:
        pass
    return {"status": "failed", "error": "Generation subprocess returned invalid output"}


def _work_loop(*, store: Any, worker_id: str, poll_seconds: int, backoff_base: int, max_retries: int) -> None:
    while True:
        job = store.claim_generation_job(worker_id=worker_id)
        if not job:
            time.sleep(poll_seconds)
            continue

        queue_id = str(job.get("id") or "")
        test_id = str(job.get("test_id") or "")
        job_id = str(job.get("job_id") or "")

        files = store.list_generation_job_files(queue_id)
        payload_files: List[Dict[str, Any]] = [
            {"name": f.get("filename") or "upload.bin", "bucket": f.get("bucket"), "key": f.get("object_key")}
            for f in (files or [])
            if f.get("bucket") and f.get("object_key")
        ]

        payload: Dict[str, Any] = {
            "kind": job.get("kind") or "practice",
            "model": job.get("model") or "qwen-3-32b",
            "includeDifficulty": bool(job.get("include_difficulty", True)),
            "quizLanguage": job.get("quiz_language") or None,
            "questionLimit": int(job.get("question_limit") or 10),
            "rawBankQuestions": int(
                job.get("raw_bank_questions")
                or _default_raw_bank_questions(
                    question_limit=int(job.get("question_limit") or 10),
                    kind=str(job.get("kind") or "practice"),
                )
            ),
            "questionReviewMax": job.get("question_review_max"),
            "duration_minutes": job.get("duration_minutes"),
            "questionType": job.get("question_type") or "mcq",
            "mcqRatio": job.get("mcq_ratio"),
            "files": payload_files,
        }
        try:
            # Guardrails: never allow an undersized bank that could cause thin/partial quizzes.
            ql = int(payload.get("questionLimit") or 10)
            kind = str(payload.get("kind") or "practice").strip().lower()
            payload["rawBankQuestions"] = max(int(payload.get("rawBankQuestions") or 0), ql, 20 if kind == "practice" else 60)
        except Exception:
            pass

        attempt = 0
        final_error: Optional[str] = None
        final_status: str = "failed"
        while True:
            attempt += 1
            store.update_generation_job(queue_id, {"status": "running", "error": None, "worker_id": worker_id})
            isolate = _env_bool("EFAIX_WORKER_ISOLATE_JOBS", default=_env_bool("EFAIX_EMBED_WORKER", default=False))
            if isolate:
                timeout_seconds = _env_int("EFAIX_WORKER_JOB_TIMEOUT_SECONDS", 60 * 60, min_value=30, max_value=12 * 60 * 60)
                result = _run_generation_job_in_subprocess(
                    job_id=job_id,
                    job_dir=store.jobs_dir / job_id,
                    payload=payload,
                    test_id=test_id,
                    timeout_seconds=timeout_seconds,
                )
            else:
                result = run_generation_job(
                    job_id=job_id,
                    job_dir=store.jobs_dir / job_id,
                    payload=payload,
                    test_id=test_id,
                    on_update=getattr(store, "patch_test", lambda tid, patch: None),
                )
            final_status = str((result or {}).get("status") or "failed")
            final_error = (result or {}).get("error")

            if final_status != "failed":
                break
            if attempt > max_retries or not _should_retry(str(final_error or "")):
                break

            sleep_for = backoff_base * (2 ** (attempt - 1))
            store.update_generation_job(
                queue_id,
                {
                    "status": "queued",
                    "error": f"Rate limited; retrying in {sleep_for}s (attempt {attempt}/{max_retries + 1}).",
                    "worker_id": worker_id,
                },
            )
            if hasattr(store, "patch_test"):
                try:
                    store.patch_test(test_id, {"status": "processing", "error": None, "last_log": f"Retry scheduled at {iso_utc_now()}"})
                except Exception:
                    pass
            time.sleep(min(300, sleep_for))

        store.update_generation_job(
            queue_id,
            {"status": "done" if final_status != "failed" else "failed", "error": final_error, "worker_id": worker_id},
        )


_EMBEDDED_STARTED = False


def start_embedded_worker(store: Any, *, worker_id_prefix: Optional[str] = None) -> None:
    """
    Start the generation worker loops as background daemon threads (for Render free plan).
    This allows the backend web service to both enqueue and consume jobs without a separate worker service.
    """
    global _EMBEDDED_STARTED
    if _EMBEDDED_STARTED:
        return
    _EMBEDDED_STARTED = True

    poll_seconds = _env_int("EFAIX_WORKER_POLL_SECONDS", 2, min_value=1, max_value=30)
    backoff_base = _env_int("EFAIX_PROVIDER_BACKOFF_SECONDS", 8, min_value=1, max_value=300)
    max_retries = _env_int("EFAIX_PROVIDER_MAX_RETRIES", 2, min_value=0, max_value=10)
    concurrency = _env_int("EFAIX_GENERATION_MAX_WORKERS", 1, min_value=1, max_value=8)

    base = str(worker_id_prefix or _worker_id()).strip() or "worker"
    for i in range(concurrency):
        t = threading.Thread(
            target=_work_loop,
            kwargs={
                "store": store,
                "worker_id": f"{base}-{i + 1}",
                "poll_seconds": poll_seconds,
                "backoff_base": backoff_base,
                "max_retries": max_retries,
            },
            daemon=True,
            name=f"EFAIX-worker-{i + 1}",
        )
        t.start()


def main() -> None:
    store = get_store(default_paths())
    if not hasattr(store, "claim_generation_job"):
        raise SystemExit("Generation worker requires SupabaseStore (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).")

    start_embedded_worker(store)
    while True:
        time.sleep(3600)


if __name__ == "__main__":
    main()

