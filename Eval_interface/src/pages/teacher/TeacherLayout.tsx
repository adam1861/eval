import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean)[1] || "dashboard";
  if (segment === "studio") return "studio";
  if (segment === "tests") return "tests";
  if (segment === "reports") return "reports";
  if (segment === "Evalbot") return "evalbot";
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
    else if (nav === "profile") navigate("/teacher/profile");
    else if (nav === "settings") navigate("/teacher/settings");
    else if (nav === "support") navigate("/teacher/support");
    else if (nav === "subscription") navigate("/teacher/subscription");
    else if (nav === "evalbot") navigate("/teacher/Evalbot");
    else navigate(`/teacher/${nav}`);
  };

  const onLogout = () => {
    // Redirect immediately; logout clears local auth synchronously.
    void logout();
    window.location.assign("/login");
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
