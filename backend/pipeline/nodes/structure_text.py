from __future__ import annotations

import json
from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import DEFAULT_MAX_MINI_CONCEPTS, PYTHON_EXE, SCRIPT_PATHS
from pipeline.config import PROMPT_VERSIONS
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


def _normalize_topic_terms(value: str) -> list[str]:
    raw = str(value or "").strip()
    if not raw:
        return []
    # Split on commas/newlines; keep multi-word terms, but also consider individual tokens.
    parts = [p.strip().lower() for p in raw.replace("\r\n", "\n").split("\n") for p in p.split(",")]
    out: list[str] = []
    for p in parts:
        if not p:
            continue
        out.append(p)
        if " " in p:
            out.extend([t for t in p.split() if len(t) >= 3])
    # De-dupe while preserving order.
    seen: set[str] = set()
    final: list[str] = []
    for t in out:
        if t in seen:
            continue
        seen.add(t)
        final.append(t)
    return final[:40]


def _trim_chunks_file(
    *,
    input_path: Path,
    output_path: Path,
    max_input_chars: int,
    max_chunks: int,
    topics: list[str],
) -> tuple[Path, str]:
    try:
        payload = json.loads(input_path.read_text(encoding="utf-8", errors="ignore"))
    except Exception:
        return input_path, "Build structure: using full chunks (invalid chunks JSON)"
    chunks = payload.get("chunks")
    if not isinstance(chunks, list) or not chunks:
        return input_path, "Build structure: using full chunks (no chunks)"

    # Prefer chunks that mention goal topics (if provided), then fill in order.
    scored: list[tuple[int, dict]] = []
    if topics:
        for idx, ch in enumerate(chunks):
            if not isinstance(ch, dict):
                continue
            text = str(ch.get("text") or "")
            lowered = text.lower()
            score = 0
            for term in topics:
                if term and term in lowered:
                    score += 1
            if score > 0:
                scored.append((idx, ch))

    selected: list[dict] = []
    total_chars = 0
    used_idx: set[int] = set()

    def maybe_add(idx: int, ch: dict) -> None:
        nonlocal total_chars
        if idx in used_idx:
            return
        if len(selected) >= max_chunks:
            return
        text = str(ch.get("text") or "").strip()
        if len(text) < 80:
            return
        remaining = max_input_chars - total_chars
        if remaining <= 0:
            return
        # Keep chunk boundaries stable; only hard-trim text if necessary to fit.
        if len(text) > remaining:
            text = text[: max(200, remaining)]
        if not text.strip():
            return
        out = dict(ch)
        out["text"] = text
        out["char_count"] = len(text)
        selected.append(out)
        used_idx.add(idx)
        total_chars += len(text)

    # Add topic-relevant chunks first (still ordered by original index).
    for idx, ch in sorted(scored, key=lambda t: t[0]):
        maybe_add(idx, ch)
        if total_chars >= max_input_chars or len(selected) >= max_chunks:
            break

    # Fill remaining budget with chunks in original order.
    for idx, ch in enumerate(chunks):
        if not isinstance(ch, dict):
            continue
        maybe_add(idx, ch)
        if total_chars >= max_input_chars or len(selected) >= max_chunks:
            break

    if not selected or (len(selected) == len(chunks) and total_chars >= max_input_chars):
        return input_path, "Build structure: using full chunks"

    out_payload = dict(payload)
    out_payload["total_chunks"] = len(selected)
    out_payload["chunks"] = selected
    output_path.write_text(json.dumps(out_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return output_path, f"Build structure: trimmed to {len(selected)}/{len(chunks)} chunks (~{total_chars} chars)"


def structure_text(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    input_path = Path(state.paths["chunks"])
    max_input_chars = _env_int(state.env, "EFAIX_STRUCTURE_MAX_INPUT_CHARS", 160_000, min_value=10_000, max_value=2_000_000)
    max_chunks = _env_int(state.env, "EFAIX_STRUCTURE_MAX_CHUNKS", 80, min_value=5, max_value=500)
    topics = _normalize_topic_terms(str((state.env or {}).get("EFAIX_GOALS_TOPICS") or ""))
    trimmed_path = Path(state.job_dir) / "chunks.trimmed.json"
    effective_input, trim_log = _trim_chunks_file(
        input_path=input_path,
        output_path=trimmed_path,
        max_input_chars=max_input_chars,
        max_chunks=max_chunks,
        topics=topics,
    )
    if log_fn:
        log_fn(trim_log)

    if cache_enabled(state.env) and state.structure_validation_attempts == 0:
        if effective_input.exists():
            input_bytes = effective_input.read_bytes()
            key = hash_bytes(
                state.model.encode(),
                PROMPT_VERSIONS["structure_text"].encode(),
                input_bytes,
                str(state.raw_bank_questions).encode(),
                str(max_input_chars).encode(),
                str(max_chunks).encode(),
                str(DEFAULT_MAX_MINI_CONCEPTS).encode(),
            )
            cached_path = cache_path(state.job_dir, "structure_text", key, ".json", env=state.env)
            cached = read_cached(cached_path, env=state.env)
            if cached is not None:
                Path(state.paths["structure"]).write_bytes(cached)
                record_step(state, step_name="Build structure", duration_seconds=0.0, status="success")
                if log_fn:
                    log_fn("Build structure: cache hit")
                return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["chunks_to_structure"]),
        "-i",
        str(effective_input),
        "-o",
        state.paths["structure"],
        "--target-mini-concepts",
        str(state.raw_bank_questions),
        "--max-mini-concepts",
        str(DEFAULT_MAX_MINI_CONCEPTS),
        "-m",
        state.model,
        "--api-key",
        state.api_key,
    ]
    run_subprocess_step(state, step_name="Build structure", cmd=cmd, log_fn=log_fn)
    if cache_enabled(state.env):
        structure_path = Path(state.paths["structure"])
        if structure_path.exists() and effective_input.exists():
            input_bytes = effective_input.read_bytes()
            key = hash_bytes(
                state.model.encode(),
                PROMPT_VERSIONS["structure_text"].encode(),
                input_bytes,
                str(state.raw_bank_questions).encode(),
                str(max_input_chars).encode(),
                str(max_chunks).encode(),
                str(DEFAULT_MAX_MINI_CONCEPTS).encode(),
            )
            cached_path = cache_path(state.job_dir, "structure_text", key, ".json", env=state.env)
            write_cached(cached_path, structure_path.read_bytes(), env=state.env)
    return model_dump_safe(state)
