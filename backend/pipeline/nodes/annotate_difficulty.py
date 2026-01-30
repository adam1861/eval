from __future__ import annotations

from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.nodes.runner import record_step, run_subprocess_step
from pipeline.state import PipelineState, model_dump_safe


def _env_int(env: dict, name: str, default: int, *, min_value: int = 1, max_value: int = 200) -> int:
    raw = str((env or {}).get(name) or "").strip()
    if not raw:
        return default
    try:
        value = int(float(raw))
    except (TypeError, ValueError):
        return default
    return max(min_value, min(max_value, value))


def _env_float(env: dict, name: str, default: float, *, min_value: float = 0.0, max_value: float = 5.0) -> float:
    raw = str((env or {}).get(name) or "").strip()
    if not raw:
        return default
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return default
    return max(min_value, min(max_value, value))


def annotate_difficulty(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    quiz_path = Path(state.paths["quiz_json"])
    cached_path = None
    if cache_enabled(state.env) and quiz_path.exists():
        input_bytes = quiz_path.read_bytes()
        key = hash_bytes(
            state.model.encode(),
            PROMPT_VERSIONS["annotate_difficulty"].encode(),
            input_bytes,
        )
        cached_path = cache_path(state.job_dir, "annotate_difficulty", key, ".json", env=state.env)
        cached = read_cached(cached_path, env=state.env)
        if cached is not None:
            quiz_path.write_bytes(cached)
            record_step(state, step_name="Annotate difficulty", duration_seconds=0.0, status="success")
            if log_fn:
                log_fn("Annotate difficulty: cache hit")
            return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["difficulty_assessor"]),
        "-i",
        state.paths["quiz_json"],
        "--in-place",
        "-m",
        state.model,
        "--api-key",
        state.api_key,
        "--batch-size",
        str(_env_int(state.env, "EFAIX_DIFFICULTY_BATCH_SIZE", 80, min_value=1, max_value=120)),
        "--delay",
        str(_env_float(state.env, "EFAIX_DIFFICULTY_DELAY", 0.01, min_value=0.0, max_value=2.0)),
    ]
    run_subprocess_step(state, step_name="Annotate difficulty", cmd=cmd, log_fn=log_fn)
    if cached_path is not None and quiz_path.exists():
        write_cached(cached_path, quiz_path.read_bytes(), env=state.env)
    return model_dump_safe(state)
