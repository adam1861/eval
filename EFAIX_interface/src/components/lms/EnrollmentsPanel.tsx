import { useEffect, useMemo, useState } from "react";
import { lmsApi } from "../../utils/api";
import { Button } from "../Button";
import { Card } from "../Card";
import { Input } from "../Input";

interface Course {
  id: string;
  title: string;
}

interface Enrollment {
  id: string;
  role?: string;
  user_name?: string;
  user_email?: string;
}

interface EnrollmentsPanelProps {
  courses: Course[];
}

export function EnrollmentsPanel({ courses }: EnrollmentsPanelProps) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("student");
  const [loading, setLoading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && courses.length > 0) {
      setSelectedId(courses[0].id);
    }
  }, [courses, selectedId]);

  const loadEnrollments = async (courseId: string) => {
    const data = await lmsApi<{ enrollments: Enrollment[] }>(`/api/enrollments?course_id=${courseId}`);
    setEnrollments(data.enrollments || []);
  };

  useEffect(() => {
    if (!selectedId) return;
    loadEnrollments(selectedId).catch(() => {});
  }, [selectedId]);

  const handleAdd = async () => {
    if (!email || !selectedId) return;
    setLoading(true);
    try {
      await lmsApi("/api/enrollments", {
        method: "POST",
        body: JSON.stringify({ course_id: selectedId, user_email: email, role }),
      });
      setEmail("");
      await loadEnrollments(selectedId);
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (enrollmentId: string) => {
    if (!enrollmentId) return;
    setRemovingId(enrollmentId);
    try {
      await lmsApi(`/api/enrollments/${enrollmentId}`, { method: "DELETE" });
      await loadEnrollments(selectedId);
    } finally {
      setRemovingId(null);
    }
  };

  const selectedCourse = useMemo(() => courses.find((c) => c.id === selectedId), [courses, selectedId]);

  return (
    <Card>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Enrollments</h3>
          <p className="text-sm text-[#64748B]">Add learners or teachers to a course.</p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="h-10 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>{course.title}</option>
          ))}
        </select>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <Input
          label="User email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter user email"
        />
        <div>
          <p className="text-xs text-[#9CA3AF] mb-2">Role</p>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="w-full h-10 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
          >
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
            <option value="ta">TA</option>
          </select>
        </div>
        <div className="flex items-end">
          <Button onClick={handleAdd} disabled={loading || !email}>Add enrollment</Button>
        </div>
      </div>

      <div className="mt-5 space-y-2">
        {enrollments.length === 0 ? (
          <p className="text-sm text-[#64748B]">No enrollments yet for {selectedCourse?.title || "this course"}.</p>
        ) : (
          enrollments.map((enrollment) => (
            <div key={enrollment.id} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-white/70 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-[#0F172A]">{enrollment.user_name || "User"}</p>
                <p className="text-xs text-[#94A3B8]">{enrollment.user_email}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs px-2 py-1 rounded-full bg-[#1865c1]/10 text-[#1865c1]">{enrollment.role}</span>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => handleRemove(enrollment.id)}
                  disabled={removingId === enrollment.id}
                >
                  Remove
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
