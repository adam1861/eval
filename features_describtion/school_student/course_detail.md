# School Student Course Detail Page

## 1. Page title and route(s)
- Title: School Student Course Detail Page
- Route(s): /student/practice/courses/:courseId
- Source page file(s):
- Eval_interface/src/pages/student/CourseDetailPage.tsx
- Eval_interface/src/components/student/Practice.tsx

## 2. Audience and access conditions
- School Student course-scoped practice users.

## 3. Page purpose and user outcomes
- Scopes practice workflows to one course.
- Keeps generation/history focused by subject.

## 4. Main features and user workflows
- Load practice data for route courseId.
- Generate/start course-linked quizzes.
- Keep return path context for quiz player.

## 5. UI sections and key interactions
- Course-scoped practice surface.
- Course-aware actions and lists.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- BookOpen: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- Download: contributes to page behavior/UI composition.
- downloadFileFromApi: contributes to page behavior/UI composition.
- GenerationFailedCard: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- MAX_UPLOAD_FILE_SIZE: contributes to page behavior/UI composition.
- MAX_UPLOAD_FILES: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- Play: contributes to page behavior/UI composition.
- SearchBar: contributes to page behavior/UI composition.
- Select: contributes to page behavior/UI composition.
- Skeleton: contributes to page behavior/UI composition.
- SkeletonListItem: contributes to page behavior/UI composition.
- Sparkles: contributes to page behavior/UI composition.
- Additional imported modules exist in source files for this page.
## 7. Plan/role gating behavior and locked-state behavior
- Student route.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Wrapper around Practice with route-based course context.


