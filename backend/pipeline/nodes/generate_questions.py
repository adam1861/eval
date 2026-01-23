from __future__ import annotations

from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.errors import PipelineStepError
from pipeline.nodes.runner import run_subprocess_step
from pipeline.nodes.runner import record_step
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


def generate_questions(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    target = state.question_target or 0
    if target <= 0:
        raise PipelineStepError("No mini-concepts available for question generation.", state)
    if cache_enabled(state.env) and state.question_review_attempts == 0:
        input_path = Path(state.paths["structure"])
        if input_path.exists():
            input_bytes = input_path.read_bytes()
            key = hash_bytes(
                state.model.encode(),
                PROMPT_VERSIONS["generate_questions"].encode(),
                input_bytes,
                str(target).encode(),
                str(state.question_type or "mcq").encode(),
                str(state.mcq_ratio or "").encode(),
            )
            cached_path = cache_path(state.job_dir, "generate_questions", key, ".json")
            cached = read_cached(cached_path, env=state.env)
            if cached is not None:
                Path(state.paths["quiz_json"]).write_bytes(cached)
                record_step(state, step_name="Generate questions", duration_seconds=0.0, status="success")
                if log_fn:
                    log_fn("Generate questions: cache hit")
                return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["structure_to_questions"]),
        "-i",
        state.paths["structure"],
        "-o",
        state.paths["quiz_json"],
        "--max-questions",
        str(target),
        "--skip-review",
        "-m",
        state.model,
        "--api-key",
        state.api_key,
        "--batch-size",
        str(_env_int(state.env, "EFAIX_QUESTIONS_BATCH_SIZE", 70, min_value=1, max_value=100)),
        "--delay",
        str(_env_float(state.env, "EFAIX_QUESTIONS_DELAY", 0.01, min_value=0.0, max_value=2.0)),
    ]
    question_type = str(state.question_type or "mcq").strip().lower() or "mcq"
    cmd.extend(["--question-type", question_type])
    if state.mcq_ratio is not None:
        cmd.extend(["--mcq-ratio", str(state.mcq_ratio)])
    run_subprocess_step(state, step_name="Generate questions", cmd=cmd, log_fn=log_fn)
    if cache_enabled(state.env):
        quiz_path = Path(state.paths["quiz_json"])
        input_path = Path(state.paths["structure"])
        if quiz_path.exists() and input_path.exists():
            input_bytes = input_path.read_bytes()
            key = hash_bytes(
                state.model.encode(),
                PROMPT_VERSIONS["generate_questions"].encode(),
                input_bytes,
                str(target).encode(),
                str(state.question_type or "mcq").encode(),
                str(state.mcq_ratio or "").encode(),
            )
            cached_path = cache_path(state.job_dir, "generate_questions", key, ".json")
            write_cached(cached_path, quiz_path.read_bytes(), env=state.env)
    return model_dump_safe(state)
