# School Student Subscription Page

## 1. Page title and route(s)
- Title: School Student Subscription Page
- Route(s): /student/subscription
- Source page file(s):
- Eval_interface/src/pages/shared/SubscriptionPage.tsx

## 2. Audience and access conditions
- School Student plan visibility users.

## 3. Page purpose and user outcomes
- Shows current plan and billing context.
- Routes users to upgrade/support actions.

## 4. Main features and user workflows
- Compute plan card from planLevel.
- Expose role-aware support action.
- Provide plan CTA for next step.

## 5. UI sections and key interactions
- Current plan card.
- Support/billing help card.

## 6. Components used on the page and what each contributes
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- useAuth: contributes to page behavior/UI composition.
- useMemo: contributes to page behavior/UI composition.
- useNavigate: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Protected route; plan context is school.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Shared subscription implementation.


