import { useNavigate } from "react-router-dom";
import { TeacherDashboard } from "../../components/teacher/TeacherDashboard";
import { useAuth } from "../../auth/AuthContext";

export function TeacherDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <TeacherDashboard
      planLevel={user?.planLevel}
      onNavigate={(nav) => (nav === "dashboard" ? navigate("/teacher/dashboard") : navigate(`/teacher/${nav}`))}
    />
  );
}
