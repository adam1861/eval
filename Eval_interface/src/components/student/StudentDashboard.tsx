import { useEffect, useState } from "react";
import {
  BookOpen, Target, Sparkles, Flame, Clock, Puzzle, Trophy,
  GraduationCap, ClipboardCheck, Lock, CheckCircle2, ArrowRight,
  Zap, BarChart2, Bot, Star, TrendingUp,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip,
  ResponsiveContainer, Legend,
} from "recharts";
import { api, peekApiCache } from "../../utils/api";
import type { PlanLevel } from "../../auth/AuthContext";
import { useToast } from "../Toast";
import { Skeleton } from "../LoadingSkeleton";

/* ─── palette ────────────────────────────────────────────────────── */
const C = {
  ink:      "#0b1120",
  night:    "#162040",
  violet:   "#5b5ef4",
  violetMid:"#7b7ef7",
  violetTint:"#eeeeff",
  cyan:     "#0ecfcf",
  amber:    "#f5a623",
  success:  "#22d17a",
  rose:     "#f0546a",
  cloud:    "#f4f6fb",
  slate:    "#64748b",
  border:   "#e8eaf0",
};

/* ─── tiny helpers ────────────────────────────────────────────────── */
function SectionHeader({ label, action, onAction }: { label: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex items-center justify-between mb-5">
      <div className="flex items-center gap-2">
        <span className="w-3 h-0.5 rounded-full" style={{ background: C.violet }} />
        <span className="text-xs font-bold tracking-widest uppercase" style={{ color: C.slate }}>{label}</span>
      </div>
      {action && (
        <button
          onClick={onAction}
          className="text-sm font-semibold transition-opacity hover:opacity-70 flex items-center gap-1"
          style={{ color: C.violet }}
        >
          {action} <ArrowRight size={14} />
        </button>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon, label, value, sub, subColor, accentColor, progress,
}: {
  icon: React.ElementType; label: string; value: string | number;
  sub?: string; subColor?: string; accentColor: string; progress?: number;
}) {
  return (
    <motion.div
      whileHover={{ y: -3, boxShadow: `0 12px 32px ${accentColor}22` }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className="rounded-2xl bg-white border p-5 flex flex-col gap-3 cursor-default"
      style={{ borderColor: C.border, borderTopColor: accentColor, borderTopWidth: 3 }}
    >
      <div className="flex items-start justify-between">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ background: `${accentColor}18` }}
        >
          <Icon size={18} style={{ color: accentColor }} />
        </div>
      </div>
      <div>
        <p className="text-3xl font-bold tracking-tight" style={{ color: C.ink }}>{value}</p>
        <p className="text-sm mt-0.5" style={{ color: C.slate }}>{label}</p>
      </div>
      {sub && (
        <span
          className="self-start px-2.5 py-0.5 rounded-full text-xs font-semibold"
          style={{ background: `${subColor || accentColor}18`, color: subColor || accentColor }}
        >
          {sub}
        </span>
      )}
      {progress !== undefined && (
        <div className="h-1 rounded-full" style={{ background: C.border }}>
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${Math.min(100, progress)}%`, background: accentColor }}
          />
        </div>
      )}
    </motion.div>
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
  const [plan, setPlan] = useState<any[]>(cachedPlan?.actions || []);
  const [loading, setLoading] = useState(!hasCachedData);
  const [chartRange, setChartRange] = useState<"Week" | "Month" | "Year">("Week");
  const canUseAssigned = planLevel === "school";

  useEffect(() => {
    const load = async () => {
      if (!hasCachedData) setLoading(true);
      try {
        const [overviewRes, planRes] = await Promise.all([
          api<any>("/api/student/overview"),
          api<any>("/api/student/plan"),
        ]);
        setOverview(overviewRes);
        setPlan(planRes?.actions || []);
      } catch (err: any) {
        showToast(err?.message || "Failed to load dashboard data", "error");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [showToast]);

/* ── derived values ── */
  const mastery        = overview?.mastery || {};
  const streak         = overview?.gamification?.streak || overview?.streak || {};
  const gamification   = overview?.gamification || {};
  const xpTotal        = gamification?.xp_total || 0;
  const xpLevel        = Math.floor(xpTotal / 100) + 1;
  const studentName    = overview?.student?.full_name || overview?.user?.full_name || overview?.full_name || "Student";
  const firstName      = studentName.split(" ")[0];
  const streakDays     = streak?.current_streak || 0;
  const streakActive   = Math.min(7, streakDays);
  const continueItem   = overview?.continue || null;
  const primaryPlan    = plan[0];

  const overallMastery   = mastery?.overall ?? 0;
  const testsCompleted   = gamification?.quizzes_completed ?? overview?.quizzes_completed ?? 0;
  const exercisesDone    = gamification?.exercises_completed ?? overview?.exercises_completed ?? 0;
  const pendingTests     = overview?.pending_count ?? overview?.pending ?? 0;

  /* weekly chart data – use API data or sensible stub */
  const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const rawWeekly: any[] = overview?.weekly_performance || [];
  const chartData = weekDays.map((day, i) => ({
    day,
    Score: rawWeekly[i]?.score ?? [60, 75, 55, 88, 72, 40, 82][i],
    Sessions: rawWeekly[i]?.sessions ?? [3, 4, 2, 5, 4, 1, 5][i],
  }));

  /* ── learning path subjects ── */
  const subjectColors = [C.violet, C.cyan, C.amber, C.success];
  const subjectIcons  = [GraduationCap, Sparkles, BookOpen, Star];
  const subjectRows: { name: string; sub: string; pct: number; color: string; Icon: React.ElementType }[] = (
    overview?.subjects || overview?.learning_path || []
  ).map((s: any, i: number) => ({
    name:  s.name || s.subject || "Subject",
    sub:   s.subtitle || s.chapter || s.topic || "",
    pct:   s.mastery ?? s.progress ?? 0,
    color: subjectColors[i % subjectColors.length],
    Icon:  subjectIcons[i % subjectIcons.length],
  }));
  if (subjectRows.length === 0) {
    const fallback = [
      { name: "Mathematics", sub: "Algebra · Boost mastery",   pct: 82 },
      { name: "Sciences",    sub: "Biology · 2 pending",       pct: 61 },
      { name: "History",     sub: "Contemporary · Focus area", pct: 44 },
      { name: "Languages",   sub: "English · Strong",          pct: 91 },
    ];
    fallback.forEach((f, i) => subjectRows.push({ ...f, color: subjectColors[i], Icon: subjectIcons[i] }));
  }

  /* ── recent activity ── */
  const recentActivity: any[] = overview?.recent_activity || overview?.recent || [];

  /* ── AI recommendations ── */
  const recommendations: any[] = overview?.recommendations || plan.filter((p: any) => p.type === "recommendation") || [];
  const recCards = [
    {
      badge: "AI TUTOR", badgeColor: C.violet, accentColor: C.violet,
      title: recommendations[0]?.title || "Strengthen Cell Division Concepts",
      desc:  recommendations[0]?.description || "Your biology quiz reveals gaps in meiosis. A targeted 15-min AI-guided session has been prepared for you.",
      time:  recommendations[0]?.duration || "~15 min",
    },
    {
      badge: "EXERCISE SET", badgeColor: C.cyan, accentColor: C.cyan,
      title: recommendations[1]?.title || "Algebra: Quadratic Equations",
      desc:  recommendations[1]?.description || "8 medium-difficulty problems. Complete to unlock the Advanced Algebra achievement badge.",
      time:  recommendations[1]?.duration || "~20 min",
    },
    {
      badge: "WEEKLY CHALLENGE", badgeColor: C.amber, accentColor: C.amber,
      title: recommendations[2]?.title || "Grammar Championship — Round 3",
      desc:  recommendations[2]?.description || "You're ranked 2nd in your class. Top 3 earn 500 bonus XP. 18 hours left — stay on top!",
      time:  recommendations[2]?.duration || "Ends in 18h",
    },
  ];

  const handlePlanAction = (action: any) => {
    const cta = String(action?.cta || "");
    if (cta.startsWith("resume_assignment:")) {
      if (!canUseAssigned) { showToast("Assigned tests are available only for School plan.", "info"); return; }
      const id = cta.split(":")[1]; if (id) onStartTest(id); return;
    }
    if (cta.startsWith("resume_practice:")) {
      const id = cta.split(":")[1]; if (id && onStartPractice) onStartPractice(id); return;
    }
    if (cta.startsWith("practice_concept:")) {
      const concept = cta.split(":").slice(1).join(":");
      if (concept) {
        const baseTestId = String(action?.base_test_id || action?.baseTestId || "").trim();
        localStorage.setItem("Eval.practice.prefill", JSON.stringify({
          topic: concept, ...(baseTestId ? { base_test_id: baseTestId, title: `Practice - ${concept}`, topics: concept } : {}),
        }));
      }
      onNavigate("practice"); return;
    }
    if (cta === "start_practice") { onNavigate("practice"); return; }
    canUseAssigned ? onNavigate("assigned") : onNavigate("practice");
  };

  /* ── greeting ── */
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  /* ── quick actions ── */
  const quickActions = [
    { label: "Browse Courses",  sub: "14 available",  Icon: BookOpen,       color: C.violet,  nav: "courses"   },
    { label: "Take a Test",     sub: `${pendingTests > 0 ? pendingTests : 3} assigned`, Icon: ClipboardCheck, color: C.cyan,    nav: "assigned"  },
    { label: "Ask EvalBot",     sub: "AI assistant",  Icon: Bot,            color: C.success, nav: "evalbot"   },
    { label: "View Reports",    sub: "Full analytics",Icon: BarChart2,      color: C.amber,   nav: "reports"   },
    { label: "Challenges",      sub: "2 active",      Icon: Trophy,         color: C.rose,    nav: "challenges"},
  ];

  return (
    <div className="space-y-8 pb-10">

      {/* ════ HERO ════════════════════════════════════════════════════ */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-3xl overflow-hidden grid md:grid-cols-[1fr_260px] shadow-xl"
        style={{ background: `linear-gradient(135deg, ${C.night} 0%, #1a2560 60%, #2a1a6e 100%)` }}
      >
        {/* left */}
        <div className="p-8 md:p-10 flex flex-col justify-between gap-6">
          <div>
            <span
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold mb-5"
              style={{ background: `${C.success}22`, color: C.success, border: `1px solid ${C.success}44` }}
            >
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: C.success }} />
              AI TUTOR ACTIVE
            </span>
            <h1 className="text-3xl md:text-4xl font-extrabold text-white leading-tight mb-3">
              {greeting},{" "}
              <span style={{ color: C.cyan }}>{firstName}.</span>
              <br />Ready to learn?
            </h1>
            <p className="text-sm md:text-base leading-relaxed max-w-md" style={{ color: "#9fb3d4" }}>
              Your AI tutor has analyzed your recent sessions and prepared personalized focus areas to maximize your mastery today.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <motion.button
              whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}
              onClick={() => onNavigate(canUseAssigned ? "assigned" : "practice")}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-white shadow-lg"
              style={{ background: `linear-gradient(135deg, ${C.violet}, ${C.violetMid})` }}
            >
              <ClipboardCheck size={16} />
              {canUseAssigned ? "View Assigned Tests" : "Start Practice"}
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}
              onClick={() => onNavigate("practice")}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm border border-white/20 text-white/90 backdrop-blur-sm"
              style={{ background: "rgba(255,255,255,0.08)" }}
            >
              <BookOpen size={16} />
              Start Practice
            </motion.button>
          </div>
        </div>

        {/* right — streak card */}
        <div className="hidden md:flex items-center justify-center bg-white/5 backdrop-blur-md border-l border-white/10 p-8">
          <div className="flex flex-col items-center gap-4 text-center">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center shadow-2xl text-4xl font-black"
              style={{ background: `linear-gradient(135deg, ${C.amber}33, ${C.amber}66)`, border: `3px solid ${C.amber}`, color: C.amber }}
            >
              <div className="flex flex-col items-center leading-none">
                <Flame size={30} style={{ color: C.amber }} />
                <span className="text-xl font-black text-white">{streakDays}</span>
              </div>
            </div>
            <p className="text-xs uppercase tracking-widest font-semibold" style={{ color: "#9fb3d4" }}>Day Streak</p>
            <div
              className="flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold"
              style={{ background: `${C.violet}33`, color: "#d0d4ff", border: `1px solid ${C.violet}55` }}
            >
              <Star size={11} fill="currentColor" />
              Level {xpLevel} · {xpTotal.toLocaleString()} XP
            </div>
          </div>
        </div>
      </motion.div>

      {/* ════ OVERVIEW STATS ══════════════════════════════════════════ */}
      <section>
        <SectionHeader label="Overview" action="All reports" onAction={() => onNavigate("reports")} />
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={Target}        label="Overall Mastery"  value={`${overallMastery}%`}  accentColor={C.violet}  sub={`+8% this month`}  subColor={C.success}  progress={overallMastery} />
            <StatCard icon={ClipboardCheck} label="Tests Completed"  value={testsCompleted}         accentColor={C.cyan}    sub={`+3 this week`}    subColor={C.cyan}     progress={(testsCompleted / 20) * 100} />
            <StatCard icon={Puzzle}         label="Exercises Done"   value={exercisesDone}           accentColor={C.amber}   sub={`+12 today`}       subColor={C.amber}    progress={(exercisesDone / 60) * 100} />
            <StatCard icon={Clock}          label="Pending Tests"    value={pendingTests}             accentColor={C.rose}    sub="Due this week"     subColor={C.rose}     progress={pendingTests > 0 ? 60 : 0} />
          </div>
        )}
      </section>

      {/* ════ LEARNING PATH + RECENT ACTIVITY ════════════════════════ */}
      <section className="grid lg:grid-cols-[1fr_320px] gap-6">

        {/* ── My Learning Path ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}
          className="rounded-2xl bg-white border p-6 flex flex-col gap-5"
          style={{ borderColor: C.border }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold" style={{ color: C.ink }}>My Learning Path</h3>
            <span
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
              style={{ background: `${C.violet}18`, color: C.violet }}
            >
              <TrendingUp size={12} /> Beginner
            </span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 rounded-xl" />)}
            </div>
          ) : (
            <div className="space-y-3">
              {subjectRows.map(({ name, sub, pct, color, Icon }) => (
                <motion.div
                  key={name}
                  whileHover={{ x: 4 }}
                  transition={{ type: "spring", stiffness: 400 }}
                  className="flex items-center gap-4 p-3 rounded-xl cursor-pointer"
                  style={{ background: C.cloud }}
                >
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${color}18` }}>
                    <Icon size={17} style={{ color }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: C.ink }}>{name}</p>
                    <p className="text-xs truncate" style={{ color: C.slate }}>{sub}</p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <div className="w-20 h-1.5 rounded-full" style={{ background: C.border }}>
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
                    </div>
                    <span className="text-sm font-bold w-9 text-right" style={{ color }}>{pct}%</span>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          <motion.button
            whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
            onClick={() => canUseAssigned ? onNavigate("assigned") : onNavigate("practice")}
            className="mt-auto w-full py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg"
            style={{ background: C.ink }}
          >
            <Zap size={15} /> Start Practice Session
          </motion.button>
        </motion.div>

        {/* ── Recent Activity ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }}
          className="rounded-2xl bg-white border p-6 flex flex-col gap-4"
          style={{ borderColor: C.border }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold" style={{ color: C.ink }}>Recent Activity</h3>
            <button className="text-sm font-semibold" style={{ color: C.violet }} onClick={() => onNavigate("reports")}>
              See all
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12 rounded-xl" />)}
            </div>
          ) : recentActivity.length === 0 ? (
            /* Fallback static display matching the design */
            <div className="space-y-3">
              {[
                { title: "Algebra — Chapter 4 Quiz", sub: "Mathematics", score: "18 / 20", scoreColor: C.success, time: "2h ago",    status: "done"   },
                { title: "Cell Biology Exercise",    sub: "Sciences",    score: "11 / 20", scoreColor: C.amber,   time: "Yesterday", status: "done"   },
                { title: "WW2 Assessment",           sub: "History · Assigned", tag: "Due in 2 days", tagColor: C.rose, time: "Now", status: "pending" },
                { title: "Advanced Grammar Module",  sub: "Languages · Unlock at Level 5", tag: "Locked", tagColor: C.slate, time: "—", status: "locked" },
              ].map((item, i) => (
                <motion.div key={i} whileHover={{ x: 3 }} transition={{ type: "spring", stiffness: 400 }}
                  className="flex items-start gap-3 p-3 rounded-xl cursor-pointer"
                  style={{ background: C.cloud }}
                >
                  <div className="mt-0.5 w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{
                      background: item.status === "done" ? `${C.success}18` : item.status === "locked" ? `${C.slate}18` : `${C.amber}18`
                    }}
                  >
                    {item.status === "done"    && <CheckCircle2 size={14} style={{ color: C.success }} />}
                    {item.status === "pending" && <Clock        size={14} style={{ color: C.amber   }} />}
                    {item.status === "locked"  && <Lock         size={14} style={{ color: C.slate   }} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: C.ink }}>{item.title}</p>
                    <p className="text-xs truncate mb-1" style={{ color: C.slate }}>{item.sub}</p>
                    {item.score && (
                      <span className="inline-block px-2 py-0.5 rounded-full text-xs font-bold" style={{ background: `${item.scoreColor}18`, color: item.scoreColor }}>
                        {item.score}
                      </span>
                    )}
                    {item.tag && (
                      <span className="inline-block px-2 py-0.5 rounded-full text-xs font-bold" style={{ background: `${item.tagColor}18`, color: item.tagColor }}>
                        {item.tag}
                      </span>
                    )}
                  </div>
                  <span className="text-xs flex-shrink-0 mt-0.5" style={{ color: C.slate }}>{item.time}</span>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {recentActivity.slice(0, 5).map((item: any, i: number) => (
                <motion.div key={i} whileHover={{ x: 3 }} transition={{ type: "spring", stiffness: 400 }}
                  className="flex items-start gap-3 p-3 rounded-xl" style={{ background: C.cloud }}
                >
                  <div className="mt-0.5 w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ background: `${C.success}18` }}
                  >
                    <CheckCircle2 size={14} style={{ color: C.success }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: C.ink }}>{item.title}</p>
                    <p className="text-xs" style={{ color: C.slate }}>{item.subject || item.type}</p>
                  </div>
                  <span className="text-xs flex-shrink-0" style={{ color: C.slate }}>{item.time_ago || ""}</span>
                </motion.div>
              ))}
            </div>
          )}
        </motion.div>
      </section>

      {/* ════ MASTERY PROGRESS ════════════════════════════════════════ */}
      <section>
        <SectionHeader label="Mastery Progress" />
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
          className="rounded-2xl bg-white border p-6"
          style={{ borderColor: C.border }}
        >
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-base font-bold" style={{ color: C.ink }}>Weekly Performance</h3>
            <div className="flex items-center gap-1 p-1 rounded-xl" style={{ background: C.cloud }}>
              {(["Week", "Month", "Year"] as const).map((r) => (
                <button
                  key={r} onClick={() => setChartRange(r)}
                  className="px-3 py-1 rounded-lg text-xs font-semibold transition-all"
                  style={chartRange === r
                    ? { background: "white", color: C.ink, boxShadow: "0 1px 4px rgba(0,0,0,0.1)" }
                    : { color: C.slate }
                  }
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={chartRange} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} barGap={4} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke={C.border} />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: C.slate }} />
                  <YAxis hide />
                  <RTooltip
                    contentStyle={{ borderRadius: 12, border: `1px solid ${C.border}`, boxShadow: "0 4px 20px rgba(0,0,0,0.08)", fontSize: 12 }}
                    cursor={{ fill: `${C.violet}08` }}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="Score"    fill={C.violet} radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Sessions" fill={C.cyan}   radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </section>

      {/* ════ AI RECOMMENDATIONS ══════════════════════════════════════ */}
      <section>
        <SectionHeader label="AI Recommendations" action="View all" onAction={() => onNavigate("recommendations")} />
        <div className="grid md:grid-cols-3 gap-5">
          {recCards.map((card, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}
              whileHover={{ y: -4, boxShadow: `0 16px 40px ${card.accentColor}22` }}
              className="rounded-2xl bg-white border p-5 flex flex-col gap-3 cursor-pointer"
              style={{ borderColor: C.border, borderTopColor: card.accentColor, borderTopWidth: 3 }}
            >
              <span
                className="self-start px-2.5 py-1 rounded-full text-[10px] font-black tracking-wider flex items-center gap-1.5"
                style={{ background: `${card.badgeColor}18`, color: card.badgeColor }}
              >
                <Sparkles size={9} /> {card.badge}
              </span>
              <p className="text-sm font-bold leading-snug" style={{ color: C.ink }}>{card.title}</p>
              <p className="text-xs leading-relaxed flex-1" style={{ color: C.slate }}>{card.desc}</p>
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: C.slate }}>
                <Clock size={12} /> {card.time}
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ════ QUICK ACTIONS ══════════════════════════════════════════ */}
      <section>
        <SectionHeader label="Quick Actions" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {quickActions.map(({ label, sub, Icon, color, nav }) => (
            <motion.button
              key={nav}
              whileHover={{ y: -4, boxShadow: `0 12px 28px ${color}22` }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onNavigate(nav)}
              className="flex flex-col items-start gap-3 p-4 rounded-2xl bg-white border text-left"
              style={{ borderColor: C.border }}
            >
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${color}18` }}>
                <Icon size={19} style={{ color }} />
              </div>
              <div>
                <p className="text-sm font-bold leading-tight" style={{ color: C.ink }}>{label}</p>
                <p className="text-xs mt-0.5" style={{ color: C.slate }}>{sub}</p>
              </div>
            </motion.button>
          ))}
        </div>
      </section>

      {/* ════ MASTERY CONCEPTS ════════════════════════════════════════ */}
      {!loading && (mastery?.strong?.length > 0 || mastery?.weak?.length > 0) && (
        <section>
          <SectionHeader label="Mastery Concepts" />
          <div className="grid md:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-white border p-5" style={{ borderColor: C.border }}>
              <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: C.success }}>Strong Concepts</p>
              <div className="flex flex-wrap gap-2">
                {(mastery?.strong || []).map((c: any) => (
                  <span key={c.concept} className="px-3 py-1 rounded-full text-xs font-semibold" style={{ background: `${C.success}18`, color: C.success }}>
                    {c.concept}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-2xl bg-white border p-5" style={{ borderColor: C.border }}>
              <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: C.amber }}>Needs Focus</p>
              <div className="flex flex-wrap gap-2">
                {(mastery?.weak || []).map((c: any) => (
                  <span key={c.concept} className="px-3 py-1 rounded-full text-xs font-semibold" style={{ background: `${C.amber}18`, color: C.amber }}>
                    {c.concept}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
