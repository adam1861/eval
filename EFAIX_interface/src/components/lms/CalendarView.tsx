import { useMemo, useState } from "react";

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
  visibility?: string;
  status?: string;
  archived_at?: string | null;
  archived?: boolean;
  is_archived?: boolean;
  is_shared?: boolean;
  is_public?: boolean;
  shared?: boolean;
  public?: boolean;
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
const FILTERS = ["All Event", "Shared", "Public", "Archived"] as const;
const START_HOUR = 0;
const END_HOUR = 24;
const HOUR_HEIGHT = 56;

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

function formatTimeRange(start?: string, end?: string) {
  if (!start || !end) return "Time TBA";
  const startDate = new Date(start);
  const endDate = new Date(end);
  return `${startDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${endDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function eventColors(eventType?: string) {
  const type = String(eventType || "course").toLowerCase();
  if (type === "exam") {
    return { bg: "#FEE2E2", border: "#FCA5A5" };
  }
  if (type === "course") {
    return { bg: "#DCFCE7", border: "#86EFAC" };
  }
  return { bg: "#EDE9FE", border: "#C4B5FD" };
}

function matchesFilter(event: CalendarEvent, filter: (typeof FILTERS)[number]) {
  if (filter === "All Event") return true;
  const normalizedVisibility = String(event.visibility || event.status || event.event_type || "").toLowerCase();
  const isArchived = Boolean(event.archived || event.is_archived || event.archived_at) || normalizedVisibility === "archived";
  const isShared = Boolean(event.is_shared || event.shared) || normalizedVisibility === "shared";
  const isPublic = Boolean(event.is_public || event.public) || normalizedVisibility === "public";

  if (filter === "Archived") return isArchived;
  if (filter === "Shared") return isShared;
  if (filter === "Public") return isPublic;
  return false;
}

export function CalendarView({ events, view, onViewChange, selectedDate, onDateChange }: CalendarViewProps) {
  const [activeFilter, setActiveFilter] = useState<(typeof FILTERS)[number]>("All Event");
  const weekStart = useMemo(() => getWeekStart(selectedDate), [selectedDate]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, idx) => addDays(weekStart, idx)), [weekStart]);
  const filteredEvents = useMemo(
    () => events.filter((event) => matchesFilter(event, activeFilter)),
    [events, activeFilter],
  );

  const monthCells = useMemo(() => {
    const first = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const monthStart = getWeekStart(first);
    return Array.from({ length: 35 }, (_, idx) => addDays(monthStart, idx));
  }, [selectedDate]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    filteredEvents.forEach((event) => {
      if (!event.start_at) return;
      const key = toDateKey(new Date(event.start_at));
      const list = map.get(key) || [];
      list.push(event);
      map.set(key, list);
    });
    map.forEach((list) => list.sort((a, b) => String(a.start_at).localeCompare(String(b.start_at))));
    return map;
  }, [filteredEvents]);

  const selectedWeekday = selectedDate.toLocaleDateString(undefined, { weekday: "long" });
  const monthTitle = selectedDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const monthStart = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  const monthEnd = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0);
  const monthRangeLabel = `${monthStart.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })} - ${monthEnd.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
  const monthBadge = selectedDate.toLocaleDateString(undefined, { month: "short" }).toUpperCase();
  const todayKey = toDateKey(new Date());
  const timeSlots = useMemo(() => Array.from({ length: END_HOUR - START_HOUR }, (_, idx) => START_HOUR + idx), []);
  const gridHeight = timeSlots.length * HOUR_HEIGHT;
  const totalMinutes = timeSlots.length * 60;
  const scheduleDays = view === "day" ? [selectedDate] : weekDays;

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

  return (
    <div className="rounded-[28px] border border-[#E2E8F0] bg-white p-6 shadow-[0_20px_60px_rgba(15,23,42,0.08)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold text-[#0F172A]">Calendar</h2>
          <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#64748B]">
            CAL v2
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-1">
          {FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              className={`rounded-full px-4 py-1 text-xs font-semibold transition ${
                activeFilter === filter ? "bg-white text-[#0F172A] shadow-sm" : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] text-[#0F172A]"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20L16.5 16.5" />
              </svg>
            </button>
            <div className="flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white px-2 py-1 text-xs">
              <button type="button" onClick={handlePrev} className="px-2 py-1 text-[#64748B]">
                {"<"}
              </button>
              <button
                type="button"
                onClick={() => onDateChange(new Date())}
                className="rounded-lg border border-[#E2E8F0] px-3 py-1 text-[#0F172A]"
              >
                Today
              </button>
              <button type="button" onClick={handleNext} className="px-2 py-1 text-[#64748B]">
                {">"}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <select
                value={view}
                onChange={(event) => onViewChange(event.target.value as CalendarViewMode)}
                className="appearance-none rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 pr-8 text-xs font-semibold text-[#0F172A]"
              >
                <option value="day">Daily View</option>
                <option value="week">Weekly View</option>
                <option value="month">Monthly View</option>
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B]">v</span>
            </div>
            <button
              type="button"
              className="flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
            >
              <span className="text-lg leading-none">+</span>
              Add Event
            </button>
          </div>
        </div>

        {view === "month" ? (
          <div className="rounded-2xl border border-[#E2E8F0] p-4">
            <div
              className="grid gap-3 text-xs"
              style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}
            >
              {WEEKDAY_LABELS.map((label) => (
                <div key={label} className="pb-2 text-center text-[#94A3B8]">
                  {label}
                </div>
              ))}
              {monthCells.map((day) => {
                const key = toDateKey(day);
                const list = eventsByDay.get(key) || [];
                const isCurrentMonth = day.getMonth() === selectedDate.getMonth();
                const cellStyle = isCurrentMonth
                  ? {}
                  : {
                      backgroundImage: "repeating-linear-gradient(135deg, #F8FAFC 0 8px, #EEF2F6 8px 16px)",
                    };
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onDateChange(day)}
                    className={`min-h-[132px] rounded-xl border p-3 text-left text-xs ${
                      isCurrentMonth ? "border-[#E2E8F0] bg-white text-[#0F172A]" : "border-[#E2E8F0] text-[#94A3B8]"
                    }`}
                    style={cellStyle}
                  >
                    <p className={`text-xs font-semibold ${isCurrentMonth ? "text-[#0F172A]" : "text-[#94A3B8]"}`}>
                      {day.getDate()}
                    </p>
                    <div className="mt-2 space-y-1">
                      {list.slice(0, 2).map((event) => {
                        const colors = eventColors(event.event_type);
                        return (
                          <div
                            key={event.id}
                            className="rounded-lg border px-2 py-1 text-[10px]"
                            style={{ backgroundColor: colors.bg, borderColor: colors.border }}
                          >
                            <p className="truncate font-semibold text-[#0F172A]">{event.title}</p>
                          </div>
                        );
                      })}
                      {list.length > 2 && (
                        <p className="text-[10px] text-[#64748B]">+{list.length - 2} more</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E2E8F0] p-4">
            {view === "week" && (
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 overflow-hidden rounded-2xl border border-[#E2E8F0]">
                    <div className="bg-[#F1F5F9] py-1 text-center text-[10px] font-semibold text-[#64748B]">
                      {monthBadge}
                    </div>
                    <div className="flex h-[40px] items-center justify-center text-lg font-semibold text-[#0F172A]">
                      {selectedDate.getDate()}
                    </div>
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-[#0F172A]">{monthTitle}</p>
                    <p className="text-xs text-[#64748B]">{monthRangeLabel}</p>
                  </div>
                </div>
              </div>
            )}
            <div
              className="mt-4 grid"
              style={{ display: "grid", gridTemplateColumns: `72px repeat(${scheduleDays.length}, minmax(0, 1fr))` }}
            >
              <div />
              {scheduleDays.map((day, idx) => (
                <div
                  key={toDateKey(day)}
                  className={`border-b border-[#E2E8F0] px-3 py-2 text-center ${
                    idx === 0 ? "" : "border-l border-[#E2E8F0]"
                  }`}
                >
                  <div className="flex items-center justify-center gap-2 text-xs">
                    <span className="text-[#64748B]">
                      {view === "day" ? selectedWeekday.slice(0, 3) : day.toLocaleDateString(undefined, { weekday: "short" })}
                    </span>
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        toDateKey(day) === todayKey ? "bg-[#0F172A] text-white" : "text-[#0F172A]"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex">
              <div className="w-[72px] pr-2 text-right">
                {timeSlots.map((hour) => (
                  <div key={hour} className="pt-2 text-xs text-[#94A3B8]" style={{ height: `${HOUR_HEIGHT}px` }}>
                    {new Date(2024, 0, 1, hour).toLocaleTimeString([], { hour: "numeric" })}
                  </div>
                ))}
              </div>
              <div className="relative flex-1">
                <div className="absolute inset-0">
                  {timeSlots.map((hour, idx) => (
                    <div
                      key={hour}
                      className="absolute left-0 right-0 border-t border-[#E2E8F0]"
                      style={{ top: `${idx * HOUR_HEIGHT}px` }}
                    />
                  ))}
                </div>
                <div
                  className="relative grid gap-2"
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${scheduleDays.length}, minmax(0, 1fr))`,
                    height: `${gridHeight}px`,
                  }}
                >
                  {scheduleDays.map((day, idx) => {
                    const key = toDateKey(day);
                    const list = eventsByDay.get(key) || [];
                    return (
                      <div
                        key={key}
                        className={`relative ${idx === 0 ? "" : "border-l border-[#E2E8F0]"}`}
                        style={{ height: `${gridHeight}px`, borderLeftWidth: idx === 0 ? undefined : "1px" }}
                      >
                        {list.map((event) => {
                          if (!event.start_at || !event.end_at) return null;
                          const start = new Date(event.start_at);
                          const end = new Date(event.end_at);
                          const startMinutes = (start.getHours() - START_HOUR) * 60 + start.getMinutes();
                          const endMinutes = (end.getHours() - START_HOUR) * 60 + end.getMinutes();
                          const clampedStart = Math.max(0, Math.min(totalMinutes - 30, startMinutes));
                          const clampedEnd = Math.max(clampedStart + 30, Math.min(totalMinutes, endMinutes));
                            const top = (clampedStart / 60) * HOUR_HEIGHT;
                            const height = ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT;
                            const colors = eventColors(event.event_type);
                            return (
                              <div
                                key={event.id}
                                className="absolute left-0 right-0 rounded-xl border p-2 text-[11px] shadow-sm"
                                style={{
                                  top: `${top}px`,
                                  height: `${height}px`,
                                  backgroundColor: colors.bg,
                                  borderColor: colors.border,
                                }}
                              >
                                <p className="font-semibold leading-tight text-[#0F172A]">{event.title}</p>
                                <p className="mt-1 text-[10px] text-[#0F172A]">
                                  {formatTimeRange(event.start_at, event.end_at)}
                                </p>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
