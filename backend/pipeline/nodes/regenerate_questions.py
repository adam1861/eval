from __future__ import annotations

import hashlib
import json
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from pipeline.errors import PipelineStepError
from pipeline.legacy import load_structure_module
from pipeline.nodes.runner import record_step
from pipeline.state import PipelineState, model_dump_safe


def _item_key_tuple(item: Dict[str, str]) -> tuple[str, str, str]:
    return (item.get("path", ""), item.get("title", ""), item.get("summary", ""))


def _merge_seed_items(legacy, structure: Dict[str, Any]) -> List[Dict[str, Any]]:
    seed_items = legacy._iter_mini_concept_items(structure)
    if seed_items:
        return seed_items
    return legacy._iter_summary_items(structure)


def _build_llm_inputs(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    inputs: List[Dict[str, Any]] = []
    for idx, item in enumerate(items):
        mc = item.get("mini_concept") or {}
        evidence = mc.get("source_evidence") or mc.get("sourceEvidence") or []
        if not isinstance(evidence, list):
            evidence = [str(evidence)]
        keywords = mc.get("keywords") or []
        if not isinstance(keywords, list):
            keywords = [str(keywords)]
        inputs.append(
            {
                "index": idx,
                "path": item.get("path", ""),
                "title": str(mc.get("title", "")).strip(),
                "summary": str(mc.get("summary", "")).strip(),
                "keywords": [str(k).strip() for k in keywords[:8] if str(k).strip()],
                "evidence": [str(e).strip() for e in evidence[:3] if str(e).strip()],
                "question_type": str(item.get("question_type") or "mcq").strip().lower(),
            }
        )
    return inputs


def _item_hash(item: Dict[str, Any]) -> int:
    mc = item.get("mini_concept") or {}
    basis = f"{item.get('path','')}|{mc.get('title','')}|{mc.get('summary','')}"
    digest = hashlib.md5(basis.encode("utf-8"), usedforsecurity=False).hexdigest()
    return int(digest, 16)


def _assign_question_types(items: List[Dict[str, Any]], question_type: str, mcq_ratio: Optional[int]) -> List[str]:
    q_type = str(question_type or "mcq").strip().lower()
    if q_type in {"open", "mcq"}:
        return [q_type] * len(items)
    ratio = 50 if mcq_ratio is None else max(0, min(100, int(mcq_ratio)))
    total = len(items)
    mcq_count = int(round(total * (ratio / 100.0)))
    order = sorted(range(total), key=lambda idx: _item_hash(items[idx]))
    types = ["open"] * total
    for idx in order[:mcq_count]:
        types[idx] = "mcq"
    return types


def regenerate_questions(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    start = time.time()
    missing_items = state.question_missing_items or []
    if not missing_items:
        record_step(
            state,
            step_name="Regenerate questions",
            duration_seconds=round(time.time() - start, 2),
            status="success",
        )
        return model_dump_safe(state)

    quiz_path = Path(state.paths.get("quiz_json", ""))
    if not quiz_path.exists():
        if log_fn:
            log_fn("Warning: Quiz JSON not found for regeneration; proceeding without regeneration.")
        record_step(
            state,
            step_name="Regenerate questions",
            duration_seconds=round(time.time() - start, 2),
            status="warning",
            error="Quiz JSON not found for regeneration",
        )
        return model_dump_safe(state)

    structure = json.loads(quiz_path.read_text(encoding="utf-8"))
    legacy = load_structure_module()

    seed_items = _merge_seed_items(legacy, structure)
    if not seed_items:
        if log_fn:
            log_fn("Warning: No mini-concepts available for regeneration; proceeding without regeneration.")
        record_step(
            state,
            step_name="Regenerate questions",
            duration_seconds=round(time.time() - start, 2),
            status="warning",
            error="No mini-concepts available for regeneration",
        )
        return model_dump_safe(state)

    # Build a lookup across *all* seed items (not only a balanced subset).
    # The review step may request regeneration for any selected mini-concept, and
    # limiting here can prevent key resolution and cause silent under-generation.
    item_map: Dict[tuple[str, str, str], Dict[str, Any]] = {}
    for item in seed_items:
        mc = item.get("mini_concept") or {}
        key = (
            str(item.get("path", "")).strip(),
            str(mc.get("title", "")).strip(),
            str(mc.get("summary", "")).strip(),
        )
        item_map.setdefault(key, item)

    regen_items: List[Dict[str, Any]] = []
    for raw_key in missing_items:
        key_tuple = _item_key_tuple(raw_key)
        item = item_map.get(key_tuple)
        if item:
            regen_items.append(item)

    if not regen_items:
        if log_fn:
            log_fn("Warning: No matching mini-concepts found for regeneration; proceeding without regeneration.")
        record_step(
            state,
            step_name="Regenerate questions",
            duration_seconds=round(time.time() - start, 2),
            status="warning",
            error="No matching mini-concepts found for regeneration",
        )
        return model_dump_safe(state)

    question_types = _assign_question_types(
        regen_items,
        str(getattr(state, "question_type", "mcq") or "mcq"),
        getattr(state, "mcq_ratio", None),
    )
    for item, q_type in zip(regen_items, question_types):
        item["question_type"] = q_type

    # Use larger batch size for faster regeneration (fewer API calls)
    batch_size = 50
    max_rounds = max(1, int(state.question_review_max or 2))
    generated = 0
    remaining_items: List[Dict[str, Any]] = list(regen_items)

    for round_idx in range(1, max_rounds + 1):
        if not remaining_items:
            break

        next_remaining: List[Dict[str, Any]] = []
        for i in range(0, len(remaining_items), batch_size):
            batch = remaining_items[i : i + batch_size]
            llm_inputs = _build_llm_inputs(batch)
            try:
                output = legacy.generate_questions_batch(llm_inputs, state.api_key, state.model, timeout=300)
            except Exception as exc:  # noqa: BLE001
                msg = str(exc)
                if (
                    "token_quota_exceeded" in msg
                    or "Tokens per minute limit exceeded" in msg
                    or msg.strip().startswith("429")
                    or " 429" in msg
                ):
                    if log_fn:
                        log_fn(f"Rate limit during regeneration (round {round_idx}); retrying after backoff.")
                    time.sleep(min(10.0, 2.0 ** (round_idx - 1)))
                    next_remaining.extend(batch)
                    continue
                raise

            if not output:
                next_remaining.extend(batch)
                continue

            by_index: Dict[int, Dict[str, Any]] = {}
            for q in output:
                if not isinstance(q, dict):
                    continue
                try:
                    idx = int(q.get("index"))
                except Exception:
                    continue
                by_index[idx] = q

            for idx, item in enumerate(batch):
                q = by_index.get(idx)
                if not q:
                    next_remaining.append(item)
                    continue
                q_type = str(q.get("question_type") or item.get("question_type") or "mcq").strip().lower()
                if q_type == "open":
                    cleaned = [
                        {
                            "question": q.get("question", ""),
                            "options": [],
                            "correct_answer": q.get("correct_answer", ""),
                            "question_type": "open",
                        }
                    ]
                else:
                    cleaned = legacy.ensure_options(
                        [
                            {
                                "question": q.get("question", ""),
                                "options": q.get("options", []),
                                "correct_answer": q.get("correct_answer", ""),
                                "question_type": "mcq",
                            }
                        ]
                    )
                if not cleaned:
                    next_remaining.append(item)
                    continue
                if not str(cleaned[0].get("question") or "").strip():
                    next_remaining.append(item)
                    continue
                if not str(cleaned[0].get("id") or "").strip():
                    cleaned[0]["id"] = uuid.uuid4().hex
                concept_ref = item.get("concept_ref")
                if isinstance(concept_ref, dict):
                    concept_ref.setdefault("questions", []).append(cleaned[0])
                    generated += 1
                else:
                    next_remaining.append(item)

        remaining_items = next_remaining
        if remaining_items:
            time.sleep(0.3)

    quiz_path.write_text(json.dumps(structure, ensure_ascii=False, indent=2), encoding="utf-8")
    remaining = len(remaining_items)
    state.questions_missing = remaining
    state.question_review_failed = remaining > 0
    if remaining == 0:
        state.question_missing_items = []
    else:
        missing_keys: List[Dict[str, str]] = []
        for item in remaining_items:
            mc = item.get("mini_concept") or {}
            missing_keys.append(
                {
                    "path": str(item.get("path", "")).strip(),
                    "title": str(mc.get("title", "")).strip(),
                    "summary": str(mc.get("summary", "")).strip(),
                }
            )
        state.question_missing_items = missing_keys

    if log_fn:
        log_fn(f"Regenerated {generated}/{len(regen_items)} questions.")

    record_step(
        state,
        step_name="Regenerate questions",
        duration_seconds=round(time.time() - start, 2),
        status="success" if generated > 0 else "warning",
        error=None if generated > 0 else "Regeneration produced no questions",
    )
    return model_dump_safe(state)
