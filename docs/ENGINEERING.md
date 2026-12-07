# Engineering story

Eval is a joint project by **Adam LACHKAR and Ayoub En-nadif**. We worked together across product design, the frontend, backend integration, and the assessment pipeline. The work below represents our shared contribution.

## The problem

An assessment workflow spans several people and several kinds of information. A teacher needs to turn course material into questions and understand class performance. A student needs to practice, review answers, and identify concepts to revisit. Administrators need a view of classes, people, and assessment activity.

The project explores how to connect those workflows in one product: course material → assessment → answers → learning insights. The public demo lets visitors inspect the interface and complete a sample assessment without creating accounts or configuring services.

## Two parts of the repository

| Part | Purpose | Execution |
| --- | --- | --- |
| React application | Demonstrate the student, teacher, school admin, and platform admin experiences | Runs in the browser with fictional data |
| Python assessment pipeline | Preserve the original extraction, generation, validation, evaluation, and recommendation implementation for code review | Reference source; separate setup and provider configuration required |

The public demo has scripted generation and chat responses. Its sample metrics demonstrate the interface; they are not measurements of real students or evidence of model accuracy.

## Key decisions and tradeoffs

| Decision | Why it fits the project | Tradeoff |
| --- | --- | --- |
| Separate role routes and shared UI components | Give each audience a focused workflow while reusing the shell, cards, forms, and report components | Shared components must handle different roles and response shapes consistently |
| An explicit graph for the Python pipeline | Make extraction, validation, repair, review, and rendering visible as separate steps | More orchestration code and intermediate state than a single generation call |
| Validation and bounded repair/regeneration paths | Handle malformed output and incomplete question banks before continuing to later stages | Additional generation attempts can increase latency and provider cost |
| Node caching, checkpoints, and retry utilities | Provide mechanisms for avoiding repeated computation and recovering intermediate work | Cache keys, file artifacts, and resume behavior require careful handling; these are mechanisms, not a claim of measured speedup |
| A local adapter behind the existing frontend request interface | Preserve the product screens while replacing server calls with in-memory actions | The adapter must follow each screen's expected contract; it cannot demonstrate real multi-user behavior |
| URL-based role selection in the demo | Make every perspective accessible through direct links, the header, and browser history | Role selection is presentation only and does not provide authorization |
| In-memory state and local file previews | Give visitors a reversible experience with no database or credential setup | Changes disappear on reload; uploaded documents are not processed by a live AI service |

## Assessment pipeline

The original pipeline source uses LangGraph to coordinate stages and conditional paths. This diagram summarizes the main stages; the implementation includes additional language handling and question-review paths.

```mermaid
flowchart LR
    A[Course files] --> B[Extract and prepare text]
    B --> C[Chunk and structure]
    C --> D{Validate}
    D -->|Repair or regenerate| C
    D -->|Valid| E[Generate questions]
    E --> F{Validate and review}
    F -->|Repair or regenerate| E
    F -->|Accepted| G[Annotate and translate]
    G --> H[Quiz JSON and PDF]
```

Read [graph.py](../backend/pipeline/graph.py) for orchestration, [config.py](../backend/pipeline/config.py) for retry/repair bounds, [node_cache.py](../backend/pipeline/node_cache.py) for caching, and [checkpoint.py](../backend/pipeline/checkpoint.py) for checkpoint handling. Answer evaluation, mastery scoring, and question recommendation are kept in the adjacent Python modules.

Validation helps catch structural problems. It does not establish that a generated question is educationally valid or that a model's answer evaluation is correct. Those claims would require a reviewed evaluation dataset and measured results.

## Challenges illustrated by the implementation

**Keeping the workflow coherent across roles.** Classes, assignments, students, and tests appear in several views. Their identifiers and response shapes need to agree. During the portfolio conversion, browser checks exposed a class-member representation mismatch and a report that displayed a raw answer count as a percentage. Normalizing member identifiers and preferring the percentage field restored the report flow; a browser test now covers both cases.

**Handling generated output as uncertain input.** The pipeline separates generation from validation and repair. Review can remove questions, so regeneration and unique-question checks matter before deciding the requested assessment is complete. Bounded attempts give failures an explicit stopping point.

**Keeping a public demo easy to inspect.** Requiring an account or a running database would add friction before visitors could see the product. The local adapter retains interactive quiz scoring and management actions while allowing static hosting. Scripted AI output and reset-on-reload behavior are stated in the interface and documentation.

## Verification and practical limits

The Playwright suite covers role switching, sample quiz scoring, mobile landing-page width, local course creation and reset, and report data rendering. Tests can run locally or against the deployed site using `PLAYWRIGHT_BASE_URL`. See [tests/demo.spec.ts](../Eval_interface/tests/demo.spec.ts).

The repository also includes frontend build, dependency-audit, and secret-scanning checks. The public demo was inspected across 21 routes. Those checks establish the tested demo flows; they do not validate the original Python pipeline against a benchmark or establish production readiness.

A production version would need server-enforced authorization, persistent storage, upload processing and isolation, provider configuration, and evaluation of generated assessments. Those services are outside the public showcase.

## Suggested code-review path

1. [AppRouter.tsx](../Eval_interface/src/routes/AppRouter.tsx) — role routes and page loading.
2. [DemoHeader.tsx](../Eval_interface/src/components/DemoHeader.tsx) — role selection and reset controls.
3. [store.ts](../Eval_interface/src/demo/store.ts) — local actions, sample state, and quiz scoring.
4. [QuizTaking.tsx](../Eval_interface/src/components/QuizTaking.tsx) — assessment interaction and feedback states.
5. [graph.py](../backend/pipeline/graph.py) — the original assessment pipeline and validation paths.
