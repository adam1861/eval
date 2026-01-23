import { Navigate, useNavigate } from "react-router-dom";
import { Auth } from "../components/Auth";
import { useToast } from "../components/Toast";
import { useAuth } from "../auth/AuthContext";
import { roleDashboardPath } from "../routes/rolePaths";
import { api } from "../utils/api";
import { getSupabase } from "../utils/supabaseClient";

export function SignupPage() {
  const { user, refresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  if (user) return <Navigate to={roleDashboardPath(user.role)} replace />;

  const handleAuth = async (data: any) => {
    try {
      const email = String(data.email || "").trim();
      const password = String(data.password || "");
      const fullName = String(data.name || "").trim() || email.split("@", 1)[0] || "User";

      const res = await api<{ access_token?: string; needs_confirmation?: boolean; user?: any }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          fullName,
          plan_level: "free",
          school: String(data.school || ""),
          country: String(data.country || ""),
        }),
      });

      if (res?.access_token) localStorage.setItem("EFAIX.access_token", res.access_token);
      if (res?.needs_confirmation) {
        showToast("Account created. Check your email to confirm, then sign in.", "info");
        navigate("/login", { replace: true });
        return;
      }
      const nextUser = await refresh();
      showToast("Welcome!", "success");
      const role = String(res?.user?.role || nextUser?.role || "student");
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
      mode="signup"
      onSubmit={handleAuth}
      onGoogle={handleGoogleAuth}
      onToggleMode={() => navigate("/login")}
      onBack={() => navigate("/")}
    />
  );
}

