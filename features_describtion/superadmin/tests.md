# Superadmin Tests Page

## 1. Page title and route(s)
- Title: Superadmin Tests Page
- Route(s): /superadmin/tests
- Source page file(s):
- Eval_interface/src/pages/admin/TestsPage.tsx
- Eval_interface/src/components/admin/AdminTests.tsx

## 2. Audience and access conditions
- Superadmins moderating class tests.

## 3. Page purpose and user outcomes
- Manages test moderation and lifecycle operations.
- Connects quality review with assignment/export actions.

## 4. Main features and user workflows
- Filter tests by status/search.
- Preview quality/question structure.
- Assign/download/delete test artifacts.

## 5. UI sections and key interactions
- Tab/filter controls.
- Action table/list.
- Preview/assignment modals.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- CheckCircle: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Download: contributes to page behavior/UI composition.
- downloadFileFromApi: contributes to page behavior/UI composition.
- FileText: contributes to page behavior/UI composition.
- GenerationFailedCard: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- SearchBar: contributes to page behavior/UI composition.
- Select: contributes to page behavior/UI composition.
- StatusChip: contributes to page behavior/UI composition.
- Table: contributes to page behavior/UI composition.
- Tabs: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useMemo: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Superadmin route tree.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Reused admin tests module for moderation consistency.


