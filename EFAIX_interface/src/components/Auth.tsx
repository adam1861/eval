import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "./Button";
import { Input } from "./Input";
import { useToast } from "./Toast";
import { getSupabase } from "../utils/supabaseClient";

interface AuthProps {
  mode: "login" | "signup";
  onSubmit: (data: any) => void | Promise<void>;
  onGoogle?: () => void | Promise<void>;
  onToggleMode: () => void;
  onBack: () => void;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
}

export function Auth({ mode, onSubmit, onGoogle, onToggleMode, onBack, title, subtitle, submitLabel }: AuthProps) {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    role: "student",
    school: "",
    country: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const { showToast } = useToast();

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"email" | "sent" | "password">("email");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotPassword, setForgotPassword] = useState("");
  const [forgotPasswordConfirm, setForgotPasswordConfirm] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const lastRecoveryKeyRef = useRef<string | null>(null);

  const resetForgotState = useCallback(() => {
    setForgotStep("email");
    setForgotEmail("");
    setForgotPassword("");
    setForgotPasswordConfirm("");
    setForgotBusy(false);
  }, []);

  const openForgot = () => {
    resetForgotState();
    setForgotEmail(String(formData.email || "").trim());
    setForgotOpen(true);
  };

  const closeForgot = () => {
    setForgotOpen(false);
    resetForgotState();
  };

  useEffect(() => {
    const supabase = getSupabase();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "PASSWORD_RECOVERY") return;
      const key =
        session?.access_token != null && session.access_token.length > 0
          ? `at:${session.access_token}`
          : `uid:${session?.user?.id ?? ""}:exp:${session?.expires_at ?? ""}`;
      if (key === lastRecoveryKeyRef.current) return;
      lastRecoveryKeyRef.current = key;

      resetForgotState();
      setForgotEmail(session?.user?.email ?? "");
      setForgotOpen(true);
      setForgotStep("password");
    });
    return () => subscription.unsubscribe();
  }, [resetForgotState]);

  const sendResetCode = async () => {
    const email = String(forgotEmail || "").trim();
    if (!email) {
      showToast("Please enter your email", "error");
      return;
    }
    setForgotBusy(true);
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw error;
      showToast("Check your email for the reset instructions", "success");
      setForgotStep("sent");
    } catch (e: any) {
      showToast(e?.message || "Failed to send reset code", "error");
    } finally {
      setForgotBusy(false);
    }
  };

  const updateForgotPassword = async () => {
    const password = String(forgotPassword || "");
    const confirm = String(forgotPasswordConfirm || "");
    if (!password || password.length < 8) {
      showToast("Password must be at least 8 characters", "error");
      return;
    }
    if (password !== confirm) {
      showToast("Passwords do not match", "error");
      return;
    }
    setForgotBusy(true);
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await supabase.auth.signOut();
      showToast("Password updated. Please sign in with your new password.", "success");
      setForgotOpen(false);
      resetForgotState();
    } catch (e: any) {
      showToast(e?.message || "Failed to update password", "error");
    } finally {
      setForgotBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Basic validation
    const newErrors: Record<string, string> = {};
    
    if (mode === "signup" && !formData.name) {
      newErrors.name = "Name is required";
    }
    
    if (!formData.email) {
      newErrors.email = "Email is required";
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = "Email is invalid";
    }
    
    if (!formData.password) {
      newErrors.password = "Password is required";
    } else if (formData.password.length < 8) {
      newErrors.password = "Password must be at least 8 characters";
    }
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }
    
    setErrors({});
    try {
      setSubmitting(true);
      await onSubmit(formData);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-3 md:p-4 relative overflow-hidden">
      {/* Animated Background */}
      <div className="absolute inset-0 opacity-20">
        <motion.div
          animate={{
            scale: [1, 1.2, 1],
            rotate: [0, 90, 0],
          }}
          transition={{
            duration: 20,
            repeat: Infinity,
            ease: "linear",
          }}
          className="absolute top-0 right-0 w-96 h-96 bg-[#1865c1] rounded-full blur-3xl opacity-20"
        />
        <motion.div
          animate={{
            scale: [1, 1.3, 1],
            rotate: [0, -90, 0],
          }}
          transition={{
            duration: 25,
            repeat: Infinity,
            ease: "linear",
          }}
          className="absolute bottom-0 left-0 w-96 h-96 bg-[#1865c1] rounded-full blur-3xl opacity-20"
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative z-10"
      >
        {/* Logo */}
        <div className="text-center mb-4 md:mb-6">
          <button
            onClick={onBack}
            className="inline-flex items-center justify-center mb-3 md:mb-4"
            style={{
              width: "100%",
              height: "clamp(60px, 8vh, 120px)",
              overflow: "hidden",
            }}
          >
            <img
              src="/logo.svg"
              alt="EFAIX MODEL"
              className="max-w-full object-contain mix-blend-multiply"
              style={{
                width: "auto",
                height: "100%",
                objectFit: "contain",
                maxWidth: "400px",
              }}
            />
          </button>
        </div>

        {/* Form Card */}
        <div className="glass rounded-2xl p-4 md:p-8 shadow-2xl">
          <div className="mb-4 md:mb-6">
            <h2 className="text-2xl md:text-3xl mb-2">
              {title ||
                (mode === "login" ? "Welcome back — continue where you left off" : "Create your EFAIX account")}
            </h2>
            <p className="text-sm md:text-base text-[#9CA3AF]">
              {subtitle ||
                (mode === "login"
                  ? "Sign in and we’ll take you to your personalized dashboard."
                  : "After signup, you’ll be taken to your personalized dashboard.")}
            </p>
          </div>

	          <form onSubmit={handleSubmit} className="space-y-4">
	            {mode === "signup" && (
	              <>
                <Input
                  label="Full Name"
                  type="text"
                  placeholder="John Doe"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  error={errors.name}
                  disabled={submitting || googleSubmitting}
                />
                
                <p className="text-xs text-[#6B7280]">
                  Signups are for students only. Teachers and admins are created by an administrator.
                </p>
              </>
            )}

            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              error={errors.email}
              disabled={submitting || googleSubmitting}
            />

            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              error={errors.password}
              helperText={mode === "signup" ? "8+ characters, letters and numbers recommended" : undefined}
            />

            {mode === "login" && (
              <div className="flex justify-end">
                <button
                  type="button"
	                  onClick={(e) => {
	                    e.preventDefault();
	                    openForgot();
	                  }}
	                  className="text-xs text-[#1865c1] hover:underline"
	                >
	                  I forgot my password
	                </button>
	              </div>
	            )}

	            {mode === "login" && forgotOpen && (
	              <div className="glass rounded-xl p-4 border border-white/10">
	                <div className="flex items-start justify-between gap-4 mb-3">
	                  <div>
	                    <p className="text-sm font-semibold text-[#0F172A]">Reset your password</p>
	                    <p className="text-xs text-[#6B7280]">
	                      {forgotStep === "email" && "Enter your email to receive a password reset link."}
	                      {forgotStep === "sent" &&
	                        "We sent you a reset link. Click it in your email and you’ll be brought back here to choose a new password."}
	                      {forgotStep === "password" && "Choose a new password for your account."}
	                    </p>
	                  </div>
	                  <button type="button" className="text-xs text-[#6B7280] hover:text-[#0F172A]" onClick={closeForgot}>
	                    Close
	                  </button>
	                </div>

	                {forgotStep === "email" && (
	                  <div className="space-y-3">
	                    <Input
	                      label="Email"
	                      type="email"
	                      placeholder="you@example.com"
	                      value={forgotEmail}
	                      onChange={(e) => setForgotEmail(e.target.value)}
	                      disabled={forgotBusy}
	                    />
	                    <div className="flex justify-end gap-2">
	                      <Button type="button" variant="primary" onClick={sendResetCode} loading={forgotBusy}>
	                        Send reset link
	                      </Button>
	                    </div>
	                  </div>
	                )}

	                {forgotStep === "sent" && (
	                  <div className="space-y-3">
	                    <div className="text-xs text-[#6B7280]">
	                      Sent to: <span className="font-semibold text-[#0F172A]">{forgotEmail || "—"}</span>
	                    </div>
		                    <div className="text-xs text-[#6B7280]">Didn’t receive it? Check spam, or resend.</div>
	                    <div className="flex items-center justify-between">
	                      <button
	                        type="button"
	                        className="text-xs text-[#1865c1] hover:underline disabled:opacity-60"
	                        disabled={forgotBusy}
	                        onClick={sendResetCode}
	                      >
	                        Resend email
	                      </button>
	                      <div className="flex gap-2">
	                        <Button type="button" variant="secondary" onClick={() => setForgotStep("email")} loading={forgotBusy}>
	                          Change email
	                        </Button>
	                      </div>
	                    </div>
	                  </div>
	                )}

	                {forgotStep === "password" && (
	                  <div className="space-y-3">
	                    <Input
	                      label="New password"
	                      type="password"
	                      placeholder="••••••••"
	                      value={forgotPassword}
	                      onChange={(e) => setForgotPassword(e.target.value)}
	                      helperText="8+ characters recommended"
	                      disabled={forgotBusy}
	                    />
	                    <Input
	                      label="Confirm new password"
	                      type="password"
	                      placeholder="••••••••"
	                      value={forgotPasswordConfirm}
	                      onChange={(e) => setForgotPasswordConfirm(e.target.value)}
	                      disabled={forgotBusy}
	                    />
	                    <div className="flex justify-end gap-2">
	                      <Button type="button" variant="secondary" onClick={() => setForgotStep("sent")} loading={forgotBusy}>
	                        Back
	                      </Button>
	                      <Button type="button" variant="primary" onClick={updateForgotPassword} loading={forgotBusy}>
	                        Update password
	                      </Button>
	                    </div>
	                  </div>
	                )}
	              </div>
	            )}

	            {mode === "signup" && (
              <>
                <Input
                  label="School / Institution (Optional)"
                  type="text"
                  placeholder="Stanford University"
                  value={formData.school}
                  onChange={(e) => setFormData({ ...formData, school: e.target.value })}
                  disabled={submitting || googleSubmitting}
                />

                <Input
                  label="Country (Optional)"
                  type="text"
                  placeholder="United States"
                  value={formData.country}
                  onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                  disabled={submitting || googleSubmitting}
                />
              </>
            )}

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              {submitLabel || (mode === "login" ? "Sign In" : "Create Account")}
            </Button>

            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-white/5 px-3 py-1 rounded-full text-xs text-[#9CA3AF]">or</span>
              </div>
            </div>

	            <Button
              type="button"
              variant="secondary"
              className="w-full"
              loading={googleSubmitting}
              onClick={async () => {
                try {
                  if (!onGoogle) {
                    showToast("Google sign-in is not configured", "error");
                    return;
                  }
                  setGoogleSubmitting(true);
                  await onGoogle();
                } catch (e: any) {
                  showToast(e?.message || "Google sign-in failed", "error");
                } finally {
                  setGoogleSubmitting(false);
                }
              }}
            >
              Continue with Google
	            </Button>
	          </form>

          <div className="mt-4 text-xs md:text-sm text-[#6B7280] flex items-center gap-2">
            <ShieldCheck size={16} className="text-[#22C55E]" />
            <span>We never share your data. Secure authentication. Used in academic settings.</span>
          </div>

          <div className="mt-4 md:mt-6 text-center">
            <button
              onClick={onToggleMode}
              className="text-xs md:text-sm text-[#1865c1] hover:underline"
            >
              {mode === "login"
                ? "Don't have an account? Sign up"
                : "Already have an account? Sign in"}
            </button>
          </div>
          <div className="mt-4 text-center">
            <button onClick={onBack} className="inline-flex items-center gap-2 text-xs text-[#6B7280] hover:text-[#0F172A]">
              <Sparkles size={14} /> Back to home
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
