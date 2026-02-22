# Superadmin Support Page

## 1. Page title and route(s)
- Title: Superadmin Support Page
- Route(s): /superadmin/support
- Source page file(s):
- Eval_interface/src/pages/shared/SupportPage.tsx
- Eval_interface/src/components/support/SupportAssistant.tsx

## 2. Audience and access conditions
- Superadmin support intake/troubleshooting.

## 3. Page purpose and user outcomes
- Central support intake and troubleshooting page.
- Combines form submission with diagnostics and assistant help.

## 4. Main features and user workflows
- Load support health and diagnostics.
- Embed support request form.
- Offer AI support assistant with role-aware suggestions.

## 5. UI sections and key interactions
- Support header and health badge.
- Embedded support form panel.
- Assistant + diagnostics sections.

## 6. Components used on the page and what each contributes
- AlertCircle: contributes to page behavior/UI composition.
- api: contributes to page behavior/UI composition.
- Bot: contributes to page behavior/UI composition.
- ExternalLink: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- RefreshCw: contributes to page behavior/UI composition.
- Send: contributes to page behavior/UI composition.
- Sparkles: contributes to page behavior/UI composition.
- useAuth: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useNavigate: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useSupport: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Protected route.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Shared support page; ticket ops are in support-tickets page.


