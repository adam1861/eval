# Original assessment pipeline — reference source

These Python modules preserve the original assessment engineering work for review. They are not required by, connected to, or deployed with the browser demo.

- `pipeline/`: orchestration, validation, caching, retries, repair, and question generation.
- `questions generator/`: extraction, text preparation, question generation, translation, and PDF rendering.
- `answers evaluation/`: answer evaluation and mastery scoring.
- `questions recommander/`: recommendation logic.

The former API server, authentication, database, and hosted storage integrations have been removed. Dependencies in `requirements.txt` are for manually exploring the reference pipeline only. Provider calls require user-supplied environment variables; never put keys in source files or frontend configuration.
