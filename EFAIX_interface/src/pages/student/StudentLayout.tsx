import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segs = pathname.split("/").filter(Boolean);
  const segment = segs[1] || "dashboard";
  const sub = segs[2] || "";
  if (segment === "lms-dashboard") return "dashboard";
  if (segment === "lms-courses") return "courses";
  if (segment === "lms-calendar") return "calendar";
  if (segment === "lms-grades") return "grades";
  if (segment === "lms-assignments" || segment === "lms-groups") return "courses";
  if (segment === "assigned-tests") return "tests";
  if (segment === "practice") return sub === "courses" ? "courses" : "tests";
  if (segment === "quiz") return "tests";
  if (segment === "reports") return "reports";
  if (segment === "weaknesses" || segment === "EFAIXbot") return "progress";
  if (segment === "profile" || segment === "subscription") return "";
  if (segment === "settings" || segment === "support") return "";
  if (segment === "lms-messages" || segment === "lms-notifications") return "";
  return "dashboard";
}

export function StudentLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const activeNav = activeNavFromPath(location.pathname);
  const userName = user?.fullName || user?.email || "Student";
  const userPhotoUrl = user?.photoUrl || "";
  const planLevel = user?.planLevel || "free";
  const isSchoolPlan = planLevel === "school" || planLevel === "school_advanced";
  const lmsEnabled = planLevel === "school_advanced";

  const onNavClick = (nav: string) => {
    if (nav === "dashboard") navigate("/student/dashboard");
    else if (nav === "courses") navigate(lmsEnabled ? "/student/lms-courses" : "/student/practice/courses");
    else if (nav === "calendar") navigate("/student/lms-calendar");
    else if (nav === "grades") navigate("/student/lms-grades");
    else if (nav === "tests") navigate(isSchoolPlan ? "/student/assigned-tests" : "/student/practice");
    else if (nav === "reports") navigate("/student/reports");
    else if (nav === "progress") navigate("/student/weaknesses");
    else if (nav === "support") navigate("/student/support");
    else if (nav === "settings") navigate("/student/settings");
    else if (nav === "profile") navigate("/student/profile");
    else if (nav === "subscription") navigate("/student/subscription");
    else if (nav === "messages") navigate("/student/lms-messages");
    else if (nav === "notifications") navigate("/student/lms-notifications");
  };

  const onLogout = () => {
    void logout();
    navigate("/", { replace: true });
  };

  return (
    <Shell
      role="student"
      userName={userName}
      userPhotoUrl={userPhotoUrl}
      planLevel={planLevel}
      activeNav={activeNav}
      onNavClick={onNavClick}
      onLogout={onLogout}
    >
      <Outlet />
    </Shell>
  );
}
