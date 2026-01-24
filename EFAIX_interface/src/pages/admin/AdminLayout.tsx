import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean)[1] || "dashboard";
  if (segment === "lms-dashboard") return "dashboard";
  if (segment === "lms-groups") return "lms-courses";
  if (segment.startsWith("lms-")) return segment;
  if (segment === "users") return "users";
  if (segment === "classes") return "classes";
  if (segment === "tests") return "tests";
  if (segment === "reports") return "reports";
  if (segment === "profile" || segment === "subscription") return "";
  if (segment === "settings" || segment === "support") return "";
  return "dashboard";
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const activeNav = activeNavFromPath(location.pathname);
  const userName = user?.fullName || user?.email || "Admin";
  const userPhotoUrl = user?.photoUrl || "";
  const planLevel = user?.planLevel || "free";

  const onNavClick = (nav: string) => {
    if (nav === "dashboard") navigate("/admin/dashboard");
    else if (nav === "messages") navigate("/admin/lms-messages");
    else if (nav === "notifications") navigate("/admin/lms-notifications");
    else if (nav === "profile") navigate("/admin/profile");
    else if (nav === "settings") navigate("/admin/settings");
    else if (nav === "support") navigate("/admin/support");
    else if (nav === "subscription") navigate("/admin/subscription");
    else navigate(`/admin/${nav}`);
  };

  const onLogout = () => {
    void logout();
    navigate("/", { replace: true });
  };

  return (
    <Shell
      role="admin"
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
