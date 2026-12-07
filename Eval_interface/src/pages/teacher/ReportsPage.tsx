import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Users, ArrowUpDown } from "lucide-react";
import { Card } from "../../components/Card";
import { Hero } from "../../components/Hero";
import { Chip } from "../../components/Chip";
import { Input, Select } from "../../components/Input";
import { Button } from "../../components/Button";
import { useToast } from "../../components/Toast";
import { useAuth } from "../../auth/AuthContext";
import { useCachedApi } from "../../hooks/useCachedApi";

type SortKey = "student" | "score" | "test";
type SortDir = "asc" | "desc";

interface ClassInfo {
  id: string;
  name: string;
  teachers: string[];
  students: string[];
}

interface AssignmentGroup {
  test: any;
  results: Array<{
    studentId?: string;
    studentName?: string;
    percent?: number;
    strengths?: string[];
    weaknesses?: string[];
  }>;
}

interface ReportRow {
  testId: string;
  testTitle: string;
  studentId: string;
  studentName: string;
  percent: number;
  strengths: string[];
  weaknesses: string[];
}

function normalizeTeacherClasses(raw: any[], teacherId: string): ClassInfo[] {
  const classes = (raw || [])
    .filter((c) => {
      const teachers = Array.isArray(c?.teachers)
        ? c.teachers
        : Array.isArray(c?.teacherIds)
          ? c.teacherIds
          : [];
      return teachers.map((teacher: any) => String(teacher?.id || teacher)).includes(String(teacherId));
    })
    .map((c) => ({
      id: String(c.id),
      name: String(c.name || "Class"),
      teachers: Array.isArray(c.teachers)
        ? c.teachers.map((teacher: any) => String(teacher?.id || teacher))
        : Array.isArray(c.teacherIds)
          ? c.teacherIds.map(String)
          : [],
      students: Array.isArray(c.students)
        ? c.students.map((student: any) => String(student?.id || student))
        : Array.isArray(c.studentIds)
          ? c.studentIds.map(String)
          : [],
    }));
  classes.sort((a, b) => a.name.localeCompare(b.name));
  return classes;
}

function toRow(group: AssignmentGroup, r: any): ReportRow | null {
  const test = group?.test || {};
  const testId = String(test?.id || "");
  const rawTitle = test?.title;
  const candidateTitle = typeof rawTitle === "string" ? rawTitle.trim() : String(rawTitle ?? "").trim();
  const testTitle =
    candidateTitle && candidateTitle !== "0" && !/^\d+$/.test(candidateTitle)
      ? candidateTitle
      : `Untitled test (${testId.slice(0, 8) || "test"})`;
  const studentId = String(r?.studentId || "");
  const studentName = String(r?.studentName || "Student");
  const percentRaw = r?.percent;
  const percent = typeof percentRaw === "number" ? percentRaw : Number(percentRaw);
  if (!testId || !studentId || Number.isNaN(percent)) return null;
  return {
    testId,
    testTitle,
    studentId,
    studentName,
    percent,
    strengths: Array.isArray(r?.strengths) ? r.strengths.map(String) : [],
    weaknesses: Array.isArray(r?.weaknesses) ? r.weaknesses.map(String) : [],
  };
}

function sortRows(rows: ReportRow[], key: SortKey, dir: SortDir): ReportRow[] {
  const sign = dir === "asc" ? 1 : -1;
  const copy = [...rows];
  copy.sort((a, b) => {
    if (key === "score") return sign * ((a.percent || 0) - (b.percent || 0));
    if (key === "test") return sign * a.testTitle.localeCompare(b.testTitle);
    return sign * a.studentName.localeCompare(b.studentName);
  });
  return copy;
}

export function TeacherReportsIndexPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const classesQuery = useCachedApi<{ classes: any[] }>("/api/classes", {
    enabled: !!user?.id,
    onError: (err) => showToast(err?.message || "Failed to load classes", "error"),
  });
  const classes = useMemo(
    () => normalizeTeacherClasses(classesQuery.data?.classes || [], String(user?.id || "")),
    [classesQuery.data, user?.id],
  );

  return (
    <div>
      <Hero title="Reports" description="Select a class to view student results for assigned tests." />

      {classesQuery.loading ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card key={idx} className="animate-pulse">
              <div className="h-4 w-16 bg-[#E3EBFF]/60 rounded mb-2" />
              <div className="h-7 w-40 bg-[#E3EBFF]/60 rounded mb-3" />
              <div className="h-4 w-24 bg-[#E3EBFF]/60 rounded" />
            </Card>
          ))}
        </div>
      ) : classes.length === 0 ? (
        <div className="mt-6 text-sm text-[#9CA3AF]">No classes assigned to you yet.</div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((c) => (
            <button
              key={c.id}
              className="text-left"
              onClick={() => navigate(`/teacher/reports/${c.id}`)}
            >
              <Card>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-[#9CA3AF] mb-1">Class</p>
                    <h3 className="text-xl font-semibold">{c.name}</h3>
                  </div>
                  <Chip variant="info" size="sm">
                    <span className="inline-flex items-center gap-1">
                      <Users size={14} /> {c.students.length}
                    </span>
                  </Chip>
                </div>
                <p className="text-sm text-[#475569] mt-3">View reports for students in this class.</p>
              </Card>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TeacherReportsClassPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const classId = String(params.classId || "");

  const [query, setQuery] = useState("");
  const [testFilter, setTestFilter] = useState<string>("all");
  const [minScore, setMinScore] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const classesQuery = useCachedApi<{ classes: any[] }>("/api/classes", {
    enabled: !!user?.id,
    onError: (err) => showToast(err?.message || "Failed to load classes", "error"),
  });
  const assignmentsPath = classId
    ? `/api/assignments/results?class_id=${encodeURIComponent(classId)}`
    : "/api/assignments/results";
  const assignmentsQuery = useCachedApi<{ assignments: AssignmentGroup[] }>(assignmentsPath, {
    enabled: !!user?.id && !!classId,
    onError: (err) => showToast(err?.message || "Failed to load class reports", "error"),
  });

  const classes = useMemo(
    () => normalizeTeacherClasses(classesQuery.data?.classes || [], String(user?.id || "")),
    [classesQuery.data, user?.id],
  );
  const cls = useMemo(() => classes.find((c) => c.id === classId) || null, [classes, classId]);
  const groups = useMemo(() => (assignmentsQuery.data?.assignments || []) as AssignmentGroup[], [assignmentsQuery.data]);
  const rows = useMemo<ReportRow[]>(() => {
    if (!cls) return [];
    const studentSet = new Set(cls.students);
    const allRows: ReportRow[] = [];
    groups.forEach((g) => {
      (g.results || []).forEach((r) => {
        const row = toRow(g, r);
        if (!row) return;
        if (!studentSet.has(row.studentId)) return;
        allRows.push(row);
      });
    });
    return allRows;
  }, [cls, groups]);

  useEffect(() => {
    if (!user?.id || !classId) return;
    if (classesQuery.loading) return;
    if (!cls) navigate("/teacher/reports", { replace: true });
  }, [user?.id, classId, classesQuery.loading, cls, navigate]);

  const testOptions = useMemo(() => {
    const titles = new Map<string, string>();
    groups.forEach((g) => {
      const test = g?.test || {};
      const testId = String(test?.id || "");
      if (!testId) return;
      const rawTitle = test?.title;
      const candidateTitle = typeof rawTitle === "string" ? rawTitle.trim() : String(rawTitle ?? "").trim();
      const label =
        candidateTitle && candidateTitle !== "0" && !/^\d+$/.test(candidateTitle)
          ? candidateTitle
          : `Untitled test (${testId.slice(0, 8) || "test"})`;
      titles.set(testId, label);
    });
    const opts = Array.from(titles.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [{ value: "all", label: "All tests" }, ...opts];
  }, [groups]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minScore.trim() ? Number(minScore) : null;
    const base = rows.filter((r) => {
      if (testFilter !== "all" && r.testId !== testFilter) return false;
      if (q) {
        const hay = `${r.studentName} ${r.testTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (min != null && !Number.isNaN(min) && r.percent < min) return false;
      return true;
    });
    return sortRows(base, sortKey, sortDir);
  }, [rows, query, testFilter, minScore, sortKey, sortDir]);

  const conceptSummary = useMemo(() => {
    const counts = new Map<string, number>();
    filtered.forEach((r) => {
      (r.weaknesses || []).forEach((w) => {
        const key = String(w || "").trim();
        if (!key) return;
        counts.set(key, (counts.get(key) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([concept, failed]) => ({ concept, failed }))
      .sort((a, b) => b.failed - a.failed);
  }, [filtered]);

  const maxFailed = conceptSummary.reduce((max, c) => Math.max(max, c.failed), 1);

  const loading = classesQuery.loading || assignmentsQuery.loading;
  if (loading && !cls) {
    return <div className="text-sm text-[#9CA3AF]">Loading reports...</div>;
  }
  if (!cls) return null;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <Button variant="tertiary" icon={ArrowLeft} onClick={() => navigate("/teacher/reports")}>
            Back
          </Button>
          <div>
            <p className="text-xs text-[#9CA3AF]">Class Reports</p>
            <h2 className="text-2xl font-semibold">{cls.name}</h2>
          </div>
        </div>
        <Chip variant="info" size="sm">
          <span className="inline-flex items-center gap-1">
            <Users size={14} /> {cls.students.length} students
          </span>
        </Chip>
      </div>

      <Card>
        <div className="grid gap-3 md:grid-cols-[1.4fr,1fr,0.8fr,1fr]">
          <Input
            label="Search"
            placeholder="Student or test..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select
            label="Test"
            options={testOptions}
            value={testFilter}
            onChange={(e) => setTestFilter(e.target.value)}
          />
          <Input
            label="Min score"
            type="number"
            placeholder="0"
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            min={0}
            max={100}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Sort by"
              options={[
                { value: "score", label: "Score" },
                { value: "student", label: "Student" },
                { value: "test", label: "Test" },
              ]}
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
            />
            <Select
              label="Direction"
              options={[
                { value: "desc", label: "Desc" },
                { value: "asc", label: "Asc" },
              ]}
              value={sortDir}
              onChange={(e) => setSortDir(e.target.value as SortDir)}
            />
          </div>
        </div>
      </Card>

      <div className="mt-6">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-xs text-[#9CA3AF]">Most failed concepts</p>
              <h3 className="text-lg font-semibold">Class weaknesses</h3>
            </div>
            <span className="text-xs text-[#9CA3AF]">Based on current filters</span>
          </div>
          {conceptSummary.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No weakness data yet for this class.</p>
          ) : (
            <div className="space-y-3">
              {conceptSummary.slice(0, 8).map((concept) => (
                <div key={concept.concept} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span>{concept.concept}</span>
                    <span className="text-xs text-[#9CA3AF]">{concept.failed} failed</span>
                  </div>
                  <div className="h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#EF4444]"
                      style={{ width: `${Math.round((concept.failed / maxFailed) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <p className="text-sm text-[#9CA3AF]">{filtered.length} result(s)</p>
        <Chip variant="secondary" size="sm">
          <span className="inline-flex items-center gap-1">
            <ArrowUpDown size={14} /> {sortKey} · {sortDir}
          </span>
        </Chip>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 text-sm text-[#9CA3AF]">No reports match your filters.</div>
      ) : (
        <div className="mt-4 grid gap-4">
          {filtered.map((r) => (
            <Card key={`${r.testId}:${r.studentId}`} className="p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <p className="text-xs text-[#9CA3AF] mb-1">{r.testTitle}</p>
                  <h3 className="text-lg font-semibold">{r.studentName}</h3>
                </div>
                <Chip variant={r.percent >= 70 ? "success" : r.percent >= 50 ? "warning" : "error"} size="sm">
                  {Math.round(r.percent)}%
                </Chip>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="glass rounded-xl p-3">
                  <p className="text-xs text-[#9CA3AF] mb-2">Strengths</p>
                  <div className="flex flex-wrap gap-2">
                    {(r.strengths || []).slice(0, 4).map((s) => (
                      <span key={s} className="px-3 py-1 rounded-full bg-[#E3EBFF] text-[#1D4ED8] text-xs">
                        {s}
                      </span>
                    ))}
                    {(r.strengths || []).length === 0 ? <span className="text-xs text-[#9CA3AF]">--</span> : null}
                  </div>
                </div>
                <div className="glass rounded-xl p-3">
                  <p className="text-xs text-[#9CA3AF] mb-2">Weaknesses</p>
                  <div className="flex flex-wrap gap-2">
                    {(r.weaknesses || []).slice(0, 4).map((w) => (
                      <span key={w} className="px-3 py-1 rounded-full bg-[#FFF1F2] text-[#BE123C] text-xs">
                        {w}
                      </span>
                    ))}
                    {(r.weaknesses || []).length === 0 ? <span className="text-xs text-[#9CA3AF]">--</span> : null}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
