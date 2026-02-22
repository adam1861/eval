# Superadmin Users Page

## 1. Page title and route(s)
- Title: Superadmin Users Page
- Route(s): /superadmin/users
- Source page file(s):
- Eval_interface/src/pages/admin/UsersPage.tsx
- Eval_interface/src/components/admin/AdminUsers.tsx

## 2. Audience and access conditions
- Superadmins managing users across institutions.

## 3. Page purpose and user outcomes
- Centralizes user lifecycle management.
- Supports operational governance at role scope.

## 4. Main features and user workflows
- Search/filter users.
- Create/update/delete and status/role changes.
- Bulk actions and audit visibility.

## 5. UI sections and key interactions
- Filter toolbar.
- Users table with row actions.
- Create modal and audit area.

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
- Superadmin route tree; broader controls than regular admin.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Reused admin users module with role-driven extra controls.


