# School Student Dashboard Page

## 1. Page title and route(s)
- Title: School Student Dashboard Page
- Route(s): /student/dashboard
- Source page file(s):
- Eval_interface/src/pages/student/DashboardPage.tsx
- Eval_interface/src/components/student/StudentDashboard.tsx

## 2. Audience and access conditions
- School Student dashboard users.

## 3. Page purpose and user outcomes
- Gives a role-level overview of progress, health, and priorities.
- Helps users choose their next action quickly.

## 4. Main features and user workflows
- Loads cached + live dashboard metrics.
- Highlights critical signals and recent activity.
- Exposes quick actions into core workflows.

## 5. UI sections and key interactions
- Hero: AI Tutor Active greeting, primary CTA, secondary CTA, palette toggle.
- Streak widget: day streak ring and XP/level pill.
- Visual identity palette: collapsible swatch panel matching the product palette.
- Overview: 2x2 stat tiles with accent top borders and progress bars.
- My Learning Path: subject rows with progress bars and a primary "Start Practice Session" CTA.
- Recent Activity: list rows with status icon (done/pending/locked) and tag pills.
- Mastery Progress: interactive segmented control (Week/Month/Year) driving the chart.
- AI Recommendations: recommendation cards with badge, title, description, and duration.
- Quick Actions: action tiles with hover lift and locked-state indicator for gated features.

## 6. Components used on the page and what each contributes
- `StudentDashboard`: page-level composition and data binding.
- `api`, `peekApiCache`: load `/api/student/overview` and hydrate from cache for fast first paint.
- `useToast`: user-visible feedback for network errors and plan gating.
- `motion`, `AnimatePresence`: section entrance, hover lift, tap scale, and palette collapse animation.
- `recharts` (`BarChart`, `Bar`, `ResponsiveContainer`, `Tooltip`, `Legend`, `XAxis`, `YAxis`, `CartesianGrid`): mastery progress visualization.
- `Skeleton`: loading placeholders for tiles and lists.
- `SectionHeader`, `Surface`, `StatTile`, `ActionButton`: dashboard-specific UI primitives for consistent spacing, borders, and interactions.
- `lucide-react` icons: `ClipboardCheck`, `Play`, `Flame`, `Star`, `CheckCircle2`, `Lock`, `Clock`, `Timer`, `Bot`, `BarChart3`, `Trophy`, `Sparkles`, `GraduationCap`, `ArrowRight`.
## 7. Plan/role gating behavior and locked-state behavior
- Student protected route: `/student/dashboard`.
- School plan:
  - "View Assigned Tests" CTA is enabled and prefers launching the next assignment when available.
  - Assigned tests navigation routes through `/student/tests` and the assigned quiz flow.
- Non-pro/non-school:
  - Reports and Progress actions show an upgrade/toast path and redirect to `/student/subscription`.

## 8. Empty/loading/error states visible to users
- Initial loading while data/modules initialize.
- Empty-state messaging when no records match criteria.
- Error feedback via toast/banner/modal text on failed actions.

## 9. Navigation entry/exit points from this page
- Entry from role shell navigation or direct protected route.
- Actions either stay in-page (filters/modals) or deep-link to related protected routes.

## 10. Notes on reused modules
- Personalized recommendations and mastery summary.


