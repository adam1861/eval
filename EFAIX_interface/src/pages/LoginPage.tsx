import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Auth } from "../components/Auth";
import { useToast } from "../components/Toast";
import { useAuth } from "../auth/AuthContext";
import { roleDashboardPath } from "../routes/rolePaths";
import { api } from "../utils/api";
import { getSupabase } from "../utils/supabaseClient";

export function LoginPage() {
  const { user, refresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  if (user) return <Navigate to={roleDashboardPath(user.role)} replace />;

  const handleAuth = async (data: any) => {
    try {
      const authData = await api<{ access_token?: string; user?: any }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: String(data.email || "").trim(),
          password: String(data.password || ""),
        }),
      });
      if (authData?.access_token) localStorage.setItem("EFAIX.access_token", authData.access_token);

      const nextUser = await refresh();
      showToast("Welcome back!", "success");
      const from = (location.state as any)?.from as string | undefined;
      if (from && from.startsWith("/")) {
        navigate(from, { replace: true });
        return;
      }
      const role = String(authData?.user?.role || nextUser?.role || "student");
      navigate(roleDashboardPath(role as any), { replace: true });
    } catch (err: any) {
      showToast(err?.message || "Authentication failed", "error");
    }
  };

  const handleGoogleAuth = async () => {
    const supabase = getSupabase();
    const redirectTo = `${window.location.origin}/`;
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) throw new Error(error.message);
  };

  return (
    <Auth
      mode="login"
      onSubmit={handleAuth}
      onGoogle={handleGoogleAuth}
      onToggleMode={() => navigate("/signup")}
      onBack={() => navigate("/")}
    />
  );
}

