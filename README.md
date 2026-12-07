# Eval — Assessment Platform Demo

An interactive showcase of an assessment and learning platform, built with **React, TypeScript, and Vite**. Explore four perspectives on the same product through a persistent role picker — no account, database, API key, or backend required.

![Eval demo role selection](docs/assets/demo.png)

**[Open the live demo](https://eval-portfolio-demo.vercel.app)**

## Explore the demo

| Role | What to explore |
| --- | --- |
| Student | Learning dashboard, courses, sample quizzes, reports, and concept weaknesses |
| Teacher | Assessment studio, test management, class engagement, and reports |
| School admin | Users, classes, assessment review, and school analytics |
| Platform admin | Institutions, platform metrics, and sample support tickets |

Start on the role-selection page or open `/student/dashboard`, `/teacher/dashboard`, `/admin/dashboard`, or `/superadmin/dashboard` directly. Switch roles at any time using the header.

## Run locally

Requires Node.js 22 LTS or newer and npm.

```bash
cd Eval_interface
npm ci
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:3000`). No environment file is needed.

```bash
npm run build       # Production files in Eval_interface/build
npm run preview     # Preview the production build
npx playwright install chromium
npm test            # Role switching, quiz scoring, local edits, mobile layout
```

## What works in the showcase

- Browse the four role interfaces with fictional people, school records, and learning data.
- Complete the three-question sample assessment with local scoring and feedback.
- Create, edit, and delete sample courses and management records in memory.
- Preview the assessment-generation and chatbot workflows using fixed examples.
- Select files locally; document contents are never uploaded or processed by an AI provider.
- Reload or use **Reset** to restore the seed data.

**Demo boundaries:** AI generation and chat are scripted; metrics are illustrative. PDF exports, live document processing, authentication, billing, and database persistence are unavailable. Unsupported actions show a demo message rather than contacting a server. Use fictional information in sample forms.

## Project structure

```text
Eval_interface/          React application and static assets
  src/demo/data.ts      Fictional seed data and role definitions
  src/demo/store.ts     In-memory actions and sample quiz scoring
  src/components/       Shared UI and role-specific experiences
  src/pages/            Route-level views
  src/utils/api.ts      Local adapter used by the original UI
backend/                Original Python assessment pipeline (reference source)
docs/                   Architecture and static-hosting notes
.github/workflows/      Build and secret-scanning checks
```

The Python pipeline is retained to showcase the original engineering work: extraction, chunking, question generation, validation, repair, evaluation, and recommendation. It is separate from the static demo and is not deployed or invoked by the browser. See [architecture](docs/ARCHITECTURE.md).

## Deployment

Deploy `Eval_interface` as a static Vite application with build command `npm run build` and output directory `build`. Configure a fallback to `index.html` for role-route refreshes. The included `Eval_interface/vercel.json` supplies that fallback. See [hosting notes](docs/DEPLOYMENT.md).

## Security and attribution

No credentials are needed to run the demo. Production auth, database integration, storage clients, contact forms, and server deployment configuration have been removed. See [security policy and scan details](SECURITY.md) and [third-party attributions](Eval_interface/src/Attributions.md).
