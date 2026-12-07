import { Outlet } from "react-router-dom";
import type { Role } from "../auth/AuthContext";
// All showcase routes are public. Roles only select the displayed experience.
export function RequireAuth() { return <Outlet />; }
export function RequireRole(_props: { role: Role }) { return <Outlet />; }
