
import { useEffect, useMemo, useState, type CSSProperties, type ElementType, type ReactNode } from "react";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Flame,
  GraduationCap,
  Lock,
  Play,
  Sparkles,
  Star,
  Timer,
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
import type { PlanLevel } from "../../auth/AuthContext";
import { api, peekApiCache } from "../../utils/api";
import { Skeleton } from "../LoadingSkeleton";
import { useToast } from "../Toast";

const C = {
  ink: "#0b1120",
  midnight: "#162040",
  violet: "#5b5ef4",
  violetMid: "#7b7ef7",
  violetTint: "#ebebff",
  cyan: "#05A4FF",
  amber: "#f5a623",
  success: "#22d17a",
  rose: "#f0546a",
  cloud: "#f4f6fb",
  border: "#e8eaf0",
  textMuted: "#6b7c98",
};

const SWATCHES = [
  { name: "Ink", hex: "#0b1120" },
  { name: "Midnight", hex: "#162040" },
  { name: "AI Violet", hex: "#5b5ef4" },
  { name: "Violet Mid", hex: "#7b7ef7" },
  { name: "Violet Tint", hex: "#ebebff" },
  { name: "Prog. Cyan", hex: "#05A4FF" },
  { name: "Rwd. Amber", hex: "#f5a623" },
  { name: "Success", hex: "#22d17a" },
  { name: "Alert Rose", hex: "#f0546a" },
  { name: "Cloud Base", hex: "#f4f6fb" },
];

function toNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampPct(value: unknown, fallback = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

function PageSection({ children }: { children: ReactNode }) {
  return <section className="space-y-4">{children}</section>;
}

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
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span className="h-0.5 w-4 rounded-full" style={{ background: C.violet }} />
        <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "#7c8ead" }}>
          {label}
        </p>
      </div>
      {action ? (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1 text-sm font-semibold transition-opacity hover:opacity-70"
          style={{ color: C.violet }}
        >
          {action} {locked ? <Lock size={14} /> : <ArrowRight size={14} />}
        </button>
      ) : null}
    </div>
  );
}

function Surface({
  children,
  className = "",
  hover = true,
  style,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  style?: CSSProperties;
}) {
  return (
    <motion.div
      whileHover={hover ? { y: -2, boxShadow: "0 18px 44px rgba(15, 23, 42, 0.10)" } : undefined}
      transition={{ type: "tween", duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
      className={`rounded-[42px] border bg-white/90 backdrop-blur-md ${className}`}
      style={{ borderColor: C.border, ...style }}
    >
      {children}
    </motion.div>
  );
}

function ActionButton({
  variant,
  icon: Icon,
  children,
  onClick,
  className = "",
}: {
  variant: "primary" | "secondary" | "ghost" | "dark";
  icon: ElementType;
  children: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  const base =
    "inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F7FB]";

  const styles: Record<"primary" | "secondary" | "ghost" | "dark", CSSProperties> = {
    primary: {
      background: `linear-gradient(135deg, ${C.violet} 0%, ${C.violetMid} 100%)`,
      color: "white",
      boxShadow: "0 18px 40px rgba(91, 94, 244, 0.22)",
    },
    secondary: {
      background: "rgba(255,255,255,0.08)",
      color: "rgba(255,255,255,0.92)",
      border: "1px solid rgba(255,255,255,0.18)",
    },
    ghost: {
      background: "rgba(255,255,255,0.12)",
      color: "rgba(235, 235, 255, 0.92)",
      border: "1px solid rgba(255,255,255,0.14)",
    },
    dark: {
      background: C.ink,
      color: "white",
      boxShadow: "0 18px 40px rgba(11, 17, 32, 0.18)",
    },
  };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -1, scale: 1.01 }}
      whileTap={{ scale: 0.98 }}
      className={`${base} ${className}`}
      style={styles[variant]}
    >
      <Icon size={18} />
      {children}
    </motion.button>
  );
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="relative inline-flex items-center gap-1 rounded-full p-1" style={{ background: C.cloud }}>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className="relative rounded-full px-3 py-1 text-xs font-bold"
            style={active ? { color: C.violet } : { color: "#7f8da8" }}
          >
            {active ? (
              <motion.span
                layoutId="segmented-indicator"
                className="absolute inset-0 rounded-full"
                style={{ background: "white", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }}
              />
            ) : null}
            <span className="relative z-10">{opt}</span>
          </button>
        );
      })}
    </div>
  );
}

function StatTile({
  icon: Icon,
  accent,
  value,
  label,
  sub,
  progress,
}: {
  icon: ElementType;
  accent: string;
  value: string;
  label: string;
  sub: string;
  progress: number;
}) {
  return (
    <Surface
      className="relative overflow-hidden p-6"
      style={{
        boxShadow: "0 14px 34px rgba(15, 23, 42, 0.06)",
      }}
    >
      <div
        className="absolute left-7 right-7 top-4 h-1.5 rounded-full"
        style={{ background: `linear-gradient(90deg, ${accent}, ${accent}aa)` }}
        aria-hidden="true"
      />
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-4xl font-extrabold tracking-tight" style={{ color: C.ink }}>
            {value}
          </p>
          <p className="mt-1 text-sm font-semibold" style={{ color: C.textMuted }}>
            {label}
          </p>
          <span
            className="mt-3 inline-flex rounded-full px-3 py-1 text-xs font-bold"
            style={{ background: `${accent}14`, color: accent }}
          >
            {sub}
          </span>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ background: `${accent}18` }}>
          <Icon size={20} style={{ color: accent }} />
        </div>
      </div>
      <div className="mt-5 h-1.5 rounded-full" style={{ background: C.border }}>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${Math.max(0, Math.min(100, progress))}%`, background: accent }}
        />
      </div>
    </Surface>
  );
}

interface StudentDashboardProps {
  onNavigate: (page: string) => void;
  onStartTest: (assignmentId: string) => void;
  onStartPractice?: (testId: string) => void;
  planLevel?: PlanLevel;
}
export function StudentDashboard({ onNavigate, onStartTest, onStartPractice, planLevel = "free" }: StudentDashboardProps) {
  const { showToast } = useToast();

  const cachedOverview = peekApiCache<any>("/api/student/overview").value;
  const cachedPlan = peekApiCache<{ actions: any[] }>("/api/student/plan").value;
  const hasCachedData = Boolean(cachedOverview || cachedPlan);

  const [overview, setOverview] = useState<any>(cachedOverview);
  const [loading, setLoading] = useState(!hasCachedData);
  const [chartRange, setChartRange] = useState<"Week" | "Month" | "Year">("Week");
  const [showPalette, setShowPalette] = useState(false);

  const isSchoolPlan = planLevel === "school";
  const hasInsights = planLevel === "pro" || planLevel === "school";

  useEffect(() => {
    const load = async () => {
      if (!hasCachedData) setLoading(true);
      try {
        const [overviewRes] = await Promise.all([
          api<any>("/api/student/overview"),
          api<any>("/api/student/plan").catch(() => null),
        ]);
        setOverview(overviewRes);
      } catch (err: any) {
        showToast(err?.message || "Failed to load dashboard data", "error");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [hasCachedData, showToast]);

  const studentName = overview?.student?.full_name || overview?.user?.full_name || overview?.full_name || "Student";
  const firstName = String(studentName).split(" ")[0] || "Student";

  const mastery = overview?.mastery || {};
  const gamification = overview?.gamification || {};
  const streak = gamification?.streak || overview?.streak || {};

  const overallMastery = clampPct(mastery?.overall, 74);
  const testsCompleted = toNumber(gamification?.quizzes_completed ?? overview?.quizzes_completed, 12);
  const exercisesDone = toNumber(gamification?.exercises_completed ?? overview?.exercises_completed, 48);
  const pendingTests = Math.max(0, toNumber(overview?.pending_count ?? overview?.pending, 3));

  const streakDays = Math.max(0, toNumber(streak?.current_streak ?? overview?.streak_days, 7));
  const xpTotal = Math.max(0, toNumber(gamification?.xp_total ?? overview?.xp_total, 2340));
  const xpLevel = Math.max(1, toNumber(gamification?.level ?? overview?.level, Math.floor(xpTotal / 700) + 1));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const goReports = () => {
    if (!hasInsights) {
      showToast("Reports are available on Pro and School plans.", "info");
      onNavigate("subscription");
      return;
    }
    onNavigate("reports");
  };

  const goProgress = () => {
    if (!hasInsights) {
      showToast("Progress insights are available on Pro and School plans.", "info");
      onNavigate("subscription");
      return;
    }
    onNavigate("weaknesses");
  };

  const goPrimary = () => {
    if (isSchoolPlan) {
      const assignmentId = String(overview?.next_assignment_id || overview?.next_assignment?.id || "").trim();
      if (assignmentId) {
        onStartTest(assignmentId);
        return;
      }
      onNavigate("assigned");
      return;
    }
    onNavigate("tests");
  };

  const goPractice = () => {
    const testId = String(overview?.continue?.test_id || "").trim();
    if (testId && onStartPractice) {
      onStartPractice(testId);
      return;
    }
    onNavigate("tests");
  };

  const chartData = useMemo(() => {
    const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const rawWeekly: any[] = Array.isArray(overview?.weekly_performance) ? overview.weekly_performance : [];
    const base = weekDays.map((day, i) => ({
      day,
      score: toNumber(rawWeekly[i]?.score, [60, 74, 66, 86, 72, 48, 80][i]),
      sessions: toNumber(rawWeekly[i]?.sessions, [3, 4, 2, 5, 4, 1, 4][i]),
    }));

    if (chartRange === "Week") return base;
    if (chartRange === "Month") return base.map((d, i) => ({ ...d, score: Math.round(d.score * 0.86 + i) }));
    return base.map((d, i) => ({ ...d, score: Math.round(d.score * 0.92 + (i % 3)) }));
  }, [chartRange, overview?.weekly_performance]);

  const learningPath = useMemo(() => {
    const source = Array.isArray(overview?.subjects)
      ? overview.subjects
      : Array.isArray(overview?.learning_path)
        ? overview.learning_path
        : [];

    const fallback = [
      { name: "Mathematics", subtitle: "Algebra - Boost mastery", pct: 82, color: C.violet, Icon: GraduationCap },
      { name: "Sciences", subtitle: "Biology - 2 pending", pct: 61, color: C.cyan, Icon: Sparkles },
      { name: "History", subtitle: "Contemporary - Focus area", pct: 44, color: C.amber, Icon: Trophy },
      { name: "Languages", subtitle: "English - Strong", pct: 91, color: C.success, Icon: Star },
    ];

    if (source.length === 0) return fallback;

    const palette = [
      { color: C.violet, Icon: GraduationCap },
      { color: C.cyan, Icon: Sparkles },
      { color: C.amber, Icon: Trophy },
      { color: C.success, Icon: Star },
    ];

    return source.slice(0, 6).map((s: any, i: number) => {
      const pick = palette[i % palette.length];
      return {
        name: s?.name || s?.subject || "Subject",
        subtitle: s?.subtitle || s?.chapter || s?.topic || "Focus area",
        pct: clampPct(s?.mastery ?? s?.progress, 0),
        color: pick.color,
        Icon: pick.Icon,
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
        { title: "Algebra - Chapter 4 Quiz", subtitle: "Mathematics", tag: "18 / 20", tagColor: C.success, time: "2h ago", status: "done" },
        { title: "Cell Biology Exercise", subtitle: "Sciences", tag: "11 / 20", tagColor: C.amber, time: "Yesterday", status: "done" },
        { title: "WW2 Assessment", subtitle: "History - Assigned", tag: "Due in 2 days", tagColor: C.rose, time: "Now", status: "pending" },
        { title: "Advanced Grammar Module", subtitle: "Languages - Unlock at Level 5", tag: "Locked", tagColor: C.textMuted, time: "-", status: "locked" },
      ];
    }

    return rows.slice(0, 6).map((item: any) => {
      const completed = Boolean(item?.completed || item?.score || item?.status === "completed");
      const locked = Boolean(item?.locked || item?.status === "locked");
      const pending = !completed && !locked;
      return {
        title: item?.title || item?.name || "Activity",
        subtitle: item?.subject || item?.type || "Practice",
        tag: item?.score ? String(item.score) : pending ? "Pending" : "",
        tagColor: completed ? C.success : pending ? C.amber : C.textMuted,
        time: item?.time_ago || item?.date || "",
        status: completed ? "done" : locked ? "locked" : "pending",
      };
    });
  }, [overview?.recent, overview?.recent_activity]);

  const quickActions = [
    {
      id: "courses",
      label: "Browse Courses",
      sub: "Practice library",
      Icon: GraduationCap,
      color: C.violet,
      onClick: () => onNavigate("practice/courses"),
    },
    {
      id: "tests",
      label: isSchoolPlan ? "Assigned Tests" : "Take a Test",
      sub: isSchoolPlan ? `${pendingTests || 3} assigned` : "Practice and assigned",
      Icon: ClipboardCheck,
      color: C.cyan,
      onClick: goPrimary,
    },
    {
      id: "evalbot",
      label: "Ask EvalBot",
      sub: "AI assistant",
      Icon: Bot,
      color: C.success,
      onClick: () => onNavigate("Evalbot"),
    },
    {
      id: "reports",
      label: "View Reports",
      sub: hasInsights ? "Full analytics" : "Upgrade to unlock",
      Icon: BarChart3,
      color: C.amber,
      locked: !hasInsights,
      onClick: goReports,
    },
    {
      id: "progress",
      label: "My Progress",
      sub: hasInsights ? "Weaknesses and trends" : "Upgrade to unlock",
      Icon: Trophy,
      color: C.rose,
      locked: !hasInsights,
      onClick: goProgress,
    },
  ];

  return (
    <div className="space-y-10 pb-12">
      {/* HERO */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden rounded-[56px] border shadow-[0_26px_64px_rgba(15,23,42,0.18)]"
        style={{ borderColor: "rgba(255,255,255,0.35)" }}
      >
        <div className="flex flex-col md:flex-row">
          <div
            className="relative flex-1 overflow-hidden px-7 py-8 md:px-10 md:py-10"
            style={{ background: "linear-gradient(115deg, #0b1120 0%, #18295a 58%, #2d3578 100%)" }}
          >
            <div className="pointer-events-none absolute inset-0 opacity-70" aria-hidden="true">
              <div className="absolute -left-24 -top-28 h-72 w-72 rounded-full bg-white/5 blur-2xl" />
              <div className="absolute right-[-140px] top-[-120px] h-[420px] w-[420px] rounded-full border border-white/10" />
              <div className="absolute left-1/2 top-12 h-48 w-48 -translate-x-1/2 rounded-full bg-[#05A4FF]/10 blur-3xl" />
            </div>

            <span
              className="relative z-10 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-wider"
              style={{
                background: "rgba(91, 94, 244, 0.16)",
                borderColor: "rgba(91, 94, 244, 0.35)",
                color: "rgba(235, 235, 255, 0.92)",
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full animate-pulse" style={{ background: C.violet }} />
              AI Tutor Active
            </span>

            <h1 className="relative z-10 mt-6 text-4xl font-extrabold leading-tight text-white md:text-5xl">
              {greeting}, <span style={{ color: C.cyan }}>{firstName}.</span>
              <br />
              Ready to learn?
            </h1>

            <p className="relative z-10 mt-4 max-w-2xl text-base leading-relaxed" style={{ color: "#a6b3cd" }}>
              Your AI tutor analyzed your recent sessions and prepared personalized focus areas to maximize mastery today.
            </p>

            <div className="relative z-10 mt-7 flex flex-wrap gap-3">
              <ActionButton variant="primary" icon={ClipboardCheck} onClick={goPrimary}>
                {isSchoolPlan ? "View Assigned Tests" : "Take a Test"}
              </ActionButton>
              <ActionButton variant="secondary" icon={Play} onClick={goPractice}>
                Start Practice
              </ActionButton>
              <ActionButton variant="ghost" icon={Sparkles} onClick={() => setShowPalette((v) => !v)}>
                Visual palette
              </ActionButton>
            </div>
          </div>

          <div
            className="relative flex items-center justify-center p-8 md:w-[360px] md:shrink-0 md:p-10"
            style={{
              backgroundColor: "#f2f4fa",
              backgroundImage: "radial-gradient(rgba(15, 111, 255, 0.06) 1px, transparent 1px)",
              backgroundSize: "18px 18px",
            }}
          >
            <div className="flex flex-col items-center gap-5 text-center">
              <div
                className="relative flex h-36 w-36 items-center justify-center rounded-full"
                style={{
                  background: "radial-gradient(circle at 30% 20%, #fff7e6 0%, #f7e3bf 52%, #f2d2a2 100%)",
                  boxShadow: "0 18px 42px rgba(245, 166, 35, 0.18)",
                }}
              >
                <div className="absolute inset-2 rounded-full border" style={{ borderColor: "rgba(245, 166, 35, 0.32)" }} />
                <div className="flex flex-col items-center">
                  <Flame size={26} style={{ color: C.amber }} />
                  <p className="mt-1 text-3xl font-extrabold" style={{ color: C.amber }}>
                    {streakDays}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "#b89a66" }}>
                    Day Streak
                  </p>
                </div>
              </div>

              <span
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold"
                style={{ background: C.violetTint, borderColor: "#cad0ff", color: C.violet }}
              >
                <Star size={13} />
                Level {xpLevel} - {xpTotal.toLocaleString()} XP
              </span>
            </div>
          </div>
        </div>
      </motion.section>

      {/* PALETTE */}
      <AnimatePresence initial={false}>
        {showPalette ? (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="rounded-[44px] border px-5 py-6 shadow-[0_18px_44px_rgba(2,8,28,0.20)]"
            style={{ borderColor: "rgba(11, 17, 32, 0.10)", background: "linear-gradient(180deg, #0b1120, #070d1f)" }}
          >
            <div className="mb-4 flex items-center gap-3">
              <p className="text-xs font-bold uppercase tracking-widest text-[#6f7f9b]">Visual identity palette - Efaix Eval</p>
              <span className="h-px flex-1 bg-[#1f2a4e]" />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-10">
              {SWATCHES.map((swatch) => (
                <div key={swatch.hex}>
                  <div className="mb-2 h-12 rounded-2xl border border-white/10" style={{ background: swatch.hex }} />
                  <p className="text-xs font-semibold" style={{ color: "#9ba9c5" }}>
                    {swatch.name}
                  </p>
                  <p className="text-xs" style={{ color: "#7f8da9" }}>
                    {swatch.hex}
                  </p>
                </div>
              ))}
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>

      <PageSection>
        <SectionHeader label="Overview" action="All reports" onAction={goReports} locked={!hasInsights} />
        {loading ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-40 rounded-3xl" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <StatTile
              icon={CheckCircle2}
              accent={C.violet}
              value={`${overallMastery}%`}
              label="Overall Mastery"
              sub="+8% this month"
              progress={overallMastery}
            />
            <StatTile
              icon={ClipboardCheck}
              accent={C.cyan}
              value={`${testsCompleted}`}
              label="Tests Completed"
              sub="+3 this week"
              progress={clampPct((testsCompleted / 20) * 100, 0)}
            />
            <StatTile
              icon={Sparkles}
              accent={C.amber}
              value={`${exercisesDone}`}
              label="Exercises Done"
              sub="+12 today"
              progress={clampPct((exercisesDone / 60) * 100, 0)}
            />
            <StatTile
              icon={Timer}
              accent={C.rose}
              value={`${pendingTests}`}
              label="Pending Tests"
              sub={pendingTests > 0 ? "Due this week" : "All caught up"}
              progress={pendingTests > 0 ? Math.min(100, 40 + pendingTests * 10) : 0}
            />
          </div>
        )}
      </PageSection>

      <Surface hover={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-5" style={{ borderColor: C.border }}>
          <h3 className="text-lg font-extrabold" style={{ color: C.ink }}>
            My Learning Path
          </h3>
          <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold" style={{ background: C.violetTint, color: C.violet }}>
            <BarChart3 size={12} /> Beginner
          </span>
        </div>

        <div className="space-y-1 px-4 py-4 md:px-6">
          {loading ? (
            <>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 rounded-2xl" />
              ))}
            </>
          ) : (
            learningPath.map((row) => (
              <motion.button
                key={row.name}
                type="button"
                whileHover={{ x: 3 }}
                onClick={() => onNavigate("practice/courses")}
                className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-4 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-[#f7f9ff]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: `${row.color}18` }}>
                  <row.Icon size={20} style={{ color: row.color }} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold" style={{ color: C.ink }}>
                    {row.name}
                  </p>
                  <p className="truncate text-sm" style={{ color: C.textMuted }}>
                    {row.subtitle}
                  </p>
                </div>
                <div className="w-28 shrink-0 text-right">
                  <p className="text-sm font-bold" style={{ color: C.ink }}>
                    {row.pct}%
                  </p>
                  <div className="mt-1 h-1.5 rounded-full" style={{ background: C.border }}>
                    <div className="h-full rounded-full" style={{ width: `${row.pct}%`, background: row.color }} />
                  </div>
                </div>
              </motion.button>
            ))
          )}
        </div>

        <div className="px-4 pb-6 md:px-6">
          <ActionButton variant="dark" icon={Play} className="w-full justify-center" onClick={goPractice}>
            Start Practice Session
          </ActionButton>
        </div>
      </Surface>

      <Surface hover={false} className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b px-6 py-5" style={{ borderColor: C.border }}>
          <h3 className="text-lg font-extrabold" style={{ color: C.ink }}>
            Recent Activity
          </h3>
          <button type="button" onClick={goReports} className="text-sm font-semibold" style={{ color: C.violet }}>
            See all
          </button>
        </div>
        <div className="space-y-1 px-4 py-4 md:px-6">
          {loading ? (
            <>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 rounded-2xl" />
              ))}
            </>
          ) : (
            recentActivity.map((item, idx) => {
              const iconColor = item.status === "done" ? C.success : item.status === "locked" ? C.textMuted : C.amber;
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
                  key={`${item.title}-${idx}`}
                  whileHover={{ x: 3 }}
                  className="grid grid-cols-[auto_1fr_auto] items-start gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-[#f7f9ff]"
                >
                  <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full" style={{ background: `${iconColor}1a` }}>
                    {iconNode}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold" style={{ color: C.ink }}>
                      {item.title}
                    </p>
                    <p className="truncate text-sm" style={{ color: C.textMuted }}>
                      {item.subtitle}
                    </p>
                    {item.tag ? (
                      <span className="mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: `${item.tagColor}14`, color: item.tagColor }}>
                        {item.tag}
                      </span>
                    ) : null}
                  </div>
                  <span className="mt-0.5 text-xs" style={{ color: C.textMuted }}>
                    {item.time}
                  </span>
                </motion.div>
              );
            })
          )}
        </div>
      </Surface>

      <PageSection>
        <SectionHeader label="Mastery Progress" />
        <Surface className="p-6" hover={false}>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold" style={{ color: C.ink }}>
              Weekly Performance
            </h3>
            <Segmented value={chartRange} options={["Week", "Month", "Year"]} onChange={(v) => setChartRange(v as any)} />
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={chartRange} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={chartData} barGap={6} barCategoryGap="26%">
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
                  <Bar dataKey="score" name="Score" fill={C.violet} radius={[10, 10, 10, 10]} />
                  <Bar dataKey="sessions" name="Sessions" fill={C.cyan} radius={[10, 10, 10, 10]} />
                </BarChart>
              </ResponsiveContainer>
            </motion.div>
          </AnimatePresence>
        </Surface>
      </PageSection>

      <PageSection>
        <SectionHeader label="AI Recommendations" action="View all" onAction={() => onNavigate("Evalbot")} />
        <div className="grid gap-5 md:grid-cols-2">
          {[
            {
              badge: "AI TUTOR",
              badgeColor: C.violet,
              title: "Strengthen Cell Division Concepts",
              text: "Your biology quiz reveals gaps in meiosis. A targeted AI guided session is ready.",
              meta: "~15 min",
            },
            {
              badge: "EXERCISE SET",
              badgeColor: C.cyan,
              title: "Algebra: Quadratic Equations",
              text: "8 medium-difficulty problems. Complete to unlock your next badge.",
              meta: "~20 min",
            },
            {
              badge: "WEEKLY CHALLENGE",
              badgeColor: C.amber,
              title: "Grammar Championship - Round 3",
              text: "You are ranked 2nd in class. Top 3 earns bonus XP. 18 hours left.",
              meta: "Ends in 18h",
              wide: true,
            },
          ].map((card) => (
            <Surface
              key={card.badge}
              className={`${card.wide ? "md:col-span-2" : ""} relative overflow-hidden p-6`}
              style={{ boxShadow: "0 14px 34px rgba(15, 23, 42, 0.06)" }}
            >
              <div
                className="absolute left-7 right-7 top-4 h-1.5 rounded-full"
                style={{ background: `linear-gradient(90deg, ${card.badgeColor}, ${card.badgeColor}aa)` }}
                aria-hidden="true"
              />
              <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider" style={{ background: `${card.badgeColor}16`, color: card.badgeColor }}>
                <Sparkles size={11} /> {card.badge}
              </span>
              <h4 className="mt-4 text-lg font-extrabold" style={{ color: C.ink }}>
                {card.title}
              </h4>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: C.textMuted }}>
                {card.text}
              </p>
              <div className="mt-4 flex items-center gap-2 text-xs font-semibold" style={{ color: C.textMuted }}>
                <Clock size={14} /> {card.meta}
              </div>
            </Surface>
          ))}
        </div>
      </PageSection>

      <PageSection>
        <SectionHeader label="Quick Actions" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((action) => (
            <motion.button
              key={action.id}
              type="button"
              whileHover={{ y: -3, boxShadow: `0 14px 28px ${action.color}22` }}
              whileTap={{ scale: 0.98 }}
              onClick={action.onClick}
              className="rounded-[34px] border bg-white/90 p-4 text-left"
              style={{ borderColor: C.border }}
              title={action.locked ? "Upgrade to unlock" : undefined}
            >
              <div className="mb-3 flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: `${action.color}18` }}>
                  <action.Icon size={20} style={{ color: action.color }} />
                </div>
                {action.locked ? <Lock size={14} style={{ color: C.textMuted }} /> : null}
              </div>
              <p className="text-sm font-extrabold" style={{ color: C.ink }}>
                {action.label}
              </p>
              <p className="mt-1 text-xs" style={{ color: C.textMuted }}>
                {action.sub}
              </p>
            </motion.button>
          ))}
        </div>
      </PageSection>
    </div>
  );
}
