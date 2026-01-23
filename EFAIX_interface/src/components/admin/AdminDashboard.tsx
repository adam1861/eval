import { motion } from "motion/react";
import { Users, GraduationCap, FileText, TrendingUp, Brain, AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Hero } from "../Hero";
import { Button } from "../Button";
import { Card, StatCard } from "../Card";
import { api, lmsApi, peekApiCache } from "../../utils/api";
import type { PlanLevel } from "../../auth/AuthContext";
import { SkeletonStatCard } from "../LoadingSkeleton";

interface AdminDashboardProps {
  planLevel?: PlanLevel;
}

export function AdminDashboard({ planLevel = "free" }: AdminDashboardProps) {
  const navigate = useNavigate();
  // Initialize from cache for instant display
  const cachedOverview = peekApiCache<any>("/api/admin/overview").value;
  const [overview, setOverview] = useState<any>(cachedOverview);
  const [loading, setLoading] = useState(!cachedOverview);
  const lmsEnabled = planLevel === "school_advanced";
  const cachedLmsOverview = lmsEnabled ? peekApiCache<any>("/api/lms/admin/overview").value : null;
  const [lmsOverview, setLmsOverview] = useState<any>(cachedLmsOverview);
  const [lmsLoading, setLmsLoading] = useState(lmsEnabled && !cachedLmsOverview);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await api<any>("/api/admin/overview");
        setOverview(data);
      } catch {
        setOverview(null);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  useEffect(() => {
    if (!lmsEnabled) return;
    let mounted = true;
    setLmsLoading(!cachedLmsOverview);
    lmsApi<any>("/api/admin/overview")
      .then((data) => {
        if (mounted) setLmsOverview(data);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLmsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [lmsEnabled, cachedLmsOverview]);

  const totals = overview?.totals || {};
  const mastery = overview?.mastery || {};
  const recent = overview?.recent_activity || [];

  const atRiskCount = mastery?.at_risk_students ?? 0;
  const atRiskPercent = mastery?.at_risk_percent ?? 0;

  const badge = { label: "AI Insights Live", variant: "success" as const };

  const stats = [
    {
      icon: Users,
      label: "Total Users",
      value: loading ? "..." : String(totals.users ?? 0),
      trend: { value: "Active accounts", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: GraduationCap,
      label: "Active Classes",
      value: loading ? "..." : String(totals.classes ?? 0),
      trend: { value: "Active classes", positive: true },
      iconColor: "#1865c1",
    },
    {
      icon: FileText,
      label: "Tests Created",
      value: loading ? "..." : String(totals.tests ?? 0),
      trend: { value: "AI-generated", positive: true },
      iconColor: "#22C55E",
    },
    {
      icon: TrendingUp,
      label: "Ready Tests",
      value: loading ? "..." : String(totals.ready_tests ?? 0),
      trend: { value: "Approved", positive: true },
      iconColor: "#F97316",
    },
    {
      icon: Brain,
      label: "Avg Mastery",
      value: mastery?.average != null ? `${mastery.average}%` : "—",
      trend: { value: "Concept-level", positive: (mastery?.average ?? 0) >= 70 },
      iconColor: "#0EA5E9",
    },
    {
      icon: AlertTriangle,
      label: "At-Risk Students",
      value: `${atRiskCount}`,
      trend: { value: `${atRiskPercent}% of students`, positive: atRiskPercent < 20 },
      iconColor: "#EF4444",
    },
  ];

  const formatActivity = (entry: any) => {
    const action = entry?.action || "activity";
    if (action === "test_approved") return "approved a test";
    if (action === "test_assigned") return "assigned a test";
    if (action === "user_created") return "created a user";
    if (action === "role_changed") return "changed a role";
    if (action === "status_changed") return "updated status";
    if (action === "test_deleted") return "deleted a test";
    return action.replace(/_/g, " ");
  };

  const heroDescription = lmsEnabled
    ? "AI visibility for mastery plus LMS performance across courses and assignments."
    : "AI visibility for mastery, risk, pipeline health, and concept coverage.";

  return (
    <div>
      <Hero
        title="Admin Dashboard"
        description={heroDescription}
        badge={badge}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
        {loading ? (
          <>
            <SkeletonStatCard />
            <SkeletonStatCard />
            <SkeletonStatCard />
            <SkeletonStatCard />
            <SkeletonStatCard />
            <SkeletonStatCard />
          </>
        ) : (
          stats.map((stat) => (
            <StatCard key={stat.label} {...stat} />
          ))
        )}
      </div>

      {lmsEnabled && (
        <div className="mb-8">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mb-4">
            <div>
              <h3 className="text-xl">LMS Snapshot</h3>
              <p className="text-sm text-[#9CA3AF]">Courses, users, and assignments across the LMS.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => navigate("/admin/lms-courses")}>Manage courses</Button>
              <Button variant="secondary" onClick={() => navigate("/admin/lms-calendar")}>Open calendar</Button>
            </div>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            <Card>
              <p className="text-sm text-[#94A3B8]">Active courses</p>
              <h3 className="text-2xl font-semibold mt-2">{lmsLoading ? "..." : (lmsOverview?.course_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Running this term.</p>
            </Card>
            <Card>
              <p className="text-sm text-[#94A3B8]">Total users</p>
              <h3 className="text-2xl font-semibold mt-2">{lmsLoading ? "..." : (lmsOverview?.user_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Across students and staff.</p>
            </Card>
            <Card>
              <p className="text-sm text-[#94A3B8]">Assignments due</p>
              <h3 className="text-2xl font-semibold mt-2">{lmsLoading ? "..." : (lmsOverview?.assignment_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Across active courses.</p>
            </Card>
          </div>
        </div>
      )}

      <div className="glass rounded-2xl p-6">
        <h3 className="text-xl mb-4">Recent Activity</h3>
        <div className="space-y-3">
          {recent.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No admin actions logged yet.</p>
          ) : (
            recent.map((activity: any, index: number) => (
              <motion.div
                key={activity.id || index}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05 }}
                className="flex items-center justify-between p-4 rounded-xl hover:bg-[#1865c1]/10 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#4169E1]/10 text-[#4169E1]">
                    {String(activity.actor || "A").charAt(0)}
                  </div>
                  <div>
                    <p className="text-sm">
                      <span>{activity.actor || "System"}</span>{" "}
                      <span className="text-[#9CA3AF]">{formatActivity(activity)}</span>
                    </p>
                    <p className="text-xs text-[#9CA3AF]">{activity.created_at || ""}</p>
                  </div>
                </div>
                <div className="text-xs px-2 py-1 rounded-full bg-[#1865c1]/20 text-[#1865c1]">
                  {activity.target_type || "system"}
                </div>
              </motion.div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
