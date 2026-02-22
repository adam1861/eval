# Admin Classes Page

## 1. Page title and route(s)
- Title: Admin Classes Page
- Route(s): /admin/classes
- Source page file(s):
- Eval_interface/src/pages/admin/ClassesPage.tsx
- Eval_interface/src/components/admin/AdminClasses.tsx

## 2. Audience and access conditions
- Admins managing class structure and rosters.

## 3. Page purpose and user outcomes
- Manages class structure and membership.
- Supports roster and class health operations.

## 4. Main features and user workflows
- Create/edit/delete classes.
- Assign/remove teachers and students.
- Inspect class-level analytics.

## 5. UI sections and key interactions
- Classes table.
- Create class modal.
- Class management modal.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- GraduationCap: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- Plus: contributes to page behavior/UI composition.
- Table: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- Users: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Admin route.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Also reused in superadmin school detail mode.


