from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime
from pathlib import Path
from typing import Iterable, Optional

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".txt"}


def _timestamp() -> str:
    return datetime.utcnow().strftime("%Y%m%d-%H%M%S")


def _slugify(value: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in {"-", "_"} else "-" for ch in value.strip())
    cleaned = "-".join(part for part in cleaned.split("-") if part)
    return cleaned.lower() or "job"


def _collect_sources(source: Path) -> list[Path]:
    if source.is_file():
        return [source]
    if source.is_dir():
        files = [p for p in source.iterdir() if p.suffix.lower() in SUPPORTED_EXTENSIONS]
        return sorted(files)
    raise SystemExit(f"Source path not found: {source}")


def _copy_sources(sources: Iterable[Path], dest_dir: Path) -> list[str]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    names: list[str] = []
    for src in sources:
        target = dest_dir / src.name
        if src.resolve() != target.resolve():
            shutil.copy2(src, target)
        names.append(target.name)
    return names


def _read_source_text(job_dir: Path, file_names: list[str]) -> str:
    chunks: list[str] = []
    for name in file_names:
        path = job_dir / name
        if path.suffix.lower() == ".txt":
            try:
                chunks.append(path.read_text(encoding="utf-8", errors="ignore"))
            except Exception:
                continue
    return "\n\n".join([c.strip() for c in chunks if c.strip()])


def _build_demo_quiz(text: str, title: str, question_limit: int) -> dict:
    # Deterministic, low-effort quiz builder for demo mode (no API key).
    sentences = [s.strip() for s in text.replace("\n", " ").split(".") if s.strip()]
    if not sentences:
        sentences = ["Eval content recap."]

    max_q = max(1, min(question_limit, 5))
    questions = []
    for idx in range(max_q):
        statement = sentences[idx % len(sentences)]
        correct = statement if statement.endswith(".") else statement + "."
        distractor = sentences[(idx + 1) % len(sentences)]
        distractor = distractor if distractor.endswith(".") else distractor + "."
        options = [correct, distractor, "None of the above."]
        questions.append(
            {
                "id": f"demo-{idx+1}",
                "question": "Which statement best matches the material?",
                "options": options,
                "correct_answer": correct,
                "difficulty": "medium",
            }
        )

    return {
        "title": title,
        "questions": questions,
    }


def _write_json(path: Path, payload: dict) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the Eval quiz pipeline in one command.")
    parser.add_argument("--source", required=True, help="Source file or directory (pdf/docx/pptx/txt).")
    parser.add_argument("--job-dir", help="Job output directory (defaults to Model/jobs/<timestamp>).")
    parser.add_argument("--output-dir", help="Directory for quiz.json and quiz.pdf (defaults to job dir).")
    parser.add_argument("--model", default="qwen-3-32b")
    parser.add_argument("--api-key", default=os.environ.get("CEREBRAS_API_KEY"))
    parser.add_argument("--question-limit", type=int, default=10)
    parser.add_argument("--raw-bank-questions", type=int, default=60)
    parser.add_argument("--quiz-language", default=None)
    parser.add_argument("--include-difficulty", action="store_true")
    parser.add_argument("--question-type", default="mcq")
    parser.add_argument("--mcq-ratio", type=int, default=None)
    parser.add_argument("--question-review-max", type=int, default=None)
    parser.add_argument("--topics", default="", help="Comma-separated goal topics for structure focus.")
    parser.add_argument("--demo", action="store_true", help="Run without LLM calls (requires ALLOW_DEMO=true).")
    parser.add_argument("--quiet", action="store_true", help="Suppress pipeline logs and emit only JSON.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    source = Path(args.source).expanduser().resolve()
    sources = _collect_sources(source)
    if not sources:
        raise SystemExit("No supported source files found.")

    job_root = Path(args.job_dir).expanduser().resolve() if args.job_dir else (REPO_ROOT / "jobs" / f"{_timestamp()}-{_slugify(sources[0].stem)}")
    job_root.mkdir(parents=True, exist_ok=True)
    source_names = _copy_sources(sources, job_root)

    output_dir = Path(args.output_dir).expanduser().resolve() if args.output_dir else job_root
    output_dir.mkdir(parents=True, exist_ok=True)
    quiz_json_path = output_dir / "quiz.json"
    quiz_pdf_path = output_dir / "quiz.pdf"

    env = dict(os.environ)
    if args.topics:
        env["EVAL_GOALS_TOPICS"] = args.topics

    allow_demo = str(os.environ.get("ALLOW_DEMO") or "").lower() in {"1", "true", "yes"}
    if args.demo and not allow_demo:
        raise SystemExit("Demo mode is disabled. Set ALLOW_DEMO=true to enable it.")

    if args.demo:
        text = _read_source_text(job_root, source_names)
        if not text:
            text = "Eval content summary."
        quiz = _build_demo_quiz(text, title=f"Quiz: {sources[0].stem}", question_limit=args.question_limit)
        _write_json(quiz_json_path, quiz)
        # Generate PDF from the same JSON
        pdf_path = None
        try:
            import importlib.util

            quiz_to_pdf_path = REPO_ROOT / "questions_generator" / "quiz_to_pdf.py"
            if not quiz_to_pdf_path.exists():
                quiz_to_pdf_path = REPO_ROOT / "questions generator" / "quiz_to_pdf.py"
            spec = importlib.util.spec_from_file_location("quiz_to_pdf", str(quiz_to_pdf_path))
            if not spec or not spec.loader:
                raise RuntimeError("quiz_to_pdf module not found")
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)  # type: ignore[attr-defined]
            create_pdf_quiz = getattr(module, "create_pdf_quiz", None)
            if not callable(create_pdf_quiz):
                raise RuntimeError("create_pdf_quiz not available")
            create_pdf_quiz(str(quiz_json_path), str(quiz_pdf_path), limit=args.question_limit)
            pdf_path = str(quiz_pdf_path)
        except Exception as exc:
            print(f"PDF generation skipped: {exc}")
        payload = {"status": "demo", "quiz_json": str(quiz_json_path), "quiz_pdf": pdf_path}
        print(f"__EVAL_JSON__{json.dumps(payload)}")
        return

    if not args.api_key:
        raise SystemExit("Missing API key. Set CEREBRAS_API_KEY or pass --api-key.")

    from pipeline.graph import run_pipeline_graph
    from pipeline.state import create_pipeline_state

    paths = {
        "raw_text": str(job_root / "merged_raw.txt"),
        "cleaned_text": str(job_root / "merged_cleaned.txt"),
        "text": str(job_root / "merged_cleaned.txt"),
        "chunks": str(job_root / "chunks.json"),
        "structure": str(job_root / "structure.json"),
        "quiz_json": str(quiz_json_path),
        "quiz_pdf": str(quiz_pdf_path),
        "evidence_json": str(job_root / "evidence.json"),
    }

    state = create_pipeline_state(
        job_id=_slugify(job_root.name),
        job_dir=str(job_root),
        source_files=source_names,
        api_key=args.api_key,
        model=args.model,
        include_difficulty=args.include_difficulty,
        quiz_language=args.quiz_language,
        question_limit=args.question_limit,
        raw_bank_questions=args.raw_bank_questions,
        question_type=args.question_type,
        mcq_ratio=args.mcq_ratio,
        paths=paths,
        env=env,
        cwd=str(job_root),
        question_review_max=args.question_review_max,
    )

    log_fn = None if args.quiet else print
    final_state = run_pipeline_graph(state, log_fn=log_fn)
    payload = {
        "status": final_state.metrics.status or "success",
        "quiz_json": str(quiz_json_path),
        "quiz_pdf": str(quiz_pdf_path) if Path(quiz_pdf_path).exists() else None,
        "job_dir": str(job_root),
    }
    print(f"__EVAL_JSON__{json.dumps(payload)}")


if __name__ == "__main__":
    main()
