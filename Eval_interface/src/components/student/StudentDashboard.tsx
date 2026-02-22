
import { useEffect, useMemo, useState, type ElementType } from "react";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Flame,
  FolderOpen,
  GraduationCap,
  Lock,
  Play,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, peekApiCache } from "../../utils/api";
import type { PlanLevel } from "../../auth/AuthContext";
import { Skeleton } from "../LoadingSkeleton";
import { useToast } from "../Toast";

const C = {
  ink: "#0b1120",
  violet: "#5b5ef4",
  violetMid: "#7b7ef7",
  violetTint: "#ebebff",
  cyan: "#0ecfcf",
  amber: "#f5a623",
  success: "#22d17a",
  rose: "#f0546a",
  cloud: "#f4f6fb",
  border: "#e8eaf0",
  muted: "#71829f",
};

const SWATCHES = [
  { name: "Ink", hex: "#0b1120" },
  { name: "Midnight", hex: "#162040" },
  { name: "AI Violet", hex: "#5b5ef4" },
  { name: "Violet Mid", hex: "#7b7ef7" },
  { name: "Violet Tint", hex: "#ebebff" },
  { name: "Prog. Cyan", hex: "#0ecfcf" },
  { name: "Rwd. Amber", hex: "#f5a623" },
  { name: "Success", hex: "#22d17a" },
  { name: "Alert Rose", hex: "#f0546a" },
  { name: "Cloud Base", hex: "#f4f6fb" },
];

type StatCardProps = {
  icon: ElementType;
  label: string;
  value: string;
  hint: string;
  accent: string;
  progress: number;
  hintTone?: string;
};

function SectionHeader({
  label,
  action,
  onAction,
  locked,
}: {
  label: string;
  action?: string;
  onAction?: () => void;
  locked?: boolean;
}) {
  return (
    <div className="mb-5 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span className="h-0.5 w-4 rounded-full" style={{ background: C.violet }} />
        <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "#7c8ead" }}>
          {label}
        </p>
      </div>
      {action && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1 text-sm font-semibold transition-opacity hover:opacity-75"
          style={{ color: C.violet }}
        >
          {action}
          {locked ? <Lock size={14} /> : <ArrowRight size={14} />}
        </button>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, hint, accent, progress, hintTone }: StatCardProps) {
  return (
    <motion.article
      whileHover={{ y: -4, boxShadow: `0 16px 36px ${accent}1f` }}
      transition={{ type: "spring", stiffness: 370, damping: 28 }}
      className="rounded-3xl border bg-white p-6 md:p-7"
      style={{
        borderColor: C.border,
        borderTopColor: accent,
        borderTopWidth: 3,
      }}
    >
      <div
        className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl"
        style={{ background: `${accent}16` }}
      >
        <Icon size={22} style={{ color: accent }} />
      </div>
      <p className="text-5xl font-extrabold tracking-tight md:text-[54px]" style={{ color: C.ink }}>
        {value}
      </p>
      <p className="mt-1 text-2xl font-semibold md:text-[30px]" style={{ color: C.muted }}>
        {label}
      </p>
      <span
        className="mt-4 inline-flex rounded-xl px-3 py-1 text-lg font-semibold md:text-2xl"
        style={{ background: `${hintTone || accent}12`, color: hintTone || accent }}
      >
        {hint}
      </span>
      <div className="mt-6 h-1.5 rounded-full" style={{ background: C.border }}>
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${progress}%`, background: accent }} />
      </div>
    </motion.article>
  );
}

interface StudentDashboardProps {
  onNavigate: (page: string) => void;
  onStartTest: (assignmentId: string) => void;
  onStartPractice?: (testId: string) => void;
  planLevel?: PlanLevel;
}

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toPercent = (value: unknown, fallback = 0) => {
  const parsed = toNumber(value, fallback);
  if (parsed < 0) return 0;
  if (parsed > 100) return 100;
  return parsed;
};

export function StudentDashboard({
  onNavigate,
  onStartTest,
  onStartPractice,
  planLevel = "free",
}: StudentDashboardProps) {
  const { showToast } = useToast();

  const cachedOverview = peekApiCache<any>("/api/student/overview").value;
  const cachedPlan = peekApiCache<{ actions: any[] }>("/api/student/plan").value;
  const hasCachedData = Boolean(cachedOverview || cachedPlan);

  const [overview, setOverview] = useState<any>(cachedOverview);
  const [actions, setActions] = useState<any[]>(cachedPlan?.actions || []);
  const [loading, setLoading] = useState(!hasCachedData);
  const [chartRange, setChartRange] = useState<"Week" | "Month" | "Year">("Week");

  const isSchoolPlan = planLevel === "school";
  const hasInsights = planLevel === "pro" || planLevel === "school";

  useEffect(() => {
    const load = async () => {
      if (!hasCachedData) setLoading(true);
      try {
        const [overviewRes, planRes] = await Promise.all([
          api<any>("/api/student/overview"),
          api<any>("/api/student/plan"),
        ]);
        setOverview(overviewRes);
        setActions(planRes?.actions || []);
      } catch (err: any) {
        showToast(err?.message || "Failed to load dashboard data", "error");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [hasCachedData, showToast]);

  const studentName =
    overview?.student?.full_name || overview?.user?.full_name || overview?.full_name || "Student";
  const firstName = String(studentName).split(" ")[0] || "Student";

  const mastery = overview?.mastery || {};
  const gamification = overview?.gamification || {};
  const streak = gamification?.streak || overview?.streak || {};

  const streakDays = toNumber(streak?.current_streak ?? overview?.streak_days, 7);
  const xpTotal = toNumber(gamification?.xp_total ?? overview?.xp_total, 2340);
  const xpLevel = toNumber(gamification?.level ?? overview?.level, Math.max(1, Math.floor(xpTotal / 700) + 1));

  const overallMastery = toPercent(mastery?.overall, 74);
  const testsCompleted = toNumber(gamification?.quizzes_completed ?? overview?.quizzes_completed, 12);
  const exercisesDone = toNumber(gamification?.exercises_completed ?? overview?.exercises_completed, 48);
  const pendingTests = toNumber(overview?.pending_count ?? overview?.pending, 3);

  const safePendingTests = Math.max(0, pendingTests);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const openReports = () => {
    if (!hasInsights) {
      showToast("Reports are available on Pro and School plans.", "info");
      onNavigate("subscription");
      return;
    }
    onNavigate("reports");
  };

  const openProgress = () => {
    if (!hasInsights) {
      showToast("Progress insights are available on Pro and School plans.", "info");
      onNavigate("subscription");
      return;
    }
    onNavigate("weaknesses");
  };

  const openPrimaryTests = () => {
    if (isSchoolPlan) {
      const assignmentId = String(
        overview?.next_assignment_id || overview?.next_assignment?.id || "",
      ).trim();
      if (assignmentId) {
        onStartTest(assignmentId);
        return;
      }
      onNavigate("assigned");
      return;
    }
    onNavigate("tests");
  };

  const openPractice = () => {
    const testId = String(overview?.continue?.test_id || "").trim();
    if (testId && onStartPractice) {
      onStartPractice(testId);
      return;
    }
    onNavigate("tests");
  };

  const weekBase = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weeklyFromApi = Array.isArray(overview?.weekly_performance) ? overview.weekly_performance : [];
  const baseChartData = weekBase.map((day, index) => ({
    day,
    score: toNumber(weeklyFromApi[index]?.score, [64, 76, 70, 84, 74, 58, 82][index]),
    sessions: toNumber(weeklyFromApi[index]?.sessions, [3, 4, 2, 5, 4, 1, 4][index]),
  }));

  const chartData = useMemo(() => {
    if (chartRange === "Week") {
      return baseChartData;
    }
    if (chartRange === "Month") {
      return baseChartData.map((entry, index) => ({
        ...entry,
        score: Math.round(entry.score * 0.82 + index),
        sessions: Math.max(1, Math.round(entry.sessions * 1.1)),
      }));
    }
    return baseChartData.map((entry, index) => ({
      ...entry,
      score: Math.round(entry.score * 0.9 + (index % 3)),
      sessions: Math.max(1, Math.round(entry.sessions * 0.9)),
    }));
  }, [baseChartData, chartRange]);

  const subjectRows = useMemo(() => {
    const source = Array.isArray(overview?.subjects)
      ? overview.subjects
      : Array.isArray(overview?.learning_path)
        ? overview.learning_path
        : [];

    const fallback = [
      { name: "Mathematics", subtitle: "Algebra - Boost mastery", mastery: 82, icon: GraduationCap, color: C.violet },
      { name: "Sciences", subtitle: "Biology - 2 pending", mastery: 61, icon: Sparkles, color: C.cyan },
      { name: "History", subtitle: "Contemporary - Focus area", mastery: 44, icon: FileText, color: C.amber },
      { name: "Languages", subtitle: "English - Strong", mastery: 91, icon: Star, color: C.success },
    ];

    if (source.length === 0) {
      return fallback;
    }

    const palette = [
      { icon: GraduationCap, color: C.violet },
      { icon: Sparkles, color: C.cyan },
      { icon: FileText, color: C.amber },
      { icon: Star, color: C.success },
    ];

    return source.slice(0, 6).map((subject: any, index: number) => {
      const picked = palette[index % palette.length];
      return {
        name: subject?.name || subject?.subject || "Subject",
        subtitle: subject?.subtitle || subject?.chapter || subject?.topic || "Focus area",
        mastery: toPercent(subject?.mastery ?? subject?.progress, 0),
        icon: picked.icon,
        color: picked.color,
      };
    });
  }, [overview?.learning_path, overview?.subjects]);

  const recentActivity = useMemo(() => {
    const rows = Array.isArray(overview?.recent_activity)
      ? overview.recent_activity
      : Array.isArray(overview?.recent)
        ? overview.recent
        : [];

    if (rows.length === 0) {
      return [
        {
          id: "a1",
          title: "Algebra - Chapter 4 Quiz",
          subtitle: "Mathematics",
          tag: "18 / 20",
          tagColor: C.success,
          time: "2h ago",
          status: "done",
        },
        {
          id: "a2",
          title: "Cell Biology Exercise",
          subtitle: "Sciences",
          tag: "11 / 20",
          tagColor: C.amber,
          time: "Yesterday",
          status: "done",
        },
        {
          id: "a3",
          title: "WW2 Assessment",
          subtitle: "History - Assigned",
          tag: "Due in 2 days",
          tagColor: C.rose,
          time: "Now",
          status: "pending",
        },
        {
          id: "a4",
          title: "Advanced Grammar Module",
          subtitle: "Languages - Unlock at Level 5",
          tag: "Locked",
          tagColor: C.muted,
          time: "-",
          status: "locked",
        },
      ];
    }

    return rows.slice(0, 5).map((item: any, index: number) => {
      const completed = Boolean(item?.completed || item?.score || item?.status === "completed");
      const locked = Boolean(item?.locked || item?.status === "locked");
      const pending = !completed && !locked;

      return {
        id: String(item?.id || item?.activity_id || index),
        title: item?.title || item?.name || "Learning activity",
        subtitle: item?.subject || item?.type || "Practice",
        tag: item?.score ? String(item.score) : pending ? "Pending" : "",
        tagColor: completed ? C.success : pending ? C.amber : C.muted,
        time: item?.time_ago || item?.date || "",
        status: completed ? "done" : locked ? "locked" : "pending",
      };
    });
  }, [overview?.recent, overview?.recent_activity]);

  const recommendations = useMemo(() => {
    const fromOverview = Array.isArray(overview?.recommendations) ? overview.recommendations : [];
    const fromPlan = actions.filter((action: any) => String(action?.type).toLowerCase().includes("recommend"));
    const source = fromOverview.length > 0 ? fromOverview : fromPlan;

    const fallback = [
      {
        badge: "AI TUTOR",
        title: "Strengthen Cell Division Concepts",
        text: "Your biology quiz reveals gaps in meiosis. A focused AI guided session is ready for you.",
        time: "~15 min",
        accent: C.violet,
      },
      {
        badge: "EXERCISE SET",
        title: "Algebra: Quadratic Equations",
        text: "Complete 8 medium questions to improve speed and unlock your next mastery badge.",
        time: "~20 min",
        accent: C.cyan,
      },
      {
        badge: "WEEKLY CHALLENGE",
        title: "Grammar Championship - Round 3",
        text: "You are ranked 2nd in class. Top 3 earns a bonus. 18 hours left.",
        time: "Ends in 18h",
        accent: C.amber,
      },
    ];

    if (source.length === 0) {
      return fallback;
    }

    return source.slice(0, 3).map((item: any, index: number) => {
      const palette = [C.violet, C.cyan, C.amber][index % 3];
      return {
        badge: String(item?.badge || item?.type || "RECOMMENDATION").toUpperCase(),
        title: item?.title || "Learning recommendation",
        text: item?.description || "A focused activity has been prepared based on your latest progress.",
        time: item?.duration || "~15 min",
        accent: palette,
      };
    });
  }, [actions, overview?.recommendations]);

  const quickActions = [
    {
      id: "practice/courses",
      label: "Browse Courses",
      subtitle: `${Math.max(1, subjectRows.length)} available`,
      icon: FolderOpen,
      accent: C.violet,
      onClick: () => onNavigate("practice/courses"),
    },
    {
      id: "tests",
      label: "Take a Test",
      subtitle: isSchoolPlan ? `${safePendingTests || 3} assigned` : "Practice and assigned",
      icon: ClipboardCheck,
      accent: C.rose,
      onClick: openPrimaryTests,
    },
    {
      id: "Evalbot",
      label: "Ask EvalBot",
      subtitle: "AI assistant",
      icon: Bot,
      accent: C.violet,
      onClick: () => onNavigate("Evalbot"),
    },
    {
      id: "reports",
      label: "View Reports",
      subtitle: hasInsights ? "Full analytics" : "Upgrade to unlock",
      icon: BarChart3,
      accent: C.cyan,
      locked: !hasInsights,
      onClick: openReports,
    },
    {
      id: "weaknesses",
      label: "Challenges",
      subtitle: hasInsights ? "Focus areas" : "Upgrade to unlock",
      icon: Trophy,
      accent: C.amber,
      locked: !hasInsights,
      onClick: openProgress,
    },
  ];

  return (
    <div className="space-y-8 pb-12">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden rounded-[32px] border border-[#263872] shadow-[0_22px_56px_rgba(15,23,42,0.18)]"
      >
        <div className="grid md:grid-cols-[1fr_340px]">
          <div
            className="relative overflow-hidden px-7 py-8 md:px-10 md:py-10"
            style={{ background: "linear-gradient(115deg, #0b1120 0%, #18295a 58%, #2d3578 100%)" }}
          >
            <div
              className="absolute right-[-120px] top-[-110px] h-[360px] w-[360px] rounded-full border border-white/10"
              aria-hidden="true"
            />
            <span
              className="relative z-10 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-wider"
              style={{ background: "rgba(91, 94, 244, 0.18)", borderColor: "rgba(91, 94, 244, 0.45)", color: C.violetTint }}
            >
              <span className="h-1.5 w-1.5 rounded-full animate-pulse" style={{ background: C.violet }} />
              AI Tutor Active
            </span>
            <h1 className="relative z-10 mt-6 text-4xl font-extrabold leading-tight text-white md:text-6xl">
              {greeting}, <span style={{ color: C.cyan }}>{firstName}.</span>
              <br />
              Ready to learn?
            </h1>
            <p className="relative z-10 mt-5 max-w-2xl text-lg leading-relaxed md:text-2xl" style={{ color: "#a6b3cd" }}>
              Your AI tutor has analyzed your recent sessions and prepared personalized focus areas to maximize your
              mastery today.
            </p>
            <div className="relative z-10 mt-8 flex flex-wrap gap-3">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={openPrimaryTests}
                className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-base font-bold text-white shadow-lg md:text-2xl"
                style={{ background: `linear-gradient(135deg, ${C.violet}, ${C.violetMid})` }}
              >
                <ClipboardCheck size={18} />
                {isSchoolPlan ? "View Assigned Tests" : "Take a Test"}
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={openPractice}
                className="inline-flex items-center gap-2 rounded-2xl border px-5 py-3 text-base font-bold text-white backdrop-blur-sm md:text-2xl"
                style={{ borderColor: "rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.08)" }}
              >
                <Play size={18} />
                Start Practice
              </motion.button>
            </div>
          </div>

          <div className="flex items-center justify-center bg-[#f2f4fa] p-8 md:p-10">
            <div className="flex flex-col items-center gap-6 text-center">
              <div
                className="flex h-36 w-36 items-center justify-center rounded-full border-2"
                style={{
                  borderColor: "#f0d8a8",
                  background: "linear-gradient(145deg, #f8ecd3, #f5e2be)",
                  boxShadow: "0 16px 34px rgba(245, 166, 35, 0.22)",
                }}
              >
                <div className="flex flex-col items-center">
                  <Flame size={30} style={{ color: C.amber }} />
                  <p className="mt-1 text-4xl font-extrabold" style={{ color: C.amber }}>
                    {streakDays}
                  </p>
                  <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#b89a66" }}>
                    Day Streak
                  </p>
                </div>
              </div>
              <span
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-base font-bold md:text-xl"
                style={{ background: C.violetTint, borderColor: "#cad0ff", color: C.violet }}
              >
                <Star size={13} />
                Level {xpLevel} - {xpTotal.toLocaleString()} XP
              </span>
            </div>
          </div>
        </div>
      </motion.section>

      <section className="rounded-[28px] border border-[#0e1a37] bg-[#07122d] px-5 py-6 text-white shadow-[0_18px_44px_rgba(2,8,28,0.35)] md:px-7">
        <div className="mb-4 flex items-center gap-3">
          <p className="text-xs font-bold uppercase tracking-widest text-[#6f7f9b]">Visual identity palette - Efaix Eval</p>
          <span className="h-px flex-1 bg-[#1f2a4e]" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-10">
          {SWATCHES.map((swatch) => (
            <div key={swatch.hex}>
              <div className="mb-2 h-16 rounded-2xl border border-white/10" style={{ background: swatch.hex }} />
              <p className="text-xs font-semibold" style={{ color: "#9ba9c5" }}>
                {swatch.name}
              </p>
              <p className="text-xs" style={{ color: "#7f8da9" }}>
                {swatch.hex}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader label="Overview" action="All reports" onAction={openReports} locked={!hasInsights} />
        {loading ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-[260px] rounded-3xl" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <StatCard
              icon={CheckCircle2}
              label="Overall Mastery"
              value={`${overallMastery}%`}
              hint="+8% this month"
              hintTone={C.success}
              accent={C.violet}
              progress={overallMastery}
            />
            <StatCard
              icon={FileText}
              label="Tests Completed"
              value={String(testsCompleted)}
              hint="+3 this week"
              hintTone={C.success}
              accent={C.cyan}
              progress={Math.min(100, toPercent((testsCompleted / 20) * 100, 0))}
            />
            <StatCard
              icon={Sparkles}
              label="Exercises Done"
              value={String(exercisesDone)}
              hint="+12 today"
              accent={C.amber}
              progress={Math.min(100, toPercent((exercisesDone / 60) * 100, 0))}
            />
            <StatCard
              icon={Clock}
              label="Pending Tests"
              value={String(safePendingTests)}
              hint={safePendingTests > 0 ? "Due this week" : "No pending tests"}
              accent={C.rose}
              progress={safePendingTests > 0 ? 30 + Math.min(50, safePendingTests * 12) : 0}
            />
          </div>
        )}
      </section>

      <section className="rounded-3xl border bg-white" style={{ borderColor: C.border }}>
        <div className="flex items-center justify-between border-b px-6 py-5 md:px-7" style={{ borderColor: C.border }}>
          <h3 className="text-[28px] font-extrabold" style={{ color: C.ink }}>
            My Learning Path
          </h3>
          <span
            className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-lg font-bold md:text-xl"
            style={{ background: C.violetTint, color: C.violet }}
          >
            <BarChart3 size={12} />
            Beginner
          </span>
        </div>
        <div className="space-y-1 px-5 py-3 md:px-7 md:py-4">
          {loading ? (
            <>
              {[0, 1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-16 rounded-2xl" />
              ))}
            </>
          ) : (
            subjectRows.map((subject) => (
              <motion.button
                key={subject.name}
                type="button"
                whileHover={{ x: 4 }}
                onClick={() => onNavigate("practice/courses")}
                className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-4 rounded-2xl px-2 py-3 text-left transition-colors hover:bg-[#f7f9ff]"
              >
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-2xl"
                  style={{ background: `${subject.color}18` }}
                >
                  <subject.icon size={20} style={{ color: subject.color }} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-2xl font-bold md:text-4xl" style={{ color: C.ink }}>
                    {subject.name}
                  </p>
                  <p className="truncate text-lg md:text-2xl" style={{ color: C.muted }}>
                    {subject.subtitle}
                  </p>
                </div>
                <div className="w-28 shrink-0 text-right">
                  <p className="text-xl font-bold md:text-3xl" style={{ color: C.ink }}>
                    {subject.mastery}%
                  </p>
                  <div className="mt-1 h-1.5 rounded-full" style={{ background: C.border }}>
                    <div className="h-full rounded-full" style={{ width: `${subject.mastery}%`, background: subject.color }} />
                  </div>
                </div>
              </motion.button>
            ))
          )}
        </div>
        <div className="px-5 pb-5 md:px-7 md:pb-7">
          <motion.button
            type="button"
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            onClick={openPractice}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-xl font-bold text-white md:text-3xl"
            style={{ background: C.ink }}
          >
            <Play size={16} />
            Start Practice Session
          </motion.button>
        </div>
      </section>

      <section className="rounded-3xl border bg-white" style={{ borderColor: C.border }}>
        <div className="flex items-center justify-between border-b px-6 py-5 md:px-7" style={{ borderColor: C.border }}>
          <h3 className="text-[28px] font-extrabold" style={{ color: C.ink }}>
            Recent Activity
          </h3>
          <button type="button" onClick={openReports} className="text-lg font-bold md:text-2xl" style={{ color: C.violet }}>
            See all
          </button>
        </div>
        <div className="space-y-2 px-5 py-4 md:px-7 md:py-5">
          {loading ? (
            <>
              {[0, 1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-16 rounded-2xl" />
              ))}
            </>
          ) : (
            recentActivity.map((item) => {
              const iconColor = item.status === "done" ? C.success : item.status === "locked" ? C.muted : C.amber;
              const iconNode =
                item.status === "done" ? (
                  <CheckCircle2 size={16} style={{ color: iconColor }} />
                ) : item.status === "locked" ? (
                  <Lock size={16} style={{ color: iconColor }} />
                ) : (
                  <Clock size={16} style={{ color: iconColor }} />
                );

              return (
                <motion.div
                  key={item.id}
                  whileHover={{ x: 4 }}
                  className="grid grid-cols-[auto_1fr_auto] items-start gap-3 rounded-2xl px-2 py-3 transition-colors hover:bg-[#f7f9ff]"
                >
                  <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full" style={{ background: `${iconColor}1a` }}>
                    {iconNode}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-2xl font-bold md:text-4xl" style={{ color: C.ink }}>
                      {item.title}
                    </p>
                    <p className="truncate text-lg md:text-2xl" style={{ color: C.muted }}>
                      {item.subtitle}
                    </p>
                    {item.tag && (
                      <span
                        className="mt-1 inline-flex rounded-xl px-2.5 py-0.5 text-sm font-bold md:text-xl"
                        style={{ background: `${item.tagColor}14`, color: item.tagColor }}
                      >
                        {item.tag}
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 text-lg md:text-2xl" style={{ color: C.muted }}>
                    {item.time}
                  </span>
                </motion.div>
              );
            })
          )}
        </div>
      </section>

      <section>
        <SectionHeader label="Mastery Progress" />
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl border bg-white p-6 md:p-7"
          style={{ borderColor: C.border }}
        >
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-[30px] font-extrabold" style={{ color: C.ink }}>
              Weekly Performance
            </h3>
            <div className="inline-flex items-center gap-1 rounded-2xl p-1" style={{ background: C.cloud }}>
              {(["Week", "Month", "Year"] as const).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setChartRange(range)}
                  className="rounded-xl px-4 py-1.5 text-lg font-bold transition-all md:text-2xl"
                  style={
                    chartRange === range
                      ? { background: "#ffffff", color: C.violet, boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }
                      : { color: "#7f8da8" }
                  }
                >
                  {range}
                </button>
              ))}
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={chartRange} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chartData} barGap={6} barCategoryGap="24%">
                  <CartesianGrid vertical={false} stroke={C.border} />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#7687a5" }} />
                  <YAxis hide />
                  <RechartsTooltip
                    cursor={{ fill: `${C.violet}0f` }}
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${C.border}`,
                      boxShadow: "0 8px 24px rgba(15,23,42,0.1)",
                      fontSize: 12,
                    }}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="score" name="Score" fill={C.violet} radius={[7, 7, 0, 0]} />
                  <Bar dataKey="sessions" name="Sessions" fill={C.cyan} radius={[7, 7, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </section>

      <section>
        <SectionHeader label="AI Recommendations" action="View all" onAction={() => onNavigate("Evalbot")} />
        <div className="grid gap-5 md:grid-cols-2">
          {recommendations.map((recommendation, index) => (
            <motion.article
              key={`${recommendation.title}-${index}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.07 }}
              whileHover={{ y: -4, boxShadow: `0 14px 32px ${recommendation.accent}22` }}
              className="rounded-3xl border bg-white p-6 md:p-7"
              style={{
                borderColor: C.border,
                borderTopColor: recommendation.accent,
                borderTopWidth: 3,
              }}
            >
              <span
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-black uppercase tracking-wider"
                style={{ background: `${recommendation.accent}16`, color: recommendation.accent }}
              >
                <Sparkles size={11} />
                {recommendation.badge}
              </span>
              <h4 className="mt-4 text-3xl font-extrabold leading-tight md:text-[42px]" style={{ color: C.ink }}>
                {recommendation.title}
              </h4>
              <p className="mt-2 text-lg leading-relaxed md:text-2xl" style={{ color: C.muted }}>
                {recommendation.text}
              </p>
              <div className="mt-4 flex items-center gap-2 text-sm font-semibold md:text-xl" style={{ color: C.muted }}>
                <Clock size={14} />
                {recommendation.time}
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader label="Quick Actions" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((action) => (
            <motion.button
              key={action.id}
              type="button"
              whileHover={{ y: -4, boxShadow: `0 12px 26px ${action.accent}24` }}
              whileTap={{ scale: 0.98 }}
              onClick={action.onClick}
              className="rounded-2xl border bg-white p-4 text-left"
              style={{ borderColor: C.border }}
            >
              <div className="mb-3 flex items-start justify-between">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-2xl"
                  style={{ background: `${action.accent}16` }}
                >
                  <action.icon size={20} style={{ color: action.accent }} />
                </div>
                {action.locked && <Lock size={14} style={{ color: C.muted }} />}
              </div>
              <p className="text-2xl font-extrabold leading-tight md:text-[32px]" style={{ color: C.ink }}>
                {action.label}
              </p>
              <p className="mt-1 text-lg md:text-2xl" style={{ color: C.muted }}>
                {action.subtitle}
              </p>
            </motion.button>
          ))}
        </div>
      </section>
    </div>
  );
}
