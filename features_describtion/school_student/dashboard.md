# School Student Dashboard Page

## 1. Page title and route(s)
- Title: School Student Dashboard Page
- Route(s): /student/dashboard
- Source page file(s):
- Eval_interface/src/pages/student/DashboardPage.tsx
- Eval_interface/src/components/student/StudentDashboard.tsx

## 2. Audience and access conditions
- School Student dashboard users.

## 3. Page purpose and user outcomes
- Gives a role-level overview of progress, health, and priorities.
- Helps users choose their next action quickly.

## 4. Main features and user workflows
- Loads cached + live dashboard metrics.
- Highlights critical signals and recent activity.
- Exposes quick actions into core workflows.

## 5. UI sections and key interactions
- Hero: gradient “Your Learning Companion” panel with subtitle and two pill CTAs.
- Stats row: 4 KPI cards (streak, mastery, tests done, courses).
- Two-column core: “My Learning” practice launcher + “Recent Activity” list with score pills.
- Weekly Performance: large chart with Week/Month/Year segmented control.
- AI Recommendations: 2 recommendation cards with badge + duration.
- Quick Actions: 5 action tiles with locked indicator for gated features.

## 6. Components used on the page and what each contributes
- `StudentDashboard`: page composition, data loading, and gating.
- `api`, `peekApiCache`: loads `/api/student/overview` and hydrates from cache for fast first paint.
- `useToast`: user feedback for load failures and plan-gated navigation.
- `motion`: hover lift, tap scale, and segmented indicator animation.
- `recharts` (`BarChart`, `Bar`, `ResponsiveContainer`, `Tooltip`, `Legend`, `XAxis`, `YAxis`, `CartesianGrid`): mastery progress visualization.
- `Skeleton`: loading placeholders.
- Dashboard UI primitives (local to `StudentDashboard.tsx`): `Surface`, `PillButton`, `Segmented`, `StatCard`, `ActivityRow`.
- `lucide-react` icons (current set): `BarChart3`, `BookOpen`, `CheckCircle2`, `ChevronRight`, `ClipboardCheck`, `Clock`, `Flame`, `GraduationCap`, `Lock`, `Sparkles`, `Trophy`.
## 7. Plan/role gating behavior and locked-state behavior
- Student protected route: `/student/dashboard`.
- School plan:
  - "View Assigned Tests" CTA is enabled and prefers launching the next assignment when available.
  - Assigned tests navigation routes through `/student/tests` and the assigned quiz flow.
- Non-pro/non-school:
  - Reports and Progress actions show an upgrade/toast path and redirect to `/student/subscription`.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Personalized recommendations and mastery summary.


