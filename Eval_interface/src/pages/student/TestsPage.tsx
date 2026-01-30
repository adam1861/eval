import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { Practice } from "../../components/student/Practice";
import { AssignedTests } from "../../components/student/AssignedTests";
import { Card } from "../../components/Card";

export function StudentTestsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const planLevel = user?.planLevel || "free";
  const isSchoolPlan = planLevel === "school";

  // /student/tests is only available for School plan. Free/Pro should use Courses.
  if (!isSchoolPlan) {
    return <Navigate to="/student/practice/courses" replace />;
  }

  return (
    <div className="space-y-12">
      <section id="practice-tests">
        <Practice
          onStartPractice={(testId) =>
            navigate(`/student/quiz/practice/${testId}`, { state: { from: "/student/tests" } })
          }
        />
      </section>

      <section id="assigned-tests" className="space-y-4">
        {isSchoolPlan ? (
          <AssignedTests
            onStartTest={(assignmentId) =>
              navigate(`/student/quiz/assigned/${assignmentId}`, { state: { from: "/student/tests" } })
            }
            onViewReports={() => navigate("/student/reports")}
          />
        ) : (
          <>
            <h2 className="text-2xl font-semibold">Assigned Tests</h2>
            <Card>
              <p className="text-sm text-[#475569]">
                Assigned tests are available only on School plan. Ask your administrator to add you to a School plan if
                you need class assignments.
              </p>
            </Card>
          </>
        )}
      </section>
    </div>
  );
}
