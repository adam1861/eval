from __future__ import annotations

from typing import Callable, Optional

from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.nodes.runner import record_step, run_subprocess_step
from pipeline.state import PipelineState, model_dump_safe


def render_pdf(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    raw_flag = str((state.env or {}).get("EFAIX_RENDER_PDF") or "").strip().lower()
    if raw_flag in {"0", "false", "no", "off"}:
        record_step(state, step_name="Render PDF", duration_seconds=0.0, status="success")
        if log_fn:
            log_fn("Render PDF: skipped (lazy)")
        return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["quiz_to_pdf"]),
        "-i",
        state.paths["quiz_json"],
        "-o",
        state.paths["quiz_pdf"],
        "--limit",
        str(state.display_limit),
    ]
    run_subprocess_step(state, step_name="Render PDF", cmd=cmd, log_fn=log_fn)
    return model_dump_safe(state)
