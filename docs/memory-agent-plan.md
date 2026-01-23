# Memory Agent for Personalized Student Tutoring (Plan)

## 1) Product Goal (What we’re building)
Create a **Memory Agent** that continuously captures learning signals for each student and turns them into **actionable, real‑time tutoring guidance** and **better quiz generation**. The end state is: each student effectively has a **personal AI tutor** that “remembers” how they learn, what they struggle with, what works for them, and what they should do next.

### What “works” looks like
- Navigation / usage feels fast (memory retrieval is low latency and cached).
- Each practice/assigned session adapts based on the student’s evolving memory (not generic).
- The student receives **clear next steps**: what to practice, why, and how (with justification).
- Teachers/admins get **aggregate, explainable** insights without exposing sensitive personal details.

### Non-goals (important constraints)
- We should **not** infer or store sensitive attributes (health, religion, politics, etc.).
- We should **not** store raw private content beyond what’s needed (data minimization).
- We should **not** create a “black box” that can’t be explained: recommendations must be traceable to signals.

---

## 2) Core Idea: Signals → Memory → Actions

### Signals (inputs)
Events produced by normal product usage, for example:
- Question attempts (selected answer, correct/incorrect, time spent, retries).
- Confidence / certainty (if we collect it) and hesitation signals (time-to-first-action).
- Weak concepts identified by analytics (from results endpoints).
- Session outcomes: score, completion, abandonment, time pressure, pacing.
- Teacher feedback (optional, later): notes, manual tags.

### Memory (representation)
We maintain multiple “layers” of memory that serve different purposes:
1. **Working memory (session-level)**: what’s happening *right now* in the current quiz/session.
2. **Episodic memory (session summaries)**: compressed “what happened” for each session.
3. **Semantic memory (knowledge state)**: concept mastery estimates, misconceptions, prerequisites.
4. **Procedural memory (learning strategies)**: what interventions helped (e.g., worked examples, spaced repetition).
5. **Preference memory (personalization)**: language, pacing, difficulty tolerance, goal preferences.

### Actions (outputs)
Memory powers:
- Real-time tutoring cues during a session (e.g., “slow down, read carefully, watch for X trap”).
- Next-best practice plan and micro-goals (“do 10 min on topic A with mixed difficulty”).
- Quiz generation parameters (topics, difficulty distribution, question type mix, pacing).
- Teacher dashboards (class-level aggregated weaknesses, not “private” memory).

---

## 3) Architecture: Agentic System Overview

### Key components
1. **Event Collector**
   - Emits structured events from frontend/backend (attempts, completions, hints, etc.).
2. **Memory Agent (service)**
   - Owns storage + transformation from events to memory objects.
3. **Tutor Agent**
   - Uses Memory Agent retrieval to deliver explanations + next steps.
4. **Quiz Generation Pipeline**
   - Pulls memory context to shape prompt/goals and reduce irrelevant content.

### Why a dedicated Memory Agent?
- Separates concerns: tutoring/generation logic stays clean; memory has its own lifecycle.
- Enables strict privacy & access control at one boundary.
- Supports *multiple* downstream consumers (practice generator, assigned tests, dashboards).

### Request/response contracts (high-level APIs)
The Memory Agent exposes:
- `POST /memory/events` – ingest events (batched)
- `GET /memory/profile?student_id=...` – current memory snapshot (safe subset for student UI)
- `GET /memory/context?student_id=...&purpose=practice_generation` – compact context for LLM prompting
- `GET /memory/next_actions?student_id=...` – ranked actionable plan with reasons
- `POST /memory/reflect` – scheduled/async reflection job (summarize + consolidate)

---

## 4) Data Model (Storage Strategy)

### Guiding principle: Event-sourcing + Derived State
Store a **raw event log** (append-only) and build **derived tables** that are quick to query.

#### A) Raw event log (append-only)
Table: `student_memory_events`
- `id`, `student_id`, `type`, `timestamp`
- `payload` (JSON)
- `source` (frontend/backend), `session_id`, `test_id`, `assignment_id`
- `version` (schema version for payload)

Benefits:
- Rebuild derived state if algorithms improve.
- Debugging: trace recommendations back to actual signals.

#### B) Derived state tables (fast, queryable)
1) `student_concept_state`
- per student × per concept: mastery estimate, confidence bands, last_seen, decay, error patterns

2) `student_misconceptions`
- concept → misconception cluster (e.g., “confuses boolean indexing with numeric indexing”)
- evidence counters + examples (sanitized)

3) `student_session_summaries`
- each completed session: duration, score, pacing, main weaknesses, recommended follow-up

4) `student_preferences`
- language, difficulty preference, pacing, preferred explanation style (optional + editable)

5) `student_action_plan`
- “recommended revision plan” computed daily/on-demand (cacheable)

#### C) Embeddings / vector memory (optional but powerful)
If we want semantic retrieval:
- Store embeddings for session summaries and misconception notes.
- Use `pgvector` (if on Postgres/Supabase) or a dedicated vector store.

Key point: embeddings should be built from **sanitized summaries**, not raw personal text.

---

## 5) Memory Update Logic (How memory evolves)

### 5.1 Concept mastery modeling (deterministic core)
Use a deterministic model as the backbone (fast, explainable), for example:
- **BKT (Bayesian Knowledge Tracing)** or a simplified mastery update rule:
  - correct → mastery increases; incorrect → mastery decreases
  - time pressure and guess likelihood adjust the update magnitude
  - decay over time for long gaps

Why deterministic core?
- Predictable, stable, low cost, debuggable.
- LLM can still add nuance later, but core state remains reliable.

### 5.2 Misconception detection (hybrid)
Two-tier approach:
1) Deterministic heuristics for common traps:
   - repeated wrong option mapping to known misconception templates
2) LLM-based clustering *offline/async*:
   - periodically summarize “what they keep getting wrong” into misconception statements

### 5.3 Reflection and consolidation (LLM used safely)
Run reflection jobs:
- End of session (async): produce a short structured summary
- Daily/weekly: consolidate multiple sessions into a stable “learning narrative”

Reflection output must be structured:
- `top_weak_concepts`, `top_strengths`
- `learning_strategy_notes` (what helps this student)
- `recommended_next_actions` (with reasons)
- `confidence` and `sources` (event ids or session ids)

---

## 6) Retrieval (How the tutor uses memory)

### 6.1 Context for practice quiz generation
When generating a practice quiz:
- Pull a *compact* context (target < ~1–2 KB of text) containing:
  - student’s top weak concepts (ranked)
  - prerequisite gaps (if known)
  - preferred difficulty/pacing
  - last session failure modes (e.g., “rushed choices”, “confuses X with Y”)
  - constraints (duration, number of questions)

The generator uses this context to:
- select concepts + sub-skills
- choose question types (definition vs application vs debugging)
- calibrate difficulty distribution and distractors
- include “anti-trap” items addressing misconceptions

### 6.2 Real-time tutoring cues during a session
During a quiz, retrieve:
- the misconception templates relevant to the current concept
- pacing recommendation (e.g., “slow down” if time pressure)
- “one sentence reminder” personalized to the student

Important: do not spam; provide cues only when high confidence.

### 6.3 Teacher/admin dashboards
Teachers/admins should see:
- aggregated class weaknesses (not personal sensitive memory)
- per student: concept mastery chart + recent sessions (no private inference)

---

## 7) “Real-time” Updates (What it means technically)

### Real-time in practice
We don’t need true millisecond-level streaming for everything. A pragmatic definition:
- During a quiz: update working memory every answer (client → server event).
- For UI dashboards: refresh every 15–60 seconds or on navigation.
- For planning: recompute after session completion or nightly.

### Low-latency tactics
- Use client-side optimistic updates for visible progress.
- Batch events (send every N events or every X seconds).
- Cache derived state heavily and refresh in background (stale-while-revalidate).

---

## 8) Guardrails: Privacy, Security, and UX Trust

### Privacy principles
- Store **only** what is needed for learning personalization.
- Avoid storing raw student text if not essential; prefer structured summaries.
- Offer transparency: “why am I seeing this recommendation?”

### Access control
- Student can read their own memory summary.
- Teacher can read per-student learning state *only for students in their classes*.
- Admin can read aggregate / config; personal data access should be audited.
- Enforce via RLS (Row Level Security) if using Supabase/Postgres.

### Safety in personalization
Avoid manipulative or emotionally charged coaching.
Keep feedback constructive and actionable.

---

## 9) Integration into Existing EFAIX Flows (Incremental rollout)

### Phase 0: Instrumentation (no behavior change)
- Emit standardized events for attempts/sessions.
- Validate event volume, correctness, and schema versioning.

### Phase 1: Memory v1 (deterministic)
- Build raw event log + concept mastery derived table.
- Update `/api/student/overview` and `/api/student/plan` to use derived state.

### Phase 2: Memory-powered quiz generation (controlled)
- Add `memory_context` to practice generation prompts.
- Start with small influence:
  - choose topics from top weaknesses
  - tune difficulty distribution modestly

### Phase 3: Reflection + misconception clustering (async)
- Session summaries and weekly consolidation.
- Add “why this is recommended” explanations.

### Phase 4: Real-time coaching UX
- In-quiz micro-coaching: pacing nudges, misconception warnings (sparingly).
- Add “Next actions” card that updates after each session.

---

## 10) Evaluation (Proving it works)

### Metrics
Learning outcomes:
- mastery delta over time per concept
- retention (post-gap performance)
Behavior:
- completion rate, time on task, return rate
Quality:
- student-reported helpfulness, teacher satisfaction
Operational:
- latency (memory retrieval), cost per active user

### A/B testing strategy
Compare:
- baseline (no memory) vs memory-driven goals vs memory-driven content + coaching
Guardrails:
- monitor churn and frustration signals

---

## 11) Failure Modes + Mitigations

### Common failure modes
- Over-personalization: student never sees new material.
- Wrong inference: memory “locks in” an incorrect belief.
- Too much intervention: distracting during quizzes.
- Privacy creep: storing too much detail.

### Mitigations
- Exploration budget: always include a % of varied items.
- Confidence thresholds + decay: forget weak evidence over time.
- “Student controls”: allow the student to reset/adjust preferences.
- Strict data retention and audit logs.

---

## 12) Concrete Implementation Milestones (Engineering Plan)

1) **Event schema + client emission**
   - Define canonical event types and payload versions.
2) **Memory storage + RLS**
   - Create tables + policies; verify access boundaries.
3) **Derived state job**
   - Worker that consumes events → updates mastery + summaries.
4) **Memory Agent API**
   - Endpoints for ingest/retrieve/context/plan.
5) **Prompt contracts**
   - Standard `memory_context` payload shape for generation + tutor.
6) **UI integration**
   - Student “Next actions” card + explanation (“because…”).
7) **Monitoring**
   - Latency, error rate, cost, event drop rate, drift detection.

---

## 13) Open Questions (Decisions we should make together)

1) **Mastery model choice**: BKT vs IRT vs custom heuristic?
2) **Granularity**: concept-only vs concept+subskill (more precise but harder to maintain).
3) **Memory retention window**: how long do we keep events? how do we “forget” safely?
4) **Student controls**: allow edits to preferences and “I already know this” feedback?
5) **Teacher input**: do we let teachers label misconceptions or override topics?

