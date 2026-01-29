# Eval Frontend on Vercel (eval.efaix.com)

This checklist deploys the Eval frontend (`Eval_interface/`) to Vercel and connects it
to the Render backend at `https://eval-backend-ei9a.onrender.com`.

## 1) Vercel project setup
- Create a new Vercel project from the Eval repo.
- **Root Directory**: `Eval_interface`
- **Framework Preset**: Other
- **Build Command**: `npm install && npm run build`
- **Output Directory**: `build`
- **Vercel config**: `Eval_interface/vercel.json` (SPA rewrite included)

## 2) Frontend environment variables (Vercel)
Set these in Vercel → Project Settings → Environment Variables:
- `VITE_API_BASE_URL=https://eval-backend-ei9a.onrender.com`
- `VITE_SUPABASE_URL=...`
- `VITE_SUPABASE_PUBLISHABLE_KEY=...`
- `VITE_STORAGE_BUCKET=Eval-artifacts`

## 3) Backend domain (Render)
Add a custom domain for the Render backend service:
- Backend: `eval-backend-ei9a.onrender.com`
- Ensure DNS is pointing to the Render service per Render instructions.

## 4) Backend CORS + cookies (Render)
Set these env vars on the Render backend service:
- `EVAL_CORS_ORIGINS=https://eval.efaix.com,https://www.eval.efaix.com`
- `EVAL_COOKIE_SECURE=true`
- `EVAL_COOKIE_SAMESITE=lax`

## 5) Verify
- Visit `https://eval.efaix.com`
- Log in and generate a quiz
- Confirm API calls go to `https://eval-backend-ei9a.onrender.com`

## Notes
- The frontend uses `Authorization: Bearer <token>` for auth, not cookies.
- If you use a different backend domain, update `VITE_API_BASE_URL` accordingly.
