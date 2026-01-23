from __future__ import annotations

import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import requests

from pipeline.config import PYTHON_EXE, SCRIPT_PATHS
from pipeline.nodes.extract_text import _normalize_extracted_text


CEREBRAS_CHAT_ENDPOINT = "https://api.cerebras.ai/v1/chat/completions"


@dataclass(frozen=True)
class ExtractedDoc:
    filename: str
    text: str


def _env_int(name: str, default: int) -> int:
    raw = str(os.environ.get(name) or "").strip()
    try:
        value = int(raw)
    except Exception:
        return default
    return value if value > 0 else default


def _env_str(name: str, default: str) -> str:
    raw = str(os.environ.get(name) or "").strip()
    return raw or default


def _tokenize(text: str) -> List[str]:
    words = re.findall(r"[a-zA-Z0-9_]{2,}", (text or "").lower())
    return words[:400]


def _chunk_text(text: str, *, target_chars: int = 1400, overlap: int = 120) -> List[str]:
    content = (text or "").strip().replace("\r\n", "\n").replace("\r", "\n")
    if not content:
        return []
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", content) if p.strip()]
    chunks: List[str] = []
    buf: List[str] = []
    buf_len = 0
    for p in paragraphs:
        if buf_len + len(p) + 2 > target_chars and buf:
            chunk = "\n\n".join(buf).strip()
            if chunk:
                chunks.append(chunk)
            # overlap last part into next chunk
            tail = chunk[-overlap:].strip() if overlap and len(chunk) > overlap else ""
            buf = [tail] if tail else []
            buf_len = len(tail)
        buf.append(p)
        buf_len += len(p) + 2
    final = "\n\n".join(buf).strip()
    if final:
        chunks.append(final)
    return chunks


def _rank_chunks(chunks: Sequence[str], query: str, *, k: int) -> List[Tuple[int, str]]:
    q_tokens = _tokenize(query)
    if not q_tokens:
        return [(0, c) for c in chunks[:k]]
    q_set = set(q_tokens)
    scored: List[Tuple[int, str]] = []
    for c in chunks:
        c_tokens = set(_tokenize(c))
        score = sum(1 for t in q_set if t in c_tokens)
        scored.append((score, c))
    scored.sort(key=lambda t: (-t[0], -len(t[1])))
    return scored[:k]


def extract_text_to_doc(*, session_dir: Path, filename: str, max_chars: int = 120_000) -> ExtractedDoc:
    """
    Extract text from a single uploaded file using the existing pipeline script.
    This keeps extraction behavior consistent with quiz generation.
    """
    script = SCRIPT_PATHS.get("files_to_text")
    if not script or not Path(script).exists():
        raise RuntimeError("files_to_text.py is missing (pipeline not installed correctly)")

    safe_name = Path(filename).name
    out_path = session_dir / f"{safe_name}.txt"

    cmd = [
        str(PYTHON_EXE),
        str(script),
        "--source-dir",
        str(session_dir),
        "--output",
        str(out_path),
        "--files",
        safe_name,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    if proc.returncode != 0:
        stderr = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"Text extraction failed for {safe_name}: {stderr[:4000]}")

    if not out_path.exists():
        raise RuntimeError(f"Text extraction produced no output for {safe_name}")

    raw = out_path.read_text(encoding="utf-8", errors="ignore")
    normalized = _normalize_extracted_text(raw)
    normalized = normalized.strip()
    if max_chars and len(normalized) > max_chars:
        normalized = normalized[:max_chars].rstrip() + "\n\n[...truncated]"
    return ExtractedDoc(filename=safe_name, text=normalized)


def build_grounded_context(
    *,
    message: str,
    context_type: str,
    report_detail: Optional[Dict[str, Any]] = None,
    weakness_data: Optional[Dict[str, Any]] = None,
    course_docs: Optional[List[ExtractedDoc]] = None,
) -> str:
    max_context_chars = _env_int("EFAIX_BOT_MAX_CONTEXT_CHARS", 22_000)

    parts: List[str] = []
    parts.append(f"Context type: {context_type}")

    if report_detail:
        test = report_detail.get("test") or {}
        student = report_detail.get("student") or {}
        parts.append(
            "Report summary:\n"
            f"- Test: {test.get('title') or test.get('id')}\n"
            f"- Student: {student.get('name') or student.get('id')}\n"
            f"- Score: {report_detail.get('percent')}% ({report_detail.get('score')}/{report_detail.get('limit')})\n"
            f"- Accuracy: {report_detail.get('accuracy_percent')}%\n"
            f"- Strengths: {', '.join(report_detail.get('strengths') or [])}\n"
            f"- Weaknesses: {', '.join(report_detail.get('weaknesses') or [])}"
        )

        breakdown = report_detail.get("question_breakdown") or []
        if isinstance(breakdown, list) and breakdown:
            # Choose the most relevant questions for the user's query.
            chunked = []
            for idx, q in enumerate(breakdown[:200]):
                if not isinstance(q, dict):
                    continue
                chunked.append(
                    f"[Q{idx+1}] concept={q.get('concept')} difficulty={q.get('difficulty')} "
                    f"is_correct={q.get('is_correct')} mastery={q.get('mastery_score')}\n"
                    f"Question: {q.get('question')}\n"
                    f"Student answer: {q.get('student_answer')}\n"
                    f"Correct answer: {q.get('correct_answer')}"
                )
            ranked = _rank_chunks(chunked, message, k=4)
            selected = "\n\n".join([c for _, c in ranked if c.strip()])
            if selected.strip():
                parts.append("Relevant question attempts:\n" + selected)

    if weakness_data:
        concept = weakness_data.get("concept") or weakness_data.get("topic") or "unknown"
        mastery = weakness_data.get("mastery") or weakness_data.get("avg_mastery")
        wrong = weakness_data.get("incorrect") or weakness_data.get("wrong")
        parts.append(
            "Weakness focus:\n"
            f"- Concept: {concept}\n"
            f"- Mastery: {mastery}\n"
            f"- Incorrect count: {wrong}"
        )

    if course_docs:
        doc_snippets: List[str] = []
        for doc in course_docs:
            chunks = _chunk_text(doc.text)
            best = _rank_chunks(chunks, message, k=2)
            snippet = "\n\n".join([c for _, c in best if c.strip()])
            if snippet.strip():
                doc_snippets.append(f"File: {doc.filename}\n{snippet}")
        if doc_snippets:
            parts.append("Course excerpts:\n" + "\n\n---\n\n".join(doc_snippets[:3]))

    ctx = "\n\n".join([p for p in parts if p.strip()]).strip()
    if max_context_chars and len(ctx) > max_context_chars:
        ctx = ctx[:max_context_chars].rstrip() + "\n\n[...context truncated]"
    return ctx


def cerebras_chat(
    *,
    api_key: str,
    messages: List[Dict[str, str]],
    model: str,
    timeout_seconds: int = 60,
) -> str:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.2,
        "stream": False,
        "max_tokens": _env_int("EFAIX_BOT_MAX_TOKENS", 8000),
    }
    resp = requests.post(CEREBRAS_CHAT_ENDPOINT, headers=headers, json=payload, timeout=timeout_seconds)
    if resp.status_code != 200:
        raise RuntimeError(f"Cerebras error {resp.status_code}: {resp.text[:800]}")
    data = resp.json()
    content = data.get("choices", [{}])[0].get("message", {}).get("content")
    if not isinstance(content, str) or not content.strip():
        raise RuntimeError("Cerebras returned empty response")
    return content.strip()


def generate_bot_response(
    *,
    user_message: str,
    history: List[Dict[str, Any]],
    context_type: str,
    report_detail: Optional[Dict[str, Any]] = None,
    weakness_data: Optional[Dict[str, Any]] = None,
    course_docs: Optional[List[ExtractedDoc]] = None,
) -> Dict[str, str]:
    api_key = str(os.environ.get("CEREBRAS_API_KEY") or "").strip()
    if not api_key:
        raise RuntimeError("Server missing CEREBRAS_API_KEY (required for EFAIXBot)")
    model = _env_str("EFAIX_BOT_MODEL", _env_str("CEREBRAS_MODEL", "qwen-3-32b"))

    system = (
        "You are EFAIXBot, an expert tutor.\n"
        "You must answer using ONLY the provided context. If the context is insufficient, say so and ask a clarifying question.\n"
        "When answering about a quiz/report, be specific: quote the student's answer and the correct answer when available, then explain the concept and give a short practice tip.\n"
        "Use clear structure with short sections and bullet points where helpful.\n"
        "Use markdown formatting:\n"
        "- Use **bold text** for titles and important terms\n"
        "- Use bullet points with • or - for lists\n"
        "- Use numbered lists for steps\n"
        "- Use code blocks with ``` for code examples\n"
        "- Use blank lines to separate paragraphs for better readability\n"
        "Language: respond in the same language as the user's message.\n"
        "\n"
        "IMPORTANT: Structure your response as follows:\n"
        "1. First, write <think> tags containing your reasoning process about the question\n"
        "2. Then, write <answer> tags containing your formatted response to the student\n"
        "Example format:\n"
        "<think>\n"
        "The user is asking about [topic]. I need to check the context for relevant information...\n"
        "</think>\n"
        "<answer>\n"
        "**Understanding [Topic]**\n\n"
        "Your formatted answer here...\n"
        "</answer>\n"
    )

    context = build_grounded_context(
        message=user_message,
        context_type=context_type,
        report_detail=report_detail,
        weakness_data=weakness_data,
        course_docs=course_docs,
    )

    messages: List[Dict[str, str]] = [{"role": "system", "content": system + "\n\n" + context}]

    # Keep a short conversation window.
    for msg in history[-8:]:
        role = str(msg.get("role") or "").strip()
        content = str(msg.get("content") or "").strip()
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": user_message})

    raw_response = cerebras_chat(api_key=api_key, messages=messages, model=model)
    
    # Parse thinking and answer from response
    thinking = ""
    answer = raw_response
    
    # Extract thinking if present
    think_match = re.search(r"<think>(.*?)</think>", raw_response, re.DOTALL | re.IGNORECASE)
    if think_match:
        thinking = think_match.group(1).strip()
    
    # Extract answer if present
    answer_match = re.search(r"<answer>(.*?)</answer>", raw_response, re.DOTALL | re.IGNORECASE)
    if answer_match:
        answer = answer_match.group(1).strip()
    elif thinking:
        # If we found thinking but no answer tags, assume everything after thinking is the answer
        answer = re.sub(r"<think>.*?</think>", "", raw_response, flags=re.DOTALL | re.IGNORECASE).strip()
    
    return {
        "thinking": thinking,
        "answer": answer
    }

