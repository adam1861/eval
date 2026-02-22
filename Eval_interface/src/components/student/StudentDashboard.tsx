import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  BarChart3,
  Bot,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Flame,
  GraduationCap,
  Lock,
  Sparkles,
  Trophy,
} from "lucide-react";
import { motion } from "motion/react";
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
  text: "#0b1324",
  muted: "#6b7c98",
  border: "#e8eaf0",
  surface: "rgba(255,255,255,0.92)",
  shadow: "0 18px 44px rgba(15, 23, 42, 0.10)",

  blue: "#2e6cf6",
  violet: "#6a4bf6",
  pink: "#ff4d8a",

  amber: "#f59e0b",
  cyan: "#0ecfcf",
  success: "#22d17a",
  rose: "#f0546a",
};

function toNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampPct(value: unknown, fallback = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

function Surface({
  children,
  className = "",
  hover = false,
  style,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  style?: CSSProperties;
}) {
  return (
    <motion.div
      whileHover={hover ? { y: -2, boxShadow: C.shadow } : undefined}
      transition={{ type: "tween", duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
      className={`rounded-[32px] border ${className}`}
      style={{ borderColor: C.border, background: C.surface, backdropFilter: "blur(10px)", ...style }}
    >
      {children}
    </motion.div>
  );
}

function PillButton({
  children,
  onClick,
  variant,
  disabled = false,
  icon: Icon,
}: {
  children: ReactNode;
  onClick: () => void;
  variant: "primary" | "secondary";
  disabled?: boolean;
  icon?: React.ElementType;
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white";
  const styles: Record<typeof variant, CSSProperties> = {
    primary: {
      background: "rgba(255,255,255,0.92)",
      color: C.ink,
      boxShadow: "0 16px 34px rgba(0,0,0,0.10)",
    },
    secondary: {
      background: "rgba(255,255,255,0.20)",
      color: "rgba(255,255,255,0.92)",
      border: "1px solid rgba(255,255,255,0.22)",
    },
  };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1, scale: 1.01 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      className={`${base} ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
      style={styles[variant]}
    >
      {Icon ? <Icon size={18} /> : null}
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
    <div className="inline-flex items-center gap-1 rounded-full p-1" style={{ background: "rgba(11, 19, 36, 0.06)" }}>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className="relative rounded-full px-4 py-2 text-sm font-semibold"
            style={active ? { color: "white" } : { color: C.muted }}
          >
            {active ? (
              <motion.span
                layoutId="seg-ind"
                className="absolute inset-0 rounded-full"
                style={{ background: C.blue, boxShadow: "0 12px 28px rgba(46,108,246,0.28)" }}
              />
            ) : null}
            <span className="relative z-10">{opt}</span>
          </button>
        );
      })}
    </div>
  );
}

function StatCard({
  icon: Icon,
  title,
  value,
  sub,
  accent,
}: {
  icon: React.ElementType;
  title: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <Surface hover className="p-6" style={{ boxShadow: "0 14px 34px rgba(15, 23, 42, 0.06)" }}>
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: `${accent}14` }}>
          <Icon size={18} style={{ color: accent }} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold" style={{ color: C.muted }}>
            {title}
          </p>
          <p className="mt-1 text-3xl font-extrabold tracking-tight" style={{ color: C.ink }}>
            {value}
          </p>
          <p className="mt-1 text-sm" style={{ color: C.muted }}>
            {sub}
          </p>
        </div>
      </div>
    </Surface>
  );
}

function ActivityRow({
  icon: Icon,
  iconBg,
  title,
  time,
  score,
}: {
  icon: React.ElementType;
  iconBg: string;
  title: string;
  time: string;
  score?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[24px] px-4 py-3 transition-colors hover:bg-[#f7f9ff]">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: iconBg }}>
          <Icon size={18} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold" style={{ color: C.ink }}>
            {title}
          </p>
          <p className="text-sm" style={{ color: C.muted }}>
            {time}
          </p>
        </div>
      </div>
      {score ? (
        <span className="shrink-0 rounded-full px-4 py-2 text-sm font-extrabold" style={{ background: "rgba(11, 19, 36, 0.06)", color: C.ink }}>
          {score}
        </span>
      ) : null}
    </div>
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
  const hasCached = Boolean(cachedOverview);

  const [overview, setOverview] = useState<any>(cachedOverview);
  const [loading, setLoading] = useState(!hasCached);
  const [range, setRange] = useState<"Week" | "Month" | "Year">("Week");

  const isSchoolPlan = planLevel === "school";
  const hasInsights = planLevel === "pro" || planLevel === "school";

  useEffect(() => {
    const load = async () => {
      if (!hasCached) setLoading(true);
      try {
        const res = await api<any>("/api/student/overview");
        setOverview(res);
      } catch (err: any) {
        showToast(err?.message || "Failed to load dashboard data", "error");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [hasCached, showToast]);

  const mastery = overview?.mastery || {};
  const gamification = overview?.gamification || {};
  const streak = gamification?.streak || overview?.streak || {};

  const streakDays = Math.max(0, toNumber(streak?.current_streak ?? overview?.streak_days, 7));
  const overallMastery = clampPct(mastery?.overall, 42);
  const testsDone = Math.max(0, toNumber(gamification?.quizzes_completed ?? overview?.quizzes_completed, 12));
  const coursesCount = Math.max(
    0,
    toNumber(overview?.courses_count ?? overview?.course_count ?? overview?.coursesCount, 5),
  );

  const studentName = overview?.student?.full_name || overview?.user?.full_name || overview?.full_name || "Student";

  const goAssigned = () => {
    if (!isSchoolPlan) {
      showToast("Assigned tests are available only on School plan.", "info");
      onNavigate("tests");
      return;
    }
    const assignmentId = String(overview?.next_assignment_id || overview?.next_assignment?.id || "").trim();
    if (assignmentId) {
      onStartTest(assignmentId);
      return;
    }
    onNavigate("assigned");
  };

  const goPractice = () => {
    const testId = String(overview?.continue?.test_id || "").trim();
    if (testId && onStartPractice) {
      onStartPractice(testId);
      return;
    }
    onNavigate("tests");
  };

  const goReports = () => {
    if (!hasInsights) {
      showToast("Reports are available on Pro and School plans.", "info");
      onNavigate("subscription");
      return;
    }
    onNavigate("reports");
  };

  const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weeklyFromApi: any[] = Array.isArray(overview?.weekly_performance) ? overview.weekly_performance : [];
  const chartData = useMemo(() => {
    const base = weekDays.map((day, i) => ({
      day,
      score: toNumber(weeklyFromApi[i]?.score, [62, 74, 68, 86, 72, 70, 84][i]),
      sessions: toNumber(weeklyFromApi[i]?.sessions, [1, 2, 1, 2, 1, 1, 2][i]),
    }));
    if (range === "Week") return base;
    if (range === "Month") return base.map((d, i) => ({ ...d, score: Math.round(d.score * 0.88 + i) }));
    return base.map((d, i) => ({ ...d, score: Math.round(d.score * 0.92 + (i % 3)) }));
  }, [range, weeklyFromApi]);

  const recentRows = useMemo(() => {
    const rows = Array.isArray(overview?.recent_activity)
      ? overview.recent_activity
      : Array.isArray(overview?.recent)
        ? overview.recent
        : [];
    if (!rows.length) {
      return [
        { icon: ClipboardCheck, iconBg: "rgba(46,108,246,0.12)", title: "Math Quiz completed", time: "2 hours ago", score: "85%" },
        { icon: BookOpen, iconBg: "rgba(34,209,122,0.12)", title: "Physics chapter reviewed", time: "5 hours ago", score: "" },
        { icon: Trophy, iconBg: "rgba(245,158,11,0.12)", title: "Challenge: Algebra Level 2", time: "Yesterday", score: "92%" },
        { icon: Sparkles, iconBg: "rgba(106,75,246,0.12)", title: "Chemistry test submitted", time: "2 days ago", score: "78%" },
      ];
    }
    return rows.slice(0, 4).map((item: any, idx: number) => {
      const completed = Boolean(item?.completed || item?.score || item?.status === "completed");
      const locked = Boolean(item?.locked || item?.status === "locked");
      const pending = !completed && !locked;
      const score = item?.score ? `${item.score}%` : completed ? "Done" : pending ? "" : locked ? "Locked" : "";
      const icon = completed ? ClipboardCheck : locked ? Lock : pending ? Clock : ClipboardCheck;
      const iconBg = completed
        ? "rgba(46,108,246,0.12)"
        : locked
          ? "rgba(107,124,152,0.14)"
          : "rgba(245,158,11,0.12)";
      return {
        icon,
        iconBg,
        title: item?.title || item?.name || `Activity ${idx + 1}`,
        time: item?.time_ago || item?.date || "",
        score,
      };
    });
  }, [overview?.recent, overview?.recent_activity]);

  return (
    <div className="space-y-8 pb-14">
      {/* HERO */}
      <Surface
        className="overflow-hidden"
        style={{
          borderColor: "rgba(0,0,0,0.04)",
          background: `linear-gradient(135deg, ${C.blue} 0%, ${C.violet} 52%, ${C.pink} 100%)`,
          boxShadow: "0 28px 70px rgba(15, 23, 42, 0.16)",
        }}
      >
        <div className="relative px-8 py-8 md:px-10 md:py-10">
          <div className="pointer-events-none absolute inset-0 opacity-60" aria-hidden="true">
            <div
              className="absolute inset-0"
              style={{
                backgroundImage: "radial-gradient(rgba(255,255,255,0.20) 1px, transparent 1px)",
                backgroundSize: "28px 28px",
              }}
            />
            <div className="absolute right-20 top-16 h-3 w-3 rounded-full bg-white/20" />
            <div className="absolute right-48 top-28 h-2.5 w-2.5 rounded-full bg-white/15" />
          </div>

          <div className="relative z-10 flex items-center gap-2 text-white/90">
            <Sparkles size={18} />
            <span className="text-sm font-semibold">AI-Powered Learning</span>
          </div>

          <h1 className="relative z-10 mt-4 text-4xl font-extrabold tracking-tight text-white md:text-5xl">
            Your Learning Companion
          </h1>
          <p className="relative z-10 mt-3 max-w-2xl text-base leading-relaxed text-white/85">
            See mastery, focus areas, and next steps personalized by the AI tutor.
          </p>

          <div className="relative z-10 mt-7 flex flex-wrap gap-4">
            <PillButton variant="primary" icon={ClipboardCheck} onClick={goAssigned}>
              View Assigned Tests
            </PillButton>
            <PillButton variant="secondary" icon={BookOpen} onClick={goPractice}>
              Start Practice
            </PillButton>
          </div>

          <p className="relative z-10 mt-6 text-sm font-semibold text-white/75">
            Signed in as <span className="text-white">{String(studentName)}</span>
          </p>
        </div>
      </Surface>

      {/* STATS */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {loading ? (
          <>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 rounded-[32px]" />
            ))}
          </>
        ) : (
          <>
            <StatCard icon={Flame} title="Streak" value={`${streakDays} days`} sub="Keep it up!" accent={C.amber} />
            <StatCard icon={BarChart3} title="Mastery" value={`${overallMastery}%`} sub="Across all subjects" accent={C.blue} />
            <StatCard icon={CheckCircle2} title="Tests Done" value={`${testsDone}`} sub="3 this week" accent={C.success} />
            <StatCard icon={GraduationCap} title="Courses" value={`${coursesCount}`} sub="2 in progress" accent={C.violet} />
          </>
        )}
      </div>

      {/* MY LEARNING + RECENT */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Surface className="p-8" hover>
          <h2 className="text-2xl font-extrabold" style={{ color: C.ink }}>
            My Learning
          </h2>

          <div className="mt-6 rounded-[28px] border p-7 text-center" style={{ borderColor: "rgba(11, 19, 36, 0.08)", background: "rgba(255,255,255,0.70)" }}>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl" style={{ background: "rgba(46,108,246,0.12)" }}>
              <BookOpen size={26} style={{ color: C.blue }} />
            </div>
            <p className="mt-5 text-lg font-extrabold" style={{ color: C.ink }}>
              Start a practice session
            </p>
            <button
              type="button"
              onClick={() => onNavigate("practice/courses")}
              className="mt-2 text-sm font-semibold"
              style={{ color: C.blue }}
            >
              Change
            </button>
            <div className="mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold" style={{ background: "rgba(11, 19, 36, 0.06)", color: C.muted }}>
              <BarChart3 size={16} />
              Beginner level
            </div>
          </div>

          <div className="mt-7 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: "rgba(46,108,246,0.12)" }}>
                  <BookOpen size={18} style={{ color: C.blue }} />
                </div>
                <div>
                  <p className="text-sm font-semibold" style={{ color: C.ink }}>
                    Practice session
                  </p>
                  <p className="text-sm" style={{ color: C.muted }}>
                    Next up: Boost mastery
                  </p>
                </div>
              </div>
              <span className="rounded-full px-3 py-1 text-sm font-bold" style={{ background: "rgba(46,108,246,0.10)", color: C.blue }}>
                1%
              </span>
            </div>
            <div className="h-2 rounded-full" style={{ background: "rgba(11, 19, 36, 0.08)" }}>
              <div className="h-full rounded-full" style={{ width: "1%", background: C.blue }} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Surface className="p-5" hover>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: "rgba(245,158,11,0.14)" }}>
                    <Sparkles size={18} style={{ color: C.amber }} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold" style={{ color: C.ink }}>
                      Exercises
                    </p>
                    <p className="text-sm" style={{ color: C.muted }}>
                      Progress
                    </p>
                  </div>
                  <p className="text-sm font-extrabold" style={{ color: C.ink }}>
                    0%
                  </p>
                </div>
              </Surface>

              <Surface className="p-5" hover>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: "rgba(106,75,246,0.14)" }}>
                    <Trophy size={18} style={{ color: C.violet }} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold" style={{ color: C.ink }}>
                      Challenges
                    </p>
                    <p className="text-sm" style={{ color: C.muted }}>
                      Progress
                    </p>
                  </div>
                  <p className="text-sm font-extrabold" style={{ color: C.ink }}>
                    0%
                  </p>
                </div>
              </Surface>
            </div>

            <motion.button
              type="button"
              onClick={goPractice}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.99 }}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-extrabold"
              style={{ background: C.ink, color: "white", boxShadow: "0 18px 44px rgba(11,17,32,0.16)" }}
            >
              Start Practice Session <ChevronRight size={18} />
            </motion.button>
          </div>
        </Surface>

        <Surface className="p-8" hover>
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-2xl font-extrabold" style={{ color: C.ink }}>
              Recent Activity
            </h2>
            <span className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold" style={{ background: "rgba(11, 19, 36, 0.06)", color: C.muted }}>
              <Clock size={16} />
              Last 7 days
            </span>
          </div>

          <div className="mt-6 space-y-2">
            {loading ? (
              <>
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 rounded-[28px]" />
                ))}
              </>
            ) : (
              recentRows.map((row, idx) => (
                <ActivityRow
                  key={idx}
                  icon={row.icon}
                  iconBg={row.iconBg}
                  title={row.title}
                  time={row.time}
                  score={row.score || undefined}
                />
              ))
            )}
          </div>

          <div className="mt-6 flex justify-end">
            <button type="button" onClick={goReports} className="inline-flex items-center gap-2 text-sm font-semibold" style={{ color: C.blue }}>
              View all <ChevronRight size={18} />
            </button>
          </div>
        </Surface>
      </div>

      {/* WEEKLY PERFORMANCE */}
      <Surface className="p-8" hover>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-extrabold" style={{ color: C.ink }}>
            Weekly Performance
          </h2>
          <Segmented value={range} options={["Week", "Month", "Year"]} onChange={(v) => setRange(v as any)} />
        </div>

        <div className="mt-6">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData} barGap={10} barCategoryGap="30%">
              <CartesianGrid vertical={false} stroke={C.border} />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: C.muted }} />
              <YAxis hide />
              <RechartsTooltip
                cursor={{ fill: "rgba(46,108,246,0.06)" }}
                contentStyle={{
                  borderRadius: 18,
                  border: `1px solid ${C.border}`,
                  boxShadow: "0 12px 34px rgba(15,23,42,0.10)",
                  fontSize: 12,
                }}
              />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
              <Bar dataKey="score" name="Score" fill={C.blue} radius={[12, 12, 12, 12]} />
              <Bar dataKey="sessions" name="Sessions" fill={C.cyan} radius={[12, 12, 12, 12]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Surface>

      {/* AI RECOMMENDATIONS */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="h-0.5 w-6 rounded-full" style={{ background: C.blue }} />
          <p className="text-xs font-bold uppercase tracking-widest" style={{ color: C.muted }}>
            AI Recommendations
          </p>
        </div>
        <button type="button" onClick={() => onNavigate("Evalbot")} className="inline-flex items-center gap-2 text-sm font-semibold" style={{ color: C.blue }}>
          View all <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {[
          {
            badge: "AI TUTOR",
            badgeColor: C.blue,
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
        ].map((card) => (
          <Surface key={card.badge} className="p-7" hover style={{ boxShadow: "0 14px 34px rgba(15, 23, 42, 0.06)" }}>
            <span className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold uppercase tracking-wider" style={{ background: `${card.badgeColor}14`, color: card.badgeColor }}>
              <Sparkles size={14} /> {card.badge}
            </span>
            <h3 className="mt-4 text-xl font-extrabold" style={{ color: C.ink }}>
              {card.title}
            </h3>
            <p className="mt-3 text-sm leading-relaxed" style={{ color: C.muted }}>
              {card.text}
            </p>
            <div className="mt-5 flex items-center gap-2 text-sm font-semibold" style={{ color: C.muted }}>
              <Clock size={16} /> {card.meta}
            </div>
          </Surface>
        ))}
      </div>

      {/* QUICK ACTIONS */}
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
        {[
          { id: "practice/courses", label: "Courses", sub: "Browse library", Icon: GraduationCap, color: C.violet, locked: false },
          { id: "tests", label: "Tests", sub: isSchoolPlan ? "Assigned + practice" : "Practice tests", Icon: ClipboardCheck, color: C.blue, locked: false },
          { id: "Evalbot", label: "EvalBot", sub: "AI assistant", Icon: Bot, color: C.success, locked: false },
          { id: "reports", label: "Reports", sub: hasInsights ? "Analytics" : "Upgrade", Icon: BarChart3, color: C.cyan, locked: !hasInsights },
          { id: "weaknesses", label: "My progress", sub: hasInsights ? "Weaknesses" : "Upgrade", Icon: Trophy, color: C.amber, locked: !hasInsights },
        ].map((action) => (
          <motion.button
            key={action.id}
            type="button"
            onClick={() => {
              if (action.locked) {
                showToast("Upgrade to unlock this feature.", "info");
                onNavigate("subscription");
                return;
              }
              onNavigate(action.id);
            }}
            whileHover={{ y: -2, boxShadow: `0 18px 44px ${action.color}1f` }}
            whileTap={{ scale: 0.98 }}
            className="rounded-[28px] border p-5 text-left"
            style={{ borderColor: C.border, background: C.surface }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: `${action.color}14` }}>
                <action.Icon size={18} style={{ color: action.color }} />
              </div>
              {action.locked ? <Lock size={16} style={{ color: C.muted }} /> : null}
            </div>
            <p className="mt-4 text-sm font-extrabold" style={{ color: C.ink }}>
              {action.label}
            </p>
            <p className="mt-1 text-sm" style={{ color: C.muted }}>
              {action.sub}
            </p>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
