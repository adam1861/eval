import { useEffect, useMemo, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input, Select, TextArea } from "../../components/Input";
import { useAuth } from "../../auth/AuthContext";
import { lmsApi } from "../../utils/api";

interface Course {
  id: string;
  title: string;
}

interface Teacher {
  id: string;
  full_name?: string | null;
  email?: string | null;
}

interface Evaluation {
  id: string;
  course_id: string;
  rating: number;
  feedback?: string | null;
  created_at?: string | null;
  teacher?: Teacher | null;
  student?: {
    full_name?: string | null;
    email?: string | null;
  } | null;
}

export function LmsTeacherEvaluationsPage() {
  const { user } = useAuth();
  const isStudent = String(user?.role || "") === "student";
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [form, setForm] = useState({ teacherId: "", rating: "5", feedback: "" });

  const loadCourses = async () => {
    const data = await lmsApi<{ courses: Course[] }>("/api/courses");
    setCourses(data.courses || []);
  };

  const loadTeachers = async (courseId: string) => {
    const data = await lmsApi<{ teachers: Teacher[] }>(`/api/courses/${courseId}/teachers`);
    setTeachers(data.teachers || []);
    if (!form.teacherId && data.teachers?.length) {
      setForm((prev) => ({ ...prev, teacherId: data.teachers[0].id }));
    }
  };

  const loadEvaluations = async (courseId?: string) => {
    const query = courseId ? `?course_id=${courseId}` : "";
    const data = await lmsApi<{ evaluations: Evaluation[] }>(`/api/teacher-evaluations${query}`);
    setEvaluations(data.evaluations || []);
  };

  useEffect(() => {
    loadCourses().catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
      return;
    }
    if (selectedCourseId) {
      loadTeachers(selectedCourseId).catch(() => {});
      loadEvaluations(selectedCourseId).catch(() => {});
    }
  }, [courses, selectedCourseId]);

  const submitEvaluation = async () => {
    if (!selectedCourseId || !form.teacherId) return;
    await lmsApi("/api/teacher-evaluations", {
      method: "POST",
      body: JSON.stringify({
        course_id: selectedCourseId,
        teacher_id: form.teacherId,
        rating: Number(form.rating || 0),
        feedback: form.feedback.trim() || undefined,
      }),
    });
    setForm((prev) => ({ ...prev, feedback: "" }));
    await loadEvaluations(selectedCourseId);
  };

  const teacherOptions = useMemo(
    () => teachers.map((teacher) => ({
      value: teacher.id,
      label: teacher.full_name || teacher.email || "Teacher",
    })),
    [teachers]
  );

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">LMS</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Teacher evaluations</h1>
        <p className="text-[#64748B] mt-2">Share feedback and track teaching quality.</p>
      </div>

      <Card>
        <Select
          label="Course"
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          options={courses.map((course) => ({ value: course.id, label: course.title }))}
        />
      </Card>

      {isStudent && (
        <Card>
          <h3 className="text-lg font-semibold text-[#0F172A]">Submit evaluation</h3>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Select
              label="Teacher"
              value={form.teacherId}
              onChange={(e) => setForm((prev) => ({ ...prev, teacherId: e.target.value }))}
              options={teacherOptions}
            />
            <Input
              label="Rating (1-5)"
              type="number"
              value={form.rating}
              onChange={(e) => setForm((prev) => ({ ...prev, rating: e.target.value }))}
            />
            <div className="md:col-span-2">
              <TextArea
                label="Feedback"
                rows={3}
                value={form.feedback}
                onChange={(e) => setForm((prev) => ({ ...prev, feedback: e.target.value }))}
              />
            </div>
            <div className="md:col-span-2">
              <Button variant="secondary" onClick={submitEvaluation}>Submit</Button>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <h3 className="text-lg font-semibold text-[#0F172A]">Evaluations</h3>
        <div className="mt-4 space-y-3">
          {evaluations.length === 0 ? (
            <p className="text-sm text-[#94A3B8]">No evaluations yet.</p>
          ) : (
            evaluations.map((evaluation) => (
              <div key={evaluation.id} className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {evaluation.teacher?.full_name || evaluation.teacher?.email || "Teacher"}
                    </p>
                    {!isStudent && (
                      <p className="text-xs text-[#94A3B8]">
                        {evaluation.student?.full_name || evaluation.student?.email || "Student"}
                      </p>
                    )}
                  </div>
                  <span className="text-sm text-[#1865c1] font-semibold">{evaluation.rating}/5</span>
                </div>
                {evaluation.feedback && (
                  <p className="text-sm text-[#64748B] mt-2 whitespace-pre-line">{evaluation.feedback}</p>
                )}
                {evaluation.created_at && (
                  <p className="text-xs text-[#94A3B8] mt-2">{new Date(evaluation.created_at).toLocaleString()}</p>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
