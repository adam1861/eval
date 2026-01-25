# Answer Evaluation

This folder contains the scoring scripts used by `backend/app.py`:
- `answer_evaluator.py`: computes per-answer metrics/features
- `mastery_scorer.py`: converts metrics into a mastery score (0–100)

For detailed documentation of the evaluation metrics, formulas, and fairness considerations, see [`docs/EVALUATION_METRICS.md`](../docs/EVALUATION_METRICS.md).

## Key Metrics

| Metric | Description |
|--------|-------------|
| `is_correct` | Whether the answer matches exactly |
| `text_similarity` | Sequence similarity (0-1) |
| `normalized_accuracy` | 1.0 if correct, else similarity |
| `speed_score` | Symmetric penalty for fast/slow (50% each) |
| `timing_alignment` | Alignment with expected time |
| `confidence` | Composite score (40% accuracy + 35% speed + 25% timing) |
| `mastery_score` | Final score (0-100) with difficulty weighting |

## Fairness Features

The evaluation system includes several fairness optimizations:
- **Symmetric speed penalty**: Fast and slow responders are treated equally
- **Enhanced correctness bonus**: Rewards correct answers more strongly (5-6.2 points)
- **Relaxed pacing penalty**: Only applies at 2x expected time (previously 1.4x)
- **Minimum score protection**: Partial answers (≥50% similarity) get at least 25 points

## CLI examples

Run the evaluator:
```bash
python "answers_evaluation/answer_evaluator.py" \
  --question "What is the purpose of the __name__ variable in Python?" \
  --correct-answer "It is used to determine the current module name." \
  --student-answer "It indicates whether the module is run directly or imported by exposing the module name" \
  --time-taken 18 \
  --expected-time 20 \
  --difficulty medium \
  --position "course/Real Python Pocket Reference"
```

Pipe evaluator output into mastery scoring:
```bash
python "answers_evaluation/answer_evaluator.py" \
  --question "What is the purpose of the __name__ variable in Python?" \
  --correct-answer "It is used to determine the current module name." \
  --student-answer "It indicates whether the module is run directly or imported by exposing the module name" \
  --time-taken 18 \
  --expected-time 20 \
  --difficulty medium \
  --position "course/Real Python Pocket Reference" \
| python "answers_evaluation/mastery_scorer.py" --input -
```
