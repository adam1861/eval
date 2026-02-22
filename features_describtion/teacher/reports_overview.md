# Teacher Reports Overview Page

## 1. Page title and route(s)
- Title: Teacher Reports Overview Page
- Route(s): /teacher/reports
- Source page file(s):
- Eval_interface/src/pages/teacher/ReportsPage.tsx

## 2. Audience and access conditions
- Teachers selecting one of their classes for analysis.

## 3. Page purpose and user outcomes
- Entry point for report analysis.
- Lets users select a class before detail analysis.

## 4. Main features and user workflows
- Loads available classes.
- Shows class cards with student counts.
- Routes to class detail analytics.

## 5. UI sections and key interactions
- Hero + class cards grid.
- Per-class count badges.

## 6. Components used on the page and what each contributes
- ArrowLeft: contributes to page behavior/UI composition.
- ArrowUpDown: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- Select: contributes to page behavior/UI composition.
- useAuth: contributes to page behavior/UI composition.
- useCachedApi: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useMemo: contributes to page behavior/UI composition.
- useNavigate: contributes to page behavior/UI composition.
- useParams: contributes to page behavior/UI composition.
- Users: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Teacher route; only teacher-owned classes shown.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Class gateway to report detail.


