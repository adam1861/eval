# Evaluation Metrics Documentation

This document provides a comprehensive overview of the evaluation metrics used in EFAIX for assessing student performance on quiz questions. It covers how each metric is calculated, the rationale behind the formulas, fairness considerations, and the optimizations implemented to improve fairness and accuracy.

---

## Table of Contents

1. [Overview](#overview)
2. [Metric Components](#metric-components)
   - [Answer Evaluation Metrics](#answer-evaluation-metrics)
   - [Mastery Scoring](#mastery-scoring)
   - [Question Recommendation](#question-recommendation)
3. [Current State (Before Optimization)](#current-state-before-optimization)
4. [Fairness Analysis](#fairness-analysis)
5. [Optimizations Implemented](#optimizations-implemented)
6. [State After Optimization](#state-after-optimization)
7. [Metric Calculation Examples](#metric-calculation-examples)
8. [Configuration Options](#configuration-options)

---

## Overview

The EFAIX evaluation system measures student performance through three interconnected components:

1. **Answer Evaluator** (`backend/answers evaluation/answer_evaluator.py`)
   - Evaluates individual answer submissions
   - Computes accuracy, timing, and confidence metrics

2. **Mastery Scorer** (`backend/answers evaluation/mastery_scorer.py`)
   - Aggregates per-answer metrics into a mastery score (0-100)
   - Applies difficulty weighting and bonuses/penalties

3. **Question Recommender** (`backend/questions recommander/question_recommender.py`)
   - Uses performance scores to select the next question
   - Implements adaptive learning based on mastery levels

---

## Metric Components

### Answer Evaluation Metrics

The answer evaluator produces the following metrics for each question:

| Metric | Range | Description |
|--------|-------|-------------|
| `is_correct` | Boolean | Whether the student's answer exactly matches the correct answer (after normalization) |
| `text_similarity` | 0.0 - 1.0 | Sequence similarity between student and correct answer using `SequenceMatcher` |
| `normalized_accuracy` | 0.0 - 1.0 | 1.0 if correct, otherwise equals `text_similarity` |
| `time_ratio` | 0.0+ | `time_taken / expected_time` |
| `speed_score` | 0.0 - 1.0 | Score based on how close to expected time the student answered |
| `timing_alignment` | 0.0 - 1.0 | Alignment score measuring deviation from expected timing |
| `difficulty_weight` | 0.9 - 1.4 | Multiplier based on question difficulty level |
| `confidence` | 0.0 - 1.0 | Composite score combining accuracy, speed, and timing |

#### Difficulty Weights (Original)

| Difficulty | Weight |
|------------|--------|
| easy | 0.90 |
| medium | 1.00 |
| hard | 1.15 |
| very_hard | 1.30 |

### Mastery Scoring

The mastery scorer converts evaluation metrics into a final mastery score (0-100):

**Formula (Original):**
```
base_score = (0.6 × accuracy + 0.25 × speed_score + 0.15 × confidence) × 100
difficulty_adjusted = base_score × difficulty_weight
correctness_bonus = 3.0 if is_correct else 0.0
pacing_penalty = max(0, (time_ratio - 1.4) × 15)
mastery_score = clamp(difficulty_adjusted + correctness_bonus - pacing_penalty, 0, 100)
```

### Question Recommendation

The recommender uses performance thresholds to guide question selection:

| Score Range | Strategy |
|-------------|----------|
| < 50 | Reinforce same topic / easier questions |
| 50 - 75 | Cover related mini-modules |
| > 75 | Advance to new modules / harder content |

---

## Current State (Before Optimization)

### Identified Issues

#### 1. **Asymmetric Speed Penalty**
- **Problem**: Answering too fast is penalized at 25% rate, but too slow at 70% rate
- **Impact**: Unfairly penalizes students who take time to think carefully
- **Example**: A student taking 1.5x expected time loses 35% speed score, while answering in 0.5x expected time only loses 12.5%

#### 2. **Confidence Formula Redundancy**
- **Problem**: The confidence formula uses accuracy which is already weighted in base_score
- **Impact**: Accuracy is effectively double-weighted in the final mastery score
- **Formula**: `confidence = 0.6 × accuracy + 0.25 × speed + 0.15 × timing`

#### 3. **Insufficient Correctness Bonus**
- **Problem**: Only +3 points for a correct answer
- **Impact**: Doesn't adequately reward correct answers, especially for harder questions
- **Example**: A student who answers correctly but slowly may score lower than one who answers incorrectly but quickly

#### 4. **Strict Pacing Penalty Threshold**
- **Problem**: Penalty begins at 1.4x expected time
- **Impact**: Students with reading difficulties, non-native speakers, or those with accessibility needs are penalized
- **Note**: Expected times are estimates and may not account for individual variation

#### 5. **Linear Difficulty Weights**
- **Problem**: Difficulty weights (0.9, 1.0, 1.15, 1.3) don't reflect exponential cognitive load
- **Impact**: Hard questions aren't rewarded proportionally to their difficulty

#### 6. **No Minimum Score Protection**
- **Problem**: Partially correct answers with slow timing can result in very low scores
- **Impact**: Discouraging for students making progress

---

## Fairness Analysis

### Accessibility Considerations

The original metrics potentially disadvantage:

1. **Students with reading difficulties** (dyslexia, etc.)
   - Timing-based penalties affect them disproportionately

2. **Non-native language speakers**
   - May need more time to read and comprehend questions

3. **Students with processing differences**
   - Careful, methodical thinkers are penalized for thoroughness

4. **Students with motor difficulties**
   - May take longer to input answers

### Equity Recommendations

1. **Time penalties should be more lenient**
2. **Correctness should be the primary factor**
3. **Partial credit should be more generous**
4. **Individual variation in timing should be accommodated**

---

## Optimizations Implemented

### 1. Symmetric Speed Scoring

**Change**: Made fast and slow penalties proportional (50% each)

**Before:**
```python
if time_ratio <= 1.0:
    speed_score = clamp(1.0 - (1.0 - time_ratio) * 0.25)  # 25% penalty for fast
else:
    speed_score = clamp(1.0 - (time_ratio - 1.0) * 0.7)   # 70% penalty for slow
```

**After:**
```python
if time_ratio <= 1.0:
    speed_score = clamp(1.0 - (1.0 - time_ratio) * 0.5)   # 50% penalty for fast
else:
    speed_score = clamp(1.0 - (time_ratio - 1.0) * 0.5)   # 50% penalty for slow
```

**Impact**: More equitable treatment of fast and slow responders

### 2. Improved Confidence Formula

**Change**: Replaced redundant confidence formula with a distinct composite

**Before:**
```python
def compute_confidence(normalized_accuracy, speed_score, timing_alignment):
    weighted = 0.6 * normalized_accuracy + 0.25 * speed_score + 0.15 * timing_alignment
    return clamp(weighted)
```

**After:**
```python
def compute_confidence(normalized_accuracy, speed_score, timing_alignment):
    # Weight timing factors more, since accuracy is already counted separately in mastery
    weighted = 0.4 * normalized_accuracy + 0.35 * speed_score + 0.25 * timing_alignment
    return clamp(weighted)
```

**Impact**: More balanced contribution of timing factors to confidence

### 3. Enhanced Correctness Bonus

**Change**: Increased base bonus and added difficulty-scaled bonus

**Before:**
```python
correctness_bonus = 3.0 if is_correct else 0.0
```

**After:**
```python
# Base bonus + difficulty-scaled bonus
base_bonus = 5.0 if is_correct else 0.0
difficulty_bonus = 3.0 * (difficulty_weight - 0.9) if is_correct else 0.0
correctness_bonus = base_bonus + difficulty_bonus
```

**Impact**: 
- Easy correct: +5 points
- Medium correct: +5.3 points  
- Hard correct: +5.75 points
- Very hard correct: +6.2 points

### 4. Relaxed Pacing Penalty

**Change**: Increased threshold and reduced penalty rate

**Before:**
```python
if time_ratio > 1.4:
    pacing_penalty = (time_ratio - 1.4) * 15
```

**After:**
```python
if time_ratio > 2.0:
    pacing_penalty = (time_ratio - 2.0) * 10
```

**Impact**: 
- No penalty until 2x expected time (was 1.4x)
- Reduced penalty rate (10 vs 15 points per unit)
- At 2.5x time: 5 points penalty (was 16.5 points at 2.5x)

### 5. Improved Difficulty Weights

**Change**: Increased rewards for harder questions

**Before:**
```python
DIFFICULTY_WEIGHTS = {
    "easy": 0.9,
    "medium": 1.0,
    "hard": 1.15,
    "very_hard": 1.3,
}
```

**After:**
```python
DIFFICULTY_WEIGHTS = {
    "easy": 0.9,
    "medium": 1.0,
    "hard": 1.2,     # Increased from 1.15
    "very_hard": 1.4, # Increased from 1.3
}
```

**Impact**: Better recognition of effort on harder questions

### 6. Minimum Score Protection

**Change**: Added floor for partially correct answers

**After:**
```python
# Ensure partially correct answers (similarity > 0.5) get at least 25 points
if not is_correct and accuracy >= 0.5:
    mastery_score = max(mastery_score, 25.0)
```

**Impact**: Encourages learning by recognizing partial understanding

---

## State After Optimization

### Summary of Changes

| Aspect | Before | After |
|--------|--------|-------|
| Speed penalty (fast) | 25% | 50% (symmetric) |
| Speed penalty (slow) | 70% | 50% (symmetric) |
| Correctness bonus | 3 points | 5-6.2 points (scaled by difficulty) |
| Pacing penalty threshold | 1.4x | 2.0x |
| Pacing penalty rate | 15 points/unit | 10 points/unit |
| Hard question weight | 1.15 | 1.2 |
| Very hard question weight | 1.3 | 1.4 |
| Minimum score (partial) | None | 25 points |

### Fairness Improvements

1. **Time Fairness**: Students are no longer heavily penalized for careful thinking
2. **Correctness Priority**: Correct answers are more strongly rewarded
3. **Accessibility**: More lenient timing accommodates diverse learners
4. **Encouragement**: Minimum score protection prevents discouragement
5. **Difficulty Recognition**: Harder questions receive proportionate rewards

---

## Metric Calculation Examples

### Example 1: Correct Answer, On Time

**Inputs:**
- Correct answer: Yes
- Time taken: 18s
- Expected time: 20s
- Difficulty: medium

**Before Optimization:**
```
time_ratio = 18/20 = 0.9
speed_score = 1.0 - (1.0 - 0.9) * 0.25 = 0.975
timing_alignment = 1.0 - |0.9 - 1.0| * 0.6 = 0.94
confidence = 0.6 * 1.0 + 0.25 * 0.975 + 0.15 * 0.94 = 0.885
base_score = (0.6 * 1.0 + 0.25 * 0.975 + 0.15 * 0.885) * 100 = 97.7
mastery_score = 97.7 * 1.0 + 3.0 = 100 (capped)
```

**After Optimization:**
```
speed_score = 1.0 - (1.0 - 0.9) * 0.5 = 0.95
timing_alignment = 1.0 - |0.9 - 1.0| * 0.5 = 0.95
confidence = 0.4 * 1.0 + 0.35 * 0.95 + 0.25 * 0.95 = 0.97
base_score = (0.6 * 1.0 + 0.25 * 0.95 + 0.15 * 0.97) * 100 = 98.3
mastery_score = 98.3 * 1.0 + 5.0 = 100 (capped)
```

### Example 2: Correct Answer, Slow

**Inputs:**
- Correct answer: Yes
- Time taken: 40s
- Expected time: 20s
- Difficulty: hard

**Before Optimization:**
```
time_ratio = 40/20 = 2.0
speed_score = 1.0 - (2.0 - 1.0) * 0.7 = 0.3
timing_alignment = 1.0 - |2.0 - 1.0| * 0.6 = 0.4
confidence = 0.6 * 1.0 + 0.25 * 0.3 + 0.15 * 0.4 = 0.735
base_score = (0.6 * 1.0 + 0.25 * 0.3 + 0.15 * 0.735) * 100 = 78.5
difficulty_adjusted = 78.5 * 1.15 = 90.3
pacing_penalty = (2.0 - 1.4) * 15 = 9.0
mastery_score = 90.3 + 3.0 - 9.0 = 84.3
```

**After Optimization:**
```
speed_score = 1.0 - (2.0 - 1.0) * 0.5 = 0.5
timing_alignment = 1.0 - |2.0 - 1.0| * 0.5 = 0.5
confidence = 0.4 * 1.0 + 0.35 * 0.5 + 0.25 * 0.5 = 0.7
base_score = (0.6 * 1.0 + 0.25 * 0.5 + 0.15 * 0.7) * 100 = 83.0
difficulty_adjusted = 83.0 * 1.2 = 99.6
pacing_penalty = 0 (2.0 ≤ 2.0 threshold)
correctness_bonus = 5.0 + 3.0 * (1.2 - 0.9) = 5.9
mastery_score = 99.6 + 5.9 = 100 (capped)
```

**Improvement**: Score increased from 84.3 to 100 - a fair reward for getting a hard question correct

### Example 3: Incorrect Answer, Partial Credit

**Inputs:**
- Correct answer: "Python is a high-level programming language"
- Student answer: "Python is a programming language"
- Text similarity: 0.72
- Time taken: 25s
- Expected time: 20s
- Difficulty: easy

**Before Optimization:**
```
normalized_accuracy = 0.72 (text_similarity)
time_ratio = 25/20 = 1.25
speed_score = 1.0 - (1.25 - 1.0) * 0.7 = 0.825
timing_alignment = 1.0 - |1.25 - 1.0| * 0.6 = 0.85
confidence = 0.6 * 0.72 + 0.25 * 0.825 + 0.15 * 0.85 = 0.766
base_score = (0.6 * 0.72 + 0.25 * 0.825 + 0.15 * 0.766) * 100 = 75.4
difficulty_adjusted = 75.4 * 0.9 = 67.9
mastery_score = 67.9 + 0 = 67.9
```

**After Optimization:**
```
speed_score = 1.0 - (1.25 - 1.0) * 0.5 = 0.875
timing_alignment = 1.0 - |1.25 - 1.0| * 0.5 = 0.875
confidence = 0.4 * 0.72 + 0.35 * 0.875 + 0.25 * 0.875 = 0.814
base_score = (0.6 * 0.72 + 0.25 * 0.875 + 0.15 * 0.814) * 100 = 77.3
difficulty_adjusted = 77.3 * 0.9 = 69.6
mastery_score = 69.6 (above 25 minimum, no correction needed)
```

**Improvement**: Score increased from 67.9 to 69.6 - fairer treatment of slow responders

---

## Configuration Options

The evaluation behavior is controlled by named constants in the source files. These can be modified directly if different values are needed:

### In `answer_evaluator.py`:

| Constant | Default | Description |
|----------|---------|-------------|
| `SPEED_PENALTY_RATE` | 0.5 | Symmetric penalty rate for fast/slow responses |
| `TIMING_ALIGNMENT_PENALTY` | 0.5 | Penalty factor for deviation from expected time |
| `CONFIDENCE_ACCURACY_WEIGHT` | 0.4 | Accuracy weight in confidence formula |
| `CONFIDENCE_SPEED_WEIGHT` | 0.35 | Speed weight in confidence formula |
| `CONFIDENCE_TIMING_WEIGHT` | 0.25 | Timing weight in confidence formula |

### In `mastery_scorer.py`:

| Constant | Default | Description |
|----------|---------|-------------|
| `CORRECTNESS_BONUS_BASE` | 5.0 | Base bonus points for correct answer |
| `CORRECTNESS_BONUS_SCALE` | 3.0 | Additional points per difficulty weight unit |
| `MIN_DIFFICULTY_WEIGHT` | 0.9 | Minimum difficulty weight (for 'easy' questions) |
| `PACING_PENALTY_THRESHOLD` | 2.0 | Time ratio above which pacing penalty applies |
| `PACING_PENALTY_RATE` | 10.0 | Points deducted per time unit above threshold |
| `MIN_SIMILARITY_THRESHOLD` | 0.5 | Minimum similarity for partial credit protection |
| `MIN_PARTIAL_SCORE` | 25.0 | Minimum score for partially correct answers |
| `BASE_ACCURACY_WEIGHT` | 0.6 | Accuracy weight in base score formula |
| `BASE_SPEED_WEIGHT` | 0.25 | Speed weight in base score formula |
| `BASE_CONFIDENCE_WEIGHT` | 0.15 | Confidence weight in base score formula |

---

## Files Modified

- `backend/answers evaluation/answer_evaluator.py` - Speed scoring and confidence formula
- `backend/answers evaluation/mastery_scorer.py` - Mastery calculation with new bonuses and penalties

---

## Conclusion

The optimized evaluation system provides a fairer, more encouraging assessment of student performance by:

1. **Balancing timing penalties** - Fast and slow responders treated equally
2. **Rewarding correctness** - Higher bonuses for correct answers, especially on hard questions
3. **Accommodating diversity** - More lenient timing for students with different needs
4. **Encouraging learning** - Minimum scores prevent discouragement from partial credit
5. **Recognizing difficulty** - Harder questions receive proportionately higher rewards

These changes align the evaluation metrics with educational best practices while maintaining the system's ability to accurately assess and adapt to student performance.

---

**Document Version**: 1.0  
**Last Updated**: January 4, 2026  
**Author**: EFAIX Development Team
