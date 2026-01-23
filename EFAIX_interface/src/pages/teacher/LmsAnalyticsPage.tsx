import { useEffect, useState } from "react";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { lmsApi } from "../../utils/api";

interface AnalyticsData {
  engagement: number;
  completion: number;
  alerts: number;
  courses?: Array<{
    course_id: string;
    course_title?: string | null;
    student_count: number;
    engagement_rate: number;
    on_time_rate: number;
    alerts: number;
  }>;
}

export function TeacherLmsAnalyticsPage() {
  const [data, setData] = useState<AnalyticsData>({ engagement: 0, completion: 0, alerts: 0, courses: [] });
  const [search, setSearch] = useState("");

  useEffect(() => {
    let mounted = true;
    lmsApi<AnalyticsData>("/api/teacher/analytics")
      .then((res) => {
        if (mounted) setData(res);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Teacher</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Analytics</h1>
        <p className="text-[#64748B] mt-2">Monitor engagement and completion trends.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <p className="text-sm text-[#94A3B8]">Engagement</p>
          <h3 className="text-2xl font-semibold mt-2">{Math.round(data.engagement * 100)}%</h3>
          <p className="text-sm text-[#64748B] mt-2">Weekly active learners.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Completion</p>
          <h3 className="text-2xl font-semibold mt-2">{Math.round(data.completion * 100)}%</h3>
          <p className="text-sm text-[#64748B] mt-2">On-time assignment submissions.</p>
        </Card>
        <Card>
          <p className="text-sm text-[#94A3B8]">Alerts</p>
          <h3 className="text-2xl font-semibold mt-2">{data.alerts} students</h3>
          <p className="text-sm text-[#64748B] mt-2">Need follow-up this week.</p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#0F172A]">Course analytics</h2>
            <p className="text-sm text-[#64748B]">Engagement and completion by course.</p>
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courses..."
            />
            <button
              className="rounded-full border border-[#E2E8F0] px-4 py-2 text-sm text-[#0F172A] hover:border-[#1865c1]"
              onClick={() => {
                const rows = (data.courses || []).map((course) => [
                  `"${String(course.course_title || "Untitled").replace(/"/g, '""')}"`,
                  course.student_count,
                  `${Math.round(course.engagement_rate * 100)}%`,
                  `${Math.round(course.on_time_rate * 100)}%`,
                  course.alerts,
                ]);
                const csv = ["Course,Students,Engagement,On-time,Alerts", ...rows.map((r) => r.join(","))].join("\n");
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = "efaix-course-analytics.csv";
                link.click();
                URL.revokeObjectURL(url);
              }}
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-[#94A3B8]">
                <th className="pb-3 pr-4 font-medium">Course</th>
                <th className="pb-3 pr-4 font-medium">Students</th>
                <th className="pb-3 pr-4 font-medium">Engagement</th>
                <th className="pb-3 pr-4 font-medium">On-time</th>
                <th className="pb-3 font-medium">Alerts</th>
              </tr>
            </thead>
            <tbody>
              {(data.courses || [])
                .filter((course) =>
                  String(course.course_title || "")
                    .toLowerCase()
                    .includes(search.trim().toLowerCase()),
                )
                .map((course) => (
                  <tr key={course.course_id} className="border-t border-[#E2E8F0]">
                    <td className="py-3 pr-4 text-[#0F172A]">{course.course_title || "Untitled course"}</td>
                    <td className="py-3 pr-4 text-[#475569]">{course.student_count}</td>
                    <td className="py-3 pr-4 text-[#475569]">{Math.round(course.engagement_rate * 100)}%</td>
                    <td className="py-3 pr-4 text-[#475569]">{Math.round(course.on_time_rate * 100)}%</td>
                    <td className="py-3 text-[#475569]">{course.alerts}</td>
                  </tr>
                ))}
              {(data.courses || []).length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-[#64748B]">
                    No course analytics yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
