import { useEffect, useState } from "react";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { lmsApi } from "../../utils/api";

interface GradeEntry {
  id: string;
  course_id?: string;
  assessment_title?: string;
  assessment_type?: string;
  course_title?: string;
  score?: number;
  max_score?: number;
}

export function StudentLmsGradesPage() {
  const [grades, setGrades] = useState<GradeEntry[]>([]);
  const [courseFilter, setCourseFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let mounted = true;
    lmsApi<{ grades: GradeEntry[] }>("/api/grades")
      .then((data) => {
        if (mounted) setGrades(data.grades || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const courseOptions = Array.from(
    new Map(
      grades
        .filter((grade) => grade.course_id)
        .map((grade) => [grade.course_id, grade.course_title || "Untitled course"]),
    ).entries(),
  ).map(([value, label]) => ({ value, label }));

  const filtered = grades.filter((grade) => {
    if (courseFilter !== "all" && grade.course_id !== courseFilter) return false;
    if (!search.trim()) return true;
    const haystack = `${grade.course_title || ""} ${grade.assessment_title || ""}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  });

  const totals = filtered.reduce(
    (acc, grade) => {
      if (grade.score == null || grade.max_score == null) return acc;
      acc.score += grade.score;
      acc.max += grade.max_score;
      return acc;
    },
    { score: 0, max: 0 },
  );
  const avgPercent = totals.max ? Math.round((totals.score / totals.max) * 100) : 0;

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Student</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Grades</h1>
        <p className="text-[#64748B] mt-2">Review scores and instructor feedback.</p>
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
        </div>
      </Card>

      <div className="grid gap-4">
        {filtered.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No grades posted yet.</p>
          </Card>
        ) : (
          filtered.map((grade, index) => (
            <Card key={`${grade.id}-${index}`}>
              <p className="text-sm text-[#94A3B8]">{grade.course_title || "Course"}</p>
              <h3 className="text-lg font-semibold mt-2">{grade.assessment_title || "Assessment"}</h3>
              <p className="text-sm text-[#64748B] mt-2">
                Score: {grade.score ?? "—"} / {grade.max_score ?? "—"}
              </p>
              {grade.assessment_type && (
                <p className="text-xs text-[#94A3B8] mt-1">Type: {grade.assessment_type}</p>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
