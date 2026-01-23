import { Navigate, useNavigate } from "react-router-dom";
import { Auth } from "../components/Auth";
import { useToast } from "../components/Toast";
import { OAUTH_PLAN_STORAGE_KEY, useAuth } from "../auth/AuthContext";
import { roleDashboardPath } from "../routes/rolePaths";
import { getSupabase } from "../utils/supabaseClient";

export function SignupProPage() {
  const { user, refresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  if (user) return <Navigate to={roleDashboardPath(user.role)} replace />;

  const handleAuth = async (data: any) => {
    try {
      const supabase = getSupabase();
      const email = String(data.email || "").trim();
      const password = String(data.password || "");
      const role = "student";
      const fullName = String(data.name || "").trim() || email.split("@", 1)[0] || "User";

      const { data: res, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role,
            full_name: fullName,
            plan_level: "pro",
            school: String(data.school || ""),
            country: String(data.country || ""),
          },
          emailRedirectTo: `${window.location.origin}/`,
        },
      });
      if (error) throw new Error(error.message);
      if (res?.session?.access_token) localStorage.setItem("EFAIX.access_token", res.session.access_token);
      if (!res?.session && res?.user) {
        showToast("Account created. Check your email to confirm, then sign in.", "info");
        navigate("/login", { replace: true });
        return;
      }
      const nextUser = await refresh();
      showToast("Welcome to Pro!", "success");
      navigate(roleDashboardPath(nextUser?.role || "student"), { replace: true });
    } catch (err: any) {
      showToast(err?.message || "Authentication failed", "error");
    }
  };

  const handleGoogleAuth = async () => {
    const supabase = getSupabase();
    const redirectTo = `${window.location.origin}/`;
    try {
      localStorage.setItem(OAUTH_PLAN_STORAGE_KEY, "pro");
    } catch {}
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) {
      try {
        localStorage.removeItem(OAUTH_PLAN_STORAGE_KEY);
      } catch {}
      throw new Error(error.message);
    }
  };

  return (
    <Auth
      mode="signup"
      title="Start Pro"
      subtitle="Unlock advanced analytics, learning preferences, and full EFAIXBot access."
      submitLabel="Start Pro"
      onSubmit={handleAuth}
      onGoogle={handleGoogleAuth}
      onToggleMode={() => navigate("/login")}
      onBack={() => navigate("/")}
    />
  );
}
