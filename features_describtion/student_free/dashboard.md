# Student Free Dashboard Page

## 1. Page title and route(s)
- Title: Student Free Dashboard Page
- Route(s): /student/dashboard
- Source page file(s):
- Eval_interface/src/pages/student/DashboardPage.tsx
- Eval_interface/src/components/student/StudentDashboard.tsx

## 2. Audience and access conditions
- Student Free dashboard users.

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
- api: contributes to page behavior/UI composition.
- BarChart3: contributes to page behavior/UI composition.
- BookOpen: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- ClipboardCheck: contributes to page behavior/UI composition.
- Clock: contributes to page behavior/UI composition.
- Flame: contributes to page behavior/UI composition.
- GraduationCap: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Lock: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- Puzzle: contributes to page behavior/UI composition.
- Skeleton: contributes to page behavior/UI composition.
- SkeletonPlanAction: contributes to page behavior/UI composition.
- Sparkles: contributes to page behavior/UI composition.
- Target: contributes to page behavior/UI composition.
- Tooltip: contributes to page behavior/UI composition.
- TooltipContent: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Student route.
- Assigned shortcuts only for school plan.
- Free: gamification appears as locked content.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Personalized recommendations and mastery summary.


