import { useLocation, useNavigate, useParams } from "react-router-dom";
import { QuizTaking } from "../../components/QuizTaking";
import { Hero } from "../../components/Hero";
import { Card } from "../../components/Card";
import { useAuth } from "../../auth/AuthContext";

export function StudentQuizAssignedPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const assignmentId = String(params.assignmentId || "");
  const { user } = useAuth();
  const planLevel = user?.planLevel || "free";

  if (planLevel !== "school" && planLevel !== "school_advanced") {
    return (
      <div>
        <Hero
          title="Assigned Tests"
          description="Assigned tests are available only on School plans."
          primaryAction={{
            label: "Go to Practice",
            onClick: () => navigate("/student/practice"),
          }}
        />
        <Card>
          <p className="text-sm text-[#475569]">
            This assignment is available only for students on a school plan. Contact your administrator if you believe
            this is a mistake.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <QuizTaking
      mode="assigned"
      assignmentId={assignmentId || undefined}
      onExit={() => {
        const from = (location.state as any)?.from as string | undefined;
        navigate(from && from.startsWith("/") ? from : "/student/dashboard", { replace: true });
      }}
    />
  );
}
