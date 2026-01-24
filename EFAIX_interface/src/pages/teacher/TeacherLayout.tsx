import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean)[1] || "dashboard";
  if (segment === "lms-dashboard") return "dashboard";
  if (segment === "lms-groups" || segment === "lms-assignments") return "lms-courses";
  if (segment.startsWith("lms-")) return segment;
  if (segment === "studio") return "studio";
  if (segment === "tests") return "tests";
  if (segment === "reports") return "reports";
  if (segment === "profile" || segment === "subscription") return "";
  if (segment === "settings" || segment === "support") return "";
  return "dashboard";
}

export function TeacherLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const activeNav = activeNavFromPath(location.pathname);
  const userName = user?.fullName || user?.email || "Teacher";
  const userPhotoUrl = user?.photoUrl || "";
  const planLevel = user?.planLevel || "free";

  const onNavClick = (nav: string) => {
    if (nav === "dashboard") navigate("/teacher/dashboard");
    else if (nav === "messages") navigate("/teacher/lms-messages");
    else if (nav === "notifications") navigate("/teacher/lms-notifications");
    else if (nav === "profile") navigate("/teacher/profile");
    else if (nav === "settings") navigate("/teacher/settings");
    else if (nav === "support") navigate("/teacher/support");
    else if (nav === "subscription") navigate("/teacher/subscription");
    else navigate(`/teacher/${nav}`);
  };

  const onLogout = () => {
    void logout();
    navigate("/", { replace: true });
  };

  return (
    <Shell
      role="teacher"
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
