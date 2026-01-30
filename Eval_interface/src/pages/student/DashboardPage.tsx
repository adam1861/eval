import { useNavigate } from "react-router-dom";
import { StudentDashboard } from "../../components/student/StudentDashboard";
import { useAuth } from "../../auth/AuthContext";

export function StudentDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <StudentDashboard
      planLevel={user?.planLevel}
      onNavigate={(nav) => {
        if (nav === "dashboard") navigate("/student/dashboard");
        else if (nav === "assigned") navigate("/student/tests");
        else if (nav === "practice") navigate("/student/tests");
        else navigate(`/student/${nav}`);
      }}
      onStartTest={(assignmentId) => navigate(`/student/quiz/assigned/${assignmentId}`, { state: { from: "/student/tests" } })}
      onStartPractice={(testId) => navigate(`/student/quiz/practice/${testId}`, { state: { from: "/student/tests" } })}
    />
  );
}
