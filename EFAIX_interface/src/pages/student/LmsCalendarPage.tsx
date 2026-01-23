import { useEffect, useState } from "react";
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

export function StudentLmsCalendarPage() {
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

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Student</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Learning calendar</h1>
        <p className="text-[#64748B] mt-2">Follow your daily sessions, exams, and teacher-led blocks.</p>
      </div>

      <CalendarView
        events={events}
        view={view}
        onViewChange={setView}
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        role="student"
      />
    </div>
  );
}
