# Intelligent Assessment

**AI-powered question generation and adaptive learning with Python and LangGraph.**

A joint project by **Adam LACHKAR and Ayoub En-nadif**.

Intelligent Assessment explores how course material can become useful assessments, and how student answers can guide the next learning step. It combines model-powered question generation with validation, repair, answer evaluation, mastery scoring, and question recommendation.

[Explore the workflows](https://eval-portfolio-demo.vercel.app) · [Generation graph](backend/pipeline/graph.py) · [Answer evaluation](<backend/answers evaluation/answer_evaluator.py>)

## Question generation

The assessment pipeline extracts course content, prepares the text, organizes concepts, and generates questions. Validation and review stages check the output, with explicit repair and regeneration paths before translation and PDF rendering.

```mermaid
flowchart TD
    A[Course documents] --> B[Extract and rewrite text]
    B --> C[Detect language and split into chunks]
    C --> D[Validate chunks and structure knowledge]
    D --> E[Generate questions]
    E --> F{Validate quiz}
    F -->|Repair needed| G[Repair quiz]
    G --> F
    F -->|Regenerate| E
    F -->|Valid| H{Review questions}
    H -->|Changes needed| I[Regenerate questions]
    I --> H
    H -->|Accepted| J[Optional difficulty annotation]
    J --> K[Translate quiz]
    K --> L[Render assessment PDF]
```

This is a simplified view of the standard generation path. The implementation also includes chunk and structure repair, configurable attempt limits, and optional early exits.

## LangGraph orchestration

The workflow uses **LangGraph’s `StateGraph`** to connect processing nodes and route work according to validation results. A shared `PipelineState` carries artifact paths, language settings, validation outcomes, attempt counts, and execution metrics.

- **Conditional routing:** choose between continuing, repairing, and regenerating.
- **Validation boundaries:** check chunks, knowledge structure, and quiz output separately.
- **Question review:** revise generated questions when review identifies problems.
- **Recovery utilities:** optional checkpoints, caching, and retry support for multi-stage processing.

The graph makes processing steps and recovery paths explicit. It is a defined assessment workflow, rather than an autonomous tool-choosing agent.

## Answer analysis and adaptive practice

Intelligent Assessment also includes a rule-based evaluation and recommendation pipeline. It compares a student’s response with the reference answer, calculates performance signals, and uses mastery to select further practice.

```mermaid
flowchart LR
    A[Answer and response time] --> B[Correctness and text similarity]
    B --> C[Accuracy, speed, and timing signals]
    C --> D[Difficulty-adjusted mastery score]
    D --> E[Next-question recommendation]
```

**Answer evaluation** measures exact correctness, text sequence similarity, speed, and timing alignment. Its confidence metric is calculated from performance signals.

**Mastery scoring** combines accuracy, speed, and calculated confidence, then applies difficulty weighting, correctness bonuses, pacing penalties, and partial-credit protection to produce a score from 0 to 100.

**Question recommendation** uses evaluation results, mastery, and the course structure to return a next question with its position and a reason for selection.

These evaluation metrics are programmed heuristics, not semantic LLM grading or a validated measure of learning outcomes.

## Code map

| Module | Responsibility |
| --- | --- |
| [Generation graph](backend/pipeline/graph.py) | Nodes, edges, validation routes, and repair loops |
| [Pipeline state](backend/pipeline/state.py) | Shared state and execution metrics |
| [Processing nodes](backend/pipeline/nodes/) | Individual workflow stages |
| [Generation scripts](<backend/questions generator/>) | Extraction, text preparation, generation, review, translation, and PDF output |
| [Answer evaluator](<backend/answers evaluation/answer_evaluator.py>) | Per-answer metrics |
| [Mastery scorer](<backend/answers evaluation/mastery_scorer.py>) | Difficulty-adjusted mastery calculation |
| [Question recommender](<backend/questions recommander/question_recommender.py>) | Selection of the next practice question |

## Exploring the Python code

The Python modules are available in [`backend/`](backend/). Dependencies are listed in [`backend/requirements.txt`](backend/requirements.txt). Provider-backed generation requires a separately configured model provider and credentials; document extraction may also require system tools for OCR. Keep credentials in your local environment.

Start with [`graph.py`](backend/pipeline/graph.py) to follow the orchestration, then inspect the individual nodes and generation scripts. Answer evaluation and mastery scoring can be studied independently of model-powered generation.

## Shared contribution

Adam LACHKAR and Ayoub En-nadif developed Intelligent Assessment together, sharing work on assessment generation, workflow orchestration, answer analysis, recommendation logic, and integration between the project’s components.

## Contributing

See the [contribution guide](CONTRIBUTING.md) for Python setup, workflow conventions, and checks for generation, scoring, and recommendation changes. Report vulnerabilities using the guidance in [SECURITY.md](SECURITY.md).

## License

Licensed under the [MIT License](LICENSE). Copyright © 2026 Adam LACHKAR and Ayoub En-nadif.
