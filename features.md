# Eval Features

## Existing Features

### EvalBot (integrated) — Plans: free (limited), pro, School Basic
EvalBot is the student-facing AI learning companion built directly into the platform. It supports conversational tutoring, explains concepts in plain language, and can answer questions using uploaded course files as context. The bot can also launch in focused modes tied to reports or weakness cards, helping students understand mistakes and build mini study plans. This makes it a guided, always-available support layer rather than a generic chat tool.

### Memory Agent (integrated) — Plans: free, pro, School Basic
The Memory Agent continuously captures learning signals and turns them into actionable guidance for students. It maintains multiple memory layers such as working, episodic, semantic, procedural, and preference memory, so the system can track mastery, misconceptions, and learning style over time. The agent exposes API endpoints for profiles, next actions, and compact context used for quiz generation. This creates a personal AI tutor that "remembers" how each student learns and adapts recommendations accordingly.

### Gamification System (integrated) — Plans: pro, School Basic
The gamification system tracks XP, levels, badges, streaks, and achievements to motivate regular practice. It surfaces progress in the student dashboard with XP goals and a clear path to the next level. The system helps reinforce consistency and gives learners quick feedback on their effort, not just their scores. It is designed as an opt-in experience based on plan level so it enhances, rather than distracts from, core study goals.

### AI Quiz Studio (integrated) — Plans: School Basic
The Quiz Studio lets educators generate assessments from course materials with a structured workflow. Teachers upload PDFs or slides, define question limits, choose a model, set difficulty mix, and optionally target Bloom taxonomy levels. The system runs a generation pipeline, provides progress and logs, and returns PDF or JSON outputs for review and download. Quizzes can be assigned to classes directly after creation.

### Practice Studio (integrated) — Plans: free (limited), pro, School Basic
Practice Studio gives students a guided way to create their own practice quizzes. Learners can upload course files, set topics, choose difficulty, and preview questions before generating a full practice set. The experience tracks practice history and allows targeted retries based on weaknesses, so students can turn feedback into focused practice. This provides self-serve, personalized study without waiting for new teacher-created assessments.

### Course Organization (integrated) — Plans: free, pro, School Basic
The course organization feature lets students group practice quizzes into named courses. Courses are optional and do not delete quizzes when removed, making the system flexible and backwards compatible. This helps learners keep multiple subjects organized and makes it easy to filter practice work by course. The feature is supported end-to-end with database tables, API endpoints, and dedicated UI pages.

### Reports and Insights (integrated) — Plans: free (basic), pro, School Basic
The reports experience aggregates test and practice results into clear, actionable insights. Students and teachers can review scores, strengths, weaknesses, and concept-level mastery, and drill into individual attempts. Reports include downloadable outputs (PDF and JSON) and provide context to EvalBot for tutoring follow-ups. This closes the loop from assessment to insight to targeted improvement.

### Profile Photo Management (integrated) — Plans: free, pro, School Basic
Profile photo management gives users control over their identity in the product. Users can upload, preview, rotate, and delete a profile photo, with strict file validation and storage rules. Updates are reflected immediately in the header across student, teacher, and admin layouts. This small feature improves personalization and trust while keeping security and privacy in place.

## Recommended Future Features

### Adaptive Learning Paths (not yet) — Plans: pro, School Basic
Build a guided learning path generator that sequences lessons, practice sets, and reviews based on Memory Agent signals. The path would adapt when a student masters concepts faster or struggles with prerequisites, ensuring time is spent where it matters most. Teachers could approve or override suggested paths, keeping human control while still leveraging personalization. This would turn Eval from a quiz engine into a full adaptive coaching system.

### Question Bank and Versioning (not yet) — Plans: School Basic
Introduce a centralized question bank with tagging, difficulty ratings, and learning outcome alignment. Teachers could reuse, remix, and version questions across courses while preserving audit history. A strong question bank would also allow cross-course analytics, identify the best-performing items, and reduce repeated work. It would make long-term content quality a measurable asset.

### Assignment Scheduling and Notifications (not yet) — Plans: School Basic
Add scheduling for quiz release, due dates, and timed availability windows. Students would receive automated reminders and clear pacing cues, while teachers could stagger content to match the syllabus. This feature would integrate with existing reports to track on-time completion and late trends. It would also reduce manual coordination for instructors.

### Collaborative Feedback and Peer Review (not yet) — Plans: School Basic
Enable structured feedback workflows where teachers can annotate questions, add rubric notes, and share targeted coaching with students. Add optional peer review modules for discussion and reflection, especially in higher-level courses. EvalBot could summarize peer feedback and highlight patterns for instructors. This would extend Eval beyond assessment into collaborative learning.

### Accessibility and Localization Expansion (not yet) — Plans: free, pro, School Basic
Expand accessibility support to meet WCAG best practices, including improved screen reader semantics, focus management, and high-contrast modes. Provide full UI localization plus multilingual quiz generation and feedback summaries. This would make Eval usable across more institutions and student populations. It also reinforces inclusion as the platform scales internationally.

### Institutional Analytics Dashboard (not yet) — Plans: School Basic
Create an admin-level analytics hub for schools to monitor adoption, outcomes, and equity at scale. Provide class-level comparisons, course-level mastery trends, and early risk alerts based on Memory Agent data. Exportable reports and data-sharing controls would help academic leadership make informed decisions. This feature would open the door to enterprise reporting and long-term value tracking.
