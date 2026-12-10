# Static hosting

1. Set the project root to `Eval_interface`.
2. Install dependencies with `npm ci`.
3. Build with `npm run build`.
4. Publish the `build` directory.
5. Rewrite unknown paths to `/index.html` so old bookmarked URLs also display the homepage.

The included `vercel.json` defines the SPA fallback. Any static host with equivalent routing can serve this app. No environment variables, Python runtime, database, authentication provider, or paid AI account are required.

The app uses absolute asset paths and expects hosting at the domain root. For a subdirectory deployment, configure Vite's `base`, React Router's basename, and asset paths first.

A hosted demo URL is intentionally not claimed until a deployment exists. Add the actual URL to the repository's About field and README after publishing.

## Production demo

The production demo is hosted at https://eval-portfolio-demo.vercel.app with the Vercel project `eval-portfolio-demo`. The project uses the `Eval_interface` root, Node.js 22, and public access without Vercel sign-in.

Run the same browser checks against production from `Eval_interface`:

```bash
PLAYWRIGHT_BASE_URL=https://eval-portfolio-demo.vercel.app npm test
```

When `PLAYWRIGHT_BASE_URL` is provided, Playwright tests that URL without starting a local server.
