# Memory Agent Implementation Summary

## Overview

This document summarizes the implementation of the Memory Agent for personalized student tutoring in the EFAIX platform. The Memory Agent continuously captures learning signals for each student and transforms them into actionable, real-time tutoring guidance and improved quiz generation.

## Files Changed/Created

### New Files

1. **`backend/supabase/schema.sql`** (consolidated)
   - SQL schema for all EFAIX tables including Memory Agent tables
   - Implements event-sourcing pattern with raw event log
   - Derived state tables for fast queries

2. **`backend/supabase/RLS.sql`** (consolidated)
   - Row Level Security policies for all EFAIX tables including Memory Agent
   - Ensures proper access control

3. **`backend/server/memory_agent.py`**
   - Core Memory Agent service module
   - Contains all algorithms and helper functions

4. **`docs/MEMORY_AGENT_SUMMARY.md`** (this file)
   - Comprehensive documentation of implementation

### Modified Files

1. **`backend/server/main.py`**
   - Added Memory Agent API endpoints
   - Integrated memory event emission in quiz answer submission

---

## New API Endpoints

### 1. POST `/api/memory/events`
**Purpose:** Ingest learning events into the Memory Agent

**Request Body:**
```json
{
  "events": [
    {
      "event_type": "question_attempt",
      "payload": {
        "position": "course/Module/Concept",
        "is_correct": true,
        "difficulty": "medium",
        "time_ratio": 1.2
      },
      "session_id": "ses_xxx",
      "test_id": "tst_xxx"
    }
  ]
}
```

**Response:**
```json
{
  "processed": 1,
  "errors": null,
  "student_id": "usr_xxx"
}
```

### 2. GET `/api/memory/profile`
**Purpose:** Get student's memory profile summary for UI display

**Response:**
```json
{
  "profile": {
    "overall": {
      "mastery": 65.5,
      "accuracy": 72.3,
      "concepts_practiced": 12,
      "total_questions": 45
    },
    "weak_areas": [
      {"concept": "Arrays", "mastery": 42.0}
    ],
    "strong_areas": [
      {"concept": "Variables", "mastery": 85.0}
    ],
    "next_actions": [...]
  }
}
```

### 3. GET `/api/memory/context?purpose=practice_generation`
**Purpose:** Get compact memory context for LLM prompting (~1-2KB)

**Response:**
```json
{
  "context": {
    "purpose": "practice_generation",
    "student_profile": {
      "difficulty_preference": "medium",
      "pacing_preference": "normal"
    },
    "knowledge_state": {
      "weak_concepts": [...],
      "strong_concepts": [...]
    },
    "failure_modes": ["tends to rush answers"],
    "active_misconceptions": [...]
  }
}
```

### 4. GET `/api/memory/next_actions`
**Purpose:** Get ranked actionable next steps for the student

**Response:**
```json
{
  "actions": [
    {
      "id": "practice_Arrays",
      "type": "practice_concept",
      "label": "Practice Arrays",
      "reason": "Mastery at 42% needs improvement",
      "cta": "practice_concept:Arrays",
      "priority": 2,
      "estimated_minutes": 10
    }
  ]
}
```

### 5. POST `/api/memory/reflect`
**Purpose:** Trigger reflection job to consolidate memory

**Request Body:**
```json
{
  "type": "session",
  "session_id": "ses_xxx"
}
```

**Response:**
```json
{
  "summary": {
    "question_count": 10,
    "correct_count": 7,
    "score_percent": 70.0,
    "pacing_summary": "on_pace",
    "main_weaknesses": [...],
    "main_strengths": [...],
    "recommended_followup": [...]
  }
}
```

### 6. GET `/api/memory/concepts`
**Purpose:** Get all concept mastery states for the student

### 7. GET `/api/memory/misconceptions`
**Purpose:** Get active misconceptions for the student

### 8. PUT `/api/memory/preferences`
**Purpose:** Update student learning preferences

---

## Database Schema

### Tables Created

1. **`EFAIX_memory_events`** - Raw event log (append-only)
   - `id`, `student_id`, `event_type`, `ts`, `payload` (JSONB)
   - Indexes on student_id, event_type, session_id

2. **`EFAIX_student_concept_state`** - Per-concept mastery state
   - `mastery_estimate`, `confidence_lower`, `confidence_upper`
   - `attempts`, `correct_count`, `incorrect_count`
   - `last_seen`, `decay_factor`, `error_patterns`

3. **`EFAIX_student_misconceptions`** - Detected misconceptions
   - `concept`, `misconception_type`, `description`
   - `evidence_count`, `severity`, `resolved`

4. **`EFAIX_student_session_summaries`** - Compressed session records
   - `duration_seconds`, `question_count`, `score_percent`
   - `main_weaknesses`, `main_strengths`, `recommended_followup`

5. **`EFAIX_student_preferences`** - Learning preferences
   - `difficulty_tolerance`, `pacing_preference`
   - `daily_goal_minutes`, `focus_topics`

6. **`EFAIX_student_action_plans`** - Cached action plans
   - `actions`, `priority_concepts`, `estimated_duration_minutes`

7. **`EFAIX_memory_reflections`** - Reflection job tracking

---

## Core Algorithms

### 1. BKT-Inspired Mastery Update

The mastery update algorithm uses a deterministic model inspired by Bayesian Knowledge Tracing:

```python
def compute_mastery_update(
    current_mastery: float,
    is_correct: bool,
    difficulty: str,
    time_ratio: float,
    days_since_last_seen: Optional[float],
) -> Tuple[float, Dict[str, Any]]:
```

**Key features:**
- Correct answers increase mastery with diminishing returns
- Incorrect answers decrease mastery with floor protection
- Difficulty multipliers (easy: 0.8, medium: 1.0, hard: 1.2, very_hard: 1.4)
- Time pressure adjustment for rushed/slow responses
- Time decay for concepts not practiced recently
- Slip/guess probability accounting

### 2. Misconception Detection

Pattern matching to identify common misconception types:
- **Negation confusion**: Mixing up boolean logic
- **Off-by-one errors**: Numeric calculation mistakes
- **Partial understanding**: Incomplete concept grasp
- **Repeated difficulty**: Pattern of errors on same concept

### 3. Session Summary Generation

Analyzes completed sessions to produce:
- Overall performance metrics
- Pacing patterns (rushed, on_pace, slow)
- Main weaknesses and strengths by concept
- Recommended follow-up actions

### 4. Next Actions Recommendation

Prioritized action plan considering:
1. Pending assignments (highest priority)
2. Weak concepts needing practice
3. Spaced repetition for stale concepts
4. General practice towards daily goals

---

## Integration Points

### Quiz Answer Submission

Memory events are automatically emitted when students answer quiz questions:

```python
# In practice_answer() and assigned_answer()
_emit_memory_event_for_answer(
    student_id=str(user.get("id") or ""),
    session_id=str(sess.get("id") or ""),
    test_id=test_id,
    assignment_id=assignment_id,
    evaluation=evaluation,
    mastery=mastery,
)
```

This integration ensures:
- Every answer updates concept mastery state
- Misconceptions are detected automatically
- No additional frontend changes required

---

## Memory Layers

The implementation supports the five memory layers from the plan:

1. **Working Memory** (session-level)
   - Tracked via session_id in events
   - Real-time state during quiz sessions

2. **Episodic Memory** (session summaries)
   - `EFAIX_student_session_summaries` table
   - Generated via `/api/memory/reflect` endpoint

3. **Semantic Memory** (knowledge state)
   - `EFAIX_student_concept_state` table
   - Concept mastery estimates and confidence bounds

4. **Procedural Memory** (learning strategies)
   - Tracked in `recommended_followup` and action plans
   - What interventions helped the student

5. **Preference Memory** (personalization)
   - `EFAIX_student_preferences` table
   - Student-editable settings

---

## Privacy & Security

### Data Minimization
- Only essential learning data is stored
- Answers are not stored raw; only structured metrics

### Access Control
- RLS policies restrict access to student's own data
- Service role bypass for backend operations
- No sensitive attributes inferred or stored

### Transparency
- All recommendations include "reason" field
- Actions are traceable to source events

---

## Future Enhancements

### Phase 3: Reflection + Misconception Clustering
- LLM-based async misconception clustering
- Weekly consolidation of learning narratives

### Phase 4: Real-time Coaching UX
- In-quiz micro-coaching with pacing nudges
- Misconception warnings (sparingly used)
- "Next actions" card after each session

### Quiz Generation Integration
- Pass `memory_context` to LLM prompts
- Personalized topic selection
- Difficulty calibration based on mastery

---

## Event Types

| Event Type | Description |
|------------|-------------|
| `question_attempt` | Student answered a question |
| `session_start` | Quiz session started |
| `session_end` | Quiz session completed |
| `hint_requested` | Student requested a hint |
| `concept_reviewed` | Student reviewed a concept |
| `preference_updated` | Student updated preferences |

---

## Configuration

### Environment Variables (Future)
```env
EFAIX_MEMORY_ENABLED=1           # Enable memory agent
EFAIX_MEMORY_DECAY_DAYS=30       # Max decay period
EFAIX_MEMORY_REFLECTION_ASYNC=1  # Async reflection jobs
```

---

## Testing the Implementation

### Quick API Test
```bash
# Get student profile
curl -X GET "http://localhost:8001/api/memory/profile" \
  -H "Authorization: Bearer $TOKEN"

# Ingest an event
curl -X POST "http://localhost:8001/api/memory/events" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "events": [{
      "event_type": "question_attempt",
      "payload": {
        "position": "course/Python/Variables",
        "is_correct": true,
        "difficulty": "easy",
        "time_ratio": 1.0
      }
    }]
  }'

# Get next actions
curl -X GET "http://localhost:8001/api/memory/next_actions" \
  -H "Authorization: Bearer $TOKEN"
```

---

## Security Summary

### CodeQL Analysis
The implementation was scanned using CodeQL and **no security vulnerabilities were found**.

### Security Considerations Addressed
1. **Authentication required** - All memory endpoints require valid session tokens
2. **Authorization enforced** - Memory data is scoped to the authenticated student
3. **Row Level Security** - Database tables use RLS policies
4. **No sensitive data inference** - The system does not infer or store health, religion, politics, or other sensitive attributes
5. **Data minimization** - Only learning-relevant metrics are stored
6. **Input validation** - Event payloads are validated before processing
7. **No SQL injection** - Uses parameterized queries via Supabase client

### Potential Considerations (Not Vulnerabilities)
- In-memory storage (used for development) should be replaced with Supabase tables for production
- Thread-safe data structures could be used for high-concurrency scenarios

---

## Summary

The Memory Agent implementation provides:

✅ **Event-sourced architecture** - Raw events stored for full audit trail
✅ **Deterministic mastery model** - Predictable, explainable, low-cost
✅ **Misconception detection** - Pattern-based identification
✅ **Session summaries** - Compressed learning records
✅ **Personalized action plans** - Ranked, actionable next steps
✅ **LLM-ready context** - Compact memory for prompts
✅ **Privacy-first design** - Data minimization and access control
✅ **Seamless integration** - Automatic event emission from quiz flow
✅ **Security verified** - CodeQL scan passed with no alerts

The foundation is now in place for personalized tutoring at scale, with each student effectively having an AI tutor that remembers their learning journey.
