import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { lmsApi } from "../../utils/api";

interface AdminOverview {
  course_count: number;
  user_count: number;
  assignment_count: number;
}

export function AdminLmsDashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<AdminOverview>({ course_count: 0, user_count: 0, assignment_count: 0 });

  useEffect(() => {
    let mounted = true;
    lmsApi<AdminOverview>("/api/admin/overview")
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
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Admin</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">School overview</h1>
          <p className="text-[#64748B] mt-2">
            Coordinate courses, people, and progress across your LMS.
          </p>
        </div>
        <Button onClick={() => navigate("/admin/lms-courses")}>Create a course</Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <p className="text-sm text-[#94A3B8]">Active courses</p>
          <h3 className="text-2xl font-semibold mt-2">{overview.course_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Running this term.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Total users</p>
          <h3 className="text-2xl font-semibold mt-2">{overview.user_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Across students and staff.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Assignments due</p>
          <h3 className="text-2xl font-semibold mt-2">{overview.assignment_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Across active courses.</p>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h3 className="text-lg font-semibold">Priority actions</h3>
          <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
            <li>Review pending instructor enrollments.</li>
            <li>Publish the new academic calendar update.</li>
            <li>Check assignment completion rates for Week 3.</li>
          </ul>
        </Card>
        <Card>
          <h3 className="text-lg font-semibold">Quick links</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => navigate("/admin/users")}>Manage users</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
