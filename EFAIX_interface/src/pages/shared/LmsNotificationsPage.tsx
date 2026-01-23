import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input, TextArea } from "../../components/Input";
import { Modal } from "../../components/Modal";
import { useAuth } from "../../auth/AuthContext";
import { lmsApi } from "../../utils/api";

interface Course {
  id: string;
  title: string;
}

interface Notification {
  id: string;
  title?: string;
  body?: string;
  created_at?: string;
  read_at?: string | null;
  type?: string;
  course_id?: string | null;
  course_title?: string | null;
  created_by?: string | null;
}

export function LmsNotificationsPage() {
  const { user } = useAuth();
  const canManage = ["teacher", "admin", "superadmin"].includes(String(user?.role || ""));
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: "", body: "" });

  const load = async () => {
    const data = await lmsApi<{ notifications: Notification[] }>("/api/notifications");
    setNotifications(data.notifications || []);
  };

  const loadCourses = async () => {
    const data = await lmsApi<{ courses: Course[] }>("/api/courses");
    setCourses(data.courses || []);
  };

  useEffect(() => {
    load().catch(() => {});
    if (canManage) {
      loadCourses().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, selectedCourseId]);

  const markRead = async (id: string) => {
    await lmsApi(`/api/notifications/${id}/read`, { method: "POST" });
    await load();
  };

  const openAnnouncement = () => {
    setForm({ title: "", body: "" });
    setModalOpen(true);
  };

  const handleAnnouncement = async () => {
    if (!selectedCourseId || !form.title.trim()) return;
    setSaving(true);
    try {
      await lmsApi("/api/notifications/announcement", {
        method: "POST",
        body: JSON.stringify({
          course_id: selectedCourseId,
          title: form.title.trim(),
          body: form.body.trim() || undefined,
        }),
      });
      await load();
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Updates</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Notifications</h1>
          <p className="text-[#64748B] mt-2">See announcements alongside messages, grades, and alerts.</p>
        </div>
        {canManage && (
          <Button onClick={openAnnouncement}>New announcement</Button>
        )}
      </div>

      <div className="space-y-3">
        {notifications.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No notifications yet.</p>
          </Card>
        ) : (
          notifications.map((note) => (
            <Card key={note.id}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {note.type === "announcement" && (
                      <span className="rounded-full bg-[#1865c1]/10 px-2.5 py-1 text-xs font-medium text-[#1865c1]">
                        Announcement
                      </span>
                    )}
                    <p className="text-sm font-semibold text-[#0F172A]">{note.title}</p>
                  </div>
                  <p className="text-sm text-[#64748B] mt-1">{note.body}</p>
                  {note.type === "announcement" && (note.course_title || note.created_by) && (
                    <p className="text-xs text-[#64748B] mt-2">
                      {note.course_title ? `Course: ${note.course_title}` : ""}{note.course_title && note.created_by ? " · " : ""}{note.created_by ? `By ${note.created_by}` : ""}
                    </p>
                  )}
                  <p className="text-xs text-[#94A3B8] mt-2">
                    {note.created_at ? new Date(note.created_at).toLocaleString() : ""}
                  </p>
                </div>
                {!note.read_at && (
                  <Button variant="secondary" onClick={() => markRead(note.id)}>Mark read</Button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New announcement"
        description="Send an announcement to everyone enrolled in a course."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={handleAnnouncement} loading={saving}>Publish</Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="text-sm font-medium text-[#0F172A]">Course</label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
          >
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.title}</option>
            ))}
          </select>
          <Input
            label="Title"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            placeholder="Announcement title"
          />
          <TextArea
            label="Message"
            rows={4}
            value={form.body}
            onChange={(e) => setForm((prev) => ({ ...prev, body: e.target.value }))}
            placeholder="Share your update"
          />
        </div>
      </Modal>
    </div>
  );
}
