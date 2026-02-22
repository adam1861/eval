# School Student Practice Quiz Player Page

## 1. Page title and route(s)
- Title: School Student Practice Quiz Player Page
- Route(s): /student/quiz/practice/:testId
- Source page file(s):
- Eval_interface/src/pages/student/QuizPracticePage.tsx
- Eval_interface/src/components/QuizTaking.tsx

## 2. Audience and access conditions
- School Student practice quiz takers.

## 3. Page purpose and user outcomes
- Runs interactive practice quiz sessions.
- Captures timing/answers and mastery outcomes.

## 4. Main features and user workflows
- Start session and fetch next question.
- Submit answer with feedback loop.
- Handle completion and timeout auto-submit.

## 5. UI sections and key interactions
- Time/progress strip.
- Question card and answer controls.
- Feedback and completion views.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- Bug: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- CheckCircle: contributes to page behavior/UI composition.
- Chip: contributes to page behavior/UI composition.
- Clock: contributes to page behavior/UI composition.
- Download: contributes to page behavior/UI composition.
- downloadFileFromApi: contributes to page behavior/UI composition.
- ListChecks: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- ProgressBar: contributes to page behavior/UI composition.
- Trophy: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useRef: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
- X: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Student route across all plans.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Shared quiz engine in practice mode.


