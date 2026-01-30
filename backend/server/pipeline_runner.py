from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

try:
    from server.supabase_storage import SupabaseStorageClient, parse_sb_uri
except Exception:  # pragma: no cover
    SupabaseStorageClient = None  # type: ignore[assignment]
    parse_sb_uri = None  # type: ignore[assignment]


def _parse_int_env(name: str, default: int, *, min_value: int = 1, max_value: int = 8) -> int:
    raw = str(os.environ.get(name) or "").strip()
    if not raw:
        return default
    try:
        value = int(float(raw))
    except (TypeError, ValueError):
        return default
    return max(min_value, min(max_value, value))


def _env_bool(name: str, default: bool = False) -> bool:
    raw = str(os.environ.get(name) or "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "y", "on"}


def _normalize_question_type(raw: Any, *, default: str = "mcq") -> str:
    value = str(raw or "").strip().lower()
    if value in {"mcq", "qcm", "multiple_choice", "multiple-choice", "choice"}:
        return "mcq"
    if value in {"open", "open_ended", "open-ended", "text", "freeform"}:
        return "open"
    if value in {"mixed", "mix", "hybrid", "combo"}:
        return "mixed"
    return default


def _normalize_mcq_ratio(raw: Any) -> Optional[int]:
    if raw is None:
        return None
    try:
        ratio = int(float(raw))
    except (TypeError, ValueError):
        return None
    return max(0, min(100, ratio))


def _resolve_question_mix(question_type: str, mcq_ratio: Optional[int]) -> tuple[str, Optional[int]]:
    if question_type == "open":
        return "open", 0
    if question_type == "mixed":
        ratio = 50 if mcq_ratio is None else mcq_ratio
        return "mixed", max(0, min(100, ratio))
    return "mcq", 100 if mcq_ratio is None else max(0, min(100, mcq_ratio))


GEN_MAX_WORKERS = _parse_int_env("EVAL_GENERATION_MAX_WORKERS", 1, min_value=1, max_value=4)
GEN_QUEUE_LIMIT = _parse_int_env("EVAL_GENERATION_QUEUE_LIMIT", 3, min_value=1, max_value=20)
STORE_PIPELINE_LOGS = _env_bool("EVAL_PIPELINE_STORE_LOGS", default=False)

EXECUTOR = ThreadPoolExecutor(max_workers=GEN_MAX_WORKERS, thread_name_prefix="Eval-gen")
_JOB_LOCK = None
_JOB_PENDING = 0
_JOB_RUNNING = 0


def _write_uploads(job_dir: Path, files: List[Tuple[str, bytes]]) -> List[str]:
    job_dir.mkdir(parents=True, exist_ok=True)
    basenames: List[str] = []
    for filename, content in files:
        safe = Path(filename).name
        out = job_dir / safe
        out.write_bytes(content)
        basenames.append(safe)
    return basenames


SUPPORTED_UPLOAD_EXTS = {".pdf", ".pptx", ".docx"}


def _upload_content_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        return "application/pdf"
    if ext == ".pptx":
        return "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    if ext == ".docx":
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    return "application/octet-stream"


def _find_existing_uploads(job_dir: Path) -> List[Tuple[str, bytes]]:
    files: List[Tuple[str, bytes]] = []
    if not job_dir.exists():
        return files
    for path in sorted(job_dir.iterdir()):
        if not path.is_file():
            continue
        if path.suffix.lower() not in SUPPORTED_UPLOAD_EXTS:
            continue
        files.append((path.name, path.read_bytes()))
    return files


def decode_files_payload(payload: Dict[str, Any], *, allow_empty: bool = False, job_dir: Optional[Path] = None) -> List[Tuple[str, bytes]]:
    """
    Supports:
    - { pdfBase64: "...", title: "name.pdf" }
    - { files: [{ name, base64 }] }
    """
    files: List[Tuple[str, bytes]] = []
    if isinstance(payload.get("files"), list):
        for item in payload["files"]:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or item.get("filename") or "upload.bin")
            sb_uri = item.get("sb_uri") or item.get("uri") or item.get("sbUri")
            key = item.get("key") or item.get("object_key")
            bucket = item.get("bucket") or item.get("bucket_id") or item.get("bucketId")
            if isinstance(sb_uri, str) and sb_uri.strip():
                if SupabaseStorageClient is None or parse_sb_uri is None:
                    raise ValueError("Supabase Storage not available for sb:// file reference")
                client = SupabaseStorageClient.from_env()
                if client is None:
                    raise ValueError("Supabase Storage not configured on server")
                bkt, obj_key = parse_sb_uri(sb_uri.strip())
                files.append((name, client.download_bytes(bucket=bkt, key=obj_key)))
                continue
            if isinstance(key, str) and key.strip():
                if SupabaseStorageClient is None:
                    raise ValueError("Supabase Storage not available for storage key reference")
                client = SupabaseStorageClient.from_env()
                if client is None:
                    raise ValueError("Supabase Storage not configured on server")
                bkt = str(bucket or os.environ.get("EVAL_STORAGE_BUCKET") or "Eval-artifacts").strip()
                files.append((name, client.download_bytes(bucket=bkt, key=key.strip())))
                continue
            b64 = item.get("base64")
            if not isinstance(b64, str) or not b64.strip():
                continue
            files.append((name, base64.b64decode(b64)))
    pdf_b64 = payload.get("pdfBase64")
    if isinstance(pdf_b64, str) and pdf_b64.strip():
        name = str(payload.get("title") or "upload.pdf")
        files.append((name, base64.b64decode(pdf_b64)))
    if not files and allow_empty and job_dir is not None:
        files = _find_existing_uploads(job_dir)
    if not files:
        raise ValueError("No files provided")
    return files


def build_paths(job_dir: Path) -> Dict[str, str]:
    raw_text = job_dir / "merged_raw.txt"
    cleaned_text = job_dir / "cleaned_text.txt"
    chunks = job_dir / "chunks.json"
    structure = job_dir / "structure.json"
    quiz_json = job_dir / "quiz.json"
    quiz_pdf = job_dir / "quiz.pdf"
    return {
        "raw_text": str(raw_text),
        "cleaned_text": str(cleaned_text),
        "text": str(cleaned_text),
        "chunks": str(chunks),
        "structure": str(structure),
        "quiz_json": str(quiz_json),
        "quiz_pdf": str(quiz_pdf),
    }


def _seed_quiz_payload(payload: Dict[str, Any]) -> Tuple[Optional[Any], Optional[str]]:
    seed_obj = payload.get("seedQuizJson") or payload.get("seed_quiz_json")
    seed_path = payload.get("seedQuizJsonPath") or payload.get("seed_quiz_json_path")
    seed_path = str(seed_path).strip() if isinstance(seed_path, str) and seed_path.strip() else None
    return seed_obj, seed_path


def _load_seed_quiz_json(*, seed_obj: Any, seed_path: Optional[str]) -> Dict[str, Any]:
    if isinstance(seed_obj, dict):
        return seed_obj
    if isinstance(seed_obj, str) and seed_obj.strip():
        try:
            parsed = json.loads(seed_obj)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

    if not seed_path:
        raise ValueError("seed quiz json missing")

    if seed_path.startswith("sb://"):
        if SupabaseStorageClient is None or parse_sb_uri is None:
            raise ValueError("Supabase Storage not available for sb:// seed quiz reference")
        client = SupabaseStorageClient.from_env()
        if client is None:
            raise ValueError("Supabase Storage not configured on server")
        bucket, key = parse_sb_uri(seed_path)
        raw = client.download_bytes(bucket=bucket, key=key)
        parsed = json.loads(raw.decode("utf-8"))
        if not isinstance(parsed, dict):
            raise ValueError("seed quiz json must be a JSON object")
        return parsed

    file_path = Path(seed_path)
    if not file_path.exists():
        raise ValueError(f"Seed quiz json path not found: {seed_path}")
    parsed = json.loads(file_path.read_text(encoding="utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError("seed quiz json must be a JSON object")
    return parsed


def _collect_seed_text(structure: Any) -> str:
    parts: List[str] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for key in ("title", "name", "summary", "description"):
                val = node.get(key)
                if isinstance(val, str) and val.strip():
                    parts.append(val.strip())
            keywords = node.get("keywords") or []
            if isinstance(keywords, list):
                for kw in keywords:
                    s = str(kw).strip()
                    if s:
                        parts.append(s)
            for mc in node.get("mini_concepts") or []:
                if not isinstance(mc, dict):
                    continue
                for key in ("title", "summary"):
                    val = mc.get(key)
                    if isinstance(val, str) and val.strip():
                        parts.append(val.strip())
                keywords = mc.get("keywords") or []
                if isinstance(keywords, list):
                    for kw in keywords:
                        s = str(kw).strip()
                        if s:
                            parts.append(s)
                evidence = mc.get("source_evidence") or mc.get("sourceEvidence") or []
                if not isinstance(evidence, list):
                    evidence = [evidence]
                for ev in evidence:
                    s = str(ev).strip()
                    if s:
                        parts.append(s)
            for k, v in node.items():
                if k in {"questions"}:
                    continue
                walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(structure)
    return "\n\n".join(parts)


def _count_mini_concepts(structure: Any) -> int:
    count = 0

    def walk(node: Any) -> None:
        nonlocal count
        if isinstance(node, dict):
            mini_concepts = node.get("mini_concepts")
            if isinstance(mini_concepts, list):
                count += sum(1 for mc in mini_concepts if isinstance(mc, dict))
            for k, v in node.items():
                if k in {"questions", "mini_concepts"}:
                    continue
                walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(structure)
    return count


def _run_seed_pipeline(state, *, log_fn: Optional[Callable[[str], None]] = None):
    from pipeline.nodes.annotate_difficulty import annotate_difficulty
    from pipeline.nodes.detect_language import detect_language_node
    from pipeline.nodes.generate_questions import generate_questions
    from pipeline.nodes.regenerate_questions import regenerate_questions
    from pipeline.nodes.render_pdf import render_pdf
    from pipeline.nodes.repair_quiz import repair_quiz
    from pipeline.nodes.review_questions import review_questions
    from pipeline.nodes.translate_quiz import translate_quiz
    from pipeline.nodes.validate_quiz import validate_quiz
    from pipeline.state import PipelineMetrics, iso_utc_now

    try:
        detect_language_node(state, log_fn=log_fn)

        generate_questions(state, log_fn=log_fn)

        while True:
            validate_quiz(state, log_fn=log_fn)
            if not getattr(state, "quiz_validation_failed", False):
                break
            if getattr(state, "quiz_regen_required", False):
                generate_questions(state, log_fn=log_fn)
            else:
                repair_quiz(state, log_fn=log_fn)

        while True:
            review_questions(state, log_fn=log_fn)
            if not getattr(state, "question_review_failed", False):
                break
            regenerate_questions(state, log_fn=log_fn)

        if getattr(state, "include_difficulty", False):
            annotate_difficulty(state, log_fn=log_fn)
        translate_quiz(state, log_fn=log_fn)
        render_pdf(state, log_fn=log_fn)

        if isinstance(state.metrics, PipelineMetrics):
            state.metrics.completed_at = iso_utc_now()
            state.metrics.status = "success"
            state.metrics.duration_seconds = round(sum(step.duration_seconds for step in state.metrics.steps), 2)
        return state
    except PipelineStepError:
        if isinstance(getattr(state, "metrics", None), PipelineMetrics):
            state.metrics.completed_at = iso_utc_now()
            state.metrics.status = "failed"
            state.metrics.duration_seconds = round(sum(step.duration_seconds for step in state.metrics.steps), 2)
        raise


def compute_quality(quiz: Any) -> Dict[str, Any]:
    concept_dist: Dict[str, int] = {}
    diff_dist: Dict[str, int] = {}
    total = 0

    def walk(node: Any, trail: List[str]) -> None:
        nonlocal total
        if isinstance(node, dict):
            title = node.get("title") or node.get("name")
            next_trail = trail + ([str(title)] if title else [])
            questions = node.get("questions")
            if isinstance(questions, list):
                concept = next_trail[-1] if next_trail else "General"
                for q in questions:
                    if not isinstance(q, dict):
                        continue
                    total += 1
                    concept_dist[concept] = concept_dist.get(concept, 0) + 1
                    d = str(q.get("difficulty") or "unknown").strip().lower() or "unknown"
                    diff_dist[d] = diff_dist.get(d, 0) + 1
            for key, value in node.items():
                if key == "questions":
                    continue
                walk(value, next_trail)
        elif isinstance(node, list):
            for item in node:
                walk(item, trail)

    walk(quiz, [])
    # Simple heuristic quality score: penalize missing difficulty and tiny banks.
    missing_diff = diff_dist.get("unknown", 0)
    base = 85
    if total < 10:
        base -= 10
    if total < 5:
        base -= 10
    base -= min(30, int((missing_diff / max(1, total)) * 60))
    score = max(20, min(98, base))
    return {
        "quality_score": score,
        "concept_distribution": concept_dist,
        "difficulty_distribution": diff_dist,
    }


def _parse_cli_payload(stdout: str) -> Dict[str, Any]:
    markers = ("__EVAL_JSON__", "__EFAIX_JSON__")
    lines = [line.strip() for line in stdout.splitlines() if line.strip()]
    for line in lines:
        for marker in markers:
            if line.startswith(marker):
                return json.loads(line[len(marker) :])
    for line in reversed(lines):
        try:
            return json.loads(line)
        except Exception:
            continue
    raise RuntimeError("CLI pipeline did not return JSON output.")


def _run_cli_pipeline(
    *,
    job_dir: Path,
    source: Path,
    api_key: str,
    model: str,
    question_limit: int,
    raw_bank: int,
    include_difficulty: bool,
    quiz_language: Optional[str],
    topics: str,
    question_type: str,
    mcq_ratio: Optional[int],
    question_review_max: Optional[int],
    env: Dict[str, str],
) -> Dict[str, Any]:
    cli_path = Path(__file__).resolve().parents[1] / "pipeline" / "cli.py"
    cmd = [
        sys.executable,
        str(cli_path),
        "--source",
        str(source),
        "--job-dir",
        str(job_dir),
        "--output-dir",
        str(job_dir),
        "--model",
        model,
        "--question-limit",
        str(question_limit),
        "--raw-bank-questions",
        str(raw_bank),
        "--quiet",
    ]
    if api_key:
        cmd.extend(["--api-key", api_key])
    if include_difficulty:
        cmd.append("--include-difficulty")
    if quiz_language:
        cmd.extend(["--quiz-language", quiz_language])
    if topics:
        cmd.extend(["--topics", topics])
    if question_type:
        cmd.extend(["--question-type", question_type])
    if mcq_ratio is not None:
        cmd.extend(["--mcq-ratio", str(mcq_ratio)])
    if question_review_max is not None:
        cmd.extend(["--question-review-max", str(question_review_max)])

    result = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "CLI pipeline failed.")
    return _parse_cli_payload(result.stdout)


def run_generation_job(
    *,
    job_id: str,
    job_dir: Path,
    payload: Dict[str, Any],
    test_id: str,
    on_update: Callable[[str, Dict[str, Any]], None],
) -> Dict[str, Any]:
    """
    Executes the LangGraph pipeline in a background thread and updates test status via on_update.
    """
    final: Dict[str, Any] = {"status": "failed", "error": "unknown"}
    try:
        on_update(
            test_id,
            {
                "status": "processing",
                "error": None,
                **({"last_log": "Pipeline started"} if STORE_PIPELINE_LOGS else {}),
            },
        )
        seed_obj, seed_path = _seed_quiz_payload(payload)
        use_seed = bool(seed_obj) or bool(seed_path)

        basenames: List[str] = []
        if not use_seed:
            files = decode_files_payload(payload, allow_empty=True, job_dir=job_dir)
            basenames = _write_uploads(job_dir, files)

        api_key = str(payload.get("apiKey") or payload.get("api_key") or "").strip() or str(os.environ.get("CEREBRAS_API_KEY") or "").strip()
        model = str(payload.get("model") or "qwen-3-32b").strip()
        kind = str(payload.get("kind") or "practice")
        include_difficulty = bool(payload.get("includeDifficulty", True))
        quiz_language = payload.get("quizLanguage") or payload.get("quiz_language")
        question_limit = int(payload.get("questionLimit") or payload.get("limit") or 10)
        question_type = _normalize_question_type(payload.get("questionType") or payload.get("question_type"))
        mcq_ratio = _normalize_mcq_ratio(payload.get("mcqRatio") or payload.get("mcq_ratio"))
        question_type, mcq_ratio = _resolve_question_mix(question_type, mcq_ratio)
        raw_bank = payload.get("rawBankQuestions") or payload.get("raw_bank_questions")
        if raw_bank is None:
            q = max(1, int(question_limit or 1))
            if kind == "practice":
                raw_bank = min(120, max(20, q * 3))
            else:
                raw_bank = min(200, max(60, q * 3))
        raw_bank = int(raw_bank)
        # Guardrails: never allow an undersized bank that could cause thin/partial quizzes.
        raw_bank = max(raw_bank, int(question_limit or 1), 20 if kind == "practice" else 60)
        question_review_max = payload.get("questionReviewMax") or payload.get("question_review_max")
        try:
            question_review_max = int(question_review_max) if question_review_max is not None else None
        except Exception:
            question_review_max = None

        paths = build_paths(job_dir)
        env = os.environ.copy()
        if api_key:
            env["CEREBRAS_API_KEY"] = api_key
        goals = payload.get("goals") if isinstance(payload.get("goals"), dict) else {}
        topics = str(goals.get("topics") or "").strip()
        # CLI pipeline uses EVAL_* env vars internally.
        if topics:
            env.setdefault("EVAL_GOALS_TOPICS", topics)

        cache_root = Path(job_dir).parent / ".pipeline_cache"
        cache_root.mkdir(parents=True, exist_ok=True)
        env.setdefault("EVAL_PIPELINE_CACHE", "1")
        env.setdefault("EVAL_PIPELINE_CACHE_DIR", str(cache_root))
        env.setdefault("EVAL_PIPELINE_REMOTE_CACHE", "1")
        env.setdefault("EVAL_PIPELINE_REMOTE_CACHE_UPLOAD", "1")
        env.setdefault("EVAL_PIPELINE_REMOTE_CACHE_MAX_BYTES", "200000")
        env.setdefault("EVAL_PIPELINE_REMOTE_CACHE_PREFIX", "pipeline_cache")
        env.setdefault("EVAL_RENDER_PDF", "0")
        env.setdefault("EVAL_ENABLE_EARLY_EXIT", "1")
        env.setdefault("EVAL_REWRITE_MODE", "copy" if kind == "practice" else "auto")
        env.setdefault("EVAL_QUESTIONS_BATCH_SIZE", "70")
        env.setdefault("EVAL_QUESTIONS_DELAY", "0.01")
        env.setdefault("EVAL_DIFFICULTY_BATCH_SIZE", "80")
        env.setdefault("EVAL_DIFFICULTY_DELAY", "0.01")
        env.setdefault("EVAL_TRANSLATE_BATCH_SIZE", "30")
        env.setdefault("EVAL_QUESTION_TYPE", question_type)
        if mcq_ratio is not None:
            env.setdefault("EVAL_MCQ_RATIO", str(mcq_ratio))
        if "EVAL_STRUCTURE_MAX_INPUT_CHARS" not in env:
            scaled = max(30_000, min(160_000, int(raw_bank) * 1200))
            env["EVAL_STRUCTURE_MAX_INPUT_CHARS"] = str(scaled)

        # Mirror Eval env vars to EFAIX_* for the academy pipeline.
        def _mirror_env(src: str, dest: str) -> None:
            if src in env and dest not in env:
                env[dest] = env[src]

        mirror_pairs = [
            ("EVAL_PIPELINE_CACHE", "EFAIX_PIPELINE_CACHE"),
            ("EVAL_PIPELINE_CACHE_DIR", "EFAIX_PIPELINE_CACHE_DIR"),
            ("EVAL_PIPELINE_REMOTE_CACHE", "EFAIX_PIPELINE_REMOTE_CACHE"),
            ("EVAL_PIPELINE_REMOTE_CACHE_UPLOAD", "EFAIX_PIPELINE_REMOTE_CACHE_UPLOAD"),
            ("EVAL_PIPELINE_REMOTE_CACHE_MAX_BYTES", "EFAIX_PIPELINE_REMOTE_CACHE_MAX_BYTES"),
            ("EVAL_PIPELINE_REMOTE_CACHE_PREFIX", "EFAIX_PIPELINE_REMOTE_CACHE_PREFIX"),
            ("EVAL_RENDER_PDF", "EFAIX_RENDER_PDF"),
            ("EVAL_ENABLE_EARLY_EXIT", "EFAIX_ENABLE_EARLY_EXIT"),
            ("EVAL_REWRITE_MODE", "EFAIX_REWRITE_MODE"),
            ("EVAL_QUESTIONS_BATCH_SIZE", "EFAIX_QUESTIONS_BATCH_SIZE"),
            ("EVAL_QUESTIONS_DELAY", "EFAIX_QUESTIONS_DELAY"),
            ("EVAL_DIFFICULTY_BATCH_SIZE", "EFAIX_DIFFICULTY_BATCH_SIZE"),
            ("EVAL_DIFFICULTY_DELAY", "EFAIX_DIFFICULTY_DELAY"),
            ("EVAL_TRANSLATE_BATCH_SIZE", "EFAIX_TRANSLATE_BATCH_SIZE"),
            ("EVAL_STRUCTURE_MAX_INPUT_CHARS", "EFAIX_STRUCTURE_MAX_INPUT_CHARS"),
            ("EVAL_STRUCTURE_MAX_CHUNKS", "EFAIX_STRUCTURE_MAX_CHUNKS"),
            ("EVAL_GOALS_TOPICS", "EFAIX_GOALS_TOPICS"),
            ("EVAL_PIPELINE_STORE_LOGS", "EFAIX_PIPELINE_STORE_LOGS"),
            ("EVAL_USE_WORKER", "EFAIX_USE_WORKER"),
            ("EVAL_GENERATION_MAX_WORKERS", "EFAIX_GENERATION_MAX_WORKERS"),
            ("EVAL_GENERATION_QUEUE_LIMIT", "EFAIX_GENERATION_QUEUE_LIMIT"),
            ("EVAL_STORAGE_BUCKET", "EFAIX_STORAGE_BUCKET"),
        ]
        for src, dest in mirror_pairs:
            _mirror_env(src, dest)

        result_state: Dict[str, Any] = {"metrics": {"status": "success"}, "language": None}
        if use_seed:
            seed = _load_seed_quiz_json(seed_obj=seed_obj, seed_path=seed_path)
            Path(paths["quiz_json"]).write_text(json.dumps(seed, ensure_ascii=False, indent=2), encoding="utf-8")
        else:
            source_dir = job_dir
            cli_payload = _run_cli_pipeline(
                job_dir=job_dir,
                source=source_dir,
                api_key=api_key,
                model=model,
                question_limit=question_limit,
                raw_bank=raw_bank,
                include_difficulty=include_difficulty,
                quiz_language=str(quiz_language).strip().lower() if quiz_language else None,
                topics=topics,
                question_type=question_type,
                mcq_ratio=mcq_ratio,
                question_review_max=question_review_max,
                env=env,
            )
            result_state = {"metrics": {"status": cli_payload.get("status") or "success"}, "language": quiz_language}
            if cli_payload.get("quiz_json"):
                paths["quiz_json"] = str(cli_payload["quiz_json"])
            if cli_payload.get("quiz_pdf"):
                paths["quiz_pdf"] = str(cli_payload["quiz_pdf"])

        quiz_json_path = Path(paths["quiz_json"])
        quiz_obj = json.loads(quiz_json_path.read_text(encoding="utf-8")) if quiz_json_path.exists() else {}
        quality = compute_quality(quiz_obj)

        persisted_paths = None
        source_uris = None
        if SupabaseStorageClient is not None:
            client = SupabaseStorageClient.from_env()
            if client is not None:
                try:
                    pdf_path = Path(paths["quiz_pdf"])
                    if pdf_path.exists():
                        persisted_paths = persisted_paths or {}
                        persisted_paths["quiz_pdf"] = client.upload_bytes(
                            key=f"tests/{test_id}/quiz.pdf",
                            data=pdf_path.read_bytes(),
                            content_type="application/pdf",
                        )
                    if quiz_json_path.exists():
                        persisted_paths = persisted_paths or {}
                        persisted_paths["quiz_json"] = client.upload_bytes(
                            key=f"tests/{test_id}/quiz.json",
                            data=quiz_json_path.read_bytes(),
                            content_type="application/json",
                        )

                    # Persist original course uploads so Retry can work in ephemeral environments.
                    source_uris = []
                    for basename in basenames:
                        src_path = job_dir / basename
                        if not src_path.exists():
                            continue
                        source_uris.append(
                            client.upload_bytes(
                                key=f"tests/{test_id}/source/{basename}",
                                data=src_path.read_bytes(),
                                content_type=_upload_content_type(basename),
                            )
                        )
                except Exception as exc:  # noqa: BLE001
                    if STORE_PIPELINE_LOGS:
                        on_update(test_id, {"last_log": f"Supabase Storage upload failed: {exc}"})

        # Prefer persisted (sb://) paths when available; fall back to local paths in non-Supabase setups.
        quiz_json_uri = None
        if isinstance(persisted_paths, dict) and persisted_paths.get("quiz_json"):
            quiz_json_uri = persisted_paths.get("quiz_json")
        elif quiz_json_path.exists():
            quiz_json_uri = str(quiz_json_path)

        # If we couldn't produce or persist quiz.json, treat as a failed generation.
        if not quiz_json_uri:
            error = "Quiz generation failed: quiz.json missing or upload failed"
            on_update(test_id, {"status": "failed", "error": error})
            return {"status": "failed", "error": error}

        status = "pending_review" if kind == "class_test" else "ready"
        final_paths = {}
        if quiz_json_uri:
            final_paths["quiz_json"] = quiz_json_uri
        # Only advertise a PDF path if a PDF was actually generated/uploaded.
        pdf_local = Path(paths["quiz_pdf"])
        if pdf_local.exists():
            final_paths["quiz_pdf"] = paths["quiz_pdf"]
        if isinstance(persisted_paths, dict):
            final_paths.update(persisted_paths)
        on_update(
            test_id,
            {
                "status": status,
                "error": None,
                "paths": final_paths,
                "quizPdfPath": final_paths.get("quiz_pdf"),
                "quizJsonPath": final_paths.get("quiz_json"),
                "sourceFiles": source_uris,
                "sourceFileNames": basenames,
                "quality": quality,
                "review": {"notes": None, "attempts": 0},
                "pipeline": {"metrics": result_state.get("metrics"), "language": result_state.get("language")},
            },
        )
        final = {"status": status, "error": None}
    except Exception as exc:  # noqa: BLE001
        on_update(
            test_id,
            {
                "status": "failed",
                "error": f"{exc}\n{traceback.format_exc()}",
            },
        )
        final = {"status": "failed", "error": f"{exc}"}
    return final


def submit_generation_job(**kwargs) -> None:
    global _JOB_LOCK, _JOB_PENDING, _JOB_RUNNING
    if _JOB_LOCK is None:
        import threading

        _JOB_LOCK = threading.Lock()

    with _JOB_LOCK:
        if (_JOB_PENDING + _JOB_RUNNING) >= GEN_QUEUE_LIMIT:
            on_update = kwargs.get("on_update")
            test_id = kwargs.get("test_id")
            if callable(on_update) and test_id:
                try:
                    on_update(
                        str(test_id),
                        {
                            "status": "failed",
                            "error": "Server is busy (generation queue full). Please try again shortly.",
                            **({"last_log": f"Queue full (limit={GEN_QUEUE_LIMIT})."} if STORE_PIPELINE_LOGS else {}),
                        },
                    )
                except Exception:
                    pass
            return
        _JOB_PENDING += 1

    def _wrapped() -> None:
        global _JOB_PENDING, _JOB_RUNNING
        if _JOB_LOCK is None:
            run_generation_job(**kwargs)
            return
        with _JOB_LOCK:
            _JOB_PENDING = max(0, _JOB_PENDING - 1)
            _JOB_RUNNING += 1
        try:
            run_generation_job(**kwargs)
        finally:
            with _JOB_LOCK:
                _JOB_RUNNING = max(0, _JOB_RUNNING - 1)

    EXECUTOR.submit(_wrapped)
