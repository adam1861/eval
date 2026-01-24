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
const MINI_WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const FILTERS = ["All Event", "Shared", "Public", "Archived"] as const;
const START_HOUR = 9;
const END_HOUR = 18;
const HOUR_HEIGHT = 88;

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

function getSundayWeekStart(date: Date) {
  const d = startOfDay(date);
  return addDays(d, -d.getDay());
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

function eventAccent(eventType?: string) {
  const type = String(eventType || "course").toLowerCase();
  if (type === "exam") {
    return "border-[#EF4444] text-[#EF4444]";
  }
  if (type === "course") {
    return "border-[#22C55E] text-[#16A34A]";
  }
  return "border-[#6366F1] text-[#4F46E5]";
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
  const [activeFilter, setActiveFilter] = useState<(typeof FILTERS)[number]>("All Event");
  const weekStart = useMemo(() => getWeekStart(selectedDate), [selectedDate]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, idx) => addDays(weekStart, idx)), [weekStart]);
  const miniMonthCells = useMemo(() => {
    const first = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const monthStart = getSundayWeekStart(first);
    return Array.from({ length: 42 }, (_, idx) => addDays(monthStart, idx));
  }, [selectedDate]);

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

  const focusedEvent = currentDayEvents[0];
  const selectedMonthShort = selectedDate.toLocaleDateString(undefined, { month: "short" }).toUpperCase();
  const selectedFullDate = selectedDate.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  const selectedWeekday = selectedDate.toLocaleDateString(undefined, { weekday: "long" });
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
        <h2 className="text-2xl font-semibold text-[#0F172A]">Calendar</h2>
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

      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#E2E8F0] p-4">
            <div className="flex items-center gap-4">
              <div className="h-[72px] w-[72px] overflow-hidden rounded-2xl border border-[#E2E8F0]">
                <div className="bg-[#EF4444] py-1 text-center text-[11px] font-semibold text-white">
                  {selectedMonthShort}
                </div>
                <div className="flex h-[46px] items-center justify-center text-2xl font-semibold text-[#0F172A]">
                  {selectedDate.getDate()}
                </div>
              </div>
              <div>
                <p className="text-lg font-semibold text-[#0F172A]">{selectedFullDate}</p>
                <p className="text-sm text-[#64748B]">{selectedWeekday}</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] p-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => onDateChange(new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1))}
                className="h-8 w-8 rounded-full border border-[#E2E8F0] text-[#64748B]"
              >
                {"<"}
              </button>
              <p className="text-sm font-semibold text-[#0F172A]">
                {selectedDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
              </p>
              <button
                type="button"
                onClick={() => onDateChange(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1))}
                className="h-8 w-8 rounded-full border border-[#E2E8F0] text-[#64748B]"
              >
                {">"}
              </button>
            </div>
            <div className="mt-4 grid grid-cols-7 text-center text-[11px] text-[#94A3B8]">
              {MINI_WEEKDAY_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
              {miniMonthCells.map((day) => {
                const key = toDateKey(day);
                const isCurrentMonth = day.getMonth() === selectedDate.getMonth();
                const isSelected = key === toDateKey(selectedDate);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onDateChange(day)}
                    className={`h-8 rounded-full ${
                      isSelected
                        ? "bg-[#0F172A] text-white"
                        : isCurrentMonth
                          ? "text-[#0F172A] hover:bg-[#F1F5F9]"
                          : "text-[#94A3B8]"
                    }`}
                  >
                    {day.getDate()}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#0F172A]">
                {focusedEvent ? focusedEvent.title : "No event selected"}
              </p>
              {focusedEvent && (
                <span className={`rounded-full border px-2 py-1 text-[10px] font-semibold ${eventAccent(focusedEvent.event_type)}`}>
                  {focusedEvent.event_type || "course"}
                </span>
              )}
            </div>
            <p className="mt-2 text-xs text-[#64748B]">
              {focusedEvent ? formatTimeRange(focusedEvent.start_at, focusedEvent.end_at) : "Pick a date to see details."}
            </p>
            {focusedEvent && (
              <>
                <p className="mt-4 text-xs font-semibold text-[#0F172A]">About this event</p>
                <p className="mt-2 text-xs text-[#64748B]">
                  {focusedEvent.description || labelForEvent(focusedEvent, role) || "No description shared yet."}
                </p>
              </>
            )}
            <div className="mt-4 flex items-center gap-2 text-xs text-[#94A3B8]">
              <span className="rounded-full border border-[#F87171] px-2 py-1 text-[10px] text-[#EF4444]">
                10 min before
              </span>
              <span>{focusedEvent ? selectedWeekday : "No reminder set"}</span>
            </div>
            <div className="mt-4 border-t border-[#E2E8F0] pt-4">
              <p className="text-xs font-semibold text-[#0F172A]">Are you coming?</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className="rounded-xl bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white">
                  Yes
                </button>
                <button type="button" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs text-[#64748B]">
                  Don't know yet
                </button>
                <button type="button" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs text-[#64748B]">
                  No
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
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
              <div className="grid grid-cols-7 gap-2 text-xs">
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label} className="text-center text-[#94A3B8]">
                    {label}
                  </div>
                ))}
                {monthCells.map((day) => {
                  const key = toDateKey(day);
                  const list = eventsByDay.get(key) || [];
                  const isCurrentMonth = day.getMonth() === selectedDate.getMonth();
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onDateChange(day)}
                      className={`min-h-[120px] rounded-2xl border p-2 text-left text-xs ${
                        isCurrentMonth ? "border-[#E2E8F0] bg-white" : "border-transparent bg-[#F8FAFC] text-[#94A3B8]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold">{day.getDate()}</p>
                        <span className="text-[10px] text-[#94A3B8]">{list.length}</span>
                      </div>
                      <div className="mt-2 space-y-1">
                        {list.slice(0, 2).map((event) => (
                          <div
                            key={event.id}
                            className={`rounded-lg border px-2 py-1 text-[10px] ${eventAccent(event.event_type)}`}
                          >
                            <p className="truncate font-semibold">{event.title}</p>
                          </div>
                        ))}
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
              <div
                className="grid gap-2"
                style={{ gridTemplateColumns: `72px repeat(${scheduleDays.length}, minmax(0, 1fr))` }}
              >
                <div />
                {scheduleDays.map((day, idx) => (
                  <div
                    key={toDateKey(day)}
                    className={`rounded-2xl border border-[#E2E8F0] px-3 py-2 text-center ${
                      view === "day" ? "bg-[#F8FAFC]" : "bg-white"
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#0F172A]">
                      {view === "day" ? selectedWeekday : day.toLocaleDateString(undefined, { weekday: "long" })}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {day.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </p>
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
                        className="border-t border-[#E2E8F0]"
                        style={{ top: `${idx * HOUR_HEIGHT}px` }}
                      />
                    ))}
                  </div>
                  <div
                    className="relative grid gap-2"
                    style={{ gridTemplateColumns: `repeat(${scheduleDays.length}, minmax(0, 1fr))`, height: `${gridHeight}px` }}
                  >
                    {scheduleDays.map((day, idx) => {
                      const key = toDateKey(day);
                      const list = eventsByDay.get(key) || [];
                      return (
                        <div
                          key={key}
                          className={`relative ${idx === 0 ? "" : "border-l border-[#E2E8F0]"}`}
                          style={{ height: `${gridHeight}px` }}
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
                            const height = (clampedEnd - clampedStart) / 60 * HOUR_HEIGHT;
                            return (
                              <div
                                key={event.id}
                                className={`absolute left-2 right-2 rounded-xl border bg-white/90 p-2 text-[11px] shadow-sm ${eventAccent(event.event_type)}`}
                                style={{ top: `${top}px`, height: `${height}px` }}
                              >
                                <p className="font-semibold leading-tight">{event.title}</p>
                                <p className="mt-1 text-[10px] text-[#475569]">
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
    </div>
  );
}
