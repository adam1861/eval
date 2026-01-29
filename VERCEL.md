# Eval on Vercel (Frontend)

Deploy the Eval frontend (`Eval_interface/`) to Vercel and connect it to the Render backend.

## 1) Vercel project settings
- Root Directory: `Eval_interface`
- Framework: Other
- Build Command: `npm install && npm run build`
- Output Directory: `build`
- Config: `Eval_interface/vercel.json` (SPA rewrites)

## 2) Environment variables (Vercel)
- `VITE_API_BASE_URL=https://eval-backend-ei9a.onrender.com`
- `VITE_SUPABASE_URL=...`
- `VITE_SUPABASE_PUBLISHABLE_KEY=...`
- `VITE_STORAGE_BUCKET=Eval-artifacts`

## 3) Backend (Render) checklist
- Backend URL: `https://eval-backend-ei9a.onrender.com`
- Env:
  - `EVAL_CORS_ORIGINS=https://eval.efaix.com,https://www.eval.efaix.com`
  - `EVAL_COOKIE_SECURE=true`
  - `EVAL_COOKIE_SAMESITE=lax`

## 4) Verify
- Visit `https://eval.efaix.com`
- Log in and generate a quiz
- Confirm API calls hit `https://eval-backend-ei9a.onrender.com`
