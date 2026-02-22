# Teacher Dashboard Page

## 1. Page title and route(s)
- Title: Teacher Dashboard Page
- Route(s): /teacher/dashboard
- Source page file(s):
- Eval_interface/src/pages/teacher/DashboardPage.tsx
- Eval_interface/src/components/teacher/TeacherDashboard.tsx

## 2. Audience and access conditions
- Teachers monitoring class health and next actions.

## 3. Page purpose and user outcomes
- Gives a role-level overview of progress, health, and priorities.
- Helps users choose their next action quickly.

## 4. Main features and user workflows
- Loads cached + live dashboard metrics.
- Highlights critical signals and recent activity.
- Exposes quick actions into core workflows.

## 5. UI sections and key interactions
- Hero summary section.
- Stat/insight cards.
- Recent activity or action panels.

## 6. Components used on the page and what each contributes
- AlertTriangle: contributes to page behavior/UI composition.
- api: contributes to page behavior/UI composition.
- BarChart3: contributes to page behavior/UI composition.
- Brain: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- FileText: contributes to page behavior/UI composition.
- Flame: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- Skeleton: contributes to page behavior/UI composition.
- SkeletonPlanAction: contributes to page behavior/UI composition.
- SkeletonQuickAction: contributes to page behavior/UI composition.
- SkeletonStatCard: contributes to page behavior/UI composition.
- Sparkles: contributes to page behavior/UI composition.
- StatCard: contributes to page behavior/UI composition.
- Upload: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Teacher route.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Quick actions into studio/tests/reports.


