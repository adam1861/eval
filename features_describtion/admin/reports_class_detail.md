# Admin Reports Class Detail Page

## 1. Page title and route(s)
- Title: Admin Reports Class Detail Page
- Route(s): /admin/reports/:classId
- Source page file(s):
- Eval_interface/src/pages/admin/ReportsPage.tsx

## 2. Audience and access conditions
- Admins analyzing student outcomes by class.

## 3. Page purpose and user outcomes
- Shows detailed student outcomes for one class.
- Supports intervention decisions through filters and sorting.

## 4. Main features and user workflows
- Loads class-scoped assignment results.
- Applies query/test/score/sort controls.
- Displays strengths and weaknesses per row.

## 5. UI sections and key interactions
- Class header with back action.
- Filter panel.
- Detailed result cards/list.

## 6. Components used on the page and what each contributes
- ArrowLeft: contributes to page behavior/UI composition.
- ArrowUpDown: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- Select: contributes to page behavior/UI composition.
- useCachedApi: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useMemo: contributes to page behavior/UI composition.
- useNavigate: contributes to page behavior/UI composition.
- useParams: contributes to page behavior/UI composition.
- Users: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Admin route; invalid class redirects to /admin/reports.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Filter/sort + strengths/weaknesses detail.


