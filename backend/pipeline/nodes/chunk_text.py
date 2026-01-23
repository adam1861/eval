from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Callable, List, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.nodes.runner import record_step
from pipeline.state import PipelineState, model_dump_safe


_WS_RE = re.compile(r"[ \t]+")
_PARA_SPLIT_RE = re.compile(r"\n{2,}")


def _chunk_paragraphs(text: str, *, max_chars: int) -> List[str]:
    """
    Deterministic chunker:
    - splits on paragraph boundaries first
    - merges paragraphs until reaching ~max_chars
    - falls back to hard splits for very long paragraphs
    """
    text = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    text = _WS_RE.sub(" ", text)
    text = "\n".join(line.rstrip() for line in text.split("\n"))
    paras = [p.strip() for p in _PARA_SPLIT_RE.split(text) if p.strip()]
    if not paras:
        return []

    chunks: List[str] = []
    current: List[str] = []
    current_len = 0

    def flush() -> None:
        nonlocal current, current_len
        if not current:
            return
        chunk = "\n\n".join(current).strip()
        if chunk:
            chunks.append(chunk)
        current = []
        current_len = 0

    for para in paras:
        if len(para) > max_chars * 1.5:
            flush()
            # Hard split oversized paragraph while keeping words intact.
            start = 0
            while start < len(para):
                end = min(len(para), start + max_chars)
                if end < len(para):
                    # try to split at last whitespace
                    cut = para.rfind(" ", start, end)
                    if cut > start + 200:
                        end = cut
                piece = para[start:end].strip()
                if piece:
                    chunks.append(piece)
                start = end
            continue

        sep = 2 if current else 0
        added_len = len(para) + sep
        if current and (current_len + added_len) > max_chars:
            flush()

        current.append(para)
        current_len += added_len

    flush()
    return chunks


def chunk_text(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    start = time.time()
    input_path = Path(state.paths["text"])
    chunks_path = Path(state.paths["chunks"])
    if not input_path.exists():
        record_step(
            state,
            step_name="Chunk text",
            duration_seconds=round(time.time() - start, 2),
            status="failed",
            error="Input text not found",
        )
        return model_dump_safe(state)

    max_chars = 2000

    if cache_enabled(state.env) and state.chunk_validation_attempts == 0:
        input_bytes = input_path.read_bytes()
        key = hash_bytes(
            state.model.encode(),
            PROMPT_VERSIONS["chunk_text"].encode(),
            str(max_chars).encode(),
            input_bytes,
        )
        cached_path = cache_path(state.job_dir, "chunk_text", key, ".json", env=state.env)
        cached = read_cached(cached_path, env=state.env)
        if cached is not None:
            chunks_path.write_bytes(cached)
            record_step(state, step_name="Chunk text", duration_seconds=0.0, status="success")
            if log_fn:
                log_fn("Chunk text: cache hit")
            return model_dump_safe(state)

    text = input_path.read_text(encoding="utf-8", errors="ignore")
    chunks = _chunk_paragraphs(text, max_chars=max_chars)
    if not chunks and text.strip():
        chunks = [text.strip()[:max_chars]]
    payload = {
        "total_chunks": len(chunks),
        "chunks": [
            {
                "id": idx + 1,
                "text": chunk,
                "char_count": len(chunk),
                "word_count": len(chunk.split()),
            }
            for idx, chunk in enumerate(chunks)
        ],
    }
    chunks_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    if cache_enabled(state.env):
        input_bytes = input_path.read_bytes()
        key = hash_bytes(
            state.model.encode(),
            PROMPT_VERSIONS["chunk_text"].encode(),
            str(max_chars).encode(),
            input_bytes,
        )
        cached_path = cache_path(state.job_dir, "chunk_text", key, ".json", env=state.env)
        write_cached(cached_path, chunks_path.read_bytes(), env=state.env)

    record_step(state, step_name="Chunk text", duration_seconds=round(time.time() - start, 2), status="success")
    if log_fn:
        log_fn(f"Chunk text: created {len(chunks)} chunks (deterministic)")
    return model_dump_safe(state)
