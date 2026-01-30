import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Shell } from "../../components/Shell";
import { useAuth } from "../../auth/AuthContext";

function activeNavFromPath(pathname: string): string {
  const segment = pathname.split("/").filter(Boolean)[1] || "dashboard";
  if (segment === "dashboard") return "dashboard";
  if (segment === "support-tickets") return "support-tickets";
  if (segment === "users") return "users";
  if (segment === "schools") return "schools";
  if (segment === "profile") return "";
  if (segment === "settings") return "";
  return "dashboard";
}

export function SuperadminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const activeNav = activeNavFromPath(location.pathname);
  const userName = user?.fullName || user?.email || "Superadmin";
  const userPhotoUrl = user?.photoUrl || "";

  const onNavClick = (nav: string) => {
    if (nav === "dashboard") navigate("/superadmin/dashboard");
    else if (nav === "support-tickets") navigate("/superadmin/support-tickets");
    else if (nav === "profile") navigate("/superadmin/profile");
    else if (nav === "settings") navigate("/superadmin/settings");
    else navigate(`/superadmin/${nav}`);
  };

  const onLogout = () => {
    // Redirect immediately; logout clears local auth synchronously.
    void logout();
    window.location.assign("/login");
  };

  return (
    <Shell 
      role="superadmin" 
      userName={userName} 
      userPhotoUrl={userPhotoUrl} 
      activeNav={activeNav} 
      onNavClick={onNavClick} 
      onLogout={onLogout}
    >
      <Outlet />
    </Shell>
  );
}
