"""
Compute a mastery score out of 100 from evaluation parameters.
"""

import argparse
import json
import sys
from typing import Any, Dict


# Mastery scoring configuration constants
CORRECTNESS_BONUS_BASE = 5.0        # Base bonus points for correct answer
CORRECTNESS_BONUS_SCALE = 3.0       # Additional points per difficulty weight unit
MIN_DIFFICULTY_WEIGHT = 0.9         # Minimum difficulty weight (for 'easy' questions)
PACING_PENALTY_THRESHOLD = 2.0      # Time ratio above which pacing penalty applies
PACING_PENALTY_RATE = 10.0          # Points deducted per time unit above threshold
MIN_SIMILARITY_THRESHOLD = 0.5      # Minimum similarity for partial credit protection
MIN_PARTIAL_SCORE = 25.0            # Minimum score for partially correct answers

# Base score formula weights
BASE_ACCURACY_WEIGHT = 0.6
BASE_SPEED_WEIGHT = 0.25
BASE_CONFIDENCE_WEIGHT = 0.15


def clamp(value: float, min_value: float = 0.0, max_value: float = 100.0) -> float:
    return max(min_value, min(max_value, value))


def load_evaluation(source: str) -> Dict[str, Any]:
    if source == "-":
        return json.load(sys.stdin)
    with open(source, "r", encoding="utf-8") as f:
        return json.load(f)


def calculate_mastery(evaluation: Dict[str, Any]) -> Dict[str, Any]:
    metrics = evaluation.get("metrics", {})

    accuracy = float(metrics.get("normalized_accuracy", 0.0) or 0.0)
    speed_score = float(metrics.get("speed_score", 0.0) or 0.0)
    confidence = float(metrics.get("confidence", 0.0) or 0.0)
    difficulty_weight = float(metrics.get("difficulty_weight", 1.0) or 1.0)
    time_ratio = float(metrics.get("time_ratio", 1.0) or 1.0)
    is_correct = bool(metrics.get("is_correct", False))

    base_score = (BASE_ACCURACY_WEIGHT * accuracy +
                  BASE_SPEED_WEIGHT * speed_score +
                  BASE_CONFIDENCE_WEIGHT * confidence) * 100
    difficulty_adjusted = base_score * difficulty_weight

    # Enhanced correctness bonus: base bonus + difficulty-scaled bonus
    # This rewards correct answers more strongly, especially on harder questions.
    # Original: flat 3 points regardless of difficulty
    base_bonus = CORRECTNESS_BONUS_BASE if is_correct else 0.0
    difficulty_bonus = CORRECTNESS_BONUS_SCALE * (difficulty_weight - MIN_DIFFICULTY_WEIGHT) if is_correct else 0.0
    correctness_bonus = base_bonus + difficulty_bonus

    # Relaxed pacing penalty: increased threshold, reduced rate
    # This accommodates students with reading difficulties, non-native speakers,
    # and those who take more time to think carefully.
    pacing_penalty = 0.0
    if time_ratio > PACING_PENALTY_THRESHOLD:
        pacing_penalty = (time_ratio - PACING_PENALTY_THRESHOLD) * PACING_PENALTY_RATE

    mastery_score = clamp(difficulty_adjusted + correctness_bonus - pacing_penalty)

    # Minimum score protection: partially correct answers get at least MIN_PARTIAL_SCORE points
    # This encourages learning by recognizing partial understanding and preventing discouragement.
    if not is_correct and accuracy >= MIN_SIMILARITY_THRESHOLD:
        mastery_score = max(mastery_score, MIN_PARTIAL_SCORE)

    return {
        "question": evaluation.get("question", ""),
        "position": evaluation.get("position", ""),
        "difficulty": evaluation.get("difficulty", ""),
        "mastery_score": round(mastery_score, 1),
        "components": {
            "base_score": round(base_score, 2),
            "difficulty_weight": round(difficulty_weight, 3),
            "difficulty_adjusted": round(difficulty_adjusted, 2),
            "correctness_bonus": round(correctness_bonus, 2),
            "pacing_penalty": round(pacing_penalty, 2),
            "normalized_accuracy": round(accuracy, 3),
            "speed_score": round(speed_score, 3),
            "confidence": round(confidence, 3),
            "time_ratio": round(time_ratio, 3),
        },
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Compute a mastery score out of 100 for a single evaluated question.",
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Path to the evaluation JSON produced by answer_evaluator.py (use '-' for stdin).",
    )
    parser.add_argument(
        "--output",
        help="Optional path to write the mastery JSON. Prints to stdout when omitted.",
    )
    parser.add_argument(
        "--indent",
        type=int,
        default=2,
        help="JSON indentation for pretty output.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    evaluation = load_evaluation(args.input)
    mastery = calculate_mastery(evaluation)

    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(mastery, f, indent=args.indent, ensure_ascii=False)
    else:
        print(json.dumps(mastery, indent=args.indent, ensure_ascii=False))


if __name__ == "__main__":
    main()
