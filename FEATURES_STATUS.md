# Eval Feature Status

This file tracks the current feature set, brief descriptions, status, and next improvements.

Status legend:
- PERFECT: solid MVP implementation
- NEEDS IMPROVEMENTS: functional but should be improved
- DEMO: placeholder or MVP simulation only

## Core platform

### Authentication + roles (Student/Teacher/Admin/Superadmin)
Status: NEEDS IMPROVEMENTS  
Description: Role-gated access with session-based auth and protected routes.  
To improve:
- Add password reset + email verification.
- Add account lockout, MFA, and audit logs.

### Plan gating (Free/Pro/School)
Status: NEEDS IMPROVEMENTS  
Description: Feature access is segmented by plan with UI hints for upgrades.  
To improve:
- Enforce all plan limits at the API level.
- Add usage counters, alerts, and self-serve upgrades.

### Billing + checkout
Status: DEMO  
Description: Pro/School CTAs exist, but payments are not integrated.  
To improve:
- Integrate Stripe (subscriptions + invoices).
- Add billing portal and receipts.

## Assessment creation

### Quiz studio (AI generation)
Status: NEEDS IMPROVEMENTS  
Description: Generate quizzes from files or topics with configurable difficulty.  
To improve:
- Add quality controls, redlines, and “regenerate section” tools.
- Add multi-document source attribution.

### Question types + rubrics
Status: NEEDS IMPROVEMENTS  
Description: Supports MCQ and short-answer evaluation with rubric-style feedback.  
To improve:
- Expand question types (true/false, matching, numeric).
- Improve rubric calibration and scoring consistency.

### Integrity signals
Status: NEEDS IMPROVEMENTS  
Description: Integrity-focused UX is present; detection signals are basic.  
To improve:
- Add plagiarism/AI-detection integrations.
- Add proctoring and anomaly scoring.

## Learning & practice

### Practice quizzes + adaptive flow
Status: NEEDS IMPROVEMENTS  
Description: Students can practice with adaptive logic and track progress.  
To improve:
- Add mastery-based progression and retry logic.
- Add session summaries and spaced repetition.

### EvalBot tutoring
Status: NEEDS IMPROVEMENTS  
Description: Contextual chatbot for weaknesses and reports.  
To improve:
- Add document citations + memory.
- Add guardrails and teacher override prompts.

### Courses + organization
Status: NEEDS IMPROVEMENTS  
Description: Organize practice and assigned work under courses.  
To improve:
- Add bulk import and folder-level analytics.
- Improve course settings and permissions.

## School plan (classroom workflows)

### Classes + assignments
Status: NEEDS IMPROVEMENTS  
Description: Create classes, assign tests, and track completion.  
To improve:
- Add scheduling, due-date policies, and grading flows.
- Add bulk roster import and SIS sync.

### Teacher + admin dashboards
Status: NEEDS IMPROVEMENTS  
Description: Dashboards show performance summaries and class health.  
To improve:
- Add drill-down analytics and exportable reports.
- Add policy controls and audit activity.

### Reports + mastery analytics
Status: NEEDS IMPROVEMENTS  
Description: Reports highlight gaps, strengths, and quiz outcomes.  
To improve:
- Add cohort comparisons and growth tracking.
- Add shareable report links and PDF exports.

## Supporting systems

### Memory agent + personalization
Status: NEEDS IMPROVEMENTS  
Description: Stores signals to tailor follow-up practice.  
To improve:
- Add retention policies and transparency UI.
- Improve personalization algorithms.

### Gamification
Status: NEEDS IMPROVEMENTS  
Description: XP, badges, and streaks to increase engagement.  
To improve:
- Add admin controls and classroom leaderboards.
- Add rewards and milestone tracking.

### File storage + exports
Status: NEEDS IMPROVEMENTS  
Description: Supabase storage for uploads and generated outputs.  
To improve:
- Add signed URL rotation and storage lifecycle rules.
- Add export history and retrieval UI.
