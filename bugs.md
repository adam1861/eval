# EFAIX Bugs

## Checks Run

- `npm run build` (EFAIX_interface) — build succeeds; bundle size warning only.
- Production API smoke tests against `https://EFAIX-backend.onrender.com` using school-plan accounts (superadmin/admin/teacher/student).

## Coverage Notes

- UI button-by-button testing could not be performed from this CLI environment; only API-level checks were executed.

## Confirmed Bugs

### Pro Google OAuth signup defaults to Free plan (open) — Plans: pro
Signing up via Google on the `/signup-pro` flow does not send `plan_level: "pro"` in the OAuth metadata. Supabase therefore creates a user without the Pro plan marker, and the backend profile falls back to `free`. This means users who choose Google OAuth from the Pro page still land on the Free tier after signup, which contradicts the UI promise.  
Files: `EFAIX_interface/src/pages/SignupProPage.tsx`

### Student plan fallback can reference assigned tests for non‑school users (open) — Plans: free, pro
`/api/student/plan` filters assignments for non‑school plans, but the fallback logic later re-reads all assignments from the store when choosing a `base_test_id`. If a free/pro user has historical assignments (e.g., downgraded from school), the API can still select an assigned test as the fallback base, even though the user cannot access assigned tests. This can lead to confusing “resume” or practice recommendations referencing inaccessible content.  
Files: `backend/server/main.py`
