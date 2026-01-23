import { Role } from "../auth/AuthContext";

export function roleDashboardPath(role: Role): string {
  return `/${role}/dashboard`;
}

