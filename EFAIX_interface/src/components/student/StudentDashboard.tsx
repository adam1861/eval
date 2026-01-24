import { useEffect, useMemo, useState } from "react";
import { BookOpen, Target, Sparkles, Flame, Clock, BarChart3, Puzzle, Trophy, GraduationCap, ClipboardCheck, Lock } from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { Chip } from "../Chip";
import { api, lmsApi, peekApiCache } from "../../utils/api";
import type { PlanLevel } from "../../auth/AuthContext";
import { useToast } from "../Toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { Skeleton, SkeletonPlanAction } from "../LoadingSkeleton";

interface StudentDashboardProps {
  onNavigate: (page: string) => void;
  onStartTest: (assignmentId: string) => void;
  onStartPractice?: (testId: string) => void;
  planLevel?: PlanLevel;
}

interface CalendarEvent {
  start_at?: string;
  end_at?: string;
  title?: string;
  event_type?: string;
  teacher_names?: string[];
}

export function StudentDashboard({ onNavigate, onStartTest, onStartPractice, planLevel = "free" }: StudentDashboardProps) {
  const { showToast } = useToast();
  
  // Initialize from cache for instant display (same pattern as TeacherDashboard, Practice, etc.)
  const cachedOverview = peekApiCache<any>("/api/student/overview").value;
  const cachedPlan = peekApiCache<{ actions: any[] }>("/api/student/plan").value;
  const hasCachedData = Boolean(cachedOverview || cachedPlan);
  
  const [overview, setOverview] = useState<any>(cachedOverview);
  const [plan, setPlan] = useState<any[]>(cachedPlan?.actions || []);
  const [loading, setLoading] = useState(!hasCachedData);
  const canUseAssigned = planLevel === "school" || planLevel === "school_advanced";
  const showGamification = planLevel !== "free";
  const lmsEnabled = planLevel === "school_advanced";
  const cachedLmsOverview = lmsEnabled ? peekApiCache<any>("/api/lms/student/overview").value : null;
  const cachedLmsCalendar = lmsEnabled ? peekApiCache<{ events: CalendarEvent[] }>("/api/lms/calendar").value : null;
  const [lmsOverview, setLmsOverview] = useState<any>(cachedLmsOverview);
  const [lmsEvents, setLmsEvents] = useState<CalendarEvent[]>(cachedLmsCalendar?.events || []);
  const [lmsLoading, setLmsLoading] = useState(lmsEnabled && !cachedLmsOverview && !cachedLmsCalendar);

  useEffect(() => {
    const load = async () => {
      // Only show loading state if we didn't have initial cached data
      if (!hasCachedData) {
        setLoading(true);
      }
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

  useEffect(() => {
    if (!lmsEnabled) return;
    let mounted = true;
    setLmsLoading(!cachedLmsOverview && !cachedLmsCalendar);
    Promise.all([
      lmsApi<any>("/api/student/overview"),
      lmsApi<{ events: CalendarEvent[] }>("/api/calendar"),
    ])
      .then(([overviewRes, calendarRes]) => {
        if (!mounted) return;
        setLmsOverview(overviewRes);
        setLmsEvents(calendarRes?.events || []);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLmsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [lmsEnabled, cachedLmsOverview, cachedLmsCalendar]);

  const mastery = overview?.mastery || {};
  const streak = overview?.gamification?.streak || overview?.streak || {};
  const gamification = overview?.gamification || {};
  const xpTotal = gamification?.xp_total || 0;
  const xpRemainder = xpTotal % 100;
  const xpToNext = xpRemainder === 0 ? 100 : 100 - xpRemainder;
  const studentName = overview?.student?.full_name || overview?.user?.full_name || overview?.full_name || "Student";
  const heroLabel = gamification?.title || gamification?.rank_title || "Hero";
  const streakDays = streak?.current_streak || 0;
  const streakActiveCount = Math.min(7, streakDays);
  const totalLessons = gamification?.lessons_completed ?? overview?.lessons_completed ?? 0;
  const totalExercises = gamification?.exercises_completed ?? overview?.exercises_completed ?? 0;
  const totalQuizzes = gamification?.quizzes_completed ?? overview?.quizzes_completed ?? 0;
  const totalChallenges = gamification?.challenges_completed ?? overview?.challenges_completed ?? 0;
  const leagueName = gamification?.league_name || gamification?.league || "Wood league";
  const leagueRank = gamification?.rank ?? gamification?.league_rank ?? 15;
  const leagueDaysLeft = gamification?.league_days_left ?? 2;
  const leagueTarget = gamification?.next_rank ?? "next rank";
  const streakWeekLabels = ["M", "T", "W", "T", "F", "S", "S"];
  const continueItem = overview?.continue || null;
  const primaryPlan = plan[0];
  const pickUpTitle = continueItem?.title || primaryPlan?.label || "Start a practice session";
  const pickUpSubtitle = continueItem?.type
    ? `Next up: ${continueItem.type === "assignment" ? "Assigned test" : "Practice quiz"}`
    : primaryPlan?.reason
      ? `Next up: ${primaryPlan.reason}`
      : "Next up: Home";
  const pickUpProgress = typeof continueItem?.progress === "number"
    ? continueItem.progress
    : typeof primaryPlan?.progress === "number"
      ? primaryPlan.progress
      : 1;
  const learningTrackTitle = continueItem?.course_title || continueItem?.title || primaryPlan?.label || "Learning Path";
  const quickCards = [
    {
      key: "exercises",
      label: plan[1]?.label || "Exercises",
      icon: Puzzle,
      progress: typeof plan[1]?.progress === "number" ? plan[1].progress : 0,
    },
    {
      key: "challenges",
      label: plan[2]?.label || "Challenges",
      icon: Trophy,
      progress: typeof plan[2]?.progress === "number" ? plan[2].progress : 0,
    },
    {
      key: "course",
      label: plan[3]?.label || "Course",
      icon: GraduationCap,
      locked: true,
    },
    {
      key: "tests",
      label: plan[4]?.label || "Test & Exam",
      icon: ClipboardCheck,
      locked: true,
    },
  ];
  const lmsUpcoming = useMemo(() => lmsEvents.slice(0, 3), [lmsEvents]);

  const formatDate = (value?: string) => {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
  };

  const handlePlanAction = (action: any) => {
    const cta = String(action?.cta || "");
    if (cta.startsWith("resume_assignment:")) {
      if (!canUseAssigned) {
        showToast("Assigned tests are available only for school plans.", "info");
        return;
      }
      const id = cta.split(":")[1];
      if (id) onStartTest(id);
      return;
    }
    if (cta.startsWith("resume_practice:")) {
      const id = cta.split(":")[1];
      if (id && onStartPractice) onStartPractice(id);
      return;
    }
    if (cta.startsWith("practice_concept:")) {
      const concept = cta.split(":").slice(1).join(":");
      if (concept) {
        const baseTestId = String(action?.base_test_id || action?.baseTestId || "").trim();
        localStorage.setItem(
          "EFAIX.practice.prefill",
          JSON.stringify({
            topic: concept,
            ...(baseTestId ? { base_test_id: baseTestId, title: `Practice - ${concept}`, topics: concept } : {}),
          }),
        );
      }
      onNavigate("practice");
      return;
    }
    if (cta === "start_practice") {
      onNavigate("practice");
      return;
    }
    if (canUseAssigned) {
      onNavigate("assigned");
    } else {
      onNavigate("practice");
    }
  };

  return (
    <div>
      <Hero
        title="Your Learning Companion"
        description="See mastery, focus areas, and next steps personalized by the AI tutor."
        primaryAction={{
          label: canUseAssigned ? "View Assigned Tests" : "Start Practice",
          icon: canUseAssigned ? Target : BookOpen,
          onClick: () => onNavigate(canUseAssigned ? "assigned" : "practice"),
        }}
        secondaryAction={
          canUseAssigned
            ? {
                label: "Start Practice",
                icon: BookOpen,
                onClick: () => onNavigate("practice"),
              }
            : undefined
        }
      />

      <div className="mb-8">
        <Card>
          <div className="flex items-center justify-between">
            <h3 className="text-2xl font-semibold text-[#0F172A]">My Learning</h3>
          </div>
          {loading ? (
            <div className="mt-6 space-y-3">
              <SkeletonPlanAction />
              <SkeletonPlanAction />
            </div>
          ) : plan.length === 0 && !continueItem ? (
            <div className="mt-6 text-sm text-[#9CA3AF]">
              Start a practice quiz to get personalized recommendations.
            </div>
          ) : (
            <div className="mt-6 grid gap-6 lg:grid-cols-[300px,1fr]">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 text-center">
                <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]">
                  <BookOpen size={64} className="text-[#1865c1]" />
                </div>
                <p className="mt-6 text-xl font-semibold text-[#0F172A]">{learningTrackTitle}</p>
                <button className="mt-2 text-sm font-semibold text-[#16A34A]">Change</button>
                <div className="mt-6 flex items-center justify-center gap-2 text-sm text-[#94A3B8]">
                  <BarChart3 size={16} />
                  Beginner level
                </div>
              </div>

              <div className="space-y-4">
                <div className="relative rounded-2xl border border-[#22C55E] bg-white p-5">
                  <span className="absolute -top-3 left-6 rounded-xl bg-[#E2F4E8] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0F172A]">
                    Pick up where you left off
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E2F4E8]">
                        <BookOpen className="text-[#16A34A]" size={20} />
                      </div>
                      <div>
                        <p className="text-lg font-semibold text-[#0F172A]">{pickUpTitle}</p>
                        <p className="text-sm text-[#94A3B8]">{pickUpSubtitle}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full border-4 border-[#E2E8F0] text-sm font-semibold text-[#0F172A]">
                        {pickUpProgress}%
                      </div>
                      <button
                        className="rounded-xl bg-[#16A34A] px-5 py-2 text-sm font-semibold text-white"
                        onClick={() => {
                          if (continueItem?.type === "assignment") onStartTest(continueItem.assignment_id);
                          else if (continueItem?.type === "practice" && onStartPractice) onStartPractice(continueItem.test_id);
                          else if (primaryPlan) handlePlanAction(primaryPlan);
                          else onNavigate("practice");
                        }}
                      >
                        Continue
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {quickCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <div key={card.key} className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F8FAFC]">
                            <Icon size={18} className="text-[#0F172A]" />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-[#0F172A]">{card.label}</p>
                          </div>
                        </div>
                        {card.locked ? (
                          <Lock size={16} className="text-[#F59E0B]" />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#E2E8F0] text-xs font-semibold text-[#0F172A]">
                            {card.progress ?? 0}%
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {lmsEnabled && (
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xl">LMS Snapshot</h3>
            <Chip variant="secondary" size="sm">School Advanced</Chip>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            <Card>
              <p className="text-sm text-[#94A3B8]">Upcoming</p>
              <h3 className="text-xl mt-2">{lmsLoading ? "..." : (lmsOverview?.assignment_count ?? 0)} assignments</h3>
              <p className="text-sm text-[#64748B] mt-2">Due across your active courses.</p>
            </Card>
            <Card>
              <p className="text-sm text-[#94A3B8]">Courses</p>
              <h3 className="text-xl mt-2">{lmsLoading ? "..." : (lmsOverview?.course_count ?? 0)} active</h3>
              <p className="text-sm text-[#64748B] mt-2">Track modules and weekly lessons.</p>
            </Card>
            <Card>
              <p className="text-sm text-[#94A3B8]">Announcements</p>
              <h3 className="text-xl mt-2">{lmsLoading ? "..." : (lmsOverview?.announcement_count ?? 0)}</h3>
              <p className="text-sm text-[#64748B] mt-2">Latest instructor updates.</p>
            </Card>
          </div>

          <div className="grid gap-6 md:grid-cols-2 mt-6">
            <Card>
              <h3 className="text-lg font-semibold">Today’s schedule</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                {lmsUpcoming.length === 0 ? (
                  <li>No upcoming deadlines yet.</li>
                ) : (
                  lmsUpcoming.map((item, index) => (
                    <li key={`${item.title}-${index}`}>
                      {item.start_at ? new Date(item.start_at).toLocaleDateString() : "Upcoming"} — {item.title}
                      {item.teacher_names?.length ? ` · ${item.teacher_names.join(", ")}` : ""}
                      {item.start_at && item.end_at ? ` · ${new Date(item.start_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}-${new Date(item.end_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                    </li>
                  ))
                )}
              </ul>
            </Card>
            <Card>
              <h3 className="text-lg font-semibold">LMS quick actions</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => onNavigate("lms-courses")}>Open courses</Button>
                <Button variant="secondary" onClick={() => onNavigate("lms-courses#assignments")}>View assignments</Button>
                <Button variant="secondary" onClick={() => onNavigate("lms-courses#groups")}>View groups</Button>
                <Button variant="secondary" onClick={() => onNavigate("lms-calendar")}>Calendar</Button>
              </div>
            </Card>
          </div>
        </div>
      )}
      {showGamification ? (
        <div className="mb-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-semibold text-[#0F172A]">Hi, {studentName}!</h2>
              <span className="rounded-xl border border-[#CDEBFF] bg-[#E6F4FF] px-3 py-1 text-sm font-semibold text-[#0F172A]">
                {heroLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm text-[#64748B]">
              <span className="font-semibold text-[#64748B]">Your Stats:</span>
              <span className="font-semibold text-[#0F172A]">{xpTotal} Total XP</span>
              <span>{totalLessons} Lessons</span>
              <span>{totalExercises} Exercises</span>
              <span>{totalQuizzes} Quizzes</span>
              <span>{totalChallenges} Challenges</span>
            </div>
          </div>

          <div
            className="grid gap-6"
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}
          >
            <Card className="relative">
              <div className="flex items-start justify-between">
                <div className="mx-auto flex w-full flex-col items-center py-4">
                  <div className="flex h-40 w-40 items-center justify-center">
                    <img
                      src="/adam.png"
                      alt="Avatar"
                      className="object-contain"
                      style={{ width: "144px", height: "144px" }}
                    />
                  </div>
                  <button className="mt-4 text-sm font-semibold text-[#64748B] underline">
                    Edit avatar
                  </button>
                </div>
                <div className="absolute right-6 top-6 flex h-10 w-10 items-center justify-center rounded-xl bg-[#F1F5F9]">
                  <Sparkles size={18} className="text-[#0F172A]" />
                </div>
              </div>
            </Card>

            <Card>
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF4E6]">
                  <Flame className="text-[#F59E0B]" size={22} />
                </div>
                <div>
                  <p className="text-sm text-[#64748B]">Current Streak</p>
                  <p className="text-xl font-semibold text-[#F59E0B]">{streakDays} days</p>
                </div>
              </div>
              <div className="mt-6 border-t border-[#E2E8F0] pt-4">
                <div className="flex items-center justify-between">
                  {streakWeekLabels.map((label, idx) => {
                    const isActive = idx >= 7 - streakActiveCount;
                    return (
                      <div key={`${label}-${idx}`} className="flex flex-col items-center gap-2 text-xs">
                        <div className={`flex h-9 w-9 items-center justify-center rounded-full ${isActive ? "bg-[#FFE7C2]" : "bg-[#F8FAFC]"}`}>
                          <Flame size={14} className={isActive ? "text-[#F59E0B]" : "text-[#E2E8F0]"} />
                        </div>
                        <span className={isActive ? "text-[#F59E0B]" : "text-[#CBD5F5]"}>{label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card>
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FDECC8]">
                    <Target size={20} className="text-[#F59E0B]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-sm text-[#64748B]">
                      <Clock size={16} />
                      <span>{leagueDaysLeft} days left</span>
                    </div>
                    <p className="text-lg font-semibold text-[#0F172A]">{leagueName}</p>
                  </div>
                </div>
                <button className="text-sm font-semibold text-[#16A34A]">View league</button>
              </div>
              <div className="mt-6 space-y-2">
                <p className="text-sm font-semibold text-[#0F172A]">
                  You're ranked <span className="rounded-lg bg-[#E2F3FF] px-2 py-1 text-[#0F172A]">#{leagueRank}</span>
                </p>
                <p className="text-sm text-[#64748B]">
                  Earn {xpToNext} XP to reach {leagueTarget}
                </p>
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <Card className="mb-8">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">Gamification locked</h3>
              <p className="text-sm text-[#9CA3AF]">Upgrade to Pro to unlock XP, badges, and streaks.</p>
            </div>
            <Button variant="primary" size="sm" onClick={() => onNavigate("practice")}>
              Keep practicing
            </Button>
          </div>
        </Card>
      )}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Mastery Overview</h3>
            <Tooltip>
              <TooltipTrigger asChild>
                <button className="text-xs text-[#1865c1] underline">What is mastery?</button>
              </TooltipTrigger>
              <TooltipContent>Mastery combines answer quality and pacing.</TooltipContent>
            </Tooltip>
          </div>
          {loading ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between mb-4">
                <div className="space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-10 w-16" />
                </div>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Skeleton className="h-3 w-28" />
                  <div className="flex gap-2">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-3 w-20" />
                  <div className="flex gap-2">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-xs text-[#9CA3AF]">Overall mastery</p>
                  <p className="text-3xl" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
                    {mastery?.overall != null ? `${mastery.overall}%` : "—"}
                  </p>
                </div>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-[#9CA3AF] mb-2">Strong concepts</p>
                  <div className="flex flex-wrap gap-2">
                    {(mastery?.strong || []).length === 0 && (
                      <span className="text-xs text-[#9CA3AF]">Not enough data yet</span>
                    )}
                    {(mastery?.strong || []).map((c: any) => (
                      <Chip key={c.concept} variant="success" size="sm">
                        {c.concept}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs text-[#9CA3AF] mb-2">Needs focus</p>
                  <div className="flex flex-wrap gap-2">
                    {(mastery?.weak || []).length === 0 && (
                      <span className="text-xs text-[#9CA3AF]">No weak concepts yet</span>
                    )}
                    {(mastery?.weak || []).map((c: any) => (
                      <Chip key={c.concept} variant="warning" size="sm">
                        {c.concept}
                      </Chip>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </Card>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Continue where you left off</h3>
            <Sparkles className="text-[#1865c1]" size={18} />
          </div>
          {loading ? (
            <div className="glass rounded-xl p-4 space-y-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-8 w-20 rounded-lg" />
            </div>
          ) : continueItem ? (
            <div className="glass rounded-xl p-4">
              <p className="text-sm font-semibold">{continueItem.title}</p>
              <p className="text-xs text-[#9CA3AF] mb-3">
                {continueItem.type === "assignment" ? "Assigned test" : "Practice quiz"} ·{" "}
                {continueItem.progress}% complete
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (continueItem.type === "assignment") onStartTest(continueItem.assignment_id);
                  else if (onStartPractice) onStartPractice(continueItem.test_id);
                }}
              >
                Resume
              </Button>
            </div>
          ) : (
            <div className="text-sm text-[#9CA3AF]">
              Nothing in progress. Start a practice quiz to build momentum.
            </div>
          )}
        </Card>

      </div>
    </div>
  );
}
