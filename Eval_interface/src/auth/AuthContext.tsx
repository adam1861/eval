import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, api, clearApiCache, prefetchCriticalDataForRole } from "../utils/api";
import { getSupabase } from "../utils/supabaseClient";

export type Role = "admin" | "teacher" | "student" | "superadmin";
export type PlanLevel = "free" | "pro" | "school";

export interface AuthUser {
  id: string;
  role: Role;
  fullName: string;
  email: string;
  photoUrl: string;
  planLevel: PlanLevel;
  schoolId?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
export const OAUTH_PLAN_STORAGE_KEY = "Eval.oauth_plan_level";

function toRole(value: any): Role {
  const role = String(value || "").toLowerCase();
  if (role === "admin" || role === "teacher" || role === "student" || role === "superadmin") return role;
  return "student";
}

function toPlanLevel(value: any): PlanLevel {
  const plan = String(value || "").toLowerCase();
  if (plan === "free" || plan === "pro" || plan === "school") return plan;
  return "free";
}

function cachedRole(): Role | null {
  try {
    const value = localStorage.getItem("Eval.user_role");
    if (!value) return null;
    return toRole(value);
  } catch {
    return null;
  }
}

function cacheRole(role: Role): void {
  try {
    localStorage.setItem("Eval.user_role", role);
  } catch {}
}

function cachedPlanLevel(): PlanLevel | null {
  try {
    const value = localStorage.getItem("Eval.user_plan_level");
    if (!value) return null;
    return toPlanLevel(value);
  } catch {
    return null;
  }
}

function cachePlanLevel(plan: PlanLevel): void {
  try {
    localStorage.setItem("Eval.user_plan_level", plan);
  } catch {}
}

function pendingOAuthPlanLevel(): PlanLevel | null {
  try {
    const value = localStorage.getItem(OAUTH_PLAN_STORAGE_KEY);
    if (!value) return null;
    const plan = toPlanLevel(value);
    return plan === "free" ? null : plan;
  } catch {
    return null;
  }
}

function clearPendingOAuthPlanLevel(): void {
  try {
    localStorage.removeItem(OAUTH_PLAN_STORAGE_KEY);
  } catch {}
}

function cachedSchoolId(): string | null {
  try {
    const value = localStorage.getItem("Eval.user_school_id");
    return value ? String(value) : null;
  } catch {
    return null;
  }
}

function cacheSchoolId(value?: string | null): void {
  try {
    if (!value) {
      localStorage.removeItem("Eval.user_school_id");
      return;
    }
    localStorage.setItem("Eval.user_school_id", value);
  } catch {}
}

function cacheFullName(name: string): void {
  try {
    if (name) localStorage.setItem("Eval.user_full_name", name);
  } catch {}
}

function cachedFullName(): string | null {
  try {
    const value = localStorage.getItem("Eval.user_full_name");
    return value ? String(value) : null;
  } catch {
    return null;
  }
}

function cachePhotoUrl(url: string): void {
  try {
    localStorage.setItem("Eval.user_photo_url", normalizeSupabaseSignedUrl(url || ""));
  } catch {}
}

function cachedPhotoUrl(): string | null {
  try {
    const value = localStorage.getItem("Eval.user_photo_url");
    return value ? normalizeSupabaseSignedUrl(String(value)) : null;
  } catch {
    return null;
  }
}

function clearAuthCache(): void {
  try {
    localStorage.removeItem("Eval.access_token");
    localStorage.removeItem("Eval.user_role");
    localStorage.removeItem("Eval.user_full_name");
    localStorage.removeItem("Eval.user_photo_url");
    localStorage.removeItem("Eval.user_plan_level");
    localStorage.removeItem("Eval.user_school_id");
  } catch {}
}

function clearSupabaseAuthCache(): void {
  const dropMatching = (storage: Storage, pattern: RegExp) => {
    try {
      // Iterate backwards since we're deleting keys.
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (!key) continue;
        if (pattern.test(key)) storage.removeItem(key);
      }
    } catch {}
  };

  // Supabase JS v2 stores the session under a key like:
  //   sb-<project-ref>-auth-token
  // If this persists, the app will "log back in" on refresh, making logout
  // feel broken.
  dropMatching(localStorage, /^sb-.*-auth-token$/i);
  dropMatching(sessionStorage, /^sb-.*-auth-token$/i);
}

function normalizeSupabaseSignedUrl(url: string): string {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (!parsed.hostname.endsWith(".supabase.co")) return raw;
    // Older buggy URLs missed the "/storage/v1" prefix.
    if (parsed.pathname.startsWith("/object/sign/")) {
      parsed.pathname = `/storage/v1${parsed.pathname}`;
      return parsed.toString();
    }
    return raw;
  } catch {
    return raw;
  }
}

function clearOAuthErrorParamsFromUrl(): void {
  const url = new URL(window.location.href);

  const error = url.searchParams.get("error") || "";
  const errorDescription = url.searchParams.get("error_description") || "";
  if (error) {
    url.searchParams.delete("error");
    url.searchParams.delete("error_description");
    url.searchParams.delete("error_code");
    window.history.replaceState(
      {},
      document.title,
      url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : ""),
    );
    // Keep the app usable even if OAuth failed; callers may show this error.
    // eslint-disable-next-line no-console
    console.warn("OAuth error:", errorDescription || error);
    return;
  }
}

export function AuthProvider({ children, onOAuthExchanged }: { children: React.ReactNode; onOAuthExchanged?: () => void }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const applyBackendUser = useCallback(
    (u: any): AuthUser => {
      const role = toRole(u?.role);
      const planLevel = toPlanLevel(u?.plan_level || u?.planLevel);
      const next: AuthUser = {
        id: String(u?.id || ""),
        role,
        fullName: String(u?.fullName || u?.full_name || u?.email || "User"),
        email: String(u?.email || ""),
        photoUrl: normalizeSupabaseSignedUrl(String(u?.photo_url || u?.photoUrl || "")),
        planLevel,
        schoolId: String(u?.school_id || u?.schoolId || "") || null,
      };
      setUser(next);
      cacheRole(next.role);
      cacheFullName(next.fullName);
      cachePhotoUrl(next.photoUrl);
      cachePlanLevel(next.planLevel);
      cacheSchoolId(next.schoolId);
      prefetchCriticalDataForRole(next.role, next.planLevel);
      return next;
    },
    [setUser],
  );

  const refresh = useCallback(async (): Promise<AuthUser | null> => {
    // Prefer Supabase session so auth survives backend downtime,
    // but always try to hydrate role/profile from the backend DB if available.
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      const session = data.session;
      if (!session?.user) {
        // Email/password login may be handled by the backend (server-side Supabase auth),
        // so the client Supabase session can be empty while a valid access token/cookie exists.
        try {
          const data = await api<{ user: any }>("/api/auth/me");
          if (data?.user) return applyBackendUser(data.user);
        } catch {}
        setUser(null);
        return null;
      }
      localStorage.setItem("Eval.access_token", session.access_token);
      const meta: any = session.user.user_metadata || {};
      const pendingPlan = pendingOAuthPlanLevel();
      let forcedPlan: PlanLevel | null = null;
      if (pendingPlan) {
        const currentPlan = toPlanLevel(meta.plan_level || meta.planLevel);
        if (currentPlan === "free") {
          try {
            const { error } = await supabase.auth.updateUser({ data: { plan_level: pendingPlan } });
            if (!error) {
              forcedPlan = pendingPlan;
              meta.plan_level = pendingPlan;
              clearPendingOAuthPlanLevel();
            }
          } catch {}
        } else {
          clearPendingOAuthPlanLevel();
        }
      }

      const base: AuthUser = {
        id: String(session.user.id || ""),
        role: cachedRole() ?? toRole(meta.role),
        fullName: cachedFullName() ?? String(meta.full_name || meta.fullName || meta.name || session.user.email || "User"),
        email: String(session.user.email || ""),
        photoUrl: cachedPhotoUrl() ?? normalizeSupabaseSignedUrl(String(meta.photo_url || meta.photoUrl || meta.avatar_url || "")),
        planLevel: forcedPlan ?? cachedPlanLevel() ?? toPlanLevel(meta.plan_level || meta.planLevel),
        schoolId: cachedSchoolId() ?? (String(meta.school_id || meta.schoolId || "") || null),
      };

      // Set something immediately for snappy UI, then hydrate from backend (role source of truth).
      setUser(base);

      const hydrateFromBackend = async (): Promise<AuthUser | null> => {
        try {
          const data = await api<{ user: any }>("/api/auth/me");
          if (!data?.user) return null;
          const u = data.user || {};
          const hydrated: AuthUser = {
            id: String(u.id || base.id),
            role: toRole(u.role || base.role),
            fullName: String(u.fullName || u.full_name || base.fullName),
            email: String(u.email || base.email),
            photoUrl: normalizeSupabaseSignedUrl(String(u.photo_url || u.photoUrl || base.photoUrl || "")),
            planLevel: toPlanLevel(u.plan_level || u.planLevel || base.planLevel),
            schoolId: String(u.school_id || u.schoolId || base.schoolId || "") || null,
          };
          setUser(hydrated);
          cacheRole(hydrated.role);
          cacheFullName(hydrated.fullName);
          cachePhotoUrl(hydrated.photoUrl);
          cachePlanLevel(hydrated.planLevel);
          cacheSchoolId(hydrated.schoolId);
          // Prefetch critical dashboard data immediately after hydration
          prefetchCriticalDataForRole(hydrated.role, hydrated.planLevel);
          return hydrated;
        } catch (err: any) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            clearAuthCache();
            setUser(null);
            try {
              const supabase = getSupabase();
              void supabase.auth.signOut().catch(() => {});
            } catch {}
            return null;
          }
          return null;
        }
      };

      // Don't block UI on the backend; hydrate in the background (role/profile source of truth).
      // BUT: await the hydration when explicitly called (e.g., after photo upload).
      const hydrated = await hydrateFromBackend();
      return hydrated ?? base;
    } catch {
      // fall back to backend auth (local dev)
    }

    try {
      const data = await api<{ user: any }>("/api/auth/me");
      if (!data?.user) {
        setUser(null);
        return null;
      }
      return applyBackendUser(data.user);
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 401 || err.status === 403) {
          clearAuthCache();
          setUser(null);
        }
        return null;
      }
    }
    return null;
  }, [applyBackendUser]);

  const logout = useCallback(async () => {
    // Make logout "feel" instant and reliable:
    // 1) clear all local auth state immediately
    // 2) best-effort cleanup on Supabase + backend (non-blocking)
    clearAuthCache();
    clearSupabaseAuthCache();
    clearApiCache();
    setUser(null);

    // Best-effort Supabase local sign-out (avoid depending on network).
    try {
      const supabase = getSupabase();
      void supabase.auth.signOut({ scope: "local" } as any).catch(() => {});
    } catch {}

    // Best-effort backend session invalidation. Use keepalive so it can complete
    // even if the browser navigates away immediately after logout.
    void api("/api/auth/logout", { method: "POST", credentials: "include", keepalive: true }).catch(() => {});
  }, []);

  useEffect(() => {
    clearOAuthErrorParamsFromUrl();

    let unsubscribe = () => {};
    try {
      const supabase = getSupabase();
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN") onOAuthExchanged?.();
        if (session?.access_token) localStorage.setItem("Eval.access_token", session.access_token);
        if (!session?.user) {
          setUser(null);
          return;
        }
        const meta: any = session.user.user_metadata || {};
        const role = cachedRole() ?? toRole(meta.role);
        const planLevel = cachedPlanLevel() ?? toPlanLevel(meta.plan_level || meta.planLevel);
        setUser({
          id: String(session.user.id || ""),
          role,
          fullName: String(meta.full_name || meta.fullName || meta.name || session.user.email || "User"),
          email: String(session.user.email || ""),
          photoUrl: cachedPhotoUrl() ?? normalizeSupabaseSignedUrl(String(meta.photo_url || meta.photoUrl || meta.avatar_url || "")),
          planLevel,
          schoolId: cachedSchoolId() ?? (String(meta.school_id || meta.schoolId || "") || null),
        });
        // Prefetch critical dashboard data when user signs in
        if (event === "SIGNED_IN") {
          prefetchCriticalDataForRole(role, planLevel);
        }
        // Hydrate role from DB whenever a session is established/refreshed.
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") void refresh().catch(() => {});
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch {}

    refresh()
      .catch(() => {})
      .finally(() => setLoading(false));

    return () => unsubscribe();
  }, [refresh, onOAuthExchanged]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      refresh,
      logout,
    }),
    [user, loading, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
