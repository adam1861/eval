# School Student Tests Page

## 1. Page title and route(s)
- Title: School Student Tests Page
- Route(s): /student/tests
- Source page file(s):
- Eval_interface/src/pages/student/TestsPage.tsx
- Eval_interface/src/components/student/Practice.tsx
- Eval_interface/src/components/student/AssignedTests.tsx

## 2. Audience and access conditions
- School Student test workflows.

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
- BookOpen: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- ChevronRight: contributes to page behavior/UI composition.
- GenerationFailedCard: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- List: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- PillFilter: contributes to page behavior/UI composition.
- Play: contributes to page behavior/UI composition.
- SearchBar: contributes to page behavior/UI composition.
- Skeleton: contributes to page behavior/UI composition.
- SkeletonCourseCard: contributes to page behavior/UI composition.
- SkeletonListItem: contributes to page behavior/UI composition.
- StatusChip: contributes to page behavior/UI composition.
- Target: contributes to page behavior/UI composition.
- Trash2: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Student route.
- School: AssignedTests component active.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Combines practice creation and assignment access surface.


