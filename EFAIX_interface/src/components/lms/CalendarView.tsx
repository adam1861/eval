import { useMemo } from "react";
import { Button } from "../Button";
import { Card } from "../Card";

export type CalendarViewMode = "day" | "week" | "month";

export interface CalendarEvent {
  id: string;
  title: string;
  event_type?: string;
  start_at?: string;
  end_at?: string;
  location?: string;
  description?: string;
  course_id?: string;
  course_title?: string;
  class_names?: string[];
  teacher_names?: string[];
  class_ids?: string[];
  teacher_ids?: string[];
}

interface CalendarViewProps {
  events: CalendarEvent[];
  view: CalendarViewMode;
  onViewChange: (view: CalendarViewMode) => void;
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  role: "student" | "teacher" | "admin" | "superadmin";
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function getWeekStart(date: Date) {
  const d = startOfDay(date);
  const dayIndex = (d.getDay() + 6) % 7;
  return addDays(d, -dayIndex);
}

function formatDate(date: Date) {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatMonth(date: Date) {
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function formatTimeRange(start?: string, end?: string) {
  if (!start || !end) return "Time TBA";
  const startDate = new Date(start);
  const endDate = new Date(end);
  return `${startDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${endDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function eventColor(eventType?: string) {
  const type = String(eventType || "course").toLowerCase();
  if (type === "exam") {
    return "border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444]";
  }
  if (type === "course") {
    return "border-[#22C55E]/50 bg-[#22C55E]/10 text-[#16A34A]";
  }
  return "border-[#1865c1]/40 bg-[#1865c1]/10 text-[#1865c1]";
}

function labelForEvent(event: CalendarEvent, role: CalendarViewProps["role"]) {
  const teachers = event.teacher_names?.length ? event.teacher_names.join(", ") : "";
  const classes = event.class_names?.length ? event.class_names.join(", ") : "";
  const parts: string[] = [];
  if (event.course_title) parts.push(event.course_title);
  if (role === "student" && teachers) parts.push(`Teacher: ${teachers}`);
  if (role !== "student" && classes) parts.push(`Class: ${classes}`);
  if (role === "admin" || role === "superadmin") {
    if (teachers) parts.push(`Teacher: ${teachers}`);
  }
  if (event.location) parts.push(event.location);
  return parts.filter(Boolean).join(" • ");
}

export function CalendarView({ events, view, onViewChange, selectedDate, onDateChange, role }: CalendarViewProps) {
  const weekStart = useMemo(() => getWeekStart(selectedDate), [selectedDate]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, idx) => addDays(weekStart, idx)), [weekStart]);

  const monthCells = useMemo(() => {
    const first = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const monthStart = getWeekStart(first);
    return Array.from({ length: 42 }, (_, idx) => addDays(monthStart, idx));
  }, [selectedDate]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach((event) => {
      if (!event.start_at) return;
      const key = toDateKey(new Date(event.start_at));
      const list = map.get(key) || [];
      list.push(event);
      map.set(key, list);
    });
    map.forEach((list) => list.sort((a, b) => String(a.start_at).localeCompare(String(b.start_at))));
    return map;
  }, [events]);

  const currentDayEvents = useMemo(() => {
    const key = toDateKey(selectedDate);
    return eventsByDay.get(key) || [];
  }, [eventsByDay, selectedDate]);

  const handlePrev = () => {
    if (view === "day") onDateChange(addDays(selectedDate, -1));
    else if (view === "week") onDateChange(addDays(selectedDate, -7));
    else onDateChange(new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1));
  };

  const handleNext = () => {
    if (view === "day") onDateChange(addDays(selectedDate, 1));
    else if (view === "week") onDateChange(addDays(selectedDate, 7));
    else onDateChange(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1));
  };

  const rangeLabel = view === "month"
    ? formatMonth(selectedDate)
    : view === "week"
      ? `${formatDate(weekDays[0])} - ${formatDate(weekDays[6])}`
      : selectedDate.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  return (
    <Card>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm text-[#94A3B8]">Schedule</p>
          <h2 className="text-xl font-semibold text-[#0F172A]">{rangeLabel}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handlePrev}>Prev</Button>
          <Button variant="secondary" size="sm" onClick={() => onDateChange(new Date())}>Today</Button>
          <Button variant="secondary" size="sm" onClick={handleNext}>Next</Button>
          <div className="flex items-center gap-1 rounded-full bg-white/70 border border-[#E2E8F0] p-1 ml-2">
            {(["day", "week", "month"] as CalendarViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onViewChange(mode)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition ${view === mode ? "bg-[#1865c1] text-white" : "text-[#64748B] hover:text-[#0F172A]"}`}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === "day" && (
        <div className="mt-6 space-y-3">
          {currentDayEvents.length === 0 ? (
            <p className="text-sm text-[#64748B]">No sessions scheduled for this day.</p>
          ) : (
            currentDayEvents.map((event) => (
              <div key={event.id} className={`rounded-xl border px-4 py-3 ${eventColor(event.event_type)}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{event.title}</p>
                    <p className="text-xs mt-1">{formatTimeRange(event.start_at, event.end_at)}</p>
                    <p className="text-xs mt-2">{labelForEvent(event, role)}</p>
                  </div>
                  <span className="text-xs uppercase tracking-[0.2em]">{event.event_type || "course"}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {view === "week" && (
        <div className="mt-6 grid gap-4 md:grid-cols-7">
          {weekDays.map((day, idx) => {
            const key = toDateKey(day);
            const list = eventsByDay.get(key) || [];
            return (
              <div key={key} className="rounded-2xl border border-[#E2E8F0] bg-white/70 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[#94A3B8]">{WEEKDAY_LABELS[idx]}</p>
                  <p className="text-xs font-semibold text-[#0F172A]">{day.getDate()}</p>
                </div>
                <div className="mt-3 space-y-2">
                  {list.length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">No sessions</p>
                  ) : (
                    list.map((event) => (
                      <div key={event.id} className={`rounded-lg border px-2 py-2 text-xs ${eventColor(event.event_type)}`}>
                        <p className="font-semibold">{event.title}</p>
                        <p className="mt-1">{formatTimeRange(event.start_at, event.end_at)}</p>
                        <p className="mt-1">{labelForEvent(event, role)}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === "month" && (
        <div className="mt-6 grid grid-cols-7 gap-2 text-xs">
          {WEEKDAY_LABELS.map((label) => (
            <div key={label} className="text-[#94A3B8] text-center">{label}</div>
          ))}
          {monthCells.map((day) => {
            const key = toDateKey(day);
            const list = eventsByDay.get(key) || [];
            const isCurrentMonth = day.getMonth() === selectedDate.getMonth();
            return (
              <div
                key={key}
                className={`min-h-[120px] rounded-xl border p-2 ${isCurrentMonth ? "border-[#E2E8F0] bg-white/80" : "border-transparent bg-[#F8FAFC] text-[#94A3B8]"}`}
                onClick={() => onDateChange(day)}
                role="button"
                tabIndex={0}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">{day.getDate()}</p>
                  <span className="text-[10px] text-[#94A3B8]">{list.length}</span>
                </div>
                <div className="mt-2 space-y-1">
                  {list.slice(0, 3).map((event) => (
                    <div key={event.id} className={`rounded-md border px-2 py-1 ${eventColor(event.event_type)}`}>
                      <p className="truncate font-semibold">{event.title}</p>
                    </div>
                  ))}
                  {list.length > 3 && (
                    <p className="text-[10px] text-[#64748B]">+{list.length - 3} more</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
