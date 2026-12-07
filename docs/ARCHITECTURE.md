# Architecture

The showcase is a static React application. React Router selects the role experience; the demo header exposes all four roles publicly. Role selection changes the presentation and is not an authorization mechanism.

`src/demo/data.ts` supplies fictional records and fixed sample questions. `src/demo/store.ts` owns in-memory state, local CRUD actions, scripted chat responses, and assessment scoring. `src/utils/api.ts` preserves the original UI's request interface but never calls a server. Unknown actions fail explicitly. All state is discarded on reload.

The original `AuthContext` and guard component names remain as compatibility interfaces for the existing views. They contain no sessions, tokens, OAuth, login checks, or permissions. The current role is derived from the URL so direct links and browser navigation behave consistently.

Document selection retains only metadata for sample generation. Profile photo previews use the local FileReader API. There is no storage service or database. AI text and generated assessments are predetermined examples and are labeled as simulated in the persistent header.

## Original assessment pipeline

The `backend/pipeline` and adjacent Python modules are retained as reference source, not as a service dependency. They demonstrate document extraction, chunking, structured question generation, validation and repair, difficulty annotation, translation, PDF rendering, answer evaluation, and mastery scoring. Running provider-backed pipeline scripts separately would require your own environment configuration and dependencies. No private credentials are included.

The former web server, authentication handlers, database schemas and migration scripts, and hosted storage integration were removed for the portfolio conversion. This is not a production multi-user deployment.
