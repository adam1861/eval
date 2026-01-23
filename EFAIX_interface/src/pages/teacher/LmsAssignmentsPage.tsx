import { useEffect, useState, type FormEvent } from "react";
import { Card } from "../../components/Card";
import { Button } from "../../components/Button";
import { Input, Select, TextArea } from "../../components/Input";
import { Modal } from "../../components/Modal";
import { lmsApi } from "../../utils/api";

interface Course {
  id: string;
  title: string;
}

interface Assignment {
  id: string;
  title: string;
  course_id?: string;
  course_title?: string;
  due_at?: string;
  max_points?: number;
  instructions?: string;
  allow_late?: boolean;
  assignment_type?: string;
  attempts_allowed?: number;
  passing_score?: number | null;
}

interface Submission {
  id: string;
  student_name?: string;
  student_email?: string;
  submitted_at?: string;
  text_response?: string | null;
  file_url?: string | null;
  download_url?: string | null;
  grade?: number | null;
  feedback?: string | null;
}

export function TeacherLmsAssignmentsPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  const [saving, setSaving] = useState(false);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [submissionsOpen, setSubmissionsOpen] = useState(false);
  const [grading, setGrading] = useState(false);
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, string>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    title: "",
    courseId: "",
    dueAt: "",
    maxPoints: "100",
    allowLate: false,
    instructions: "",
    assignmentType: "file",
    attemptsAllowed: "1",
    passingScore: "",
  });

  const loadAssignments = async () => {
    const data = await lmsApi<{ assignments: Assignment[] }>("/api/assignments");
    setAssignments(data.assignments || []);
  };

  const loadCourses = async () => {
    const data = await lmsApi<{ courses: Course[] }>("/api/courses");
    setCourses(data.courses || []);
  };

  const resetForm = (assignment?: Assignment | null) => {
    if (assignment) {
      setForm({
        title: assignment.title || "",
        courseId: assignment.course_id || "",
        dueAt: assignment.due_at ? new Date(assignment.due_at).toISOString().slice(0, 16) : "",
        maxPoints: String(assignment.max_points ?? 100),
        allowLate: Boolean(assignment.allow_late),
        instructions: assignment.instructions || "",
        assignmentType: assignment.assignment_type || "file",
        attemptsAllowed: String(assignment.attempts_allowed ?? 1),
        passingScore: assignment.passing_score != null ? String(assignment.passing_score) : "",
      });
    } else {
      setForm({
        title: "",
        courseId: courses[0]?.id || "",
        dueAt: "",
        maxPoints: "100",
        allowLate: false,
        instructions: "",
        assignmentType: "file",
        attemptsAllowed: "1",
        passingScore: "",
      });
    }
  };

  useEffect(() => {
    loadAssignments().catch(() => {});
    loadCourses().catch(() => {});
  }, []);

  useEffect(() => {
    if (!form.courseId && courses.length > 0) {
      setForm((prev) => ({ ...prev, courseId: courses[0].id }));
    }
  }, [courses, form.courseId]);

  const openCreate = () => {
    setEditingAssignment(null);
    resetForm(null);
    setShowForm(true);
  };

  const openEdit = (assignment: Assignment) => {
    setEditingAssignment(assignment);
    resetForm(assignment);
    setShowForm(true);
  };

  const handleDelete = async (assignmentId: string) => {
    if (!assignmentId) return;
    setSaving(true);
    try {
      await lmsApi(`/api/assignments/${assignmentId}`, { method: "DELETE" });
      await loadAssignments();
    } finally {
      setSaving(false);
    }
  };

  const openSubmissions = async (assignment: Assignment) => {
    setActiveAssignment(assignment);
    setSubmissionsOpen(true);
    try {
      const data = await lmsApi<{ submissions: Submission[] }>(`/api/assignments/${assignment.id}/submissions`);
      setSubmissions(data.submissions || []);
      const nextGrades: Record<string, string> = {};
      const nextFeedback: Record<string, string> = {};
      (data.submissions || []).forEach((submission) => {
        nextGrades[submission.id] = submission.grade != null ? String(submission.grade) : "";
        nextFeedback[submission.id] = submission.feedback || "";
      });
      setGradeDrafts(nextGrades);
      setFeedbackDrafts(nextFeedback);
    } catch {
      setSubmissions([]);
    }
  };

  const saveGrade = async (submissionId: string) => {
    if (!submissionId) return;
    setGrading(true);
    try {
      await lmsApi(`/api/submissions/${submissionId}/grade`, {
        method: "POST",
        body: JSON.stringify({
          score: Number(gradeDrafts[submissionId] || 0),
          feedback: feedbackDrafts[submissionId] || undefined,
        }),
      });
    } finally {
      setGrading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim() || !form.courseId) return;
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        course_id: form.courseId,
        due_at: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
        max_points: Number(form.maxPoints || 0) || 100,
        allow_late: form.allowLate,
        instructions: form.instructions.trim() || undefined,
        assignment_type: form.assignmentType,
        attempts_allowed: Number(form.attemptsAllowed || 1),
        passing_score: form.passingScore ? Number(form.passingScore) : undefined,
      };
      if (editingAssignment) {
        await lmsApi(`/api/assignments/${editingAssignment.id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await lmsApi("/api/assignments", { method: "POST", body: JSON.stringify(payload) });
      }
      await loadAssignments();
      setShowForm(false);
      setEditingAssignment(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Teacher</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Assignments</h1>
          <p className="text-[#64748B] mt-2">Create, schedule, and track submissions.</p>
        </div>
        <Button onClick={openCreate}>Create assignment</Button>
      </div>

      {showForm && (
        <Card>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleSubmit}>
            <Input
              label="Assignment title"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Assignment title"
            />
            <Select
              label="Course"
              value={form.courseId}
              onChange={(e) => setForm((prev) => ({ ...prev, courseId: e.target.value }))}
              options={courses.map((course) => ({ value: course.id, label: course.title }))}
              disabled={Boolean(editingAssignment)}
            />
            <Input
              type="datetime-local"
              label="Due date"
              value={form.dueAt}
              onChange={(e) => setForm((prev) => ({ ...prev, dueAt: e.target.value }))}
            />
            <Input
              label="Max points"
              type="number"
              min="0"
              value={form.maxPoints}
              onChange={(e) => setForm((prev) => ({ ...prev, maxPoints: e.target.value }))}
            />
            <Select
              label="Submission type"
              value={form.assignmentType}
              onChange={(e) => setForm((prev) => ({ ...prev, assignmentType: e.target.value }))}
              options={[
                { value: "file", label: "File upload" },
                { value: "text", label: "Text response" },
              ]}
            />
            <Input
              label="Attempts allowed"
              type="number"
              min="1"
              value={form.attemptsAllowed}
              onChange={(e) => setForm((prev) => ({ ...prev, attemptsAllowed: e.target.value }))}
            />
            <Input
              label="Passing score"
              type="number"
              min="0"
              value={form.passingScore}
              onChange={(e) => setForm((prev) => ({ ...prev, passingScore: e.target.value }))}
              placeholder="Optional"
            />
            <div className="flex items-center gap-3">
              <input
                id="allow-late"
                type="checkbox"
                checked={form.allowLate}
                onChange={(e) => setForm((prev) => ({ ...prev, allowLate: e.target.checked }))}
                className="h-4 w-4 rounded border-[#CBD5F5] text-[#1865c1] focus:ring-[#1865c1]"
              />
              <label htmlFor="allow-late" className="text-sm text-[#475569]">
                Allow late submissions
              </label>
            </div>
            <div className="md:col-span-2">
              <TextArea
                label="Instructions"
                value={form.instructions}
                onChange={(e) => setForm((prev) => ({ ...prev, instructions: e.target.value }))}
                rows={4}
                placeholder="Assignment instructions"
              />
            </div>
            <div className="md:col-span-2 flex flex-wrap gap-3 justify-end">
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {editingAssignment ? "Save changes" : "Create assignment"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid gap-4">
        {assignments.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No assignments yet.</p>
          </Card>
        ) : (
          assignments.map((assignment) => (
            <Card key={assignment.id}>
              <p className="text-sm text-[#94A3B8]">{assignment.course_title || "Course"}</p>
              <h3 className="text-lg font-semibold mt-2">{assignment.title}</h3>
              <p className="text-sm text-[#64748B] mt-2">
                Due {assignment.due_at ? new Date(assignment.due_at).toLocaleString() : "TBD"}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => openEdit(assignment)}>
                  Edit
                </Button>
                <Button size="sm" variant="secondary" onClick={() => openSubmissions(assignment)}>
                  View submissions
                </Button>
                <Button size="sm" variant="destructive" onClick={() => handleDelete(assignment.id)} disabled={saving}>
                  Delete
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>

      <Modal
        isOpen={submissionsOpen}
        onClose={() => setSubmissionsOpen(false)}
        title={activeAssignment?.title || "Submissions"}
        description="Review student submissions and enter grades."
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setSubmissionsOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          {submissions.length === 0 ? (
            <p className="text-sm text-[#94A3B8]">No submissions yet.</p>
          ) : (
            submissions.map((submission) => (
              <div key={submission.id} className="rounded-xl border border-[#E2E8F0] bg-white/70 p-4 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {submission.student_name || "Student"}
                  </p>
                  <p className="text-xs text-[#94A3B8]">{submission.student_email || "No email"}</p>
                  {submission.submitted_at && (
                    <p className="text-xs text-[#94A3B8] mt-1">
                      Submitted {new Date(submission.submitted_at).toLocaleString()}
                    </p>
                  )}
                </div>
                {submission.text_response && (
                  <p className="text-sm text-[#475569] whitespace-pre-line">{submission.text_response}</p>
                )}
                {(submission.download_url || submission.file_url) && (
                  <a
                    className="text-sm text-[#1865c1] hover:underline"
                    href={submission.download_url || submission.file_url || "#"}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Download attached file
                  </a>
                )}
                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    label="Score"
                    type="number"
                    value={gradeDrafts[submission.id] || ""}
                    onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [submission.id]: e.target.value }))}
                  />
                  <TextArea
                    label="Feedback"
                    rows={3}
                    value={feedbackDrafts[submission.id] || ""}
                    onChange={(e) => setFeedbackDrafts((prev) => ({ ...prev, [submission.id]: e.target.value }))}
                  />
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => saveGrade(submission.id)} loading={grading}>
                    Save grade
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
