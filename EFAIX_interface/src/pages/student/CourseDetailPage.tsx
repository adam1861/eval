import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Practice } from "../../components/student/Practice";

export function StudentCourseDetailPage() {
  const navigate = useNavigate();
  const params = useParams();
  const location = useLocation();
  
  const courseId = params.courseId || "";
  const courseName = (location.state as any)?.courseName || "Course";
  
  return (
    <Practice
      courseId={courseId}
      courseName={courseName}
      onStartPractice={(practiceId) =>
        navigate(`/student/quiz/practice/${practiceId}`, {
          state: { from: `/student/practice/courses/${courseId}` },
        })
      }
    />
  );
}
