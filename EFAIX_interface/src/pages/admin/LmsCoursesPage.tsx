import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input, Select, TextArea } from "../../components/Input";
import { lmsApi } from "../../utils/api";
import { CourseMaterialsPanel } from "../../components/lms/CourseMaterialsPanel";
import { EnrollmentsPanel } from "../../components/lms/EnrollmentsPanel";
import { CourseStructurePanel } from "../../components/lms/CourseStructurePanel";
import { LmsGroupsPanel } from "../../components/lms/GroupsPanel";

interface Course {
  id: string;
  title: string;
  status?: string;
  code?: string;
  description?: string;
  start_date?: string;
  end_date?: string;
  enrollment_mode?: string;
  self_enroll_code?: string | null;
  drip_enabled?: boolean | null;
  language?: string | null;
}

export function AdminLmsCoursesPage() {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<Course[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    code: "",
    status: "draft",
    description: "",
    startDate: "",
    endDate: "",
    enrollmentMode: "manual",
    selfEnrollCode: "",
    dripEnabled: false,
    language: "en",
  });

  const loadCourses = async () => {
    const data = await lmsApi<{ courses: Course[] }>("/api/courses");
    setCourses(data.courses || []);
  };

  const resetForm = (course?: Course | null) => {
    if (course) {
      setForm({
        title: course.title || "",
        code: course.code || "",
        status: course.status || "draft",
        description: course.description || "",
        startDate: course.start_date ? String(course.start_date).split("T")[0] : "",
        endDate: course.end_date ? String(course.end_date).split("T")[0] : "",
        enrollmentMode: course.enrollment_mode || "manual",
        selfEnrollCode: course.self_enroll_code || "",
        dripEnabled: Boolean(course.drip_enabled),
        language: course.language || "en",
      });
    } else {
      setForm({
        title: "",
        code: "",
        status: "draft",
        description: "",
        startDate: "",
        endDate: "",
        enrollmentMode: "manual",
        selfEnrollCode: "",
        dripEnabled: false,
        language: "en",
      });
    }
  };

  useEffect(() => {
    loadCourses().catch(() => {});
  }, []);

  const openCreate = () => {
    setEditingCourse(null);
    resetForm(null);
    setShowForm(true);
  };

  const openEdit = (course: Course) => {
    setEditingCourse(course);
    resetForm(course);
    setShowForm(true);
  };

  const handleDelete = async (courseId: string) => {
    if (!courseId) return;
    setSaving(true);
    try {
      await lmsApi(`/api/courses/${courseId}`, { method: "DELETE" });
      await loadCourses();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        code: form.code.trim() || undefined,
        status: form.status,
        description: form.description.trim() || undefined,
        start_date: form.startDate || undefined,
        end_date: form.endDate || undefined,
        enrollment_mode: form.enrollmentMode,
        self_enroll_code: form.enrollmentMode === "self" ? form.selfEnrollCode.trim() || undefined : undefined,
        drip_enabled: form.dripEnabled,
        language: form.language.trim() || "en",
      };
      if (editingCourse) {
        await lmsApi(`/api/courses/${editingCourse.id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await lmsApi("/api/courses", { method: "POST", body: JSON.stringify(payload) });
      }
      await loadCourses();
      setShowForm(false);
      setEditingCourse(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Admin</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Course catalog</h1>
          <p className="text-[#64748B] mt-2">Organize course structures, terms, and enrollment windows.</p>
        </div>
        <Button onClick={openCreate}>New course</Button>
      </div>

      {showForm && (
        <Card>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={handleSubmit}>
            <Input
              label="Course title"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Course title"
            />
            <Input
              label="Course code"
              value={form.code}
              onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
              placeholder="Course code"
            />
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
              options={[
                { value: "draft", label: "Draft" },
                { value: "live", label: "Live" },
                { value: "archived", label: "Archived" },
              ]}
            />
            <Input
              type="date"
              label="Start date"
              value={form.startDate}
              onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
            />
            <Input
              type="date"
              label="End date"
              value={form.endDate}
              onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
            />
            <Select
              label="Enrollment mode"
              value={form.enrollmentMode}
              onChange={(e) => setForm((prev) => ({ ...prev, enrollmentMode: e.target.value }))}
              options={[
                { value: "manual", label: "Manual" },
                { value: "self", label: "Self-enroll" },
                { value: "auto", label: "Automatic" },
              ]}
            />
            {form.enrollmentMode === "self" && (
              <Input
                label="Self-enroll code"
                value={form.selfEnrollCode}
                onChange={(e) => setForm((prev) => ({ ...prev, selfEnrollCode: e.target.value }))}
                placeholder="Optional code"
              />
            )}
            <Input
              label="Language"
              value={form.language}
              onChange={(e) => setForm((prev) => ({ ...prev, language: e.target.value }))}
              placeholder="en"
            />
            <div className="flex items-center gap-2 text-sm text-[#475569]">
              <input
                type="checkbox"
                checked={form.dripEnabled}
                onChange={(e) => setForm((prev) => ({ ...prev, dripEnabled: e.target.checked }))}
              />
              <span>Enable drip schedule</span>
            </div>
            <div className="md:col-span-2">
              <TextArea
                label="Description"
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                rows={4}
                placeholder="Course description"
              />
            </div>
            <div className="md:col-span-2 flex flex-wrap gap-3 justify-end">
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {editingCourse ? "Save changes" : "Create course"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <p className="text-sm text-[#94A3B8]">Total courses</p>
          <h3 className="text-2xl font-semibold mt-2">{courses.length}</h3>
          <p className="text-sm text-[#64748B] mt-2">Across all terms.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Live</p>
          <h3 className="text-2xl font-semibold mt-2">{courses.filter((c) => (c.status || "").toLowerCase() === "live").length}</h3>
          <p className="text-sm text-[#64748B] mt-2">Running now.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Draft</p>
          <h3 className="text-2xl font-semibold mt-2">{courses.filter((c) => (c.status || "").toLowerCase() === "draft").length}</h3>
          <p className="text-sm text-[#64748B] mt-2">Awaiting approval.</p>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">Recent courses</h3>
          <Button variant="secondary" onClick={() => navigate("/admin/users")}>Assign teachers</Button>
        </div>
        <div className="grid gap-3">
          {courses.length === 0 ? (
            <p className="text-sm text-[#64748B]">No courses yet.</p>
          ) : (
            courses.map((course) => (
              <div key={course.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white/60 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">{course.title}</p>
                  <p className="text-xs text-[#94A3B8]">{course.code || "Course"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-[#64748B]">
                  <span className="px-2 py-1 rounded-full text-xs bg-[#1865c1]/10 text-[#1865c1]">{course.status || "draft"}</span>
                  <Button size="sm" variant="secondary" onClick={() => openEdit(course)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => handleDelete(course.id)} disabled={saving}>
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {courses.length > 0 && (
        <>
          <CourseMaterialsPanel courses={courses} canUpload />
          <EnrollmentsPanel courses={courses} />
          <CourseStructurePanel courses={courses} />
          <LmsGroupsPanel />
        </>
      )}
    </div>
  );
}
