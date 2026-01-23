import { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/Card";
import { CalendarView, type CalendarEvent, type CalendarViewMode } from "../../components/lms/CalendarView";
import { lmsApi } from "../../utils/api";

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

export function TeacherLmsCalendarPage() {
  const [view, setView] = useState<CalendarViewMode>("week");
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  const loadEvents = async (currentView = view, currentDate = selectedDate) => {
    const range = dateRangeForView(currentView, currentDate);
    const params = new URLSearchParams({
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    });
    const data = await lmsApi<{ events: CalendarEvent[] }>(`/api/calendar/events?${params.toString()}`);
    setEvents(data.events || []);
  };

  useEffect(() => {
    loadEvents().catch(() => {});
  }, []);

  useEffect(() => {
    loadEvents().catch(() => {});
  }, [view, selectedDate]);

  const totalHours = useMemo(() => {
    return events.reduce((sum, event) => {
      if (!event.start_at || !event.end_at) return sum;
      const start = new Date(event.start_at);
      const end = new Date(event.end_at);
      const diff = (end.getTime() - start.getTime()) / 36e5;
      return diff > 0 ? sum + diff : sum;
    }, 0);
  }, [events]);

  const nextEvent = useMemo(() => {
    const sorted = [...events].filter((e) => e.start_at).sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
    return sorted[0];
  }, [events]);

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Teacher</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Teaching calendar</h1>
        <p className="text-[#64748B] mt-2">Plan each session, class, and assessment window.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-sm text-[#94A3B8]">Scheduled hours</p>
          <h3 className="text-2xl font-semibold mt-2">{totalHours.toFixed(1)}</h3>
          <p className="text-sm text-[#64748B] mt-2">Within the selected range.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Sessions</p>
          <h3 className="text-2xl font-semibold mt-2">{events.length}</h3>
          <p className="text-sm text-[#64748B] mt-2">Classes and exams assigned.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Next session</p>
          <h3 className="text-lg font-semibold mt-2">
            {nextEvent?.title || "No upcoming session"}
          </h3>
          <p className="text-sm text-[#64748B] mt-2">
            {nextEvent?.start_at ? new Date(nextEvent.start_at).toLocaleString() : ""}
          </p>
        </Card>
      </div>

      <CalendarView
        events={events}
        view={view}
        onViewChange={setView}
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        role="teacher"
      />
    </div>
  );
}
