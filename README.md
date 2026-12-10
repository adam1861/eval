# Eval — The AI Behind Learning

A project by **Adam Lachkar and Ayoub En-nadif**.

Eval is now a single homepage explaining the project's AI and learning workflows through four interactive diagrams:

1. **Question generation:** course material → text preparation → knowledge structure → questions → review and refinement → assessment output.
2. **Answer analysis:** response → correctness and text similarity → performance signals → mastery → next-question recommendation.
3. **LangGraph orchestration:** shared state, conditional routing, validation, repair, and regeneration.
4. **AI agent concept:** decide → call a tool → observe → decide again, or respond.

Select a diagram step to read its explanation. On narrow screens, steps become a vertical reading sequence; the LangGraph and agent descriptions explain their branching and loops.

The former dashboards, role navigation, forms, quizzes, and chat interface have been removed. The Python implementation remains in `backend/` as reference source. The homepage does not invoke models or process documents. The agent diagram is conceptual: this repository does not contain a live tool-calling chatbot backend. Answer scoring uses programmed metrics, not LLM grading.

## Run locally

Requires Node.js 22 LTS or newer.

```bash
cd Eval_interface
npm ci
npm run dev
```

```bash
npm run build
npx playwright install chromium
npm test
```

The static production build is written to `Eval_interface/build`. Vercel can build it with the root directory set to `Eval_interface`, build command `npm run build`, and output directory `build`.

## Source guide

| File | Purpose |
| --- | --- |
| `Eval_interface/src/App.tsx` | Homepage, diagram data, and step selection |
| `Eval_interface/src/index.css` | Layout, graph connections, and mobile presentation |
| `Eval_interface/tests/demo.spec.ts` | Diagram interactions, navigation, mobile fit, and keyboard access |
| `backend/pipeline/graph.py` | LangGraph generation, validation, repair, and review orchestration |
| `backend/answers evaluation/` | Rule-based answer evaluation and mastery scoring |
| `backend/questions recommander/` | Next-question selection |

Earlier product screenshots and engineering notes in `docs/` document the previous platform interface. They are historical references, not the current homepage.

Licensed under the [MIT License](LICENSE).
