import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segs = pathname.split("/").filter(Boolean);
  const segment = segs[1] || "dashboard";
  if (segment === "lms-dashboard") return "dashboard";
  if (segment.startsWith("lms-")) return segment;
  if (segment === "assigned-tests") return "assigned";
  if (segment === "practice") return "practice";
  if (segment === "reports") return "reports";
  if (segment === "EFAIXbot") return "EFAIXbot";
  if (segment === "weaknesses") return "weaknesses";
  if (segment === "settings") return "settings";
  if (segment === "support") return "support";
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
    else if (nav === "assigned") navigate("/student/assigned-tests");
    else if (nav.startsWith("lms-")) navigate(`/student/${nav}`);
    else navigate(`/student/${nav}`);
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
