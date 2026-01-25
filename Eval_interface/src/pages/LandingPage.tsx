import { Navigate } from "react-router-dom";
import Landing from "../components/Landing";
import { useAuth } from "../auth/AuthContext";
import { roleDashboardPath } from "../routes/rolePaths";
import { AuthLoading } from "../routes/guards";

export function LandingPage() {
  const { user, loading } = useAuth();

  // Show loading only if we don't have a cached user yet
  // This prevents a blank page while still allowing fast navigation with cached data
  if (loading && !user) return <AuthLoading />;
  if (user) return <Navigate to={roleDashboardPath(user.role)} replace />;

  return <Landing />;
}
