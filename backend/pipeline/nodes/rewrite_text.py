from __future__ import annotations

from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.nodes.runner import run_subprocess_step
from pipeline.nodes.runner import record_step
from pipeline.state import PipelineState, model_dump_safe


def _env_int(env: dict, name: str, default: int, *, min_value: int = 0, max_value: int = 10_000_000) -> int:
    raw = str((env or {}).get(name) or "").strip()
    if not raw:
        return default
    try:
        value = int(float(raw))
    except Exception:
        return default
    return max(min_value, min(max_value, value))


def rewrite_text(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    raw_path = Path(state.paths["raw_text"])
    cleaned_path = Path(state.paths["cleaned_text"])

    mode = str((state.env or {}).get("EFAIX_REWRITE_MODE") or "auto").strip().lower()
    auto_max_chars = _env_int(state.env, "EFAIX_REWRITE_AUTO_MAX_CHARS", 120_000, min_value=10_000, max_value=5_000_000)
    fast_copy = mode in {"copy", "skip", "0", "false", "no", "off"}
    if mode == "auto":
        try:
            fast_copy = raw_path.exists() and raw_path.stat().st_size >= auto_max_chars
        except Exception:
            fast_copy = False

    if fast_copy:
        if raw_path.exists():
            cleaned_path.write_bytes(raw_path.read_bytes())
        record_step(state, step_name="Rewrite merged text", duration_seconds=0.0, status="success")
        if log_fn:
            log_fn("Rewrite merged text: skipped (deterministic copy)")
        return model_dump_safe(state)

    if cache_enabled(state.env):
        if raw_path.exists():
            raw_bytes = raw_path.read_bytes()
            key = hash_bytes(state.model.encode(), PROMPT_VERSIONS["rewrite_text"].encode(), raw_bytes)
            cached_path = cache_path(state.job_dir, "rewrite_text", key, ".txt", env=state.env)
            cached = read_cached(cached_path, env=state.env)
            if cached is not None:
                cleaned_path.write_bytes(cached)
                record_step(state, step_name="Rewrite merged text", duration_seconds=0.0, status="success")
                if log_fn:
                    log_fn("Rewrite merged text: cache hit")
                return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["text_rewriter"]),
        "--input",
        state.paths["raw_text"],
        "--output",
        state.paths["cleaned_text"],
        "--model",
        state.model,
        "--api-key",
        state.api_key,
    ]
    run_subprocess_step(state, step_name="Rewrite merged text", cmd=cmd, log_fn=log_fn)
    if cache_enabled(state.env):
        if cleaned_path.exists():
            raw_bytes = Path(state.paths["raw_text"]).read_bytes()
            key = hash_bytes(state.model.encode(), PROMPT_VERSIONS["rewrite_text"].encode(), raw_bytes)
            cached_path = cache_path(state.job_dir, "rewrite_text", key, ".txt", env=state.env)
            write_cached(cached_path, cleaned_path.read_bytes(), env=state.env)
    return model_dump_safe(state)
