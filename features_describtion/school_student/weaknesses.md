# School Student Weaknesses Page

## 1. Page title and route(s)
- Title: School Student Weaknesses Page
- Route(s): /student/weaknesses
- Source page file(s):
- Eval_interface/src/pages/student/WeaknessPage.tsx
- Eval_interface/src/components/student/UnderstandYourWeakness.tsx

## 2. Audience and access conditions
- School Student remediation users.

## 3. Page purpose and user outcomes
- Explains weak concepts and severity.
- Guides students toward targeted remediation.

## 4. Main features and user workflows
- Compute weakness list from insights/mastery.
- Display severity and mastery bars.
- Launch bot with selected weakness context.

## 5. UI sections and key interactions
- Summary cards.
- Weakness cards grid.
- Per-card action controls.

## 6. Components used on the page and what each contributes
- AlertTriangle: contributes to page behavior/UI composition.
- api: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- ChevronRight: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- MessageSquare: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- TrendingDown: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Student route.
- school: full weakness analysis and Ask EvalBot actions.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Severity-ranked weakness insights.


