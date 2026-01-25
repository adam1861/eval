import { useLocation, useNavigate, useParams } from "react-router-dom";
import { QuizTaking } from "../../components/QuizTaking";

export function StudentQuizPracticePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const testId = String(params.testId || "");

  return (
    <QuizTaking
      mode="practice"
      testId={testId || undefined}
      onExit={() => {
        const from = (location.state as any)?.from as string | undefined;
        navigate(from && from.startsWith("/") ? from : "/student/dashboard", { replace: true });
      }}
    />
  );
}

