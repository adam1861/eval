import { AdminDashboard } from "../../components/admin/AdminDashboard";
import { useAuth } from "../../auth/AuthContext";

export function AdminDashboardPage() {
  const { user } = useAuth();
  return <AdminDashboard planLevel={user?.planLevel} />;
}
