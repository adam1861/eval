# Eval — Assessment & Learning Platform

**A joint project by [Adam LACHKAR](https://github.com/adam1861) and Ayoub En-nadif.**

Eval connects assessment creation, student practice, and learning insights across four role experiences. This repository presents the original project as an interactive portfolio demo, with the Python assessment pipeline retained for code review.

**[Open the live demo](https://eval-portfolio-demo.vercel.app)** · **[Engineering story](docs/ENGINEERING.md)** · **[Product screenshots](docs/GALLERY.md)**

Built with **React, TypeScript, Vite, and Python**, with **LangGraph** orchestration in the original assessment pipeline.

![Eval student dashboard showing learning progress, recent activity, and practice actions](docs/assets/student-dashboard.png)

## The problem we explored

Teachers need to turn course material into useful assessments and see where a class needs support. Students need practice, answer feedback, and a clear view of concepts to revisit. School administrators need visibility into classes, people, and assessment activity.

We developed Eval to connect these workflows: **course material → assessments → answers → learning insights**. The public demo makes the product easy to explore without an account, database, API key, or backend setup.

## Our shared contribution

Adam LACHKAR and Ayoub En-nadif developed the original project together. We shared work across product design, the frontend, backend integration, and the assessment pipeline.

Our joint work includes:

- The student, teacher, school admin, and platform admin interfaces, with shared navigation and UI components.
- Assessment creation and management, quiz-taking interactions, class workflows, and learning reports.
- The Python workflow for document extraction, text preparation, question generation, validation, repair, and rendering.
- Answer evaluation, mastery scoring, recommendation logic, and integration between the product layers.

The portfolio edition preserves that work through accessible role views and reference source, while using fictional data and simulated AI responses. Third-party components and assets are credited in [Attributions](Eval_interface/src/Attributions.md).

## Explore in a few minutes

| Experience | Try it |
| --- | --- |
| [Student](https://eval-portfolio-demo.vercel.app/student/dashboard) | Browse courses, complete a sample quiz, and inspect learning progress |
| [Teacher](https://eval-portfolio-demo.vercel.app/teacher/dashboard) | Explore the assessment studio, test management, and class reports |
| [School admin](https://eval-portfolio-demo.vercel.app/admin/dashboard) | Inspect users, classes, assessment review, and school analytics |
| [Platform admin](https://eval-portfolio-demo.vercel.app/superadmin/dashboard) | Explore institution management, platform metrics, and sample support tickets |

Switch roles from the header at any time. For a short walkthrough, [take the sample assessment](https://eval-portfolio-demo.vercel.app/student/quiz/practice/test-1), then [inspect the reports](https://eval-portfolio-demo.vercel.app/student/reports). Sample report data is illustrative. Local edits and quiz sessions reset on reload.

## Product views

<details>
<summary>Teacher dashboard — assessment status and class health</summary>

![Teacher dashboard showing assessment status, class health, and teaching actions](docs/assets/teacher-dashboard.png)

</details>

<details>
<summary>Assessment — answer selection, progress, and local scoring</summary>

![Sample multiple-choice assessment with question progress and answer choices](docs/assets/assessment.png)

</details>

<details>
<summary>Reports — concept mastery, revision priorities, and sample results</summary>

![Student reports showing concept mastery, revision priorities, and a sample practice result](docs/assets/learning-reports.png)

![Teacher class report showing a fictional student's assessment result](docs/assets/class-reports.png)

</details>

See the [full product gallery](docs/GALLERY.md) for screenshots and direct links to each view.

## Engineering decisions

| Decision | Reason | Tradeoff |
| --- | --- | --- |
| Role-specific routes with shared components | Focus each audience's workflow while reusing navigation, forms, and report UI | Shared data contracts need to remain consistent across views |
| An explicit Python pipeline with validation and repair paths | Separate generation from checks before accepting question output | More orchestration, intermediate state, and potential provider calls |
| Caching, checkpoints, and retry utilities | Support reuse and recovery during multi-stage processing | Additional cache and artifact management; no benchmark speedup is claimed |
| A browser-only adapter for the public demo | Keep the interface interactive and easy to host without private services | Scripted AI, illustrative metrics, and no persistent or multi-user state |

The [engineering story](docs/ENGINEERING.md) explains the problem, architecture, challenges, and tradeoffs, with links to the implementation. The [architecture notes](docs/ARCHITECTURE.md) describe the demo's data flow.

## Demo scope

Visitors can browse all four roles, complete the three-question sample assessment with local scoring, edit sample records, and preview the assessment-generation and chatbot workflows. Selected document contents stay on the visitor's device.

**AI generation and chat are scripted; metrics are illustrative.** Live document processing, PDF exports, authentication, billing, and database persistence are unavailable in the static demo. Unsupported actions display a demo message. Use fictional information in sample forms.

The original Python pipeline in `backend/` is separate reference source. It is not invoked by the browser or deployed with the demo; running its provider-backed scripts requires separate dependencies and configuration.

## Run locally

Requires Node.js 22 LTS or newer and npm. No environment file is needed for the frontend.

```bash
cd Eval_interface
npm ci
npm run dev
```

Open the URL printed by Vite, normally `http://localhost:3000`.

```bash
npm run build       # Production output in Eval_interface/build
npm run preview     # Preview the production build
npx playwright install chromium
npm test            # Browser checks for roles, scoring, local edits, and reports
```

To test the deployed site instead of starting a local server:

```bash
PLAYWRIGHT_BASE_URL=https://eval-portfolio-demo.vercel.app npm test
```

## Code-review guide

| Start here | What it demonstrates |
| --- | --- |
| [Role routes](Eval_interface/src/routes/AppRouter.tsx) | Route composition and page loading |
| [Demo state and actions](Eval_interface/src/demo/store.ts) | In-memory interactions and sample quiz scoring |
| [Quiz experience](Eval_interface/src/components/QuizTaking.tsx) | Answer selection, feedback, and completion states |
| [Assessment pipeline](backend/pipeline/graph.py) | Generation, validation, repair, and review orchestration |
| [Browser tests](Eval_interface/tests/demo.spec.ts) | Coverage of the main visitor flows |

## Deployment, security, and attribution

The demo is deployed on Vercel as a static Vite application. See [deployment notes](docs/DEPLOYMENT.md) for build settings and SPA routing.

The repository includes build, browser-test, dependency-audit, and secret-scanning checks. See [SECURITY.md](SECURITY.md) for scan scope and reporting guidance, [CONTRIBUTING.md](CONTRIBUTING.md) for development conventions, and [Attributions](Eval_interface/src/Attributions.md) for third-party credits.

## License

Licensed under the [MIT License](LICENSE). Copyright © 2026 Adam LACHKAR and Ayoub En-nadif. Third-party components and assets retain their respective licenses; see [Attributions](Eval_interface/src/Attributions.md).
