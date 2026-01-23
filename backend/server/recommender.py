from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from server.legacy_loader import load_module


class LegacyEngines:
    def __init__(self, backend_dir: Path):
        self._backend_dir = backend_dir
        self._answer = None
        self._mastery = None
        self._recommender = None

    def _load_answer(self):
        if self._answer is None:
            self._answer = load_module(self._backend_dir / "answers evaluation" / "answer_evaluator.py", "answer_evaluator")
        return self._answer

    def _load_mastery(self):
        if self._mastery is None:
            self._mastery = load_module(self._backend_dir / "answers evaluation" / "mastery_scorer.py", "mastery_scorer")
        return self._mastery

    def _load_recommender(self):
        if self._recommender is None:
            self._recommender = load_module(
                self._backend_dir / "questions recommander" / "question_recommender.py",
                "question_recommender",
            )
        return self._recommender

    def evaluate(
        self,
        *,
        question: str,
        correct_answer: str,
        student_answer: str,
        time_taken_seconds: float,
        expected_time_seconds: float,
        difficulty: str,
        position: str,
        question_type: Optional[str] = None,
        question_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        mod = self._load_answer()
        out = mod.evaluate_answer(
            question=question,
            correct_answer=correct_answer,
            student_answer=student_answer,
            time_taken=time_taken_seconds,
            expected_time=expected_time_seconds,
            difficulty=difficulty,
            position=position,
            question_type=question_type,
        )
        if question_id:
            out["question_id"] = question_id
        return out

    def mastery(self, evaluation: Dict[str, Any]) -> Dict[str, Any]:
        mod = self._load_mastery()
        return mod.calculate_mastery(evaluation)

    def recommend(
        self,
        *,
        quiz: Dict[str, Any],
        evaluation: Dict[str, Any],
        mastery: Optional[Dict[str, Any]],
        exclude_questions: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        mod = self._load_recommender()
        return mod.recommend_question(
            quiz,
            evaluation,
            mastery,
            None,
            exclude_questions=exclude_questions or [],
        )

    def first_question(self, *, quiz: Dict[str, Any], exclude_questions: Optional[List[str]] = None) -> Tuple[Optional[Dict[str, Any]], str]:
        mod = self._load_recommender()
        exclude_questions = exclude_questions or []
        result = mod.first_question_anywhere(quiz, set(exclude_questions), set())
        if not result:
            return None, ""
        node, q = result
        position = mod.position_for_node(quiz, node) if node else ""
        return q, position
