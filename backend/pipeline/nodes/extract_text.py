from __future__ import annotations

import re
from pathlib import Path
from typing import Callable, Optional

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.nodes.runner import record_step
from pipeline.nodes.runner import run_subprocess_step
from pipeline.state import PipelineState, model_dump_safe


_PAGE_MARKER_RE = re.compile(r"^\s*---\s*(?:page|slide)\s+\d+\s*---\s*$", re.IGNORECASE)
_FILE_MARKER_RE = re.compile(r"^\s*={3,}\s*.+?\s*={3,}\s*$")
_BLANK_RUN_RE = re.compile(r"\n{3,}")


def _normalize_extracted_text(text: str) -> str:
    """
    Normalize extracted text for downstream LLM steps:
    - remove extraction markers (page/slide/file separators)
    - dedupe repeated header/footer lines that appear on many pages (common in PDFs)
    - collapse excessive blank lines
    """
    raw_lines = (text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")

    # Segment into pages using the extraction markers (but do not keep them in output).
    pages: list[list[str]] = []
    current: list[str] = []
    for line in raw_lines:
        if _PAGE_MARKER_RE.match(line) or _FILE_MARKER_RE.match(line):
            if current:
                pages.append(current)
                current = []
            continue
        current.append(line.rstrip())
    if current:
        pages.append(current)

    def _non_empty(lines: list[str]) -> list[str]:
        return [ln.strip() for ln in lines if str(ln).strip()]

    # Collect candidate header/footer lines per page (first/last few non-empty lines).
    header_counts: dict[str, int] = {}
    footer_counts: dict[str, int] = {}
    max_edge = 2
    for page in pages:
        non_empty = _non_empty(page)
        if not non_empty:
            continue
        header = non_empty[:max_edge]
        footer = non_empty[-max_edge:]
        for ln in set(header):
            if 3 <= len(ln) <= 80:
                header_counts[ln] = header_counts.get(ln, 0) + 1
        for ln in set(footer):
            if 3 <= len(ln) <= 80:
                footer_counts[ln] = footer_counts.get(ln, 0) + 1

    page_count = max(1, len(pages))
    # Treat as header/footer if it appears on a large fraction of pages.
    threshold = max(4, int(page_count * 0.4))
    repeated_headers = {ln for ln, c in header_counts.items() if c >= threshold}
    repeated_footers = {ln for ln, c in footer_counts.items() if c >= threshold}

    cleaned_pages: list[str] = []
    for page in pages:
        lines = [ln.rstrip() for ln in page]
        # Strip repeated headers from the beginning (preserving internal content).
        while lines and not lines[0].strip():
            lines.pop(0)
        for _ in range(max_edge):
            if lines and lines[0].strip() in repeated_headers:
                lines.pop(0)
            while lines and not lines[0].strip():
                lines.pop(0)
        # Strip repeated footers from the end.
        while lines and not lines[-1].strip():
            lines.pop()
        for _ in range(max_edge):
            if lines and lines[-1].strip() in repeated_footers:
                lines.pop()
            while lines and not lines[-1].strip():
                lines.pop()
        if lines:
            cleaned_pages.append("\n".join(lines).strip())

    normalized = "\n\n".join([p for p in cleaned_pages if p.strip()]).strip()
    normalized = _BLANK_RUN_RE.sub("\n\n", normalized)
    return normalized


def extract_text(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    raw_out = state.paths["raw_text"]

    if cache_enabled(state.env):
        parts = [state.model.encode(), PROMPT_VERSIONS["extract_text"].encode()]
        for name in state.source_files:
            try:
                b = (Path(state.job_dir) / name).read_bytes()
            except Exception:
                b = b""
            parts.append(name.encode(errors="ignore"))
            parts.append(b)
        key = hash_bytes(*parts)
        cached_path = cache_path(state.job_dir, "extract_text", key, ".txt", env=state.env)
        cached = read_cached(cached_path, env=state.env)
        if cached is not None:
            Path(raw_out).write_bytes(cached)
            record_step(state, step_name="Extract text", duration_seconds=0.0, status="success")
            if log_fn:
                log_fn("Extract text: cache hit")
            return model_dump_safe(state)

    cmd = [
        PYTHON_EXE,
        str(SCRIPT_PATHS["files_to_text"]),
        "--source-dir",
        state.job_dir,
        "--output",
        raw_out,
        "--files",
        *state.source_files,
    ]
    run_subprocess_step(state, step_name="Extract text", cmd=cmd, log_fn=log_fn)

    try:
        path = Path(raw_out)
        if path.exists():
            normalized = _normalize_extracted_text(path.read_text(encoding="utf-8", errors="ignore"))
            path.write_text(normalized, encoding="utf-8")
    except Exception:
        pass

    if cache_enabled(state.env):
        try:
            payload = Path(raw_out).read_bytes()
        except Exception:
            payload = b""
        parts = [state.model.encode(), PROMPT_VERSIONS["extract_text"].encode()]
        for name in state.source_files:
            try:
                b = (Path(state.job_dir) / name).read_bytes()
            except Exception:
                b = b""
            parts.append(name.encode(errors="ignore"))
            parts.append(b)
        key = hash_bytes(*parts)
        cached_path = cache_path(state.job_dir, "extract_text", key, ".txt", env=state.env)
        write_cached(cached_path, payload, env=state.env)
    return model_dump_safe(state)
