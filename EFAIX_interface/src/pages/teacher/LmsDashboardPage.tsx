import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { lmsApi } from "../../utils/api";

interface TeacherOverview {
  course_count: number;
  assignment_count: number;
  submission_count: number;
}

export function TeacherLmsDashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<TeacherOverview>({
    course_count: 0,
    assignment_count: 0,
    submission_count: 0,
  });

  useEffect(() => {
    let mounted = true;
    lmsApi<TeacherOverview>("/api/teacher/overview")
      .then((data) => {
        if (mounted) setOverview(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Teacher</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Teaching overview</h1>
          <p className="text-[#64748B] mt-2">Manage courses, assignments, and grading in one place.</p>
        </div>
        <Button onClick={() => navigate("/teacher/lms-courses")}>Manage courses</Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <p className="text-sm text-[#94A3B8]">Active courses</p>
          <h3 className="text-2xl font-semibold mt-2">{overview.course_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Active classes this term.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Assignments</p>
          <h3 className="text-2xl font-semibold mt-2">{overview.assignment_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Published across your courses.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Submissions</p>
          <h3 className="text-2xl font-semibold mt-2">{overview.submission_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Waiting for review.</p>
        </Card>
      </div>
    </div>
  );
}
