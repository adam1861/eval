# Contributing

Use Node.js 22 LTS or newer. Run `npm ci` from `Eval_interface`, then `npm run dev`.

Keep the homepage self-contained and focused on the four diagrams. Keep diagram explanations consistent with the Python source, clearly label conceptual behavior, preserve keyboard access and mobile readability, and avoid adding credentials or live service dependencies. Preserve third-party license notices when reusing assets.

Before submitting a change, run `npm run build`, `npm audit`, and `npm test` from `Eval_interface`. Install the test browser once with `npx playwright install chromium`. Run Gitleaks against current files and Git history as described in `SECURITY.md` when the binary is available.

The Python pipeline is retained as reference source. Changes to it should document their required setup separately from the static homepage.
