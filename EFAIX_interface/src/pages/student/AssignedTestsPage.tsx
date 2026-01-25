import { useNavigate } from "react-router-dom";
import { AssignedTests } from "../../components/student/AssignedTests";
import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { useAuth } from "../../auth/AuthContext";

export function StudentAssignedTestsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const planLevel = user?.planLevel || "free";

  if (planLevel !== "school") {
    return (
      <div>
        <Hero
          title="Assigned Tests"
          description="Assigned tests are available only on School Basic plan."
          primaryAction={{
            label: "Go to Practice",
            onClick: () => navigate("/student/tests"),
          }}
        />
        <Card>
          <p className="text-sm text-[#475569]">
            Your plan does not include assigned tests. Ask your administrator to add you to a School Basic plan if you need
            class assignments.
          </p>
        </Card>
      </div>
    );
  }
  return (
    <AssignedTests
      onStartTest={(assignmentId) => navigate(`/student/quiz/assigned/${assignmentId}`, { state: { from: "/student/tests" } })}
      onViewReports={() => navigate("/student/reports")}
    />
  );
}
