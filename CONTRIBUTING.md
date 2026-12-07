# Contributing

Use Node.js 22 LTS or newer. Run `npm ci` from `Eval_interface`, then `npm run dev`.

Keep the public demo self-contained:

- Use fictional records and reserved example addresses.
- Keep interactions local to `src/demo/store.ts`; do not add credentials or a database dependency.
- Clearly label scripted AI behavior and unavailable production features.
- Keep the role picker available on every screen.
- Preserve third-party attribution notices.

Before submitting a change, run `npm run build`, `npm audit`, and `npm test` from `Eval_interface`. Install the test browser once with `npx playwright install chromium`. Run Gitleaks against current files and Git history as described in `SECURITY.md`.

The Python pipeline is retained as reference source. Changes to it should document their required setup separately from the static demo.
