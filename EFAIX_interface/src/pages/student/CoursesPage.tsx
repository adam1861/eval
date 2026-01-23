import { useNavigate } from "react-router-dom";
import { Courses } from "../../components/student/Courses";

export function StudentCoursesPage() {
  const navigate = useNavigate();
  
  const handleSelectCourse = (courseId: string, courseName: string) => {
    navigate(`/student/practice/courses/${courseId}`, {
      state: { courseName },
    });
  };
  
  return <Courses onSelectCourse={handleSelectCourse} />;
}
