from __future__ import annotations

import json
import re
import time
import unicodedata
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set

from pipeline.cache import cache_enabled, cache_path, hash_bytes, read_cached, write_cached
from pipeline.config import PROMPT_VERSIONS
from pipeline.errors import PipelineStepError
from pipeline.legacy import load_reviewer_module, load_structure_module
from pipeline.nodes.runner import record_step
from pipeline.state import PipelineState, model_dump_safe


_TOKEN_RE = re.compile(r"\w+", re.UNICODE)
_VAGUE_PREFIXES = (
    "what is",
    "which is",
    "choose the correct",
    "select the correct",
)


def _tokenize(text: str) -> Set[str]:
    return {t.lower() for t in _TOKEN_RE.findall(text or "") if t.strip()}


def _strip_diacritics(text: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch))


def _normalize_question_text_for_dedupe(text: str) -> str:
    """
    Canonical form used to ensure the final quiz contains no repeated questions.
    We intentionally ignore option order/wording and focus on the question stem.
    """
    s = _strip_diacritics(str(text or "")).lower().strip()
    # Keep letters/numbers only (stable across punctuation/spacing changes).
    s = re.sub(r"[^a-z0-9]+", " ", s, flags=re.IGNORECASE).strip()
    s = re.sub(r"\s+", " ", s).strip()
    return s[:400]


def _item_key(item: Dict[str, Any]) -> Dict[str, str]:
    mc = item.get("mini_concept") or {}
    return {
        "path": str(item.get("path", "")).strip(),
        "title": str(mc.get("title", "")).strip(),
        "summary": str(mc.get("summary", "")).strip(),
    }


def _item_key_tuple(key: Dict[str, str]) -> tuple[str, str, str]:
    return (key.get("path", ""), key.get("title", ""), key.get("summary", ""))


def _merge_seed_items(structure: Dict[str, Any]) -> List[Dict[str, Any]]:
    legacy = load_structure_module()
    seed_items = legacy._iter_mini_concept_items(structure)
    if seed_items:
        return seed_items
    return legacy._iter_summary_items(structure)


def _select_items(structure: Dict[str, Any], target: int) -> List[Dict[str, Any]]:
    legacy = load_structure_module()
    items = _merge_seed_items(structure)
    limit = min(max(0, int(target or 0)), len(items))
    if limit <= 0:
        return []
    return legacy._select_balanced_technical(items, limit)


def _flatten_with_items(structure: Dict[str, Any], selected_items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    items_by_concept: Dict[int, List[Dict[str, Any]]] = {}
    for item in selected_items:
        concept_ref = item.get("concept_ref")
        if not isinstance(concept_ref, dict):
            continue
        items_by_concept.setdefault(id(concept_ref), []).append(item)

    flat: List[Dict[str, Any]] = []

    def walk(node: Any, trail: List[str]) -> None:
        if isinstance(node, dict):
            title = node.get("title") or node.get("name")
            title_str = str(title).strip() if title else ""
            next_trail = trail + [title_str] if title_str else trail
            questions = node.get("questions")
            if isinstance(questions, list):
                concept_items = items_by_concept.get(id(node), [])
                for idx, question in enumerate(questions):
                    # When we generate multiple questions per mini-concept (to meet
                    # a requested question_limit larger than the number of concepts),
                    # we still want grounding metadata to be available for every
                    # question in that concept. Reuse the last known item.
                    item = concept_items[idx] if idx < len(concept_items) else (concept_items[-1] if concept_items else None)
                    flat.append(
                        {
                            "question": question,
                            "node": node,
                            "path": " / ".join([t for t in next_trail if t]),
                            "item": item,
                        }
                    )
            for key, value in node.items():
                if key == "questions":
                    continue
                walk(value, next_trail)
        elif isinstance(node, list):
            for item in node:
                walk(item, trail)

    walk(structure, [])
    return flat


def _normalize_signature(question: Dict[str, Any]) -> str:
    # Uniqueness should be based on the stem (not option order).
    return _normalize_question_text_for_dedupe(question.get("question", ""))


def _question_type(question: Dict[str, Any]) -> str:
    raw = str(question.get("question_type") or question.get("questionType") or "").strip().lower()
    if raw in {"open", "open_ended", "open-ended", "text", "freeform"}:
        return "open"
    if raw in {"mcq", "qcm", "multiple_choice", "multiple-choice", "choice"}:
        return "mcq"
    options = question.get("options") or []
    if isinstance(options, list) and len(options) > 0:
        return "mcq"
    return "open"


def _is_vague(question_text: str) -> bool:
    q = (question_text or "").strip().lower()
    if len(q.split()) < 5:
        return True
    for prefix in _VAGUE_PREFIXES:
        if q.startswith(prefix):
            return True
    return False


def _is_grounded(question: Dict[str, Any], item: Optional[Dict[str, Any]]) -> bool:
    if not item:
        return False
    mc = item.get("mini_concept") or {}
    keywords = mc.get("keywords") or []
    evidence = mc.get("source_evidence") or mc.get("sourceEvidence") or []
    if not isinstance(keywords, list):
        keywords = [str(keywords)]
    if not isinstance(evidence, list):
        evidence = [str(evidence)]
    text = " ".join(
        [
            str(question.get("question", "")),
            str(question.get("correct_answer") or question.get("answer") or ""),
        ]
    )
    text_tokens = _tokenize(text)
    keyword_tokens = _tokenize(" ".join([str(k) for k in keywords]))
    evidence_tokens = _tokenize(" ".join([str(e) for e in evidence]))
    if not keyword_tokens and not evidence_tokens:
        return True
    if keyword_tokens and text_tokens.intersection(keyword_tokens):
        return True
    if evidence_tokens and text_tokens.intersection(evidence_tokens):
        return True
    return False


def review_questions(state: PipelineState, log_fn: Optional[Callable[[str], None]] = None) -> dict:
    start = time.time()
    state.question_review_attempts += 1
    state.question_missing_items = []
    state.questions_missing = 0
    state.review_notes = None

    path = Path(state.paths.get("quiz_json", ""))
    if not path.exists():
        state.question_review_failed = True
        state.last_error = "Quiz JSON not found for review."
        record_step(
            state,
            step_name="Review questions",
            duration_seconds=round(time.time() - start, 2),
            status="failed",
            error=state.last_error,
        )
        raise PipelineStepError(state.last_error, state)

    try:
        structure = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise PipelineStepError(f"Unable to read quiz JSON: {exc}", state)
    target = state.question_target or 0
    required = int(state.question_limit or 0) or target
    selected_items = _select_items(structure, target)
    if target and not selected_items:
        raise PipelineStepError("No selectable mini-concepts for review.", state)
    flat = _flatten_with_items(structure, selected_items)

    flat_payload = [{"question": f["question"], "path": f["path"]} for f in flat]
    reviewer = load_reviewer_module()

    cached_path = None
    review_result: Dict[str, Any]
    if cache_enabled(state.env):
        payload_bytes = json.dumps(flat_payload, ensure_ascii=False, sort_keys=True).encode("utf-8", errors="ignore")
        key = hash_bytes(
            state.model.encode(),
            PROMPT_VERSIONS["review_questions"].encode(),
            payload_bytes,
        )
        cached_path = cache_path(state.job_dir, "review_questions", key, ".json", env=state.env)
        cached = read_cached(cached_path, env=state.env)
        if cached is not None:
            try:
                review_result = json.loads(cached.decode("utf-8"))
            except Exception:
                review_result = {}
        else:
            review_result = reviewer.review_questions(flat_payload, state.api_key, state.model, timeout=300)
            try:
                write_cached(cached_path, json.dumps(review_result, ensure_ascii=False).encode("utf-8"), env=state.env)
            except Exception:
                pass
    else:
        review_result = reviewer.review_questions(flat_payload, state.api_key, state.model, timeout=300)
    invalid_raw = review_result.get("invalid_indices") or []
    if not isinstance(invalid_raw, list):
        invalid_raw = []
    llm_invalid: Set[int] = set()
    for raw in invalid_raw:
        try:
            llm_invalid.add(int(raw))
        except Exception:
            continue
    notes = str(review_result.get("notes", "OK") or "OK")

    # Additional validation: duplicates, vagueness, grounding, options.
    seen_sigs: Dict[str, int] = {}
    vague_count = 0
    ungrounded_count = 0
    bad_option_label_count = 0
    hard_invalid: Set[int] = set()
    soft_reasons: Dict[int, int] = {}  # idx -> weight (higher = more removable)
    legacy_for_options = load_structure_module()
    for idx, entry in enumerate(flat):
        question = entry.get("question") or {}
        if not isinstance(question, dict):
            hard_invalid.add(idx)
            continue
        q_text = str(question.get("question", "")).strip()
        if not q_text:
            hard_invalid.add(idx)
            continue

        q_type = _question_type(question)
        sig = _normalize_signature(question)
        # Prefer no repeated questions, but treat duplicates as "soft" so we can
        # still satisfy the user-requested question_limit when the bank is thin.
        if sig and sig in seen_sigs:
            soft_reasons[idx] = max(soft_reasons.get(idx, 0), 2)
        else:
            seen_sigs[sig] = idx
        options = question.get("options") or []
        correct = question.get("correct_answer") or question.get("answer") or ""

        if q_type == "open":
            if not str(correct).strip():
                hard_invalid.add(idx)
                continue
            if _is_vague(q_text):
                vague_count += 1
            if not _is_grounded(question, entry.get("item")):
                ungrounded_count += 1
            continue

        needs_repair = (not isinstance(options, list)) or (isinstance(options, list) and len(options) != 4)
        if not needs_repair:
            options_norm = [str(o).strip() for o in options]
            correct_norm = str(correct).strip()
            if correct_norm and correct_norm not in options_norm:
                needs_repair = True

        if needs_repair:
            try:
                repaired = legacy_for_options.ensure_options(
                    [{"question": q_text, "options": options, "correct_answer": correct}]
                )
            except Exception:
                repaired = []
            if repaired:
                q0 = repaired[0]
                question["question"] = str(q0.get("question") or q_text).strip()
                question["options"] = q0.get("options") or []
                question["correct_answer"] = str(q0.get("correct_answer") or "").strip()
                options = question.get("options") or []
                correct = question.get("correct_answer") or ""
            else:
                hard_invalid.add(idx)
                continue

        if not isinstance(options, list) or len(options) != 4:
            hard_invalid.add(idx)
            continue
        if len(set([str(o) for o in options])) != len(options):
            soft_reasons[idx] = max(soft_reasons.get(idx, 0), 1)
        options_norm = [str(o).strip() for o in options]
        correct_norm = str(correct).strip()
        if correct_norm not in options_norm:
            hard_invalid.add(idx)
            continue
        # Normalize correct_answer to match an existing option exactly.
        try:
            match_idx = options_norm.index(correct_norm)
            question["correct_answer"] = options[match_idx]
        except Exception:
            pass

        if _is_vague(q_text):
            vague_count += 1

        if not _is_grounded(question, entry.get("item")):
            ungrounded_count += 1

        for opt in options:
            opt_text = str(opt).strip().lower()
            if opt_text.startswith("choice ") or opt_text.startswith("option "):
                bad_option_label_count += 1
                soft_reasons[idx] = max(soft_reasons.get(idx, 0), 1)

    # Fold LLM review suggestions into soft reasons with highest priority.
    for idx in list(llm_invalid):
        if idx < 0 or idx >= len(flat):
            llm_invalid.discard(idx)
            continue
        soft_reasons[idx] = max(soft_reasons.get(idx, 0), 3)

    # Decide which soft invalidations we can afford while still meeting required count.
    base_count = len(flat) - len(hard_invalid)
    if base_count < required:
        chosen_soft_to_remove: Set[int] = set()
    else:
        allowed_soft_removals = max(0, base_count - required)
        ranked = sorted(soft_reasons.items(), key=lambda kv: (-kv[1], kv[0]))
        chosen_soft_to_remove = set([idx for idx, _w in ranked[:allowed_soft_removals]])

    invalid_indices = sorted(set(hard_invalid).union(chosen_soft_to_remove))

    extras: list[str] = []
    if vague_count:
        extras.append(f"vague={vague_count}")
    if ungrounded_count:
        extras.append(f"ungrounded={ungrounded_count}")
    if bad_option_label_count:
        extras.append(f"option_labels={bad_option_label_count}")
    if llm_invalid:
        extras.append(f"llm_suggested={len(llm_invalid)}")
    if soft_reasons and chosen_soft_to_remove and len(chosen_soft_to_remove) < len(soft_reasons):
        extras.append(f"kept_soft={len(soft_reasons) - len(chosen_soft_to_remove)}")
    suffix = f" ({', '.join(extras)})" if extras else ""
    state.review_notes = (notes if notes else "OK") + suffix

    # Remove invalid questions from structure.
    if invalid_indices:
        legacy = load_structure_module()
        simple_flat = [{"question": f["question"], "node": f["node"]} for f in flat]
        legacy.remove_invalid_questions_from_flat(simple_flat, invalid_indices)

    # Determine missing items after removal.
    remaining_keys = set()
    for idx, entry in enumerate(flat):
        if idx in invalid_indices:
            continue
        item = entry.get("item")
        if isinstance(item, dict):
            remaining_keys.add(_item_key_tuple(_item_key(item)))

    missing_keys: List[Dict[str, str]] = []
    for item in selected_items:
        key = _item_key(item)
        if _item_key_tuple(key) not in remaining_keys:
            missing_keys.append(key)

    current_count = len(flat) - len(invalid_indices)
    # Hard requirement: we must be able to deliver at least the user-requested
    # question_limit. The pipeline may generate a larger internal "bank" (target),
    # but failure to reach the bank size should not fail the whole job if the
    # requested question_limit can still be satisfied.
    state.questions_missing = max(0, int(required or 0) - current_count)
    state.question_review_failed = bool(state.questions_missing)

    # Build a regeneration plan that aims to reach the requested target count.
    # We prefer "missing" mini-concepts first, then add more items (possibly
    # repeating) to compensate if the reviewer removed many questions.
    regen_targets: List[Dict[str, str]] = []
    if state.questions_missing > 0:
        # Generate a small buffer above the minimum missing count. Some regenerated
        # questions can still be rejected as hard-invalid (e.g., duplicate stems,
        # broken options). Buffering reduces repeated failures.
        buffer = max(1, int(round(state.questions_missing * 0.5)))
        regen_needed = int(state.questions_missing) + buffer

        # Count how many questions exist per selected mini-concept.
        counts_by_key: Dict[tuple[str, str, str], int] = {}
        for item in selected_items:
            concept_ref = item.get("concept_ref")
            if not isinstance(concept_ref, dict):
                continue
            questions = concept_ref.get("questions") or []
            key = _item_key(item)
            counts_by_key[_item_key_tuple(key)] = len(questions) if isinstance(questions, list) else 0

        # Start with truly missing keys (0 questions after removals).
        regen_targets.extend(missing_keys)

        # If we still need more, pick from the lowest-count items (allow repeats).
        if len(regen_targets) < regen_needed:
            sortable: List[tuple[int, Dict[str, str]]] = []
            for item in selected_items:
                key = _item_key(item)
                key_tuple = _item_key_tuple(key)
                sortable.append((counts_by_key.get(key_tuple, 0), key))
            sortable.sort(key=lambda pair: pair[0])
            if sortable:
                idx = 0
                while len(regen_targets) < regen_needed:
                    regen_targets.append(sortable[idx % len(sortable)][1])
                    idx += 1

    state.question_missing_items = regen_targets

    # Persist updated quiz after removals.
    path.write_text(json.dumps(structure, ensure_ascii=False, indent=2), encoding="utf-8")

    if state.question_review_failed:
        error = (
            f"Reviewer flagged {len(invalid_indices)} question(s); "
            f"missing {state.questions_missing}/{required} (bank target {target})."
        )
        state.last_error = error
        if log_fn:
            log_fn(error)
        # Hard requirement: deliver at least the requested question_limit.
        # If we can't regenerate after the configured number of review attempts,
        # fail the pipeline so the UI can retry rather than silently returning a
        # smaller quiz.
        if state.question_review_attempts >= state.question_review_max:
            record_step(
                state,
                step_name="Review questions",
                duration_seconds=round(time.time() - start, 2),
                status="failed",
                error=error,
            )
            raise PipelineStepError(error, state)

        record_step(
            state,
            step_name="Review questions",
            duration_seconds=round(time.time() - start, 2),
            status="failed",
            error=error,
        )
    else:
        evidence_path_str = state.paths.get("evidence_json")
        if evidence_path_str:
            try:
                evidence_payload = {
                    "version": 1,
                    "questions": [],
                }
                for idx, entry in enumerate(flat):
                    if idx in invalid_indices:
                        continue
                    question = entry.get("question") or {}
                    if not isinstance(question, dict):
                        continue
                    qid = str(question.get("id") or "").strip()
                    if not qid:
                        qid = str(question.get("question") or "").strip()
                    item = entry.get("item") or {}
                    mc = (item.get("mini_concept") or {}) if isinstance(item, dict) else {}
                    evidence = mc.get("source_evidence") or mc.get("sourceEvidence") or []
                    if not isinstance(evidence, list):
                        evidence = [evidence]
                    evidence_payload["questions"].append(
                        {
                            "id": qid or None,
                            "question": str(question.get("question") or "").strip(),
                            "position": str(entry.get("path") or "").strip(),
                            "mini_concept_title": str(mc.get("title") or "").strip(),
                            "evidence": [str(e).strip() for e in evidence if str(e).strip()],
                        }
                    )

                Path(evidence_path_str).write_text(
                    json.dumps(evidence_payload, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                if log_fn:
                    log_fn(f"Wrote evidence sidecar: {evidence_path_str}")
            except Exception as exc:  # noqa: BLE001
                if log_fn:
                    log_fn(f"Warning: failed to write evidence sidecar: {exc}")

        if log_fn:
            log_fn("Reviewer approved all questions.")
        record_step(
            state,
            step_name="Review questions",
            duration_seconds=round(time.time() - start, 2),
            status="success",
        )

    return model_dump_safe(state)
