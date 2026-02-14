import { Suspense, lazy, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { RequireAuth, RequireRole } from "./guards";
import { LoadingSpinner } from "../components/LoadingSkeleton";
import { LandingPage } from "../pages/LandingPage";
import { type Role, useAuth } from "../auth/AuthContext";

const loadLoginPage = () => import("../pages/LoginPage");
const LoginPage = lazy(() => loadLoginPage().then((m) => ({ default: m.LoginPage })));
const loadSignupPage = () => import("../pages/SignupPage");
const SignupPage = lazy(() => loadSignupPage().then((m) => ({ default: m.SignupPage })));
const loadSignupProPage = () => import("../pages/SignupProPage");
const SignupProPage = lazy(() => loadSignupProPage().then((m) => ({ default: m.SignupProPage })));
const loadContactSalesPage = () => import("../pages/ContactSalesPage");
const ContactSalesPage = lazy(() => loadContactSalesPage().then((m) => ({ default: m.ContactSalesPage })));
const loadPrivacyPage = () => import("../pages/PrivacyPage");
const PrivacyPage = lazy(() => loadPrivacyPage().then((m) => ({ default: m.PrivacyPage })));
const loadTermsPage = () => import("../pages/TermsPage");
const TermsPage = lazy(() => loadTermsPage().then((m) => ({ default: m.TermsPage })));
const loadDocumentationPage = () => import("../pages/DocumentationPage");
const DocumentationPage = lazy(() => loadDocumentationPage().then((m) => ({ default: m.DocumentationPage })));

const loadAdminLayout = () => import("../pages/admin/AdminLayout");
const AdminLayout = lazy(() => loadAdminLayout().then((m) => ({ default: m.AdminLayout })));
const loadAdminDashboardPage = () => import("../pages/admin/DashboardPage");
const AdminDashboardPage = lazy(() => loadAdminDashboardPage().then((m) => ({ default: m.AdminDashboardPage })));
const loadAdminUsersPage = () => import("../pages/admin/UsersPage");
const AdminUsersPage = lazy(() => loadAdminUsersPage().then((m) => ({ default: m.AdminUsersPage })));
const loadAdminClassesPage = () => import("../pages/admin/ClassesPage");
const AdminClassesPage = lazy(() => loadAdminClassesPage().then((m) => ({ default: m.AdminClassesPage })));
const loadAdminTestsPage = () => import("../pages/admin/TestsPage");
const AdminTestsPage = lazy(() => loadAdminTestsPage().then((m) => ({ default: m.AdminTestsPage })));
const loadAdminReportsPage = () => import("../pages/admin/ReportsPage");
const AdminReportsIndexPage = lazy(() =>
  loadAdminReportsPage().then((m) => ({ default: m.AdminReportsIndexPage })),
);
const AdminReportsClassPage = lazy(() =>
  loadAdminReportsPage().then((m) => ({ default: m.AdminReportsClassPage })),
);

const loadSuperadminLayout = () => import("../pages/superadmin/SuperadminLayout");
const SuperadminLayout = lazy(() => loadSuperadminLayout().then((m) => ({ default: m.SuperadminLayout })));
const loadSuperadminDashboardPage = () => import("../pages/superadmin/DashboardPage");
const SuperadminDashboardPage = lazy(() =>
  loadSuperadminDashboardPage().then((m) => ({ default: m.SuperadminDashboardPage })),
);
const loadSupportTicketsPage = () => import("../pages/superadmin/SupportTicketsPage");
const SupportTicketsPage = lazy(() =>
  loadSupportTicketsPage().then((m) => ({ default: m.SupportTicketsPage })),
);
const loadSuperadminSchoolsPage = () => import("../pages/superadmin/SchoolsPage");
const SuperadminSchoolsPage = lazy(() => loadSuperadminSchoolsPage().then((m) => ({ default: m.SuperadminSchoolsPage })));


const loadTeacherLayout = () => import("../pages/teacher/TeacherLayout");
const TeacherLayout = lazy(() => loadTeacherLayout().then((m) => ({ default: m.TeacherLayout })));
const loadTeacherDashboardPage = () => import("../pages/teacher/DashboardPage");
const TeacherDashboardPage = lazy(() => loadTeacherDashboardPage().then((m) => ({ default: m.TeacherDashboardPage })));
const loadTeacherStudioPage = () => import("../pages/teacher/StudioPage");
const TeacherStudioPage = lazy(() => loadTeacherStudioPage().then((m) => ({ default: m.TeacherStudioPage })));
const loadTeacherTestsPage = () => import("../pages/teacher/TestsPage");
const TeacherTestsPage = lazy(() => loadTeacherTestsPage().then((m) => ({ default: m.TeacherTestsPage })));
const loadTeacherReportsPage = () => import("../pages/teacher/ReportsPage");
const TeacherReportsIndexPage = lazy(() =>
  loadTeacherReportsPage().then((m) => ({ default: m.TeacherReportsIndexPage })),
);
const TeacherReportsClassPage = lazy(() =>
  loadTeacherReportsPage().then((m) => ({ default: m.TeacherReportsClassPage })),
);

const loadStudentLayout = () => import("../pages/student/StudentLayout");
const StudentLayout = lazy(() => loadStudentLayout().then((m) => ({ default: m.StudentLayout })));
const loadStudentDashboardPage = () => import("../pages/student/DashboardPage");
const StudentDashboardPage = lazy(() => loadStudentDashboardPage().then((m) => ({ default: m.StudentDashboardPage })));
const loadStudentTestsPage = () => import("../pages/student/TestsPage");
const StudentTestsPage = lazy(() => loadStudentTestsPage().then((m) => ({ default: m.StudentTestsPage })));
const loadStudentCoursesPage = () => import("../pages/student/CoursesPage");
const StudentCoursesPage = lazy(() => loadStudentCoursesPage().then((m) => ({ default: m.StudentCoursesPage })));
const loadStudentCourseDetailPage = () => import("../pages/student/CourseDetailPage");
const StudentCourseDetailPage = lazy(() =>
  loadStudentCourseDetailPage().then((m) => ({ default: m.StudentCourseDetailPage })),
);
const loadStudentQuizAssignedPage = () => import("../pages/student/QuizAssignedPage");
const StudentQuizAssignedPage = lazy(() =>
  loadStudentQuizAssignedPage().then((m) => ({ default: m.StudentQuizAssignedPage })),
);
const loadStudentQuizPracticePage = () => import("../pages/student/QuizPracticePage");
const StudentQuizPracticePage = lazy(() =>
  loadStudentQuizPracticePage().then((m) => ({ default: m.StudentQuizPracticePage })),
);
const loadEvalBotPage = () => import("../pages/student/EvalBotPage");
const EvalBotPage = lazy(() => loadEvalBotPage().then((m) => ({ default: m.EvalBotPage })));
const loadWeaknessPage = () => import("../pages/student/WeaknessPage");
const WeaknessPage = lazy(() => loadWeaknessPage().then((m) => ({ default: m.WeaknessPage })));

const loadReportsPage = () => import("../pages/shared/ReportsPage");
const ReportsPage = lazy(() => loadReportsPage().then((m) => ({ default: m.ReportsPage })));
const loadSettingsPage = () => import("../pages/shared/SettingsPage");
const SettingsPage = lazy(() => loadSettingsPage().then((m) => ({ default: m.SettingsPage })));
const loadSupportPage = () => import("../pages/shared/SupportPage");
const SupportPage = lazy(() => loadSupportPage().then((m) => ({ default: m.SupportPage })));
const loadProfilePage = () => import("../pages/shared/ProfilePage");
const ProfilePage = lazy(() => loadProfilePage().then((m) => ({ default: m.ProfilePage })));
const loadSubscriptionPage = () => import("../pages/shared/SubscriptionPage");
const SubscriptionPage = lazy(() => loadSubscriptionPage().then((m) => ({ default: m.SubscriptionPage })));

type PreloadTask = { key: string; run: () => Promise<unknown> };
const PRELOADED = new Set<string>();

const SHARED_PROTECTED_TASKS: PreloadTask[] = [
  { key: "shared:profile", run: loadProfilePage },
  { key: "shared:settings", run: loadSettingsPage },
  { key: "shared:support", run: loadSupportPage },
  { key: "shared:subscription", run: loadSubscriptionPage },
];

const ROLE_TASKS: Record<Role, PreloadTask[]> = {
  admin: [
    { key: "admin:layout", run: loadAdminLayout },
    { key: "admin:dashboard", run: loadAdminDashboardPage },
    { key: "admin:users", run: loadAdminUsersPage },
    { key: "admin:classes", run: loadAdminClassesPage },
    { key: "admin:tests", run: loadAdminTestsPage },
    { key: "admin:reports", run: loadAdminReportsPage },
    ...SHARED_PROTECTED_TASKS,
  ],
  superadmin: [
    { key: "superadmin:layout", run: loadSuperadminLayout },
    { key: "superadmin:dashboard", run: loadSuperadminDashboardPage },
    { key: "superadmin:support-tickets", run: loadSupportTicketsPage },
    { key: "superadmin:schools", run: loadSuperadminSchoolsPage },
    { key: "admin:users", run: loadAdminUsersPage },
    { key: "admin:tests", run: loadAdminTestsPage },
    ...SHARED_PROTECTED_TASKS,
  ],
  teacher: [
    { key: "teacher:layout", run: loadTeacherLayout },
    { key: "teacher:dashboard", run: loadTeacherDashboardPage },
    { key: "teacher:studio", run: loadTeacherStudioPage },
    { key: "teacher:tests", run: loadTeacherTestsPage },
    { key: "teacher:reports", run: loadTeacherReportsPage },
    ...SHARED_PROTECTED_TASKS,
  ],
  student: [
    { key: "student:layout", run: loadStudentLayout },
    { key: "student:dashboard", run: loadStudentDashboardPage },
    { key: "student:tests", run: loadStudentTestsPage },
    { key: "student:courses", run: loadStudentCoursesPage },
    { key: "student:course-detail", run: loadStudentCourseDetailPage },
    { key: "student:quiz-assigned", run: loadStudentQuizAssignedPage },
    { key: "student:quiz-practice", run: loadStudentQuizPracticePage },
    { key: "student:evalbot", run: loadEvalBotPage },
    { key: "student:weakness", run: loadWeaknessPage },
    ...SHARED_PROTECTED_TASKS,
  ],
};

const PUBLIC_TASKS: PreloadTask[] = [
  { key: "public:login", run: loadLoginPage },
  { key: "public:signup", run: loadSignupPage },
  { key: "public:signup-pro", run: loadSignupProPage },
  { key: "public:sales", run: loadContactSalesPage },
  { key: "public:privacy", run: loadPrivacyPage },
  { key: "public:terms", run: loadTermsPage },
  { key: "public:docs", run: loadDocumentationPage },
];

function runPreloadTasks(tasks: PreloadTask[]) {
  let cancelled = false;
  const pending = tasks.filter((task) => !PRELOADED.has(task.key));
  if (!pending.length) return () => {};

  const schedule = (cb: () => void) => {
    const win = window as any;
    if (typeof win.requestIdleCallback === "function") return win.requestIdleCallback(cb, { timeout: 1500 });
    return window.setTimeout(cb, 120);
  };

  const cancelSchedule = (id: any) => {
    const win = window as any;
    if (typeof win.cancelIdleCallback === "function") {
      win.cancelIdleCallback(id);
      return;
    }
    window.clearTimeout(id);
  };

  const id = schedule(() => {
    (async () => {
      for (const task of pending) {
        if (cancelled) return;
        PRELOADED.add(task.key);
        try {
          await task.run();
        } catch {
          PRELOADED.delete(task.key);
        }
        await new Promise((resolve) => window.setTimeout(resolve, 20));
      }
    })().catch(() => {});
  });

  return () => {
    cancelled = true;
    cancelSchedule(id);
  };
}

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F7FB]">
      <div className="flex flex-col items-center gap-3">
        <span className="text-sm font-bold text-[#475569]">Loading...</span>
        <LoadingSpinner size={88} style={{ color: "#1f5ed7" }} />
      </div>
    </div>
  );
}

export function AppRouter() {
  const { user } = useAuth();
  const location = useLocation();

  useEffect(() => {
    return runPreloadTasks(PUBLIC_TASKS);
  }, []);

  useEffect(() => {
    if (!user?.role) return;
    const tasks = [...ROLE_TASKS[user.role]];

    // Pro/School student views rely on reports/progress routes.
    if (user.role === "student" && (user.planLevel === "pro" || user.planLevel === "school")) {
      tasks.push({ key: "shared:reports", run: loadReportsPage });
    }

    // Contextual chunk warmup for the current area so sibling views feel instant.
    if (location.pathname.startsWith("/teacher/reports")) {
      tasks.push({ key: "teacher:reports", run: loadTeacherReportsPage });
    } else if (location.pathname.startsWith("/admin/reports")) {
      tasks.push({ key: "admin:reports", run: loadAdminReportsPage });
    } else if (location.pathname.startsWith("/student/practice")) {
      tasks.push({ key: "student:courses", run: loadStudentCoursesPage });
      tasks.push({ key: "student:course-detail", run: loadStudentCourseDetailPage });
    }

    return runPreloadTasks(tasks);
  }, [location.pathname, user?.planLevel, user?.role]);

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
              <Route path="tests" element={<StudentTestsPage />} />
              <Route path="assigned-tests" element={<Navigate to="/student/tests" replace />} />
              <Route path="practice" element={<Navigate to="/student/tests" replace />} />
              <Route path="practice/courses" element={<StudentCoursesPage />} />
              <Route path="practice/courses/:courseId" element={<StudentCourseDetailPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="Evalbot" element={<EvalBotPage />} />
              <Route path="weaknesses" element={<WeaknessPage />} />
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
