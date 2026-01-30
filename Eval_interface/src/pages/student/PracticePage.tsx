import { useNavigate } from "react-router-dom";
import { Practice } from "../../components/student/Practice";

export function StudentPracticePage() {
  const navigate = useNavigate();
  return (
    <Practice
      onStartPractice={(testId) =>
        navigate(`/student/quiz/practice/${testId}`, { state: { from: "/student/practice/courses" } })
      }
    />
  );
}
