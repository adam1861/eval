import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segs = pathname.split("/").filter(Boolean);
  const segment = segs[1] || "dashboard";
  const sub = segs[2] || "";
  if (segment === "assigned-tests") return "courses";
  if (segment === "tests") return "tests";
  if (segment === "practice") return "courses";
  if (segment === "quiz") return "courses";
  if (segment === "reports") return "reports";
  if (segment === "Evalbot") return "evalbot";
  if (segment === "weaknesses") return "progress";
  if (segment === "profile" || segment === "subscription") return "";
  if (segment === "settings" || segment === "support") return "";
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

  const onNavClick = (nav: string) => {
    if (nav === "dashboard") navigate("/student/dashboard");
    else if (nav === "courses") navigate("/student/practice/courses");
    else if (nav === "tests") navigate(planLevel === "school" ? "/student/tests" : "/student/practice/courses");
    else if (nav === "reports") navigate("/student/reports");
    else if (nav === "progress") navigate("/student/weaknesses");
    else if (nav === "evalbot") navigate("/student/Evalbot");
    else if (nav === "support") navigate("/student/support");
    else if (nav === "settings") navigate("/student/settings");
    else if (nav === "profile") navigate("/student/profile");
    else if (nav === "subscription") navigate("/student/subscription");
  };

  const onLogout = () => {
    // Redirect immediately; logout clears local auth synchronously.
    void logout();
    window.location.assign("/login");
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
