import { useEffect, useState } from "react";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { lmsApi } from "../../utils/api";

interface GradebookEntry {
  course_id?: string;
  course_title?: string;
  student_name?: string;
  assessment_title?: string;
  assessment_type?: string;
  score?: number;
  max_score?: number;
  graded_at?: string;
}

export function TeacherLmsGradebookPage() {
  const [entries, setEntries] = useState<GradebookEntry[]>([]);
  const [courseFilter, setCourseFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let mounted = true;
    lmsApi<{ entries: GradebookEntry[] }>("/api/gradebook")
      .then((data) => {
        if (mounted) setEntries(data.entries || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const courseOptions = Array.from(
    new Map(
      entries
        .filter((entry) => entry.course_id)
        .map((entry) => [entry.course_id, entry.course_title || "Untitled course"]),
    ).entries(),
  ).map(([value, label]) => ({ value, label }));

  const filtered = entries.filter((entry) => {
    if (courseFilter !== "all" && entry.course_id !== courseFilter) return false;
    if (!search.trim()) return true;
    const haystack = `${entry.student_name || ""} ${entry.assessment_title || ""} ${entry.course_title || ""}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  });

  const totals = filtered.reduce(
    (acc, entry) => {
      if (entry.score == null || entry.max_score == null) return acc;
      acc.score += entry.score;
      acc.max += entry.max_score;
      return acc;
    },
    { score: 0, max: 0 },
  );
  const avgPercent = totals.max ? Math.round((totals.score / totals.max) * 100) : 0;

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Teacher</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Gradebook</h1>
        <p className="text-[#64748B] mt-2">Review performance and keep grading on track.</p>
      </div>

      <Card className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm text-[#94A3B8]">Average score</p>
          <p className="text-2xl font-semibold text-[#0F172A]">{avgPercent}%</p>
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="h-10 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
          >
            <option value="all">All courses</option>
            {courseOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." />
          <button
            className="rounded-full border border-[#E2E8F0] px-4 py-2 text-sm text-[#0F172A] hover:border-[#1865c1]"
            onClick={() => {
              const rows = filtered.map((entry) => [
                `"${String(entry.course_title || "Course").replace(/"/g, '""')}"`,
                `"${String(entry.assessment_title || "Assessment").replace(/"/g, '""')}"`,
                `"${String(entry.student_name || "").replace(/"/g, '""')}"`,
                entry.score ?? "",
                entry.max_score ?? "",
              ]);
              const csv = ["Course,Assessment,Student,Score,Max", ...rows.map((r) => r.join(","))].join("\n");
              const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "efaix-gradebook.csv";
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Export CSV
          </button>
        </div>
      </Card>

      <div className="grid gap-4">
        {filtered.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No grades posted yet.</p>
          </Card>
        ) : (
          filtered.map((entry, index) => (
            <Card key={`${entry.assessment_title}-${index}`}>
              <h3 className="text-lg font-semibold">{entry.assessment_title || "Assessment"}</h3>
              {entry.course_title && (
                <p className="text-xs text-[#94A3B8] mt-1">Course: {entry.course_title}</p>
              )}
              <p className="text-sm text-[#64748B] mt-2">Student: {entry.student_name || "—"}</p>
              <p className="text-sm text-[#64748B] mt-1">
                Score: {entry.score ?? "—"} / {entry.max_score ?? "—"}
              </p>
              {entry.assessment_type && (
                <p className="text-xs text-[#94A3B8] mt-1">Type: {entry.assessment_type}</p>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
