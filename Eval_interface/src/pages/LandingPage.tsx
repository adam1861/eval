import { Navigate } from "react-router-dom";
import Landing from "../components/Landing";
import { useAuth } from "../auth/AuthContext";
import { roleDashboardPath } from "../routes/rolePaths";

export function LandingPage() {
  const { user, loading } = useAuth();

  // Render the marketing landing immediately; redirect once auth hydrates.
  if (user) return <Navigate to={roleDashboardPath(user.role)} replace />;
  return <Landing />;
}
