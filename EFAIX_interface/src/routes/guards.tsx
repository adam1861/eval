import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Role, useAuth } from "../auth/AuthContext";
import { LoadingSpinner } from "../components/LoadingSkeleton";

export function AuthLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F7FB]">
      <div className="flex flex-col items-center gap-3">
        <span className="text-sm font-semibold text-[#475569]">Loading...</span>
        <LoadingSpinner size={44} className="text-[#1f5ed7]" />
      </div>
    </div>
  );
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  // If we already have a cached user, don't block navigation with a full-screen loader
  // while auth is being hydrated in the background.
  if (loading && !user) return <AuthLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RequireRole({ role }: { role: Role }) {
  const { user, loading } = useAuth();

  if (loading && !user) return <AuthLoading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) {
    // Redirect to the user's own dashboard
    return <Navigate to={`/${user.role}/${user.role === "superadmin" ? "support-tickets" : "dashboard"}`} replace />;
  }
  return <Outlet />;
}

export function RequireLmsPlan() {
  const { user, loading } = useAuth();

  if (loading && !user) return <AuthLoading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "superadmin") return <Outlet />;
  if (user.planLevel !== "school_advanced") {
    return <Navigate to={`/${user.role}/${user.role === "superadmin" ? "support-tickets" : "dashboard"}`} replace />;
  }
  return <Outlet />;
}
