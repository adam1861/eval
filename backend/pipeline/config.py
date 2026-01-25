from __future__ import annotations

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
PIPELINE_DIR = REPO_ROOT / "questions_generator"
if not PIPELINE_DIR.exists():
    PIPELINE_DIR = REPO_ROOT / "questions generator"

PYTHON_EXE = sys.executable

SCRIPT_PATHS = {
    "files_to_text": PIPELINE_DIR / "files_to_text.py",
    "text_rewriter": PIPELINE_DIR / "text_rewriter.py",
    "text_to_chunks": PIPELINE_DIR / "text_to_chunks.py",
    "chunks_to_structure": PIPELINE_DIR / "chunks_to_structure.py",
    "structure_to_questions": PIPELINE_DIR / "structure_to_questions.py",
    "difficulty_assessor": PIPELINE_DIR / "difficulty_assessor.py",
    "translator": PIPELINE_DIR / "translator.py",
    "quiz_to_pdf": PIPELINE_DIR / "quiz_to_pdf.py",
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
CACHE_ENV_FLAG = "EFAIX_PIPELINE_CACHE"
CHECKPOINT_ENV_FLAG = "EFAIX_ENABLE_CHECKPOINTS"
EARLY_EXIT_ENV_FLAG = "EFAIX_ENABLE_EARLY_EXIT"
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
