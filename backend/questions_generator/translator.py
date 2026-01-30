from __future__ import annotations

import argparse
import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import requests

CEREBRAS_API_ENDPOINT = "https://api.cerebras.ai/v1/"


def _strip_code_fences(text: str) -> str:
    s = text.strip()
    if s.startswith("```"):
        # Remove opening fence line
        s = re.sub(r"^```[a-zA-Z0-9_-]*\n?", "", s, flags=re.MULTILINE).strip()
        # Remove closing fence
        s = re.sub(r"\n?```$", "", s, flags=re.MULTILINE).strip()
    return s


def _extract_json_block(text: str) -> str:
    s = _strip_code_fences(text)
    # Prefer first {...} or [...] block if the model adds chatter.
    m = re.search(r"(\{.*\}|\[.*\])", s, flags=re.DOTALL)
    return (m.group(1) if m else s).strip()


def _parse_first_json(text: str) -> Any:
    s = _extract_json_block(text)
    dec = json.JSONDecoder()
    obj, _end = dec.raw_decode(s)
    return obj


def _target_language_name(code: str) -> str:
    code = (code or "").lower().strip()
    if code == "fr":
        return "French"
    return "English"


@dataclass
class QuestionRef:
    node: Dict[str, Any]
    index: int
    correct_index: Optional[int]


def _collect_question_refs(root: Any) -> List[QuestionRef]:
    refs: List[QuestionRef] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            questions = node.get("questions")
            if isinstance(questions, list):
                for idx, q in enumerate(questions):
                    if not isinstance(q, dict):
                        continue
                    options = q.get("options") or []
                    correct = q.get("correct_answer")
                    correct_index: Optional[int] = None
                    if isinstance(options, list) and isinstance(correct, str):
                        try:
                            correct_index = [str(o).strip() for o in options].index(correct.strip())
                        except ValueError:
                            correct_index = None
                    refs.append(QuestionRef(node=node, index=idx, correct_index=correct_index))

            for key, value in node.items():
                if key == "questions":
                    continue
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(root)
    return refs


def _call_translate_batch(
    batch: List[Dict[str, Any]],
    *,
    api_key: str,
    model: str,
    target_lang: str,
    timeout: int,
) -> List[Dict[str, Any]]:
    target_name = _target_language_name(target_lang)
    prompt = (
        "SYSTEM ROLE:\n"
        "You are a precise educational translator.\n\n"
        "TASK:\n"
        f"Translate each question and its four options into {target_name}.\n\n"
        "CRITICAL RULES:\n"
        "- Preserve the meaning exactly.\n"
        "- Preserve option order (A,B,C,D) and keep exactly 4 options.\n"
        "- Preserve code, identifiers, symbols, and numbers EXACTLY.\n"
        "- If the text contains code-like fragments (e.g., `try/catch`, `for(i=0;...)`), do not translate inside them.\n"
        "- Do not add explanations, do not add extra fields.\n"
        "- Output ONLY JSON.\n\n"
        "INPUT JSON ARRAY:\n"
        f"{json.dumps(batch, ensure_ascii=False)}\n\n"
        "OUTPUT JSON ARRAY:\n"
        "- Same length and same order as input.\n"
        "- Each element: {\"index\": <int>, \"question\": <string>, \"options\": [<str>,<str>,<str>,<str>]}.\n"
    )

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0,
        "stream": False,
    }
    response = requests.post(
        f"{CEREBRAS_API_ENDPOINT}chat/completions",
        headers=headers,
        json=payload,
        timeout=timeout,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Translator API error: {response.status_code} {response.text}")

    data = response.json()
    content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
    parsed = _parse_first_json(str(content))
    if not isinstance(parsed, list):
        raise RuntimeError("Translator returned non-list JSON.")
    return parsed


def _translate_with_retry(
    batch: List[Dict[str, Any]],
    *,
    api_key: str,
    model: str,
    target_lang: str,
    timeout: int,
) -> List[Dict[str, Any]]:
    """
    Try to translate a batch; if the model output is malformed, split and retry.
    """
    try:
        out = _call_translate_batch(
            batch,
            api_key=api_key,
            model=model,
            target_lang=target_lang,
            timeout=timeout,
        )
    except Exception:
        if len(batch) <= 1:
            raise
        mid = max(1, len(batch) // 2)
        left = _translate_with_retry(
            batch[:mid], api_key=api_key, model=model, target_lang=target_lang, timeout=timeout
        )
        right = _translate_with_retry(
            batch[mid:], api_key=api_key, model=model, target_lang=target_lang, timeout=timeout
        )
        return left + right

    # Validate shape strictly; if it doesn't match, split and retry.
    if len(out) != len(batch):
        if len(batch) <= 1:
            raise RuntimeError(f"Translator returned {len(out)} items for batch of {len(batch)}.")
        mid = max(1, len(batch) // 2)
        left = _translate_with_retry(
            batch[:mid], api_key=api_key, model=model, target_lang=target_lang, timeout=timeout
        )
        right = _translate_with_retry(
            batch[mid:], api_key=api_key, model=model, target_lang=target_lang, timeout=timeout
        )
        return left + right

    for elem in out:
        if not isinstance(elem, dict) or "index" not in elem or "question" not in elem or "options" not in elem:
            if len(batch) <= 1:
                raise RuntimeError("Translator returned invalid item shape.")
            mid = max(1, len(batch) // 2)
            left = _translate_with_retry(
                batch[:mid], api_key=api_key, model=model, target_lang=target_lang, timeout=timeout
            )
            right = _translate_with_retry(
                batch[mid:], api_key=api_key, model=model, target_lang=target_lang, timeout=timeout
            )
            return left + right

    return out


def translate_quiz(
    quiz: Any,
    *,
    api_key: str,
    model: str,
    target_lang: str,
    batch_size: int,
    timeout: int,
) -> Tuple[Any, int]:
    refs = _collect_question_refs(quiz)
    if not refs:
        return quiz, 0

    # Build a stable list of translation items (we only translate question+options).
    items: List[Dict[str, Any]] = []
    for i, ref in enumerate(refs):
        q = (ref.node.get("questions") or [])[ref.index]
        items.append(
            {
                "index": i,
                "question": str(q.get("question", "")),
                "options": [str(o) for o in (q.get("options") or [])],
            }
        )

    translated_total = 0
    for start in range(0, len(items), batch_size):
        batch = items[start : start + batch_size]
        out = _translate_with_retry(
            batch,
            api_key=api_key,
            model=model,
            target_lang=target_lang,
            timeout=timeout,
        )

        # Map back by "index" (batch-local indices are global indices in `items`)
        by_index: Dict[int, Dict[str, Any]] = {}
        for elem in out:
            if not isinstance(elem, dict):
                continue
            try:
                idx = int(elem.get("index"))
            except Exception:
                continue
            by_index[idx] = elem

        for idx in range(start, min(start + batch_size, len(items))):
            elem = by_index.get(idx)
            if not elem:
                continue
            question = str(elem.get("question", "")).strip()
            options = elem.get("options") or []
            if not question or not isinstance(options, list) or len(options) != 4:
                continue
            # Apply translation
            ref = refs[idx]
            q = (ref.node.get("questions") or [])[ref.index]
            q["question"] = question
            q["options"] = [str(o) for o in options]
            # Preserve correctness by index when possible
            if ref.correct_index is not None and 0 <= ref.correct_index < 4:
                q["correct_answer"] = q["options"][ref.correct_index]
            translated_total += 1

    # Stamp a best-effort marker for downstream checks/UI (harmless extra field).
    if isinstance(quiz, dict):
        quiz["quiz_language"] = target_lang.lower().strip()
    return quiz, translated_total


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Translate a quiz JSON (questions/options) to en/fr.")
    p.add_argument("--input", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--to", dest="target", choices=["en", "fr"], required=True)
    p.add_argument("--model", default="qwen-3-32b")
    p.add_argument("--batch-size", type=int, default=6)
    p.add_argument("--timeout", type=int, default=120)
    p.add_argument(
        "--api-key",
        default=os.environ.get("CEREBRAS_API_KEY"),
        help="Cerebras API key (defaults to CEREBRAS_API_KEY env var).",
    )
    return p.parse_args()


def main() -> None:
    args = parse_args()
    if not args.api_key:
        raise SystemExit("Missing Cerebras API key for translator.")
    quiz = _read_json(args.input)
    updated, translated_count = translate_quiz(
        quiz,
        api_key=args.api_key,
        model=args.model,
        target_lang=args.target,
        batch_size=max(1, int(args.batch_size)),
        timeout=int(args.timeout),
    )
    _write_json(args.output, updated)
    print(f"Translated {translated_count} question(s) to '{args.target}'. Output: {args.output}")


if __name__ == "__main__":
    main()
