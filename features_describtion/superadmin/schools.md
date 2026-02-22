# Superadmin Schools Page

## 1. Page title and route(s)
- Title: Superadmin Schools Page
- Route(s): /superadmin/schools
- Source page file(s):
- Eval_interface/src/pages/superadmin/SchoolsPage.tsx
- Eval_interface/src/components/admin/AdminClasses.tsx
- Eval_interface/src/components/admin/AdminUsers.tsx

## 2. Audience and access conditions
- Superadmins provisioning schools and assigning school admins.

## 3. Page purpose and user outcomes
- Manages school entities and ownership.
- Bridges platform setup with school-scoped operations.

## 4. Main features and user workflows
- Create schools and assign admins.
- Inspect schools table and details.
- Embed class/user management for selected school.

## 5. UI sections and key interactions
- Schools table.
- Create/assign modals.
- Selected-school detail panels.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- ChevronDown: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- Select: contributes to page behavior/UI composition.
- Table: contributes to page behavior/UI composition.
- Trash2: contributes to page behavior/UI composition.
- useAuth: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useMemo: contributes to page behavior/UI composition.
- UserPlus: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Superadmin route only.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Embeds admin class/user modules in school-scoped mode.


