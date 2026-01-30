from __future__ import annotations

from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.nodes.runner import record_step, run_subprocess_step
from pipeline.state import PipelineState, model_dump_safe


def _normalize_lang(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    lang = str(value).strip().lower()
    if lang in {"en", "fr"}:
        return lang
    return None


def translate_quiz(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    source = _normalize_lang(state.language)
    target = _normalize_lang(state.quiz_language)

    if not source or not target or source == target:
        record_step(state, step_name="Translate quiz", duration_seconds=0.0, status="success")
        if log_fn:
            log_fn("Translate quiz: skipped")
        return model_dump_safe(state)

    quiz_path = Path(state.paths.get("quiz_json", ""))
    if not quiz_path.exists():
        record_step(
            state,
            step_name="Translate quiz",
            duration_seconds=0.0,
            status="warning",
            error="Quiz JSON not found for translation",
        )
        if log_fn:
            log_fn("Translate quiz: missing quiz JSON (skipped)")
        return model_dump_safe(state)

    cached_path = None
    if cache_enabled(state.env):
        try:
            input_bytes = quiz_path.read_bytes()
        except Exception:
            input_bytes = b""
        key = hash_bytes(
            state.model.encode(),
            PROMPT_VERSIONS["translate_quiz"].encode(),
            str(target).encode(),
            input_bytes,
        )
        cached_path = cache_path(state.job_dir, "translate_quiz", key, ".json", env=state.env)
        cached = read_cached(cached_path, env=state.env)
        if cached is not None:
            quiz_path.write_bytes(cached)
            record_step(state, step_name="Translate quiz", duration_seconds=0.0, status="success")
            if log_fn:
                log_fn("Translate quiz: cache hit")
            return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["translator"]),
        "--input",
        state.paths["quiz_json"],
        "--output",
        state.paths["quiz_json"],
        "--to",
        target,
        "--model",
        state.model,
        "--batch-size",
        str(max(1, min(60, int(float(str(state.env.get("EFAIX_TRANSLATE_BATCH_SIZE") or 30)))))),
        "--api-key",
        state.api_key,
    ]
    run_subprocess_step(state, step_name="Translate quiz", cmd=cmd, log_fn=log_fn)
    if cached_path is not None and quiz_path.exists():
        write_cached(cached_path, quiz_path.read_bytes(), env=state.env)
    return model_dump_safe(state)

