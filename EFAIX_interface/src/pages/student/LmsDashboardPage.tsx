import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { lmsApi } from "../../utils/api";

interface StudentOverview {
  course_count: number;
  assignment_count: number;
  announcement_count: number;
}

interface CalendarEvent {
  start_at?: string;
  end_at?: string;
  title?: string;
  event_type?: string;
  teacher_names?: string[];
}

export function StudentLmsDashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<StudentOverview>({
    course_count: 0,
    assignment_count: 0,
    announcement_count: 0,
  });
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  useEffect(() => {
    let mounted = true;
    lmsApi<StudentOverview>("/api/student/overview")
      .then((data) => {
        if (mounted) setOverview(data);
      })
      .catch(() => {});
    lmsApi<{ events: CalendarEvent[] }>("/api/calendar")
      .then((data) => {
        if (mounted) setEvents(data.events || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const upcoming = events.slice(0, 3);

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Student</p>
          <h1 className="text-3xl font-semibold text-[#0F172A]">Your LMS dashboard</h1>
          <p className="text-[#64748B] mt-2">See what is due this week and jump into your courses.</p>
        </div>
        <Button onClick={() => navigate("/student/lms-courses")}>Open courses</Button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <p className="text-sm text-[#94A3B8]">Upcoming</p>
          <h3 className="text-xl mt-2">{overview.assignment_count} assignments</h3>
          <p className="text-sm text-[#64748B] mt-2">Due across your active courses.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Courses</p>
          <h3 className="text-xl mt-2">{overview.course_count} active</h3>
          <p className="text-sm text-[#64748B] mt-2">Track modules and weekly lessons.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Announcements</p>
          <h3 className="text-xl mt-2">{overview.announcement_count}</h3>
          <p className="text-sm text-[#64748B] mt-2">Latest instructor updates.</p>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h3 className="text-lg font-semibold">Today’s schedule</h3>
          <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
            {upcoming.length === 0 ? (
              <li>No upcoming deadlines yet.</li>
            ) : (
              upcoming.map((item, index) => (
                <li key={`${item.title}-${index}`}>
                  {item.start_at ? new Date(item.start_at).toLocaleDateString() : "Upcoming"} — {item.title}
                  {item.teacher_names?.length ? ` · ${item.teacher_names.join(", ")}` : ""}
                  {item.start_at && item.end_at ? ` · ${new Date(item.start_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}-${new Date(item.end_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                </li>
              ))
            )}
          </ul>
        </Card>
        <Card>
          <h3 className="text-lg font-semibold">Quick actions</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => navigate("/student/lms-courses#assignments")}>View assignments</Button>
            <Button variant="secondary" onClick={() => navigate("/student/lms-courses#groups")}>View groups</Button>
            <Button variant="secondary" onClick={() => navigate("/student/lms-grades")}>Check grades</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
