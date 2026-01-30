from __future__ import annotations

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PIPELINE_DIR = REPO_ROOT / "questions_generator"
if not PIPELINE_DIR.exists():
    PIPELINE_DIR = REPO_ROOT / "questions generator"

PYTHON_EXE = sys.executable


def _resolve_script(filename: str) -> Path:
    """
    Resolve a legacy generator script path in a cross-platform way.

    Render runs on Linux (case-sensitive). Some historical repos had scripts with
    mixed-case extensions (e.g. *.Py). To avoid "Missing pipeline scripts"
    failures, we resolve by case-insensitive filename match when needed.
    """
    path = PIPELINE_DIR / filename
    if path.exists():
        return path
    try:
        target = filename.lower()
        for candidate in PIPELINE_DIR.iterdir():
            if candidate.name.lower() == target:
                return candidate
    except Exception:
        pass
    return path


SCRIPT_PATHS = {
    "files_to_text": _resolve_script("files_to_text.py"),
    "text_rewriter": _resolve_script("text_rewriter.py"),
    "text_to_chunks": _resolve_script("text_to_chunks.py"),
    "chunks_to_structure": _resolve_script("chunks_to_structure.py"),
    "structure_to_questions": _resolve_script("structure_to_questions.py"),
    "difficulty_assessor": _resolve_script("difficulty_assessor.py"),
    "translator": _resolve_script("translator.py"),
    "quiz_to_pdf": _resolve_script("quiz_to_pdf.py"),
}


def validate_script_paths() -> list[Path]:
    missing: list[Path] = []
    for path in SCRIPT_PATHS.values():
        if not path.exists():
            missing.append(path)
    return missing

DEFAULT_RAW_BANK_QUESTIONS = 60
DEFAULT_MAX_MINI_CONCEPTS = 120
DEFAULT_VALIDATION_MAX = 2
DEFAULT_REPAIR_MAX = 2
# Review/regeneration attempts. Keeping this higher reduces user-facing "missing questions"
# failures when the reviewer removes a few hard-invalid questions.
DEFAULT_REVIEW_MAX = 4
CACHE_ENV_FLAG = "EVAL_PIPELINE_CACHE"
CHECKPOINT_ENV_FLAG = "EVAL_ENABLE_CHECKPOINTS"
EARLY_EXIT_ENV_FLAG = "EVAL_ENABLE_EARLY_EXIT"
PROMPT_VERSIONS = {
    "extract_text": "v1",
    "rewrite_text": "v1",
    "chunk_text": "v1",
    "structure_text": "v1",
    "generate_questions": "v3",
    "annotate_difficulty": "v1",
    "translate_quiz": "v1",
    "review_questions": "v1",
}
