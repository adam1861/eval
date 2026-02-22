# School Student EvalBot Page

## 1. Page title and route(s)
- Title: School Student EvalBot Page
- Route(s): /student/Evalbot
- Source page file(s):
- Eval_interface/src/pages/student/EvalBotPage.tsx
- Eval_interface/src/components/student/EvalBot.tsx
- Eval_interface/src/components/student/EvalBotWithProjects.tsx

## 2. Audience and access conditions
- School Student bot users.

## 3. Page purpose and user outcomes
- Delivers conversational learning support.
- Helps users resolve gaps with contextual guidance.

## 4. Main features and user workflows
- Accepts chat prompts and returns tutoring responses.
- Supports context handoff from reports/weaknesses.
- Uses plan-aware chat capabilities.

## 5. UI sections and key interactions
- Chat history area.
- Composer with actions.
- Optional project sidebar for advanced mode.

## 6. Components used on the page and what each contributes
- AnimatePresence: contributes to page behavior/UI composition.
- BotProjectsSidebar: contributes to page behavior/UI composition.
- CreateProjectDialog: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useRef: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Student route.
- school: project-enabled EvalBotWithProjects mode.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Context handoff from reports/weakness flows.


