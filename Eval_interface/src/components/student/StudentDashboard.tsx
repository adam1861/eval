import { useEffect, useMemo, useRef, useState } from "react";
import type { PlanLevel } from "../../auth/AuthContext";
import { api, peekApiCache } from "../../utils/api";
import { useToast } from "../Toast";
import "./student-dashboard.css";
import DASHBOARD_HTML from "../../../student-dashboard.html?raw";

interface StudentDashboardProps {
  onNavigate: (page: string) => void;
  onStartTest: (assignmentId: string) => void;
  onStartPractice?: (testId: string) => void;
  planLevel?: PlanLevel;
}

type Overview = {
  mastery?: { overall?: number };
  streak?: { days?: number };
  gamification?: { xp_total?: number; level?: number };
  continue?: { type?: string; assignment_id?: string } | null;
  progress?: { date: string; mastery?: number; questions?: number }[];
  base_test_id?: string | null;
};

type PracticeHistory = { sessions: { question_count?: number }[] };

type Assignments = { assignments: { status?: string }[] };

function clampNumber(v: any, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return n;
}

function formatInt(n: number): string {
  try {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Math.round(n));
  } catch {
    return String(Math.round(n));
  }
}

function dayLabel(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  const map = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return map[dt.getUTCDay()] || "Day";
}

function extractMainInnerHtml(html: string): string {
  const mainIdx = html.indexOf("<main");
  if (mainIdx === -1) return "";
  const gt = html.indexOf(">", mainIdx);
  if (gt === -1) return "";
  const end = html.indexOf("</main>", gt);
  if (end === -1) return "";
  return html.slice(gt + 1, end);
}

const MAIN_INNER_HTML_RAW = extractMainInnerHtml(DASHBOARD_HTML);

function sanitizeMainHtml(html: string): string {
  // Disable inline handlers so nothing tries to call missing globals.
  return html.replace(/\sonclick="[^"]*"/g, "");
}

const MAIN_INNER_HTML = sanitizeMainHtml(MAIN_INNER_HTML_RAW);

function runCountUp(root: HTMLElement): () => void {
  const els = Array.from(root.querySelectorAll<HTMLElement>(".count-up"));
  for (const el of els) el.textContent = "0";

  const dur = 850;
  const obs = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        const target = Math.max(0, Math.round(Number(el.dataset.target || 0)));
        const start = performance.now();
        const tick = (now: number) => {
          const p = Math.min((now - start) / dur, 1);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = String(Math.floor(eased * target));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        obs.unobserve(el);
      }
    },
    { threshold: 0.5 }
  );

  els.forEach((el) => obs.observe(el));
  return () => obs.disconnect();
}

function renderBarChart(root: HTMLElement, rows: { d: string; s: number; x: number }[]): () => void {
  const chartEl = root.querySelector<HTMLElement>("#chart");
  if (!chartEl) return () => {};
  chartEl.replaceChildren();
  const timers: number[] = [];

  rows.forEach((r, i) => {
    const col = document.createElement("div");
    col.className = "bc-col";

    const pair = document.createElement("div");
    pair.className = "bc-pair";

    const b1 = document.createElement("div");
    b1.className = "bc-bar bc-bar-a";
    b1.style.height = "0px";
    b1.title = `${r.d}: ${r.s}%`;

    const b2 = document.createElement("div");
    b2.className = "bc-bar bc-bar-b";
    b2.style.height = "0px";
    b2.title = `${r.d}: ${r.x} sessions`;

    const lbl = document.createElement("div");
    lbl.className = "bc-label";
    lbl.textContent = r.d;

    pair.append(b1, b2);
    col.append(pair, lbl);
    chartEl.appendChild(col);

    const t = window.setTimeout(() => {
      b1.style.height = `${Math.max(0, Math.min(100, Math.round(r.s)))}px`;
      b2.style.height = `${Math.max(0, Math.min(100, Math.round(r.x * 13)))}px`;
    }, 100 + i * 50);
    timers.push(t);
  });

  return () => timers.forEach((t) => window.clearTimeout(t));
}

export function StudentDashboard({ onNavigate, onStartTest, onStartPractice, planLevel = "free" }: StudentDashboardProps) {
  const { showToast } = useToast();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const isSchool = planLevel === "school";
  const canAccessReports = planLevel === "pro" || isSchool;

  const cachedOverview = peekApiCache<Overview>("/api/student/overview").value;
  const cachedHistory = peekApiCache<PracticeHistory>("/api/student/practice/history").value;
  const cachedAssignments = peekApiCache<Assignments>("/api/assignments/my-assignments").value;

  const [overview, setOverview] = useState<Overview | null>(cachedOverview);
  const [history, setHistory] = useState<PracticeHistory | null>(cachedHistory);
  const [assignments, setAssignments] = useState<Assignments | null>(cachedAssignments);
  const [loading, setLoading] = useState<boolean>(() => cachedOverview == null);

  const firstName = useMemo(() => {
    try {
      const raw = String(localStorage.getItem("Eval.user_full_name") || "").trim();
      return raw.split(/\s+/)[0] || "Student";
    } catch {
      return "Student";
    }
  }, []);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }, []);

  const streakDays = clampNumber(overview?.streak?.days, 0);
  const xpTotal = clampNumber(overview?.gamification?.xp_total, 0);
  const level = Math.max(1, clampNumber(overview?.gamification?.level, 1));
  const overallMastery = Math.round(clampNumber(overview?.mastery?.overall, 0));

  const practiceSessions = Array.isArray(history?.sessions) ? history!.sessions : [];
  const exercisesDone = practiceSessions.reduce((sum, s) => sum + clampNumber(s?.question_count, 0), 0);

  const assignmentList = Array.isArray(assignments?.assignments) ? assignments!.assignments : [];
  const completedAssignments = assignmentList.filter((a) => String(a?.status || "").toLowerCase() === "completed").length;
  const pendingAssignments = assignmentList.filter((a) => String(a?.status || "").toLowerCase() !== "completed").length;

  const testsCompleted = completedAssignments + practiceSessions.length;
  const pendingTests = isSchool ? pendingAssignments : 0;

  const chartRows = useMemo(() => {
    const prog = Array.isArray(overview?.progress) ? overview!.progress! : [];
    if (!prog.length) {
      return [
        { d: "Mon", s: 65, x: 3 },
        { d: "Tue", s: 82, x: 5 },
        { d: "Wed", s: 70, x: 2 },
        { d: "Thu", s: 91, x: 6 },
        { d: "Fri", s: 78, x: 4 },
        { d: "Sat", s: 55, x: 1 },
        { d: "Sun", s: 88, x: 5 },
      ];
    }
    return prog.slice(-7).map((p) => ({
      d: dayLabel(p.date),
      s: Math.round(clampNumber(p.mastery, 0)),
      x: Math.max(0, Math.round(clampNumber(p.questions, 0))),
    }));
  }, [overview?.progress]);

  const [, setTab] = useState<"week" | "month" | "year">("week");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const [o, h, a] = await Promise.all([
          api<Overview>("/api/student/overview").catch(() => null),
          api<PracticeHistory>("/api/student/practice/history").catch(() => null),
          isSchool ? api<Assignments>("/api/assignments/my-assignments").catch(() => null) : Promise.resolve(null),
        ]);
        if (!alive) return;
        if (o) setOverview(o);
        if (h) setHistory(h);
        if (a) setAssignments(a);
      } catch (err: any) {
        if (!alive) return;
        showToast(err?.message || "Failed to load dashboard", "error");
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isSchool, showToast]);

  // Wire interactions + dynamic values to the imported HTML.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    // Dynamic hero greeting/name.
    const h1 = root.querySelector<HTMLElement>(".hero h1");
    if (h1) {
      h1.innerHTML = `${greeting}, <span>${firstName}.</span><br>Ready to learn?`;
    }

    // XP badge.
    const badge = root.querySelector<HTMLElement>(".xp-badge");
    if (badge) {
      const strong = badge.querySelector<HTMLElement>("strong");
      if (strong) strong.textContent = `${formatInt(xpTotal)} XP`;
      const textNode = Array.from(badge.childNodes).find(
        (n) => n.nodeType === Node.TEXT_NODE && String(n.textContent || "").includes("Level")
      );
      if (textNode) textNode.textContent = `\n        Level ${level} \u00A0\u00B7\u00A0 `;
    }

    // Count-up targets.
    const streak = root.querySelector<HTMLElement>(".streak-number.count-up");
    if (streak) streak.dataset.target = String(streakDays);

    const statTargets: Record<string, number> = {
      "Overall Mastery": overallMastery,
      "Tests Completed": testsCompleted,
      "Exercises Done": exercisesDone,
      "Pending Tests": pendingTests,
    };
    for (const stat of Array.from(root.querySelectorAll<HTMLElement>(".stat"))) {
      const name = (stat.querySelector(".stat-name")?.textContent || "").trim();
      const el = stat.querySelector<HTMLElement>(".count-up");
      if (!el) continue;
      if (name && Object.prototype.hasOwnProperty.call(statTargets, name)) {
        el.dataset.target = String(statTargets[name]);
      }
    }

    const qaAssigned = root.querySelector<HTMLElement>(".qa.d2 .qa-s");
    if (qaAssigned) {
      qaAssigned.textContent = isSchool ? `${pendingAssignments} assigned` : "Explore tests";
    }

    const stopCountUp = runCountUp(root);
    let stopChart = renderBarChart(root, chartRows);

    const off: Array<() => void> = [];
    const on = (el: Element | null, handler: (ev: Event) => void) => {
      if (!el) return;
      el.addEventListener("click", handler);
      off.push(() => el.removeEventListener("click", handler));
    };

    const onClickReports = () => {
      if (!canAccessReports) {
        showToast("Upgrade to Pro to access reports.", "info");
        onNavigate("subscription");
        return;
      }
      onNavigate("reports");
    };

    const onClickAssigned = () => {
      if (!isSchool) {
        showToast("Assigned tests are available on School plan.", "info");
        onNavigate("subscription");
        return;
      }
      const cont = overview?.continue;
      const nextId = cont && cont.type === "assignment" ? String(cont.assignment_id || "").trim() : "";
      if (nextId) {
        onStartTest(nextId);
        return;
      }
      onNavigate("assigned");
    };

    const onClickPractice = () => {
      const testId = String(overview?.base_test_id || "").trim();
      if (onStartPractice && testId) {
        onStartPractice(testId);
        return;
      }
      onNavigate("practice/courses");
    };

    const heroPrimary = root.querySelector(".hero-btns .btn.btn-primary");
    const heroSecondary = root.querySelector(".hero-btns .btn.btn-secondary");
    on(heroPrimary, (e) => {
      e.preventDefault();
      onClickAssigned();
    });
    on(heroSecondary, (e) => {
      e.preventDefault();
      onClickPractice();
    });

    const overviewLink = Array.from(root.querySelectorAll<HTMLAnchorElement>(".section-label a")).find((a) =>
      (a.textContent || "").includes("All reports")
    );
    on(overviewLink, (e) => {
      e.preventDefault();
      onClickReports();
    });

    const otherSectionLinks = Array.from(root.querySelectorAll<HTMLAnchorElement>(".section-label a")).filter((a) => a !== overviewLink);
    for (const link of otherSectionLinks) {
      on(link, (e) => {
        e.preventDefault();
        showToast("Loading...", "info");
      });
    }

    const learningCta = root.querySelector(".btn.btn-dark");
    on(learningCta, (e) => {
      e.preventDefault();
      onClickPractice();
    });

    const subjects = Array.from(root.querySelectorAll<HTMLElement>(".subj"));
    for (const subj of subjects) {
      on(subj, (e) => {
        e.preventDefault();
        const name = (subj.querySelector(".subj-name")?.textContent || "").trim() || "subject";
        showToast(`Opening ${name}...`, "info");
      });
    }

    const recentSeeAll = root.querySelector(".card.d3 .card-head a");
    on(recentSeeAll, (e) => {
      e.preventDefault();
      onNavigate("tests");
    });

    const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>(".tab-row .tab"));
    for (const t of tabs) {
      on(t, (e) => {
        e.preventDefault();
        const label = (t.textContent || "").trim().toLowerCase();
        if (label === "week") setTab("week");
        else if (label === "month") setTab("month");
        else setTab("year");
        tabs.forEach((x) => x.classList.remove("on"));
        t.classList.add("on");
        showToast("Switching view...", "info");
        stopChart();
        stopChart = renderBarChart(root, chartRows);
      });
    }

    // Recommendations and quick actions.
    const recs = Array.from(root.querySelectorAll<HTMLElement>(".rec"));
    on(recs[0], (e) => {
      e.preventDefault();
      showToast("Opening AI session...", "info");
      onNavigate("Evalbot");
    });
    on(recs[1], (e) => {
      e.preventDefault();
      showToast("Opening exercise set...", "info");
      onClickPractice();
    });
    on(recs[2], (e) => {
      e.preventDefault();
      showToast("Loading challenge...", "info");
    });

    const qas = Array.from(root.querySelectorAll<HTMLElement>(".qa"));
    on(qas[0], (e) => {
      e.preventDefault();
      showToast("Opening courses...", "info");
      onNavigate("practice/courses");
    });
    on(qas[1], (e) => {
      e.preventDefault();
      showToast("Opening tests...", "info");
      onNavigate("tests");
    });
    on(qas[2], (e) => {
      e.preventDefault();
      showToast("Opening EvalBot...", "info");
      onNavigate("Evalbot");
    });
    on(qas[3], (e) => {
      e.preventDefault();
      if (!canAccessReports) {
        showToast("Upgrade to Pro to access reports.", "info");
        onNavigate("subscription");
        return;
      }
      showToast("Opening reports...", "info");
      onNavigate("reports");
    });
    on(qas[4], (e) => {
      e.preventDefault();
      showToast("Opening challenges...", "info");
    });

    // Assigned activity row (WW2 Assessment) is the 3rd act element.
    const acts = Array.from(root.querySelectorAll<HTMLElement>(".act"));
    on(acts[2], (e) => {
      e.preventDefault();
      onClickAssigned();
    });

    return () => {
      off.forEach((fn) => fn());
      stopCountUp();
      stopChart();
    };
  }, [
    canAccessReports,
    chartRows,
    exercisesDone,
    firstName,
    greeting,
    isSchool,
    level,
    onNavigate,
    onStartPractice,
    onStartTest,
    overallMastery,
    pendingTests,
    pendingAssignments,
    showToast,
    streakDays,
    testsCompleted,
    xpTotal,
    overview?.continue,
    overview?.base_test_id,
  ]);

  return (
    <div className="sdash-viewport" aria-busy={loading ? "true" : "false"}>
      <div ref={rootRef} className="sdash" dangerouslySetInnerHTML={{ __html: MAIN_INNER_HTML }} />
    </div>
  );
}
