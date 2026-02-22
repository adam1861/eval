# Student Free Reports Page

## 1. Page title and route(s)
- Title: Student Free Reports Page
- Route(s): /student/reports
- Source page file(s):
- Eval_interface/src/pages/shared/ReportsPage.tsx
- Eval_interface/src/components/Reports.tsx

## 2. Audience and access conditions
- Student Free report consumers.

## 3. Page purpose and user outcomes
- Aggregates performance analytics and mastery signals.
- Turns results into actionable remediation steps.

## 4. Main features and user workflows
- Load reports from tests/assignments/history.
- Filter/search and open detail insights.
- Download quiz/mastery artifacts when available.

## 5. UI sections and key interactions
- Summary cards and filters.
- Reports list/cards.
- Detail insight modal.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- BarChart3: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Download: contributes to page behavior/UI composition.
- downloadFileFromApi: contributes to page behavior/UI composition.
- Eye: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- MessageSquare: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- PillFilter: contributes to page behavior/UI composition.
- SearchBar: contributes to page behavior/UI composition.
- Skeleton: contributes to page behavior/UI composition.
- SkeletonCard: contributes to page behavior/UI composition.
- Sparkles: contributes to page behavior/UI composition.
- Trash2: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Student route via shared reports page.
- Free: locked upgrade card instead of full reports.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Plan-differentiated report behavior.


