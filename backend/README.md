# Intelligent Assessment — Python workflows

Python modules for AI-powered assessment generation, answer analysis, and adaptive practice.

- `pipeline/`: LangGraph orchestration, shared state, validation, repair, caching, checkpoints, and retry utilities.
- `questions generator/`: document extraction, text preparation, question generation, review, translation, and PDF rendering.
- `answers evaluation/`: rule-based answer metrics and difficulty-adjusted mastery scoring.
- `questions recommander/`: next-question selection using performance and course structure.

Start with [`pipeline/graph.py`](pipeline/graph.py) to follow the generation workflow. Dependencies are listed in `requirements.txt`. Provider-backed generation requires separately configured credentials and model access; OCR may require system tools. Never commit credentials.

Answer scoring uses programmed metrics, including text sequence similarity, rather than LLM-based semantic grading. The generation graph is a defined workflow with conditional routes and repair loops.
