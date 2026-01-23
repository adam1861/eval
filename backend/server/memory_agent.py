"""
Memory Agent Service for EFAIX.

This module implements the Memory Agent that captures learning signals for each student
and turns them into actionable, real-time tutoring guidance and better quiz generation.

The Memory Agent maintains multiple "layers" of memory:
1. Working memory (session-level): what's happening right now
2. Episodic memory (session summaries): compressed "what happened" for each session
3. Semantic memory (knowledge state): concept mastery estimates, misconceptions
4. Procedural memory (learning strategies): what interventions helped
5. Preference memory (personalization): language, pacing, difficulty tolerance

Core algorithms:
- BKT-inspired mastery update: deterministic, explainable, low-cost
- Misconception detection: pattern matching + clustering
- Reflection/consolidation: async summarization
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

# Import shared utilities from storage module to avoid duplication
from server.storage import iso_utc_now, new_id

# ---------------------------------------------------------------------------
# Event Types
# ---------------------------------------------------------------------------

EVENT_TYPE_QUESTION_ATTEMPT = "question_attempt"
EVENT_TYPE_SESSION_START = "session_start"
EVENT_TYPE_SESSION_END = "session_end"
EVENT_TYPE_HINT_REQUESTED = "hint_requested"
EVENT_TYPE_CONCEPT_REVIEWED = "concept_reviewed"
EVENT_TYPE_PREFERENCE_UPDATED = "preference_updated"

# ---------------------------------------------------------------------------
# Mastery Update Constants (BKT-inspired)
# ---------------------------------------------------------------------------

# Learning rate: how much a correct answer increases mastery
LEARNING_RATE_CORRECT = 0.15
# Forgetting rate: how much an incorrect answer decreases mastery
LEARNING_RATE_INCORRECT = 0.10
# Slip probability: chance of getting it wrong despite knowing
P_SLIP = 0.10
# Guess probability: chance of getting it right despite not knowing
P_GUESS = 0.25
# Time decay constant: mastery decays over days without practice
TIME_DECAY_CONSTANT = 0.05
# Maximum days for decay calculation
MAX_DECAY_DAYS = 30
# Minimum mastery floor
MIN_MASTERY = 5.0
# Maximum mastery ceiling
MAX_MASTERY = 100.0


def clamp(value: float, min_val: float = 0.0, max_val: float = 100.0) -> float:
    """Clamp a value within the given range."""
    return max(min_val, min(max_val, value))


# ---------------------------------------------------------------------------
# Mastery Update Logic (BKT-inspired deterministic model)
# ---------------------------------------------------------------------------

def compute_mastery_update(
    current_mastery: float,
    is_correct: bool,
    difficulty: str = "medium",
    time_ratio: float = 1.0,
    days_since_last_seen: Optional[float] = None,
) -> Tuple[float, Dict[str, Any]]:
    """
    Compute the updated mastery score using a BKT-inspired update rule.
    
    This uses a deterministic model as the backbone for:
    - Predictability and stability
    - Low computational cost
    - Debuggability and explainability
    
    Args:
        current_mastery: Current mastery estimate (0-100)
        is_correct: Whether the student answered correctly
        difficulty: Question difficulty (easy, medium, hard, very_hard)
        time_ratio: Ratio of time taken vs expected time
        days_since_last_seen: Days since the concept was last practiced
        
    Returns:
        Tuple of (new_mastery, components dict with breakdown)
    """
    # Difficulty multipliers affect learning rate
    difficulty_multipliers = {
        "easy": 0.8,
        "medium": 1.0,
        "hard": 1.2,
        "very_hard": 1.4,
    }
    diff_mult = difficulty_multipliers.get(difficulty.lower().replace(" ", "_"), 1.0)
    
    # Apply time decay if applicable
    decay_applied = 0.0
    if days_since_last_seen is not None and days_since_last_seen > 0:
        # Exponential decay: mastery decreases when not practiced
        days_capped = min(days_since_last_seen, MAX_DECAY_DAYS)
        decay_factor = math.exp(-TIME_DECAY_CONSTANT * days_capped)
        decay_applied = current_mastery * (1.0 - decay_factor)
        current_mastery = current_mastery * decay_factor
    
    # Time pressure adjustment: penalize rushed or very slow answers
    time_penalty = 0.0
    if time_ratio < 0.5:
        # Very fast (possible guess) - reduce learning gain
        time_penalty = 0.3
    elif time_ratio > 2.5:
        # Very slow - slight reduction in confidence
        time_penalty = 0.15
    
    # Calculate update magnitude
    if is_correct:
        # Correct answer: increase mastery
        # Higher mastery means smaller gains (diminishing returns)
        headroom = (MAX_MASTERY - current_mastery) / MAX_MASTERY
        base_gain = LEARNING_RATE_CORRECT * MAX_MASTERY * headroom
        adjusted_gain = base_gain * diff_mult * (1.0 - time_penalty)
        
        # Account for possible guess: reduce gain if mastery is low
        if current_mastery < 40:
            guess_adjustment = 1.0 - (P_GUESS * (40 - current_mastery) / 40)
            adjusted_gain *= guess_adjustment
            
        delta = adjusted_gain
    else:
        # Incorrect answer: decrease mastery
        # Lower mastery means smaller losses (floor protection)
        depth = current_mastery / MAX_MASTERY
        base_loss = LEARNING_RATE_INCORRECT * MAX_MASTERY * depth
        adjusted_loss = base_loss * diff_mult * (1.0 - time_penalty * 0.5)
        
        # Account for possible slip: reduce loss if mastery is high
        if current_mastery > 70:
            slip_adjustment = 1.0 - (P_SLIP * (current_mastery - 70) / 30)
            adjusted_loss *= slip_adjustment
            
        delta = -adjusted_loss
    
    new_mastery = clamp(current_mastery + delta, MIN_MASTERY, MAX_MASTERY)
    
    components = {
        "previous_mastery": round(current_mastery + decay_applied, 2),
        "decay_applied": round(decay_applied, 2),
        "post_decay_mastery": round(current_mastery, 2),
        "delta": round(delta, 2),
        "new_mastery": round(new_mastery, 2),
        "difficulty_multiplier": diff_mult,
        "time_penalty": round(time_penalty, 2),
        "is_correct": is_correct,
    }
    
    return new_mastery, components


def compute_confidence_bounds(
    mastery: float,
    attempts: int,
    correct_count: int,
) -> Tuple[float, float]:
    """
    Compute confidence bounds for the mastery estimate.
    
    More attempts lead to tighter bounds. Consistent performance
    (high correct rate) also tightens bounds.
    
    Args:
        mastery: Current mastery estimate
        attempts: Total number of attempts on this concept
        correct_count: Number of correct attempts
        
    Returns:
        Tuple of (lower_bound, upper_bound) for mastery estimate
    """
    if attempts == 0:
        return (max(0, mastery - 30), min(100, mastery + 30))
    
    # Base uncertainty decreases with more attempts
    base_uncertainty = 30.0 / math.sqrt(max(1, attempts))
    
    # Consistency bonus: if performance is consistent, tighten bounds
    correct_rate = correct_count / max(1, attempts)
    consistency = 1.0 - 2 * abs(correct_rate - 0.5)  # 0 at 50%, 1 at 0% or 100%
    consistency_adjustment = consistency * 5  # Up to 5 points tighter
    
    uncertainty = max(5, base_uncertainty - consistency_adjustment)
    
    lower = clamp(mastery - uncertainty, 0, 100)
    upper = clamp(mastery + uncertainty, 0, 100)
    
    return (round(lower, 1), round(upper, 1))


# ---------------------------------------------------------------------------
# Concept Extraction
# ---------------------------------------------------------------------------

def extract_concept_from_position(position: str) -> Optional[str]:
    """
    Extract the concept/topic from a question position string.
    
    Position format: "course/Module Name/Mini Module/Concept"
    Returns the most specific concept (last meaningful segment).
    
    Args:
        position: Question position in the quiz structure
        
    Returns:
        Extracted concept name or None
    """
    if not position:
        return None
    
    segments = [s.strip() for s in position.replace("\\", "/").split("/") if s.strip()]
    if not segments:
        return None
    
    # Filter out generic segments
    generic = {"course", "modules", "mini_modules", "questions", "quiz"}
    meaningful = [s for s in segments if s.lower() not in generic]
    
    if meaningful:
        return meaningful[-1]  # Return the most specific segment
    return segments[-1] if segments else None


# ---------------------------------------------------------------------------
# Misconception Detection
# ---------------------------------------------------------------------------

def detect_misconception_pattern(
    correct_answer: str,
    student_answer: str,
    concept: str,
    existing_patterns: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """
    Detect potential misconception patterns from incorrect answers.
    
    Uses heuristics to identify common misconception types:
    - Confusion between similar concepts
    - Off-by-one errors (numeric)
    - Negation confusion
    - Partial understanding
    
    Args:
        correct_answer: The correct answer
        student_answer: The student's incorrect answer
        concept: The concept being tested
        existing_patterns: Previously detected patterns for this student
        
    Returns:
        Misconception dict if detected, None otherwise
    """
    if not correct_answer or not student_answer:
        return None
    
    correct_lower = correct_answer.lower().strip()
    student_lower = student_answer.lower().strip()
    
    # Exact match means no misconception
    if correct_lower == student_lower:
        return None
    
    misconception = {
        "concept": concept,
        "misconception_type": "general_error",
        "description": f"Answered '{student_answer}' instead of '{correct_answer}'",
        "severity": "medium",
    }
    
    # Check for negation confusion
    negation_words = {"not", "no", "never", "none", "false", "true"}
    correct_has_neg = any(w in correct_lower.split() for w in negation_words)
    student_has_neg = any(w in student_lower.split() for w in negation_words)
    if correct_has_neg != student_has_neg:
        misconception["misconception_type"] = "negation_confusion"
        misconception["description"] = "Confusion about negation or boolean logic"
        misconception["severity"] = "high"
        return misconception
    
    # Check for numeric off-by-one
    try:
        correct_num = float(correct_lower.replace(",", ""))
        student_num = float(student_lower.replace(",", ""))
        # Use tolerance-based comparison for floating-point arithmetic
        if abs(abs(correct_num - student_num) - 1.0) < 0.0001:
            misconception["misconception_type"] = "off_by_one"
            misconception["description"] = "Off-by-one error in numeric answer"
            misconception["severity"] = "low"
            return misconception
    except ValueError:
        pass
    
    # Check for partial match (substring relationship)
    if correct_lower in student_lower or student_lower in correct_lower:
        misconception["misconception_type"] = "partial_understanding"
        misconception["description"] = "Partial but incomplete understanding"
        misconception["severity"] = "medium"
        return misconception
    
    # Check for common confusions in existing patterns
    for pattern in existing_patterns:
        if pattern.get("concept") == concept:
            # Student has made errors on this concept before
            misconception["severity"] = "high"
            misconception["description"] = f"Repeated difficulty with {concept}"
            break
    
    return misconception


# ---------------------------------------------------------------------------
# Session Summary Generation
# ---------------------------------------------------------------------------

def generate_session_summary(
    responses: List[Dict[str, Any]],
    session_info: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Generate a compressed summary of a completed session.
    
    Analyzes the session to identify:
    - Overall performance metrics
    - Pacing patterns
    - Main weaknesses and strengths
    - Recommended follow-up actions
    
    Args:
        responses: List of response records from the session
        session_info: Session metadata (type, timestamps, etc.)
        
    Returns:
        Summary dict with structured analysis
    """
    if not responses:
        return {
            "question_count": 0,
            "correct_count": 0,
            "score_percent": 0,
            "pacing_summary": "no_data",
            "main_weaknesses": [],
            "main_strengths": [],
            "recommended_followup": [],
        }
    
    # Aggregate metrics
    question_count = len(responses)
    correct_count = sum(1 for r in responses if r.get("is_correct"))
    score_percent = round((correct_count / question_count) * 100, 1) if question_count else 0
    
    # Analyze pacing
    time_ratios = [r.get("time_ratio", 1.0) for r in responses if r.get("time_ratio")]
    avg_time_ratio = sum(time_ratios) / len(time_ratios) if time_ratios else 1.0
    
    if avg_time_ratio < 0.7:
        pacing_summary = "rushed"
    elif avg_time_ratio > 1.5:
        pacing_summary = "slow"
    else:
        pacing_summary = "on_pace"
    
    # Identify weaknesses and strengths by concept
    concept_performance: Dict[str, Dict[str, Any]] = {}
    for r in responses:
        concept = r.get("concept") or extract_concept_from_position(r.get("position", ""))
        if not concept:
            continue
        
        if concept not in concept_performance:
            concept_performance[concept] = {"correct": 0, "total": 0}
        
        concept_performance[concept]["total"] += 1
        if r.get("is_correct"):
            concept_performance[concept]["correct"] += 1
    
    # Sort concepts by accuracy
    concept_scores = []
    for concept, stats in concept_performance.items():
        accuracy = stats["correct"] / max(1, stats["total"])
        concept_scores.append((concept, accuracy, stats["total"]))
    
    concept_scores.sort(key=lambda x: x[1])
    
    # Bottom concepts are weaknesses, top are strengths
    main_weaknesses = [
        {"concept": c, "accuracy": round(a * 100, 1), "attempts": t}
        for c, a, t in concept_scores[:3] if a < 0.6
    ]
    main_strengths = [
        {"concept": c, "accuracy": round(a * 100, 1), "attempts": t}
        for c, a, t in concept_scores[-3:] if a >= 0.7
    ]
    
    # Generate follow-up recommendations
    recommended_followup = []
    for weakness in main_weaknesses[:2]:
        recommended_followup.append({
            "action": "practice_concept",
            "concept": weakness["concept"],
            "reason": f"Accuracy of {weakness['accuracy']}% needs improvement",
            "priority": "high" if weakness["accuracy"] < 40 else "medium",
        })
    
    if pacing_summary == "rushed":
        recommended_followup.append({
            "action": "slow_down",
            "reason": "Answers were submitted too quickly",
            "priority": "medium",
        })
    
    return {
        "question_count": question_count,
        "correct_count": correct_count,
        "score_percent": score_percent,
        "pacing_summary": pacing_summary,
        "avg_time_ratio": round(avg_time_ratio, 2),
        "main_weaknesses": main_weaknesses,
        "main_strengths": main_strengths,
        "recommended_followup": recommended_followup,
    }


# ---------------------------------------------------------------------------
# Next Actions Recommendation
# ---------------------------------------------------------------------------

def compute_next_actions(
    concept_states: List[Dict[str, Any]],
    recent_sessions: List[Dict[str, Any]],
    preferences: Dict[str, Any],
    pending_assignments: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Compute ranked actionable next steps for the student.
    
    Considers:
    - Concept mastery levels (prioritize weak areas)
    - Recent performance trends
    - Student preferences
    - Pending assignments
    
    Args:
        concept_states: List of student concept mastery states
        recent_sessions: Recent session summaries
        preferences: Student preferences
        pending_assignments: Any pending assigned tests
        
    Returns:
        List of ranked action recommendations
    """
    actions = []
    
    # Priority 1: Pending assignments
    for assignment in pending_assignments[:1]:
        actions.append({
            "id": f"assignment_{assignment.get('id', 'unknown')}",
            "type": "complete_assignment",
            "label": "Complete your assigned quiz",
            "reason": "Keep up with your assignments",
            "cta": f"resume_assignment:{assignment.get('id')}",
            "priority": 1,
            "estimated_minutes": 15,
        })
    
    # Priority 2: Weak concepts needing practice
    weak_concepts = sorted(
        [c for c in concept_states if c.get("mastery_estimate", 50) < 50],
        key=lambda x: x.get("mastery_estimate", 50)
    )
    
    for concept_state in weak_concepts[:2]:
        concept = concept_state.get("concept", "Unknown")
        mastery = concept_state.get("mastery_estimate", 50)
        actions.append({
            "id": f"practice_{concept}",
            "type": "practice_concept",
            "label": f"Practice {concept}",
            "reason": f"Mastery at {round(mastery)}% needs improvement",
            "cta": f"practice_concept:{concept}",
            "priority": 2,
            "estimated_minutes": 10,
            "concept": concept,
            "mastery": round(mastery, 1),
        })
    
    # Priority 3: Concepts not practiced recently (spaced repetition)
    now = datetime.now(timezone.utc)
    stale_concepts = []
    for c in concept_states:
        last_seen = c.get("last_seen")
        if last_seen:
            if isinstance(last_seen, str):
                try:
                    last_dt = datetime.fromisoformat(last_seen.replace("Z", "+00:00"))
                    days_since = (now - last_dt).days
                    if days_since >= 3 and c.get("mastery_estimate", 50) < 80:
                        stale_concepts.append((c, days_since))
                except ValueError:
                    pass
    
    stale_concepts.sort(key=lambda x: x[1], reverse=True)
    for concept_state, days in stale_concepts[:1]:
        concept = concept_state.get("concept", "Unknown")
        actions.append({
            "id": f"review_{concept}",
            "type": "spaced_review",
            "label": f"Review {concept}",
            "reason": f"Last practiced {days} days ago",
            "cta": f"practice_concept:{concept}",
            "priority": 3,
            "estimated_minutes": 5,
            "concept": concept,
            "days_since": days,
        })
    
    # Priority 4: General practice for overall improvement
    if len(actions) < 3:
        daily_goal = preferences.get("daily_goal_minutes", 15)
        actions.append({
            "id": "general_practice",
            "type": "general_practice",
            "label": "Start a practice session",
            "reason": f"Work towards your {daily_goal} minute daily goal",
            "cta": "start_practice",
            "priority": 4,
            "estimated_minutes": daily_goal,
        })
    
    # Sort by priority and return top actions
    actions.sort(key=lambda x: x.get("priority", 99))
    return actions[:5]


# ---------------------------------------------------------------------------
# Memory Context for LLM Prompting
# ---------------------------------------------------------------------------

def build_memory_context(
    concept_states: List[Dict[str, Any]],
    recent_sessions: List[Dict[str, Any]],
    misconceptions: List[Dict[str, Any]],
    preferences: Dict[str, Any],
    purpose: str = "practice_generation",
) -> Dict[str, Any]:
    """
    Build a compact memory context for LLM prompting.
    
    The context should be under ~1-2KB of text and contain:
    - Top weak concepts (ranked)
    - Prerequisite gaps (if known)
    - Preferred difficulty/pacing
    - Last session failure modes
    - Any active misconceptions
    
    Args:
        concept_states: List of student concept mastery states
        recent_sessions: Recent session summaries
        misconceptions: Active misconceptions
        preferences: Student preferences
        purpose: Purpose of the context (e.g., practice_generation, tutoring)
        
    Returns:
        Compact context dict for LLM consumption
    """
    # Get weak concepts sorted by mastery
    weak_concepts = sorted(
        [c for c in concept_states if c.get("mastery_estimate", 50) < 70],
        key=lambda x: x.get("mastery_estimate", 50)
    )[:5]
    
    # Get strong concepts
    strong_concepts = sorted(
        [c for c in concept_states if c.get("mastery_estimate", 50) >= 70],
        key=lambda x: x.get("mastery_estimate", 50),
        reverse=True
    )[:3]
    
    # Extract failure modes from recent sessions
    failure_modes = []
    for session in recent_sessions[:3]:
        pacing = session.get("pacing_summary")
        if pacing == "rushed":
            failure_modes.append("tends to rush answers")
        elif pacing == "slow":
            failure_modes.append("takes extra time on questions")
        
        for weakness in session.get("main_weaknesses", [])[:2]:
            concept = weakness.get("concept")
            if concept:
                failure_modes.append(f"struggled with {concept}")
    
    # Deduplicate failure modes
    failure_modes = list(dict.fromkeys(failure_modes))[:5]
    
    # Active misconceptions
    active_misconceptions = [
        {
            "concept": m.get("concept"),
            "type": m.get("misconception_type"),
            "description": m.get("description"),
        }
        for m in misconceptions
        if not m.get("resolved")
    ][:5]
    
    context = {
        "purpose": purpose,
        "student_profile": {
            "difficulty_preference": preferences.get("difficulty_tolerance", "medium"),
            "pacing_preference": preferences.get("pacing_preference", "normal"),
            "focus_topics": preferences.get("focus_topics", [])[:3],
        },
        "knowledge_state": {
            "weak_concepts": [
                {
                    "concept": c.get("concept"),
                    "mastery": round(c.get("mastery_estimate", 50), 1),
                    "attempts": c.get("attempts", 0),
                }
                for c in weak_concepts
            ],
            "strong_concepts": [
                {
                    "concept": c.get("concept"),
                    "mastery": round(c.get("mastery_estimate", 50), 1),
                }
                for c in strong_concepts
            ],
        },
        "failure_modes": failure_modes,
        "active_misconceptions": active_misconceptions,
        "generated_at": iso_utc_now(),
    }
    
    return context


# ---------------------------------------------------------------------------
# Memory Profile (Safe Subset for Student UI)
# ---------------------------------------------------------------------------

def build_student_profile(
    concept_states: List[Dict[str, Any]],
    recent_sessions: List[Dict[str, Any]],
    action_plan: Optional[Dict[str, Any]],
    preferences: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Build a student-facing memory profile summary.
    
    This is a safe subset of memory for the student UI, showing:
    - Overall mastery metrics
    - Progress indicators
    - Recommended actions
    
    Args:
        concept_states: List of student concept mastery states
        recent_sessions: Recent session summaries
        action_plan: Current action plan
        preferences: Student preferences
        
    Returns:
        Profile dict safe for student UI display
    """
    # Calculate overall mastery
    if concept_states:
        mastery_values = [c.get("mastery_estimate", 50) for c in concept_states]
        overall_mastery = sum(mastery_values) / len(mastery_values)
    else:
        overall_mastery = 50.0
    
    # Calculate total attempts and correct
    total_attempts = sum(c.get("attempts", 0) for c in concept_states)
    total_correct = sum(c.get("correct_count", 0) for c in concept_states)
    overall_accuracy = (total_correct / max(1, total_attempts)) * 100
    
    # Identify areas for improvement and strengths
    sorted_concepts = sorted(concept_states, key=lambda x: x.get("mastery_estimate", 50))
    weak_areas = [
        {"concept": c.get("concept"), "mastery": round(c.get("mastery_estimate", 50), 1)}
        for c in sorted_concepts[:3] if c.get("mastery_estimate", 50) < 60
    ]
    strong_areas = [
        {"concept": c.get("concept"), "mastery": round(c.get("mastery_estimate", 50), 1)}
        for c in sorted_concepts[-3:][::-1] if c.get("mastery_estimate", 50) >= 70
    ]
    
    # Recent progress
    recent_scores = [s.get("score_percent", 0) for s in recent_sessions[:5]]
    avg_recent_score = sum(recent_scores) / len(recent_scores) if recent_scores else None
    
    profile = {
        "overall": {
            "mastery": round(overall_mastery, 1),
            "accuracy": round(overall_accuracy, 1),
            "concepts_practiced": len(concept_states),
            "total_questions": total_attempts,
        },
        "weak_areas": weak_areas,
        "strong_areas": strong_areas,
        "recent_performance": {
            "sessions_count": len(recent_sessions),
            "avg_score": round(avg_recent_score, 1) if avg_recent_score else None,
        },
        "next_actions": action_plan.get("actions", [])[:3] if action_plan else [],
        "preferences": {
            "daily_goal_minutes": preferences.get("daily_goal_minutes", 15),
            "difficulty": preferences.get("difficulty_tolerance", "medium"),
        },
        "generated_at": iso_utc_now(),
    }
    
    return profile
