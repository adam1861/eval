import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Upload, Sparkles, FileText, BarChart3, AlertTriangle, Brain, Flame } from "lucide-react";
import { Hero } from "../Hero";
import { StatCard, Card } from "../Card";
import { Button } from "../Button";
import { api, lmsApi, peekApiCache } from "../../utils/api";
import type { PlanLevel } from "../../auth/AuthContext";
import { Chip } from "../Chip";
import { useToast } from "../Toast";
import { Skeleton, SkeletonStatCard, SkeletonQuickAction, SkeletonPlanAction } from "../LoadingSkeleton";

interface TeacherDashboardProps {
  onNavigate: (page: string) => void;
  planLevel?: PlanLevel;
}

interface Stat {
  icon: any;
  label: string;
  value: string;
  trend?: { value: string; positive: boolean };
  iconColor: string;
}

export function TeacherDashboard({ onNavigate, planLevel = "free" }: TeacherDashboardProps) {
  const { showToast } = useToast();
  
  // Initialize from cache for instant display
  const cachedTests = peekApiCache<{ tests: any[] }>("/api/tests/my-tests").value;
  const cachedHealth = peekApiCache<any>("/api/classes/health").value;
  const cachedEngagement = peekApiCache<any>("/api/teacher/engagement").value;
  const lmsEnabled = planLevel === "school_advanced";
  const cachedLmsOverview = lmsEnabled ? peekApiCache<any>("/api/lms/teacher/overview").value : null;
  
  const initialStats = (): Stat[] => {
    if (!cachedTests?.tests) {
      return [
        { icon: FileText, label: "Tests Created", value: "...", iconColor: "#1865c1" },
        { icon: Sparkles, label: "Tests Processing", value: "...", iconColor: "#F97316" },
        { icon: FileText, label: "Tests Ready", value: "...", iconColor: "#22C55E" },
        { icon: BarChart3, label: "Avg. Student Score", value: "--", iconColor: "#1865c1" },
      ];
    }
    const tests = cachedTests.tests;
    const totalTests = tests.length;
    const readyTests = tests.filter((t: any) => (t.status || "").toLowerCase() === "ready").length;
    const processingTests = tests.filter((t: any) => (t.status || "").toLowerCase().startsWith("processing")).length;
    return [
      { icon: FileText, label: "Tests Created", value: String(totalTests), trend: { value: "", positive: true }, iconColor: "#1865c1" },
      { icon: Sparkles, label: "Tests Processing", value: String(processingTests), iconColor: "#F97316" },
      { icon: FileText, label: "Tests Ready", value: String(readyTests), iconColor: "#22C55E" },
      { icon: BarChart3, label: "Avg. Student Score", value: "--", trend: { value: "", positive: true }, iconColor: "#1865c1" },
    ];
  };
  
  const [stats, setStats] = useState<Stat[]>(initialStats);
  const [lmsOverview, setLmsOverview] = useState<any>(cachedLmsOverview);
  const [lmsLoading, setLmsLoading] = useState(lmsEnabled && !cachedLmsOverview);

  const [recentTests, setRecentTests] = useState<any[]>(() => {
    if (!cachedTests?.tests) return [];
    return cachedTests.tests.slice(-3).reverse().map((t: any) => ({
      title: t.title || "Untitled Test",
      status: (t.status || "").toLowerCase(),
      questions: t.questionLimit || t.limit || 0,
      date: t.createdAt || t.created_at || "",
    }));
  });
  const [processingBadge, setProcessingBadge] = useState<string | null>(null);
  const [classHealth, setClassHealth] = useState<any[]>(() => {
    if (!cachedHealth?.classes) return [];
    return Object.entries(cachedHealth.classes || {}).map(([id, row]: any) => ({
      id,
      name: row?.name || id,
      avgMastery: row?.avg_mastery,
      struggling: row?.struggling_percent,
      lastActive: row?.last_activity_at,
      students: row?.students,
    }));
  });
  const [weakConcepts, setWeakConcepts] = useState<any[]>([]);
  const [misconceptions, setMisconceptions] = useState<any[]>([]);
  const [testsAttention, setTestsAttention] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(!cachedTests);
  const [engagement, setEngagement] = useState<any>(cachedEngagement);

  useEffect(() => {
    const load = async () => {
      try {
        const my = await api<{ tests: any[] }>("/api/tests/my-tests");
        const tests = my.tests || [];

        const totalTests = tests.length;
        const readyTests = tests.filter(
          (t) => (t.status || "").toLowerCase() === "ready"
        ).length;
        const processingTests = tests.filter((t) =>
          (t.status || "").toLowerCase().startsWith("processing")
        ).length;

        const assignmentRes = await api<{ assignments: any[] }>(
          "/api/assignments/results"
        ).catch(() => ({ assignments: [] }));

        let percentSum = 0;
        let percentCount = 0;
        (assignmentRes.assignments || []).forEach((a: any) => {
          (a.results || []).forEach((r: any) => {
            if (typeof r.percent === "number") {
              percentSum += r.percent;
              percentCount += 1;
            }
          });
        });
        const avgScore =
          percentCount > 0 ? Math.round(percentSum / percentCount) : null;

        setStats([
          {
            icon: FileText,
            label: "Tests Created",
            value: String(totalTests),
            trend: { value: "", positive: true },
            iconColor: "#1865c1",
          },
          {
            icon: Sparkles,
            label: "Tests Processing",
            value: String(processingTests),
            iconColor: "#F97316",
          },
          {
            icon: FileText,
            label: "Tests Ready",
            value: String(readyTests),
            iconColor: "#22C55E",
          },
          {
            icon: BarChart3,
            label: "Avg. Student Score",
            value: avgScore != null ? `${avgScore}%` : "--",
            trend: { value: "", positive: true },
            iconColor: "#1865c1",
          },
        ]);

        // class health
        api<any>("/api/classes/health")
          .then((res) => {
            const list = Object.entries(res.classes || {}).map(([id, row]: any) => ({
              id,
              name: row?.name || id,
              avgMastery: row?.avg_mastery,
              struggling: row?.struggling_percent,
              lastActive: row?.last_activity_at,
              students: row?.students,
            }));
            setClassHealth(list);
          })
          .catch(() => setClassHealth([]));

        // insights
        let insightsConcepts: any[] = [];
        api<any>("/api/reports/insights")
          .then((res) => {
            insightsConcepts = res?.concept_mastery || [];
            setWeakConcepts(insightsConcepts);
            setMisconceptions(res?.misconceptions || []);
          })
          .catch(() => {
            insightsConcepts = [];
            setWeakConcepts([]);
            setMisconceptions([]);
          });

        // tests needing attention
        const attention = tests.filter((t) => {
          const status = String(t.status || "").toLowerCase();
          const qualityScore = t.quality?.quality_score;
          return status.startsWith("failed") || status.startsWith("pending") || (qualityScore != null && qualityScore < 70);
        });
        setTestsAttention(attention);

        // suggestions
        setTimeout(() => {
          const sugg: any[] = [];
          const weakest = (insightsConcepts || []).slice(0, 3);
          weakest.forEach((c: any) => {
            sugg.push({
              label: `Assign practice on ${c.concept}`,
              reason: `${c.avg_mastery}% mastery`,
              action: () => onNavigate("tests"),
            });
          });
          if (attention.length > 0) {
            sugg.push({
              label: "Review tests needing attention",
              reason: `${attention.length} test(s) pending/low quality`,
              action: () => onNavigate("tests"),
            });
          }
          setSuggestions(sugg);
        }, 100);

        if (processingTests > 0) {
          setProcessingBadge(
            `${processingTests} test${processingTests > 1 ? "s" : ""} processing`
          );
        } else {
          setProcessingBadge(null);
        }

        const latest = tests
          .slice(-3)
          .reverse()
          .map((t) => ({
            title: t.title || "Untitled Test",
            status: (t.status || "").toLowerCase(),
            questions: t.questionLimit || t.limit || 0,
            date: t.createdAt || t.created_at || "",
          }));
        setRecentTests(latest);
        const engagementRes = await api<any>("/api/teacher/engagement").catch(() => null);
        if (engagementRes) {
          setEngagement(engagementRes);
        }
      } catch {
        showToast("Failed to load dashboard data", "error");
      }
      setLoading(false);
    };

    load();
  }, []);

  useEffect(() => {
    if (!lmsEnabled) return;
    let mounted = true;
    setLmsLoading(!cachedLmsOverview);
    lmsApi<any>("/api/teacher/overview")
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

  const quickActions = [
    {
      title: "Quiz Studio",
      description: "Upload PDFs and generate adaptive quizzes with AI",
      icon: Sparkles,
      color: "#1865c1",
      action: () => onNavigate("studio"),
    },
    {
      title: "My Tests",
      description: "View and manage all your created tests",
      icon: FileText,
      color: "#1865c1",
      action: () => onNavigate("tests"),
    },
    {
      title: "Reports",
      description: "Analyze student performance and progress",
      icon: BarChart3,
      color: "#22C55E",
      action: () => onNavigate("reports"),
    },
  ];

  return (
    <div>
      <Hero
        title="Teaching Intelligence"
        description="See class health, misconceptions, and AI actions before you grade."
        primaryAction={{
          label: "Upload New Test",
          icon: Upload,
          onClick: () => onNavigate("studio"),
        }}
        badge={
          processingBadge
            ? { label: processingBadge, variant: "warning" }
            : undefined
        }
      />

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {loading ? (
          <>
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
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xl">LMS Snapshot</h3>
            <Chip variant="secondary" size="sm">School Advanced</Chip>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            <Card>
              <p className="text-sm text-[#94A3B8]">Active courses</p>
              <h3 className="text-2xl font-semibold mt-2">{lmsLoading ? "..." : (lmsOverview?.course_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Active classes this term.</p>
            </Card>
            <Card>
              <p className="text-sm text-[#94A3B8]">Assignments</p>
              <h3 className="text-2xl font-semibold mt-2">{lmsLoading ? "..." : (lmsOverview?.assignment_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Published across your courses.</p>
            </Card>
            <Card>
              <p className="text-sm text-[#94A3B8]">Submissions</p>
              <h3 className="text-2xl font-semibold mt-2">{lmsLoading ? "..." : (lmsOverview?.submission_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Waiting for review.</p>
            </Card>
          </div>
          <Card className="mt-6">
            <h3 className="text-lg font-semibold">LMS quick actions</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => onNavigate("lms-courses")}>Open courses</Button>
              <Button variant="secondary" onClick={() => onNavigate("lms-courses#assignments")}>View assignments</Button>
              <Button variant="secondary" onClick={() => onNavigate("lms-courses#groups")}>View groups</Button>
              <Button variant="secondary" onClick={() => onNavigate("lms-calendar")}>Calendar</Button>
            </div>
          </Card>
        </div>
      )}

      <Card className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xl">Class Engagement</h3>
          <Chip variant="info" size="sm">
            XP Signals
          </Chip>
        </div>
        {engagement ? (
          <div className="grid md:grid-cols-3 gap-4 text-sm text-[#475569]">
            <div>
              <p className="text-xs text-[#9CA3AF]">Students</p>
              <p className="text-2xl">{engagement.students || 0}</p>
            </div>
            <div>
              <p className="text-xs text-[#9CA3AF]">Avg XP/day</p>
              <p className="text-2xl">{engagement.avg_xp_per_day}</p>
            </div>
            <div>
              <p className="text-xs text-[#9CA3AF]">Streak participation</p>
              <p className="text-2xl">{engagement.streak_participation}</p>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-8 w-12" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-8 w-16" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-8 w-16" />
            </div>
          </div>
        )}
      </Card>

      {/* Class Health */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr,0.8fr] gap-6 mb-8">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Class Health</h3>
            <Chip variant="info" size="sm">AI Summary</Chip>
          </div>
          {loading ? (
            <div className="grid md:grid-cols-2 gap-3">
              {[1, 2].map((i) => (
                <div key={i} className="glass rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-5 w-24" />
                    <Skeleton className="h-5 w-12 rounded-full" />
                  </div>
                  <Skeleton className="h-3 w-20" />
                </div>
              ))}
            </div>
          ) : classHealth.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No classes yet. Create a class and assign a quiz.</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {classHealth.map((cls) => (
                <div key={cls.id} className="glass rounded-xl p-4">
                  <div className="flex items-center justify-between mb-1">
                    <p className="font-semibold">{cls.name || "Class"}</p>
                    <Chip variant={cls.avgMastery >= 75 ? "success" : cls.avgMastery >= 60 ? "warning" : "error"} size="sm">
                      {cls.avgMastery != null ? `${cls.avgMastery}%` : "--"}
                    </Chip>
                  </div>
                  <p className="text-xs text-[#9CA3AF]">At risk: {cls.struggling ?? 0}%</p>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Recent Misconceptions</h3>
            <AlertTriangle className="text-[#F97316]" size={18} />
          </div>
          {misconceptions.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No misconception signals yet.</p>
          ) : (
            <div className="space-y-2">
              {misconceptions.slice(0, 5).map((m: any) => (
                <div key={m.concept} className="flex items-center justify-between glass rounded-lg p-3">
                  <div>
                    <p className="text-sm font-semibold">{m.concept}</p>
                    <p className="text-xs text-[#9CA3AF]">{m.count} signals</p>
                  </div>
                  <Chip variant="warning" size="sm">{m.count}</Chip>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Weak Concepts + Suggestions */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.1fr,0.9fr] gap-6 mb-8">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Top Weak Concepts</h3>
            <Brain className="text-[#4169E1]" size={18} />
          </div>
          {weakConcepts.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No weak concepts yet. Assign a quiz to see mastery.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {weakConcepts.slice(0, 8).map((c: any) => (
                <Chip key={c.concept} variant="warning" size="sm">
                  {c.concept} ({c.avg_mastery}%)
                </Chip>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Suggested Actions</h3>
            <Flame className="text-[#F97316]" size={18} />
          </div>
          {suggestions.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No actions yet. Generate or assign a quiz to unlock recommendations.</p>
          ) : (
            <div className="space-y-3">
              {suggestions.map((s: any, idx: number) => (
                <div key={idx} className="glass rounded-lg p-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">{s.label}</p>
                    <p className="text-xs text-[#9CA3AF]">{s.reason}</p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={s.action || (() => onNavigate("tests"))}>
                    Go
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Quick Actions */}
      <div className="mb-8">
        <h3 className="text-xl mb-4">Quick Actions</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {quickActions.map((action, index) => {
            const Icon = action.icon;
            return (
              <motion.div
                key={action.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.1 }}
              >
                <Card hover onClick={action.action}>
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                    style={{
                      background: `${action.color}15`,
                    }}
                  >
                    <Icon size={24} style={{ color: action.color }} />
                  </div>
                  <h4 className="text-lg mb-2">{action.title}</h4>
                  <p className="text-sm text-[#9CA3AF] mb-4">
                    {action.description}
                  </p>
                  <Button variant="tertiary" size="sm">
                    Go to {action.title}
                  </Button>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Recent Tests */}
      <Card>
        <h3 className="text-xl mb-4">Recent Tests</h3>
        {recentTests.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">
            No tests yet. Create one in Quiz Studio.
          </p>
        ) : (
          <div className="space-y-3">
            {recentTests.map((test, index) => (
              <motion.div
                key={`${test.title}-${index}`}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.1 }}
                className="flex items-center justify-between p-4 rounded-xl hover:bg-[#1865c1]/10 transition-colors cursor-pointer"
              >
                <div>
                  <p className="mb-1">{test.title}</p>
                  <p className="text-sm text-[#9CA3AF]">
                    {test.questions} questions • {test.date}
                  </p>
                </div>
                <div
                  className={`px-3 py-1 rounded-full text-sm ${
                    test.status === "ready"
                      ? "bg-[#22C55E]/10 text-[#22C55E]"
                      : test.status.startsWith("processing") ||
                        test.status.startsWith("pending")
                      ? "bg-[#F97316]/10 text-[#F97316]"
                      : "bg-[#9CA3AF]/10 text-[#9CA3AF]"
                  }`}
                >
                  {test.status || "unknown"}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

