import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input, Select, TextArea } from "../../components/Input";
import { lmsApi } from "../../utils/api";
import { CalendarView, type CalendarEvent, type CalendarViewMode } from "../../components/lms/CalendarView";

interface SchoolClass {
  id: string;
  name: string;
  description?: string | null;
}

interface Course {
  id: string;
  title: string;
}

interface UserRow {
  id: string;
  full_name?: string;
  email?: string;
  role?: string;
}

interface ClassMember {
  id: string;
  role?: string;
  user_name?: string;
  user_email?: string;
}

const EVENT_TYPES = [
  { value: "course", label: "Course (green)" },
  { value: "exam", label: "Exam (red)" },
  { value: "other", label: "Other" },
];

function toDateInput(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 16);
}

function dateRangeForView(view: CalendarViewMode, anchor: Date) {
  if (view === "day") {
    const start = new Date(anchor);
    start.setHours(0, 0, 0, 0);
    const end = new Date(anchor);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  if (view === "week") {
    const dayIndex = (anchor.getDay() + 6) % 7;
    const start = new Date(anchor);
    start.setDate(anchor.getDate() - dayIndex);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

export function AdminLmsCalendarPage() {
  const [view, setView] = useState<CalendarViewMode>("week");
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventForm, setEventForm] = useState({
    title: "",
    eventType: "course",
    startAt: "",
    endAt: "",
    location: "",
    description: "",
    courseId: "",
    classIds: [] as string[],
    teacherIds: [] as string[],
  });

  const [classForm, setClassForm] = useState({ name: "", description: "" });
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [classMembers, setClassMembers] = useState<ClassMember[]>([]);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState("student");

  const teachers = useMemo(
    () => users.filter((u) => String(u.role || "").toLowerCase() === "teacher"),
    [users],
  );

  const conflictWarnings = useMemo(() => {
    if (!eventForm.startAt || !eventForm.endAt) return [];
    const start = new Date(eventForm.startAt).getTime();
    const end = new Date(eventForm.endAt).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return [];
    return events
      .filter((ev) => {
        if (!ev.start_at || !ev.end_at) return false;
        if (editingEvent && ev.id === editingEvent.id) return false;
        const evStart = new Date(ev.start_at).getTime();
        const evEnd = new Date(ev.end_at).getTime();
        if (!Number.isFinite(evStart) || !Number.isFinite(evEnd)) return false;
        const overlaps = start < evEnd && end > evStart;
        if (!overlaps) return false;
        const classOverlap = eventForm.classIds.some((id) => (ev.class_ids || []).includes(id));
        const teacherOverlap = eventForm.teacherIds.some((id) => (ev.teacher_ids || []).includes(id));
        return classOverlap || teacherOverlap;
      })
      .map((ev) => ({
        id: ev.id,
        title: ev.title,
        classNames: ev.class_names || [],
        teacherNames: ev.teacher_names || [],
        start_at: ev.start_at,
        end_at: ev.end_at,
      }));
  }, [eventForm.classIds, eventForm.endAt, eventForm.startAt, eventForm.teacherIds, events, editingEvent]);

  const timeRangeInvalid = useMemo(() => {
    if (!eventForm.startAt || !eventForm.endAt) return false;
    const start = new Date(eventForm.startAt).getTime();
    const end = new Date(eventForm.endAt).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    return start >= end;
  }, [eventForm.endAt, eventForm.startAt]);

  const loadEvents = async (currentView = view, currentDate = selectedDate) => {
    const range = dateRangeForView(currentView, currentDate);
    const params = new URLSearchParams({
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    });
    const data = await lmsApi<{ events: CalendarEvent[] }>(`/api/calendar/events?${params.toString()}`);
    setEvents(data.events || []);
  };

  const loadClasses = async () => {
    const data = await lmsApi<{ classes: SchoolClass[] }>("/api/classes");
    setClasses(data.classes || []);
  };

  const loadCourses = async () => {
    const data = await lmsApi<{ courses: Course[] }>("/api/courses");
    setCourses(data.courses || []);
  };

  const loadUsers = async () => {
    const data = await lmsApi<{ users: UserRow[] }>("/api/users");
    setUsers(data.users || []);
  };

  const loadMembers = async (classId: string) => {
    const data = await lmsApi<{ members: ClassMember[] }>(`/api/classes/${classId}/members`);
    setClassMembers(data.members || []);
  };

  useEffect(() => {
    loadEvents().catch(() => {});
    loadClasses().catch(() => {});
    loadCourses().catch(() => {});
    loadUsers().catch(() => {});
  }, []);

  useEffect(() => {
    loadEvents().catch(() => {});
  }, [view, selectedDate]);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (!selectedClassId) return;
    loadMembers(selectedClassId).catch(() => {});
  }, [selectedClassId]);

  const resetEventForm = (event?: CalendarEvent | null) => {
    if (event) {
      setEventForm({
        title: event.title || "",
        eventType: event.event_type || "course",
        startAt: toDateInput(event.start_at),
        endAt: toDateInput(event.end_at),
        location: event.location || "",
        description: event.description || "",
        courseId: event.course_id || "",
        classIds: event.class_ids || [],
        teacherIds: event.teacher_ids || [],
      });
    } else {
      setEventForm({
        title: "",
        eventType: "course",
        startAt: "",
        endAt: "",
        location: "",
        description: "",
        courseId: "",
        classIds: [],
        teacherIds: [],
      });
    }
  };

  const handleEventSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!eventForm.title.trim() || !eventForm.startAt || !eventForm.endAt) return;
    if (eventForm.classIds.length === 0 || eventForm.teacherIds.length === 0) return;
    setSaving(true);
    try {
      const payload = {
        title: eventForm.title.trim(),
        event_type: eventForm.eventType,
        start_at: new Date(eventForm.startAt).toISOString(),
        end_at: new Date(eventForm.endAt).toISOString(),
        location: eventForm.location.trim() || undefined,
        description: eventForm.description.trim() || undefined,
        course_id: eventForm.courseId || undefined,
        class_ids: eventForm.classIds,
        teacher_ids: eventForm.teacherIds,
      };
      if (editingEvent) {
        await lmsApi(`/api/calendar/events/${editingEvent.id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await lmsApi("/api/calendar/events", { method: "POST", body: JSON.stringify(payload) });
      }
      await loadEvents();
      setEditingEvent(null);
      resetEventForm(null);
    } finally {
      setSaving(false);
    }
  };

  const handleEventDelete = async (eventId: string) => {
    setSaving(true);
    try {
      await lmsApi(`/api/calendar/events/${eventId}`, { method: "DELETE" });
      await loadEvents();
    } finally {
      setSaving(false);
    }
  };

  const handleClassSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!classForm.name.trim()) return;
    setSaving(true);
    try {
      if (editingClass) {
        await lmsApi(`/api/classes/${editingClass.id}`, {
          method: "PUT",
          body: JSON.stringify({ name: classForm.name.trim(), description: classForm.description.trim() || null }),
        });
      } else {
        await lmsApi("/api/classes", {
          method: "POST",
          body: JSON.stringify({ name: classForm.name.trim(), description: classForm.description.trim() || null }),
        });
      }
      setEditingClass(null);
      setClassForm({ name: "", description: "" });
      await loadClasses();
    } finally {
      setSaving(false);
    }
  };

  const handleClassDelete = async (classId: string) => {
    setSaving(true);
    try {
      await lmsApi(`/api/classes/${classId}`, { method: "DELETE" });
      await loadClasses();
      if (selectedClassId === classId) {
        setSelectedClassId("");
        setClassMembers([]);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async () => {
    if (!selectedClassId || !memberEmail.trim()) return;
    setSaving(true);
    try {
      await lmsApi(`/api/classes/${selectedClassId}/members`, {
        method: "POST",
        body: JSON.stringify({ user_email: memberEmail.trim(), role: memberRole }),
      });
      setMemberEmail("");
      await loadMembers(selectedClassId);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!selectedClassId) return;
    setSaving(true);
    try {
      await lmsApi(`/api/classes/${selectedClassId}/members/${memberId}`, { method: "DELETE" });
      await loadMembers(selectedClassId);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Admin</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Academic calendar</h1>
          <p className="text-[#64748B] mt-2">Schedule classes, exams, and teaching blocks across your school.</p>
        </div>
      </div>

      <CalendarView
        events={events}
        view={view}
        onViewChange={setView}
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        role="admin"
      />

      <div className="grid gap-6 md:grid-cols-[1.2fr,1fr]">
        <Card>
          <h2 className="text-lg font-semibold">Create or update an event</h2>
          <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={handleEventSubmit}>
            <Input
              label="Title"
              value={eventForm.title}
              onChange={(e) => setEventForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Event title"
            />
            <Select
              label="Type"
              value={eventForm.eventType}
              onChange={(e) => setEventForm((prev) => ({ ...prev, eventType: e.target.value }))}
              options={EVENT_TYPES}
            />
            <Input
              label="Start"
              type="datetime-local"
              value={eventForm.startAt}
              onChange={(e) => setEventForm((prev) => ({ ...prev, startAt: e.target.value }))}
            />
            <Input
              label="End"
              type="datetime-local"
              value={eventForm.endAt}
              onChange={(e) => setEventForm((prev) => ({ ...prev, endAt: e.target.value }))}
            />
            <Input
              label="Location"
              value={eventForm.location}
              onChange={(e) => setEventForm((prev) => ({ ...prev, location: e.target.value }))}
              placeholder="Room or building"
            />
            <Select
              label="Course (optional)"
              value={eventForm.courseId}
              onChange={(e) => setEventForm((prev) => ({ ...prev, courseId: e.target.value }))}
              options={[{ value: "", label: "No course" }, ...courses.map((c) => ({ value: c.id, label: c.title }))]}
            />
            <div className="md:col-span-2">
              <TextArea
                label="Description"
                value={eventForm.description}
                onChange={(e) => setEventForm((prev) => ({ ...prev, description: e.target.value }))}
                rows={3}
                placeholder="Session focus, exam coverage, or notes"
              />
            </div>
            <div className="md:col-span-2 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-[#E2E8F0] bg-white/70 p-3">
                <p className="text-sm font-semibold text-[#0F172A]">Classes</p>
                <p className="text-xs text-[#94A3B8] mt-1">Select one or more classes for this event.</p>
                <div className="mt-2 space-y-2 max-h-40 overflow-auto pr-2">
                  {classes.length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">Create classes below to assign them here.</p>
                  ) : (
                    classes.map((cls) => (
                      <label key={cls.id} className="flex items-center gap-2 text-sm text-[#475569]">
                        <input
                          type="checkbox"
                          checked={eventForm.classIds.includes(cls.id)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEventForm((prev) => ({
                              ...prev,
                              classIds: checked
                                ? [...prev.classIds, cls.id]
                                : prev.classIds.filter((id) => id !== cls.id),
                            }));
                          }}
                          className="h-4 w-4 rounded border-[#CBD5F5] text-[#1865c1] focus:ring-[#1865c1]"
                        />
                        {cls.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-white/70 p-3">
                <p className="text-sm font-semibold text-[#0F172A]">Teachers</p>
                <p className="text-xs text-[#94A3B8] mt-1">Assign one or more teachers.</p>
                <div className="mt-2 space-y-2 max-h-40 overflow-auto pr-2">
                  {teachers.length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">Assign teachers in Users first.</p>
                  ) : (
                    teachers.map((teacher) => (
                      <label key={teacher.id} className="flex items-center gap-2 text-sm text-[#475569]">
                        <input
                          type="checkbox"
                          checked={eventForm.teacherIds.includes(teacher.id)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEventForm((prev) => ({
                              ...prev,
                              teacherIds: checked
                                ? [...prev.teacherIds, teacher.id]
                                : prev.teacherIds.filter((id) => id !== teacher.id),
                            }));
                          }}
                          className="h-4 w-4 rounded border-[#CBD5F5] text-[#1865c1] focus:ring-[#1865c1]"
                        />
                        {teacher.full_name || teacher.email}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
            {timeRangeInvalid && (
              <div className="md:col-span-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">
                End time must be after the start time.
              </div>
            )}
            {conflictWarnings.length > 0 && (
              <div className="md:col-span-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-sm text-[#92400E]">
                <p className="font-semibold">Potential schedule conflicts</p>
                <ul className="mt-2 list-disc list-inside space-y-1">
                  {conflictWarnings.map((conflict) => (
                    <li key={conflict.id}>
                      {conflict.title} -{" "}
                      {conflict.start_at && conflict.end_at
                        ? `${new Date(conflict.start_at).toLocaleString()} - ${new Date(conflict.end_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                        : "Time TBA"}
                      {conflict.classNames.length > 0 ? ` - Classes: ${conflict.classNames.join(", ")}` : ""}
                      {conflict.teacherNames.length > 0 ? ` - Teachers: ${conflict.teacherNames.join(", ")}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="md:col-span-2 flex flex-wrap gap-3 justify-end">
              {editingEvent && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditingEvent(null);
                    resetEventForm(null);
                  }}
                >
                  Cancel edit
                </Button>
              )}
              <Button
                type="submit"
                loading={saving}
                disabled={eventForm.classIds.length === 0 || eventForm.teacherIds.length === 0}
              >
                {editingEvent ? "Save changes" : "Create event"}
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Upcoming events</h2>
          <div className="mt-4 space-y-3">
            {events.length === 0 ? (
              <p className="text-sm text-[#64748B]">No events scheduled yet.</p>
            ) : (
              events.map((event) => (
                <div key={event.id} className="rounded-xl border border-[#E2E8F0] bg-white/70 px-4 py-3">
                  <p className="text-sm font-semibold text-[#0F172A]">{event.title}</p>
                  <p className="text-xs text-[#64748B] mt-1">{event.course_title || "General session"}</p>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {new Date(event.start_at || "").toLocaleString()} - {new Date(event.end_at || "").toLocaleTimeString()}
                  </p>
                  <p className="text-xs text-[#64748B] mt-2">
                    {event.class_names?.length ? event.class_names.join(", ") : "No class"} -{" "}
                    {event.teacher_names?.length ? event.teacher_names.join(", ") : "No teacher"}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditingEvent(event);
                        resetEventForm(event);
                      }}
                    >
                      Edit
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => handleEventDelete(event.id)} disabled={saving}>
                      Delete
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-[1fr,1fr]">
        <Card>
          <h2 className="text-lg font-semibold">Classes</h2>
          <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={handleClassSubmit}>
            <Input
              label="Class name"
              value={classForm.name}
              onChange={(e) => setClassForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Class name"
            />
            <Input
              label="Description (optional)"
              value={classForm.description}
              onChange={(e) => setClassForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Year, track, or class"
            />
            <div className="md:col-span-2 flex flex-wrap gap-3 justify-end">
              {editingClass && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditingClass(null);
                    setClassForm({ name: "", description: "" });
                  }}
                >
                  Cancel edit
                </Button>
              )}
              <Button type="submit" loading={saving}>
                {editingClass ? "Save class" : "Create class"}
              </Button>
            </div>
          </form>
          <div className="mt-4 space-y-2">
            {classes.length === 0 ? (
              <p className="text-sm text-[#64748B]">No classes yet.</p>
            ) : (
              classes.map((cls) => (
                <div key={cls.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white/70 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">{cls.name}</p>
                    <p className="text-xs text-[#94A3B8]">{cls.description || "—"}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditingClass(cls);
                        setClassForm({ name: cls.name || "", description: cls.description || "" });
                      }}
                    >
                      Edit
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => handleClassDelete(cls.id)} disabled={saving}>
                      Delete
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Class members</h2>
          <div className="mt-4 space-y-3">
            <Select
              label="Select class"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              options={
                classes.length
                  ? classes.map((cls) => ({ value: cls.id, label: cls.name }))
                  : [{ value: "", label: "No classes yet" }]
              }
            />
            <div className="grid gap-3 md:grid-cols-3">
              <Input
                label="User email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="student@school.com"
              />
              <Select
                label="Role"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                options={[
                  { value: "student", label: "Student" },
                  { value: "teacher", label: "Teacher" },
                ]}
              />
              <div className="flex items-end">
                <Button onClick={handleAddMember} disabled={!selectedClassId || !memberEmail || saving}>
                  Add member
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              {classMembers.length === 0 ? (
                <p className="text-sm text-[#64748B]">No members yet for this class.</p>
              ) : (
                classMembers.map((member) => (
                  <div key={member.id} className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white/70 px-4 py-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{member.user_name || member.user_email}</p>
                      <p className="text-xs text-[#94A3B8]">{member.user_email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-1 rounded-full bg-[#1865c1]/10 text-[#1865c1]">{member.role}</span>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleRemoveMember(member.id)}
                        disabled={saving}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
