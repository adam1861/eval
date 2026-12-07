import { demoRequest } from "../demo/store";
import { createContext, useContext, useMemo, useReducer, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { type DemoRole } from "../demo/data";

export type Role = DemoRole;
export type PlanLevel = "free" | "pro" | "school";
export interface AuthUser {
  id: string; role: Role; fullName: string; email: string;
  photoUrl: string; planLevel: PlanLevel; schoolId?: string | null;
}
interface DemoContextValue {
  user: AuthUser; loading: false;
  refresh: () => Promise<AuthUser>;
  logout: () => Promise<void>;
}
// Compatibility names for the original UI. This context has no authentication.
const DemoContext = createContext<DemoContextValue | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [revision, refreshView] = useReducer(n => n + 1, 0);
  const segment = pathname.split("/")[1];
  const role: Role = ["student", "teacher", "admin", "superadmin"].includes(segment)
    ? segment as Role : "student";
  const value = useMemo<DemoContextValue>(() => {
    const user: AuthUser = demoRequest("/api/auth/me").user;
    return { user, loading: false, refresh: async () => { refreshView(); return demoRequest("/api/auth/me").user; }, logout: async () => {} };
  }, [role, revision]);
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}
export function useAuth() {
  const context = useContext(DemoContext);
  if (!context) throw new Error("Demo provider is missing");
  return context;
}
