import { useNavigate } from "react-router-dom";
import { StudentDashboard } from "../../components/student/StudentDashboard";
import { useAuth } from "../../auth/AuthContext";

export function StudentDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const planLevel = user?.planLevel || "free";
  const fromPath = planLevel === "school" ? "/student/tests" : "/student/practice/courses";
  return (
    <StudentDashboard
      planLevel={user?.planLevel}
      onNavigate={(nav) => {
        if (nav === "dashboard") navigate("/student/dashboard");
        else if (nav === "assigned") navigate(planLevel === "school" ? "/student/tests" : "/student/practice/courses");
        else if (nav === "practice") navigate("/student/practice/courses");
        else navigate(`/student/${nav}`);
      }}
      onStartTest={(assignmentId) => navigate(`/student/quiz/assigned/${assignmentId}`, { state: { from: fromPath } })}
      onStartPractice={(testId) => navigate(`/student/quiz/practice/${testId}`, { state: { from: fromPath } })}
    />
  );
}
