# School Student Courses Page

## 1. Page title and route(s)
- Title: School Student Courses Page
- Route(s): /student/practice/courses
- Source page file(s):
- Eval_interface/src/pages/student/CoursesPage.tsx
- Eval_interface/src/components/student/Courses.tsx

## 2. Audience and access conditions
- School Student organizing practice by course.

## 3. Page purpose and user outcomes
- Organizes student practice by subject/course.
- Improves discoverability of practice assets.

## 4. Main features and user workflows
- Create/edit/delete courses.
- Open course-specific practice view.
- Persist organization changes.

## 5. UI sections and key interactions
- Course cards grid.
- Create/edit course modals.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- BookOpen: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Card: contributes to page behavior/UI composition.
- ChevronRight: contributes to page behavior/UI composition.
- Edit2: contributes to page behavior/UI composition.
- Hero: contributes to page behavior/UI composition.
- Input: contributes to page behavior/UI composition.
- Modal: contributes to page behavior/UI composition.
- motion: contributes to page behavior/UI composition.
- peekApiCache: contributes to page behavior/UI composition.
- Plus: contributes to page behavior/UI composition.
- Trash2: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Student route; no current plan lock.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Course CRUD organization layer.


