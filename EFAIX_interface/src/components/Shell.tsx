import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Bell, ChevronDown, CreditCard, Headphones, LogOut, Mail, Settings, User } from "lucide-react";
import { prefetchApi } from "../utils/api";
import { PlanLevel } from "../auth/AuthContext";

interface ShellProps {
  children: React.ReactNode;
  role: "admin" | "teacher" | "student" | "superadmin";
  userName: string;
  userPhotoUrl?: string;
  planLevel?: PlanLevel;
  activeNav: string;
  onNavClick: (nav: string) => void;
  onLogout: () => void;
}

const MENU_ONLY_IDS = new Set(["settings", "support", "lms-messages", "lms-notifications"]);

export function Shell({ children, role, userName, userPhotoUrl, planLevel = "free", activeNav, onNavClick, onLogout }: ShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isSchoolPlan = planLevel === "school" || planLevel === "school_advanced";
  const lmsEnabled = planLevel === "school_advanced";
  const location = useLocation();

  useEffect(() => {
    // If the user updates their profile photo (or we correct an old cached URL),
    // retry loading the image instead of getting stuck on initials forever.
    setAvatarError(false);
  }, [userPhotoUrl]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  const prefetchMap: Record<ShellProps["role"], Record<string, string[]>> = {
    admin: {
      dashboard: ["/api/admin/overview"],
      users: ["/api/users", "/api/classes", "/api/audit?limit=6"],
      classes: ["/api/classes", "/api/classes/health"],
      tests: ["/api/tests", "/api/classes"],
      reports: ["/api/classes", "/api/assignments/results"],
      "lms-courses": ["/api/lms/courses", "/api/lms/enrollments"],
      "lms-calendar": ["/api/lms/calendar/events", "/api/lms/classes"],
      "lms-messages": ["/api/lms/messages"],
      "lms-notifications": ["/api/lms/notifications"],
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
    superadmin: {
      dashboard: ["/api/superadmin/overview"],
      "support-tickets": ["/api/support/tickets", "/api/support/stats"],
      users: ["/api/users", "/api/classes", "/api/audit?limit=6"],
      schools: ["/api/schools", "/api/users", "/api/classes"],
      tests: ["/api/tests", "/api/classes"],
      settings: ["/api/config", "/api/system/meta"],
    },
    teacher: {
      dashboard: ["/api/tests/my-tests", "/api/classes/health", "/api/teacher/engagement"],
      studio: ["/api/config", "/api/system/meta"],
      tests: ["/api/tests/my-tests"],
      reports: ["/api/classes", "/api/assignments/results"],
      "lms-courses": ["/api/lms/courses"],
      "lms-gradebook": ["/api/lms/gradebook"],
      "lms-calendar": ["/api/lms/calendar/events"],
      "lms-analytics": ["/api/lms/teacher/analytics"],
      "lms-messages": ["/api/lms/messages"],
      "lms-notifications": ["/api/lms/notifications"],
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
    student: {
      dashboard: ["/api/student/overview", "/api/student/plan"],
      courses: ["/api/tests/my-tests", "/api/student/practice/history", "/api/student/overview", "/api/courses", "/api/system/meta"],
      tests: ["/api/assignments/my-assignments", "/api/tests/my-tests", "/api/student/practice/history", "/api/student/overview"],
      reports: ["/api/reports/insights"],
      progress: ["/api/reports/insights", "/api/student/overview"],
      calendar: ["/api/lms/calendar/events"],
      grades: ["/api/lms/grades"],
      messages: ["/api/lms/messages"],
      notifications: ["/api/lms/notifications"],
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
  };

  const planAwarePrefetchMap = useMemo(() => {
    if (role !== "student") return prefetchMap;
    const lms = lmsEnabled
      ? {
          calendar: prefetchMap.student.calendar,
          grades: prefetchMap.student.grades,
          messages: prefetchMap.student.messages,
          notifications: prefetchMap.student.notifications,
        }
      : {};
    const base = {
      dashboard: prefetchMap.student.dashboard,
      courses: prefetchMap.student.courses,
      tests: prefetchMap.student.tests,
      settings: prefetchMap.student.settings,
      support: prefetchMap.student.support,
    };
    if (isSchoolPlan || planLevel === "pro") {
      return {
        ...prefetchMap,
        student: {
          ...base,
          reports: prefetchMap.student.reports,
          progress: prefetchMap.student.progress,
          ...lms,
        },
      };
    }
    return { ...prefetchMap, student: { ...base, ...lms } };
  }, [planLevel, role, isSchoolPlan, lmsEnabled]);

  const prefetchFor = (navId: string) => {
    const paths = planAwarePrefetchMap[role]?.[navId] || [];
    paths.forEach((p) => void prefetchApi(p));
  };

  const rolePrefetchPaths = useMemo(() => {
    const byNav = Object.values(planAwarePrefetchMap[role] || {});
    const uniq = Array.from(new Set(byNav.flat()));
    const priority = [
      "/api/config",
      "/api/system/meta",
      "/api/admin/overview",
      "/api/teacher/engagement",
      "/api/student/overview",
      "/api/student/plan",
      "/api/users",
      "/api/classes",
      "/api/classes/health",
      "/api/tests",
      "/api/tests/my-tests",
      "/api/assignments/my-assignments",
      "/api/assignments/results",
      "/api/student/practice/history",
      "/api/reports/insights",
    ];

    const rank = (p: string) => {
      const idx = priority.indexOf(p);
      return idx === -1 ? 9_999 : idx;
    };

    return uniq.sort((a, b) => rank(a) - rank(b));
  }, [planAwarePrefetchMap, role]);

  const resolvedActiveNav = useMemo(() => {
    const segs = location.pathname.split("/").filter(Boolean);
    const segment = segs[1] || "dashboard";
    const sub = segs[2] || "";

    if (role === "student") {
      if (segment === "lms-dashboard") return "dashboard";
      if (segment === "lms-courses") return "courses";
      if (segment === "lms-calendar") return "calendar";
      if (segment === "lms-grades") return "grades";
      if (segment === "assigned-tests") return "tests";
      if (segment === "practice") return sub === "courses" ? "courses" : "tests";
      if (segment === "quiz") return "tests";
      if (segment === "reports") return "reports";
      if (segment === "weaknesses" || segment === "EFAIXbot") return "progress";
      if (segment === "profile" || segment === "subscription") return "";
      if (segment === "settings" || segment === "support") return "";
      if (segment === "lms-messages" || segment === "lms-notifications") return "";
      return "dashboard";
    }

    if (role === "teacher") {
      if (segment === "lms-dashboard") return "dashboard";
      if (segment === "lms-messages" || segment === "lms-notifications") return "";
      if (segment.startsWith("lms-")) return segment;
      if (segment === "studio") return "studio";
      if (segment === "tests") return "tests";
      if (segment === "reports") return "reports";
      if (segment === "profile" || segment === "subscription") return "";
      if (segment === "settings" || segment === "support") return "";
      return "dashboard";
    }

    if (role === "admin") {
      if (segment === "lms-dashboard") return "dashboard";
      if (segment === "lms-messages" || segment === "lms-notifications") return "";
      if (segment.startsWith("lms-")) return segment;
      if (segment === "users") return "users";
      if (segment === "classes") return "classes";
      if (segment === "tests") return "tests";
      if (segment === "reports") return "reports";
      if (segment === "profile" || segment === "subscription") return "";
      if (segment === "settings" || segment === "support") return "";
      return "dashboard";
    }

    if (role === "superadmin") {
      if (segment === "support-tickets") return "support-tickets";
      if (segment === "users") return "users";
      if (segment === "schools") return "schools";
      if (segment === "tests") return "tests";
      if (segment === "profile" || segment === "subscription") return "";
      if (segment === "settings" || segment === "support") return "";
      return "dashboard";
    }

    return activeNav;
  }, [activeNav, location.pathname, role]);

  useEffect(() => {
    if (!resolvedActiveNav) return;
    prefetchFor(resolvedActiveNav);

    const storageKey = `EFAIX.prefetchDone.${role}`;
    try {
      if (sessionStorage.getItem(storageKey) === "1") return;
    } catch {}

    let canceled = false;
    const schedule = (cb: () => void) => {
      const win = window as any;
      if (typeof win.requestIdleCallback === "function") return win.requestIdleCallback(cb, { timeout: 2500 });
      return window.setTimeout(cb, 300);
    };
    const cancel = (id: any) => {
      const win = window as any;
      if (typeof win.cancelIdleCallback === "function") win.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };

    const id = schedule(() => {
      if (canceled) return;
      (async () => {
        for (const p of rolePrefetchPaths) {
          if (canceled) return;
          await prefetchApi(p);
          await new Promise((r) => window.setTimeout(r, 40));
        }
        try {
          sessionStorage.setItem(storageKey, "1");
        } catch {}
      })().catch(() => {});
    });

    return () => {
      canceled = true;
      cancel(id);
    };
  }, [resolvedActiveNav, role, rolePrefetchPaths]);

  useEffect(() => {
    const intervalMs = 120_000; // 2 minutes
    const id = window.setInterval(() => {
      void prefetchApi("/api/system/meta");
    }, intervalMs);
    return () => window.clearInterval(id);
  }, []);

  const navItems = {
    admin: [
      { id: "dashboard", label: "Dashboard" },
      { id: "users", label: "Users" },
      { id: "classes", label: "Classes" },
      { id: "tests", label: "Tests" },
      { id: "reports", label: "Reports" },
      { id: "lms-courses", label: "LMS Courses" },
      { id: "lms-calendar", label: "LMS Calendar" },
      { id: "lms-messages", label: "LMS Messages" },
      { id: "lms-notifications", label: "LMS Notifications" },
      { id: "support", label: "Support" },
    ],
    superadmin: [
      { id: "dashboard", label: "Dashboard" },
      { id: "support-tickets", label: "Support Tickets" },
      { id: "users", label: "Users" },
      { id: "schools", label: "Schools" },
      { id: "tests", label: "Tests" },
      { id: "settings", label: "Settings" },
    ],
    teacher: [
      { id: "dashboard", label: "Dashboard" },
      { id: "studio", label: "Quiz Studio" },
      { id: "tests", label: "My Tests" },
      { id: "reports", label: "Reports" },
      { id: "lms-courses", label: "LMS Courses" },
      { id: "lms-gradebook", label: "LMS Gradebook" },
      { id: "lms-calendar", label: "LMS Calendar" },
      { id: "lms-analytics", label: "LMS Analytics" },
      { id: "lms-messages", label: "LMS Messages" },
      { id: "lms-notifications", label: "LMS Notifications" },
      { id: "support", label: "Support" },
    ],
    student: [
      { id: "dashboard", label: "Dashboard" },
      { id: "courses", label: "Courses" },
      { id: "calendar", label: "Calendar" },
      { id: "grades", label: "Grades" },
      { id: "tests", label: "Tests" },
      { id: "reports", label: "Reports" },
      { id: "progress", label: "My progress" },
    ],
  };

  const items = useMemo(() => {
    if (role !== "student") {
      const base = navItems[role].filter((item) => !MENU_ONLY_IDS.has(item.id));
      return lmsEnabled ? base : base.filter((item) => !item.id.startsWith("lms-"));
    }

    const allowed = new Set<string>(["dashboard", "courses", "tests"]);
    if (planLevel === "pro" || isSchoolPlan) {
      allowed.add("reports");
      allowed.add("progress");
    }
    if (lmsEnabled) {
      allowed.add("calendar");
      allowed.add("grades");
    }
    return navItems.student.filter((item) => allowed.has(item.id));
  }, [navItems, planLevel, role, isSchoolPlan, lmsEnabled]);

  const menuItems = [
    { id: "profile", label: "Profile", icon: User },
    { id: "settings", label: "Settings", icon: Settings },
    { id: "subscription", label: "Subscription", icon: CreditCard },
    { id: "support", label: "Support", icon: Headphones },
  ];

  const showComms = lmsEnabled;
  const badge = (value: number) =>
    value > 0 ? (
      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[var(--efaix-badge)] text-[10px] leading-[18px] text-white text-center font-semibold px-1">
        {value > 9 ? "9+" : value}
      </span>
    ) : null;

  const handleMenuAction = (action: string) => {
    if (action === "logout") {
      onLogout();
      return;
    }
    onNavClick(action);
  };

  return (
    <div className="efaix-shell min-h-screen flex flex-col bg-[var(--efaix-surface)]">
      <div className="h-[3px] w-full bg-[var(--efaix-line-top)]" />
      <motion.header
        initial={{ y: -12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="bg-[var(--efaix-surface)]"
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-2">
          <div className="flex items-center gap-4">
            <img src="/logo.svg" alt="EFAIX" className="w-auto" style={{ height: "50px" }} />

            <nav className="hidden lg:flex flex-1 justify-center overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-2 min-w-max">
                {items.map((item) => {
                  const isActive = resolvedActiveNav === item.id;
                  const activeStyle = isActive
                    ? {
                        backgroundColor: "var(--efaix-blue-soft)",
                        color: "var(--efaix-blue)",
                      }
                    : undefined;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavClick(item.id)}
                      onPointerDown={() => prefetchFor(item.id)}
                      onMouseEnter={() => prefetchFor(item.id)}
                      onFocus={() => prefetchFor(item.id)}
                      style={activeStyle}
                      className={`px-4 py-2 rounded-2xl text-sm font-semibold transition-colors ${
                        isActive ? "" : "text-[var(--efaix-slate)] hover:bg-[#edf2ff]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div className="ml-auto flex items-center gap-3">
              {showComms && (
                <button
                  type="button"
                  onClick={() => onNavClick("messages")}
                  className="relative w-10 h-10 rounded-full bg-white border border-white shadow-sm hover:border-[#dce6ff] transition-colors"
                  aria-label="Messages"
                >
                  <Mail size={18} className="mx-auto text-[#111827]" />
                  {badge(1)}
                </button>
              )}
              {showComms && (
                <button
                  type="button"
                  onClick={() => onNavClick("notifications")}
                  className="relative w-10 h-10 rounded-full bg-white border border-white shadow-sm hover:border-[#dce6ff] transition-colors"
                  aria-label="Notifications"
                >
                  <Bell size={18} className="mx-auto text-[#111827]" />
                  {badge(1)}
                </button>
              )}

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-full bg-white pr-2 pl-1.5 py-1 border border-white shadow-sm hover:border-[#dce6ff] transition-colors"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                >
                  <div
                    className="w-10 h-10 rounded-full overflow-hidden bg-[var(--efaix-blue-soft)] flex items-center justify-center text-lg font-semibold text-[var(--efaix-blue)]"
                    style={{
                      backgroundImage: userPhotoUrl && !avatarError ? undefined : "linear-gradient(135deg, #1f5ed7, #3f7cf0)",
                    }}
                  >
                    {userPhotoUrl && !avatarError ? (
                      <img
                        src={userPhotoUrl}
                        alt={userName}
                        className="w-full h-full object-cover"
                        onError={() => setAvatarError(true)}
                        onLoad={() => setAvatarError(false)}
                      />
                    ) : (
                      userName.charAt(0).toUpperCase()
                    )}
                  </div>
                  <ChevronDown size={18} className="text-[#111827]" />
                </button>

                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="absolute right-0 mt-3 w-72 rounded-2xl bg-white shadow-xl border border-[#e2e8f0] overflow-hidden z-50"
                    >
                      <div className="px-4 py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[#0f172a]">{userName}</p>
                        </div>
                        <span className="px-3 py-1 rounded-xl text-xs font-semibold text-white bg-[var(--efaix-badge)]">
                          {role === "superadmin" ? "Superadmin" : role.charAt(0).toUpperCase() + role.slice(1)}
                        </span>
                      </div>
                      <div className="h-px bg-[#e2e8f0]" />
                      <div className="py-2">
                        {menuItems.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setMenuOpen(false);
                                handleMenuAction(item.id);
                              }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-sm font-semibold text-[#111827] hover:bg-[#f1f5ff] transition-colors"
                            >
                              <Icon size={18} />
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="h-px bg-[#e2e8f0]" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          handleMenuAction("logout");
                        }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold text-[var(--efaix-badge)] hover:bg-[#fff1f1] transition-colors"
                      >
                        <LogOut size={18} />
                        Log out
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <nav className="mt-3 lg:hidden overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 min-w-max">
              {items.map((item) => {
                const isActive = resolvedActiveNav === item.id;
                const activeStyle = isActive
                  ? {
                      backgroundColor: "var(--efaix-blue-soft)",
                      color: "var(--efaix-blue)",
                    }
                  : undefined;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavClick(item.id)}
                    onPointerDown={() => prefetchFor(item.id)}
                    style={activeStyle}
                    className={`px-4 py-2 rounded-2xl text-sm font-semibold transition-colors ${
                      isActive ? "" : "text-[var(--efaix-slate)] hover:bg-[#edf2ff]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
        <div style={{ height: "4px", backgroundColor: "#1f5ed7" }} aria-hidden="true" />
      </motion.header>

      <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 lg:p-8 bg-[var(--efaix-surface)]">
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
