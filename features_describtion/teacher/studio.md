# Teacher Quiz Studio Page

## 1. Page title and route(s)
- Title: Teacher Quiz Studio Page
- Route(s): /teacher/studio
- Source page file(s):
- Eval_interface/src/pages/teacher/StudioPage.tsx
- Eval_interface/src/components/teacher/QuizStudio.tsx

## 2. Audience and access conditions
- Teachers generating quizzes.

## 3. Page purpose and user outcomes
- Runs end-to-end test generation.
- Transforms source files into reviewable quizzes.

## 4. Main features and user workflows
- Upload + configure generation goals.
- Poll pipeline status to completion/failure.
- Preview/download/assign/delete generated test.

## 5. UI sections and key interactions
- Step-by-step wizard.
- Configuration form.
- Processing and ready-state panels.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Download: contributes to page behavior/UI composition.
- downloadFileFromApi: contributes to page behavior/UI composition.
- Eye: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- MAX_UPLOAD_FILE_SIZE: contributes to page behavior/UI composition.
- MAX_UPLOAD_FILES: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- ProgressBar: contributes to page behavior/UI composition.
- Select: contributes to page behavior/UI composition.
- Sparkles: contributes to page behavior/UI composition.
- Stepper: contributes to page behavior/UI composition.
- TextArea: contributes to page behavior/UI composition.
- Upload: contributes to page behavior/UI composition.
- uploadCourseFiles: contributes to page behavior/UI composition.
- useAuth: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Teacher route; direct assignment depends on admin config.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Main generation pipeline UI.


