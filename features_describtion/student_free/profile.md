# Student Free Profile Page

## 1. Page title and route(s)
- Title: Student Free Profile Page
- Route(s): /student/profile
- Source page file(s):
- Eval_interface/src/pages/shared/ProfilePage.tsx
- Eval_interface/src/components/ProfilePhotoManager.tsx

## 2. Audience and access conditions
- Student Free profile users.

## 3. Page purpose and user outcomes
- Maintains personal identity and account details.
- Keeps profile metadata consistent across app surfaces.

## 4. Main features and user workflows
- Load profile from auth/backend.
- Edit and save profile fields.
- Manage profile photo and refresh session user info.

## 5. UI sections and key interactions
- Profile form card.
- Photo manager card.
- Optional preferences section by role/plan.

## 6. Components used on the page and what each contributes
- api: contributes to page behavior/UI composition.
- apiUrl: contributes to page behavior/UI composition.
- Button: contributes to page behavior/UI composition.
- Camera: contributes to page behavior/UI composition.
- Check: contributes to page behavior/UI composition.
- Loader2: contributes to page behavior/UI composition.
- RotateCw: contributes to page behavior/UI composition.
- Trash2: contributes to page behavior/UI composition.
- Upload: contributes to page behavior/UI composition.
- useAuth: contributes to page behavior/UI composition.
- useCallback: contributes to page behavior/UI composition.
- useEffect: contributes to page behavior/UI composition.
- useRef: contributes to page behavior/UI composition.
- useState: contributes to page behavior/UI composition.
- useToast: contributes to page behavior/UI composition.
- X: contributes to page behavior/UI composition.
## 7. Plan/role gating behavior and locked-state behavior
- Protected student profile route.
- Free: learning preferences section is upgrade-locked.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Shared profile page with student plan behavior.


