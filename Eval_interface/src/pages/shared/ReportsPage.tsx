import { Reports } from "../../components/Reports";
import { useAuth } from "../../auth/AuthContext";

export function ReportsPage() {
  const { user } = useAuth();

  // Reports are available for all students (free/pro/school).
  return <Reports />;
}
