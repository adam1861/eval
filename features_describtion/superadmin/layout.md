# Superadmin Layout

## 1. Page title and route(s)
- Title: Superadmin Layout
- Route(s): /superadmin/*
- Source page file(s):
- Eval_interface/src/pages/superadmin/SuperadminLayout.tsx
- Eval_interface/src/components/Shell.tsx

## 2. Audience and access conditions
- Platform superadmins only.

## 3. Page purpose and user outcomes
- Provides the protected shell for this role.
- Keeps navigation/logout/menu behavior consistent.

## 4. Main features and user workflows
- Maps URL segments to active nav state.
- Routes nav clicks to role pages and shared pages.
- Renders nested pages through Outlet.

## 5. UI sections and key interactions
- Top shell header and role navigation.
- Avatar menu for profile/settings/subscription/support.
- Main nested content region.

## 6. Components used on the page and what each contributes
- AnimatePresence: contributes to page behavior/UI composition.
- ChevronDown: contributes to page behavior/UI composition.
- createPortal: contributes to page behavior/UI composition.
- CreditCard: contributes to page behavior/UI composition.
- Headphones: contributes to page behavior/UI composition.
- LogOut: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- PlanLevel: contributes to page behavior/UI composition.
- prefetchApi: contributes to page behavior/UI composition.
- Settings: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useLocation: contributes to page behavior/UI composition.
- useMemo: contributes to page behavior/UI composition.
- User: contributes to page behavior/UI composition.
- useRef: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- RequireRole(superadmin).
- Unknown paths redirect to /superadmin/dashboard.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Users/tests pages intentionally reuse admin modules.


