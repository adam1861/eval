import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { lmsApi } from "../../utils/api";
import { CourseMaterialsPanel } from "../../components/lms/CourseMaterialsPanel";
import { CourseContentPanel } from "../../components/lms/CourseContentPanel";
import { LmsGroupsPanel } from "../../components/lms/GroupsPanel";
import { StudentAssignmentsPanel } from "../../components/lms/StudentAssignmentsPanel";

interface Course {
  id: string;
  title: string;
  status?: string;
  start_date?: string;
  end_date?: string;
  code?: string;
}

export function StudentLmsCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [joinForm, setJoinForm] = useState({ courseCode: "", enrollCode: "" });
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let mounted = true;
    lmsApi<{ courses: Course[] }>("/api/courses")
      .then((data) => {
        if (mounted) setCourses(data.courses || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleJoin = async () => {
    if (!joinForm.courseCode.trim()) return;
    setJoining(true);
    try {
      await lmsApi("/api/self-enroll", {
        method: "POST",
        body: JSON.stringify({
          course_code: joinForm.courseCode.trim(),
          code: joinForm.enrollCode.trim() || undefined,
        }),
      });
      setJoinForm({ courseCode: "", enrollCode: "" });
      const data = await lmsApi<{ courses: Course[] }>("/api/courses");
      setCourses(data.courses || []);
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Student</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Your courses</h1>
        <p className="text-[#64748B] mt-2">Track modules, lessons, and course announcements.</p>
      </div>

      <Card>
        <h3 className="text-sm font-semibold text-[#0F172A]">Join a course</h3>
        <p className="text-sm text-[#64748B] mt-1">Enter the course code provided by your school.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr,1fr,auto]">
          <Input
            label="Course code"
            value={joinForm.courseCode}
            onChange={(e) => setJoinForm((prev) => ({ ...prev, courseCode: e.target.value }))}
            placeholder="e.g. MATH101"
          />
          <Input
            label="Enroll code (optional)"
            value={joinForm.enrollCode}
            onChange={(e) => setJoinForm((prev) => ({ ...prev, enrollCode: e.target.value }))}
            placeholder="If required"
          />
          <div className="flex items-end">
            <Button variant="secondary" onClick={handleJoin} loading={joining}>
              Join course
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-3">
        {courses.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No courses yet. Ask your admin to enroll you.</p>
          </Card>
        ) : (
          courses.map((course) => (
            <Card key={course.id}>
              <h3 className="text-lg font-semibold">{course.title}</h3>
              <p className="text-sm text-[#64748B] mt-2">{course.code || "Course"}</p>
              <p className="text-xs text-[#94A3B8] mt-2">
                {course.start_date ? new Date(course.start_date).toLocaleDateString() : ""}
              </p>
              <p className="text-xs text-[#94A3B8] mt-1">Status: {course.status || "active"}</p>
            </Card>
          ))
        )}
      </div>

      {courses.length > 0 && (
        <>
          <CourseContentPanel courses={courses} />
          <CourseMaterialsPanel courses={courses} />
          <StudentAssignmentsPanel />
          <LmsGroupsPanel />
        </>
      )}
    </div>
  );
}
