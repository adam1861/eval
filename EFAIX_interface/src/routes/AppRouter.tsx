import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth, RequireLmsPlan, RequireRole } from "./guards";

const LandingPage = lazy(() => import("../pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import("../pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const SignupPage = lazy(() => import("../pages/SignupPage").then((m) => ({ default: m.SignupPage })));
const SignupProPage = lazy(() => import("../pages/SignupProPage").then((m) => ({ default: m.SignupProPage })));
const ContactSalesPage = lazy(() => import("../pages/ContactSalesPage").then((m) => ({ default: m.ContactSalesPage })));
const PrivacyPage = lazy(() => import("../pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import("../pages/TermsPage").then((m) => ({ default: m.TermsPage })));
const DocumentationPage = lazy(() => import("../pages/DocumentationPage").then((m) => ({ default: m.DocumentationPage })));

const AdminLayout = lazy(() => import("../pages/admin/AdminLayout").then((m) => ({ default: m.AdminLayout })));
const AdminDashboardPage = lazy(() => import("../pages/admin/DashboardPage").then((m) => ({ default: m.AdminDashboardPage })));
const AdminUsersPage = lazy(() => import("../pages/admin/UsersPage").then((m) => ({ default: m.AdminUsersPage })));
const AdminClassesPage = lazy(() => import("../pages/admin/ClassesPage").then((m) => ({ default: m.AdminClassesPage })));
const AdminTestsPage = lazy(() => import("../pages/admin/TestsPage").then((m) => ({ default: m.AdminTestsPage })));
const AdminReportsIndexPage = lazy(() =>
  import("../pages/admin/ReportsPage").then((m) => ({ default: m.AdminReportsIndexPage })),
);
const AdminReportsClassPage = lazy(() =>
  import("../pages/admin/ReportsPage").then((m) => ({ default: m.AdminReportsClassPage })),
);
const AdminLmsCoursesPage = lazy(() =>
  import("../pages/admin/LmsCoursesPage").then((m) => ({ default: m.AdminLmsCoursesPage })),
);
const AdminLmsCalendarPage = lazy(() =>
  import("../pages/admin/LmsCalendarPage").then((m) => ({ default: m.AdminLmsCalendarPage })),
);

const SuperadminLayout = lazy(() => import("../pages/superadmin/SuperadminLayout").then((m) => ({ default: m.SuperadminLayout })));
const SuperadminDashboardPage = lazy(() =>
  import("../pages/superadmin/DashboardPage").then((m) => ({ default: m.SuperadminDashboardPage })),
);
const SupportTicketsPage = lazy(() =>
  import("../pages/superadmin/SupportTicketsPage").then((m) => ({ default: m.SupportTicketsPage })),
);
const SuperadminSchoolsPage = lazy(() => import("../pages/superadmin/SchoolsPage").then((m) => ({ default: m.SuperadminSchoolsPage })));


const TeacherLayout = lazy(() => import("../pages/teacher/TeacherLayout").then((m) => ({ default: m.TeacherLayout })));
const TeacherDashboardPage = lazy(() => import("../pages/teacher/DashboardPage").then((m) => ({ default: m.TeacherDashboardPage })));
const TeacherStudioPage = lazy(() => import("../pages/teacher/StudioPage").then((m) => ({ default: m.TeacherStudioPage })));
const TeacherTestsPage = lazy(() => import("../pages/teacher/TestsPage").then((m) => ({ default: m.TeacherTestsPage })));
const TeacherReportsIndexPage = lazy(() =>
  import("../pages/teacher/ReportsPage").then((m) => ({ default: m.TeacherReportsIndexPage })),
);
const TeacherReportsClassPage = lazy(() =>
  import("../pages/teacher/ReportsPage").then((m) => ({ default: m.TeacherReportsClassPage })),
);
const TeacherLmsCoursesPage = lazy(() =>
  import("../pages/teacher/LmsCoursesPage").then((m) => ({ default: m.TeacherLmsCoursesPage })),
);
const TeacherLmsAssignmentsPage = lazy(() =>
  import("../pages/teacher/LmsAssignmentsPage").then((m) => ({ default: m.TeacherLmsAssignmentsPage })),
);
const TeacherLmsGradebookPage = lazy(() =>
  import("../pages/teacher/LmsGradebookPage").then((m) => ({ default: m.TeacherLmsGradebookPage })),
);
const TeacherLmsCalendarPage = lazy(() =>
  import("../pages/teacher/LmsCalendarPage").then((m) => ({ default: m.TeacherLmsCalendarPage })),
);
const TeacherLmsAnalyticsPage = lazy(() =>
  import("../pages/teacher/LmsAnalyticsPage").then((m) => ({ default: m.TeacherLmsAnalyticsPage })),
);

const StudentLayout = lazy(() => import("../pages/student/StudentLayout").then((m) => ({ default: m.StudentLayout })));
const StudentDashboardPage = lazy(() => import("../pages/student/DashboardPage").then((m) => ({ default: m.StudentDashboardPage })));
const StudentAssignedTestsPage = lazy(() =>
  import("../pages/student/AssignedTestsPage").then((m) => ({ default: m.StudentAssignedTestsPage })),
);
const StudentPracticePage = lazy(() => import("../pages/student/PracticePage").then((m) => ({ default: m.StudentPracticePage })));
const StudentCoursesPage = lazy(() => import("../pages/student/CoursesPage").then((m) => ({ default: m.StudentCoursesPage })));
const StudentCourseDetailPage = lazy(() =>
  import("../pages/student/CourseDetailPage").then((m) => ({ default: m.StudentCourseDetailPage })),
);
const StudentQuizAssignedPage = lazy(() =>
  import("../pages/student/QuizAssignedPage").then((m) => ({ default: m.StudentQuizAssignedPage })),
);
const StudentQuizPracticePage = lazy(() =>
  import("../pages/student/QuizPracticePage").then((m) => ({ default: m.StudentQuizPracticePage })),
);
const EFAIXBotPage = lazy(() => import("../pages/student/EFAIXBotPage").then((m) => ({ default: m.EFAIXBotPage })));
const WeaknessPage = lazy(() => import("../pages/student/WeaknessPage").then((m) => ({ default: m.WeaknessPage })));
const StudentLmsCoursesPage = lazy(() =>
  import("../pages/student/LmsCoursesPage").then((m) => ({ default: m.StudentLmsCoursesPage })),
);
const StudentLmsAssignmentsPage = lazy(() =>
  import("../pages/student/LmsAssignmentsPage").then((m) => ({ default: m.StudentLmsAssignmentsPage })),
);
const StudentLmsGradesPage = lazy(() =>
  import("../pages/student/LmsGradesPage").then((m) => ({ default: m.StudentLmsGradesPage })),
);
const StudentLmsCalendarPage = lazy(() =>
  import("../pages/student/LmsCalendarPage").then((m) => ({ default: m.StudentLmsCalendarPage })),
);

const ReportsPage = lazy(() => import("../pages/shared/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import("../pages/shared/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const SupportPage = lazy(() => import("../pages/shared/SupportPage").then((m) => ({ default: m.SupportPage })));
const ProfilePage = lazy(() => import("../pages/shared/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const SubscriptionPage = lazy(() => import("../pages/shared/SubscriptionPage").then((m) => ({ default: m.SubscriptionPage })));
const LmsMessagesPage = lazy(() => import("../pages/shared/LmsMessagesPage").then((m) => ({ default: m.LmsMessagesPage })));
const LmsNotificationsPage = lazy(() =>
  import("../pages/shared/LmsNotificationsPage").then((m) => ({ default: m.LmsNotificationsPage })),
);
const LmsGroupsPage = lazy(() =>
  import("../pages/shared/LmsGroupsPage").then((m) => ({ default: m.LmsGroupsPage })),
);
const LmsTeacherEvaluationsPage = lazy(() =>
  import("../pages/shared/LmsTeacherEvaluationsPage").then((m) => ({ default: m.LmsTeacherEvaluationsPage })),
);

function RouteFallback() {
  return <div className="p-6 text-sm text-[#64748B]">Loading…</div>;
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/signup-pro" element={<SignupProPage />} />
        <Route path="/sales" element={<ContactSalesPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/docs" element={<DocumentationPage />} />

        <Route element={<RequireAuth />}>
          <Route path="/admin" element={<RequireRole role="admin" />}>
            <Route element={<AdminLayout />}>
              <Route path="dashboard" element={<AdminDashboardPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="classes" element={<AdminClassesPage />} />
              <Route path="tests" element={<AdminTestsPage />} />
              <Route path="reports" element={<AdminReportsIndexPage />} />
              <Route path="reports/:classId" element={<AdminReportsClassPage />} />
              <Route element={<RequireLmsPlan />}>
                <Route path="lms-dashboard" element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="lms-courses" element={<AdminLmsCoursesPage />} />
                <Route path="lms-groups" element={<LmsGroupsPage />} />
                <Route path="lms-calendar" element={<AdminLmsCalendarPage />} />
                <Route path="lms-evaluations" element={<LmsTeacherEvaluationsPage />} />
                <Route path="lms-messages" element={<LmsMessagesPage />} />
                <Route path="lms-notifications" element={<LmsNotificationsPage />} />
              </Route>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="subscription" element={<SubscriptionPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
            </Route>
          </Route>

          <Route path="/superadmin" element={<RequireRole role="superadmin" />}>
            <Route element={<SuperadminLayout />}>
              <Route path="dashboard" element={<SuperadminDashboardPage />} />
              <Route path="support-tickets" element={<SupportTicketsPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="schools" element={<SuperadminSchoolsPage />} />
              <Route path="classes" element={<Navigate to="/superadmin/schools" replace />} />
              <Route path="tests" element={<AdminTestsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="subscription" element={<SubscriptionPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="*" element={<Navigate to="/superadmin/dashboard" replace />} />
            </Route>
          </Route>

          <Route path="/teacher" element={<RequireRole role="teacher" />}>
            <Route element={<TeacherLayout />}>
              <Route path="dashboard" element={<TeacherDashboardPage />} />
              <Route path="studio" element={<TeacherStudioPage />} />
              <Route path="tests" element={<TeacherTestsPage />} />
              <Route path="reports" element={<TeacherReportsIndexPage />} />
              <Route path="reports/:classId" element={<TeacherReportsClassPage />} />
              <Route element={<RequireLmsPlan />}>
                <Route path="lms-dashboard" element={<Navigate to="/teacher/dashboard" replace />} />
                <Route path="lms-courses" element={<TeacherLmsCoursesPage />} />
                <Route path="lms-groups" element={<LmsGroupsPage />} />
                <Route path="lms-assignments" element={<TeacherLmsAssignmentsPage />} />
                <Route path="lms-gradebook" element={<TeacherLmsGradebookPage />} />
                <Route path="lms-calendar" element={<TeacherLmsCalendarPage />} />
                <Route path="lms-analytics" element={<TeacherLmsAnalyticsPage />} />
                <Route path="lms-evaluations" element={<LmsTeacherEvaluationsPage />} />
                <Route path="lms-messages" element={<LmsMessagesPage />} />
                <Route path="lms-notifications" element={<LmsNotificationsPage />} />
              </Route>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="subscription" element={<SubscriptionPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="*" element={<Navigate to="/teacher/dashboard" replace />} />
            </Route>
          </Route>

          <Route path="/student" element={<RequireRole role="student" />}>
            <Route element={<StudentLayout />}>
              <Route path="dashboard" element={<StudentDashboardPage />} />
              <Route path="assigned-tests" element={<StudentAssignedTestsPage />} />
              <Route path="practice" element={<StudentPracticePage />} />
              <Route path="practice/courses" element={<StudentCoursesPage />} />
              <Route path="practice/courses/:courseId" element={<StudentCourseDetailPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="EFAIXbot" element={<EFAIXBotPage />} />
              <Route path="weaknesses" element={<WeaknessPage />} />
              <Route element={<RequireLmsPlan />}>
                <Route path="lms-dashboard" element={<Navigate to="/student/dashboard" replace />} />
                <Route path="lms-courses" element={<StudentLmsCoursesPage />} />
                <Route path="lms-groups" element={<LmsGroupsPage />} />
                <Route path="lms-assignments" element={<StudentLmsAssignmentsPage />} />
                <Route path="lms-grades" element={<StudentLmsGradesPage />} />
                <Route path="lms-calendar" element={<StudentLmsCalendarPage />} />
                <Route path="lms-evaluations" element={<LmsTeacherEvaluationsPage />} />
                <Route path="lms-messages" element={<LmsMessagesPage />} />
                <Route path="lms-notifications" element={<LmsNotificationsPage />} />
              </Route>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="subscription" element={<SubscriptionPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="quiz/assigned/:assignmentId" element={<StudentQuizAssignedPage />} />
              <Route path="quiz/practice/:testId" element={<StudentQuizPracticePage />} />
              <Route path="*" element={<Navigate to="/student/dashboard" replace />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
