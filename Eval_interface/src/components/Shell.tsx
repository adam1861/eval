import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, CreditCard, Headphones, LogOut, Settings, User } from "lucide-react";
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

const MENU_ONLY_IDS = new Set(["settings", "support"]);

export function Shell({ children, role, userName, userPhotoUrl, planLevel = "free", activeNav, onNavClick, onLogout }: ShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const chunkPreloadedRef = useRef<Set<string>>(new Set());
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const isSchoolPlan = planLevel === "school";
  const location = useLocation();

  useEffect(() => {
    // If the user updates their profile photo (or we correct an old cached URL),
    // retry loading the image instead of getting stuck on initials forever.
    setAvatarError(false);
  }, [userPhotoUrl]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      const trigger = triggerRef.current;
      const panel = menuPanelRef.current;
      if (trigger && trigger.contains(target)) return;
      if (panel && panel.contains(target)) return;
      setMenuOpen(false);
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

  useEffect(() => {
    if (!menuOpen) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const right = Math.max(12, window.innerWidth - rect.right);
    const top = rect.bottom + 12;
    setMenuPos({ top, right });
  }, [menuOpen]);

  const prefetchMap: Record<ShellProps["role"], Record<string, string[]>> = {
    admin: {
      dashboard: ["/api/admin/overview"],
      users: ["/api/users", "/api/classes", "/api/audit?limit=6"],
      classes: ["/api/classes", "/api/classes/health"],
      tests: ["/api/tests", "/api/classes"],
      reports: ["/api/classes", "/api/assignments/results"],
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
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
    student: {
      dashboard: ["/api/student/overview", "/api/student/plan"],
      courses: ["/api/tests/my-tests", "/api/student/practice/history", "/api/student/overview", "/api/courses", "/api/system/meta"],
      tests: ["/api/assignments/my-assignments", "/api/tests/my-tests", "/api/student/practice/history", "/api/student/overview"],
      reports: ["/api/reports/insights"],
      progress: ["/api/reports/insights", "/api/student/overview"],
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
  };

  const planAwarePrefetchMap = useMemo(() => {
    if (role !== "student") return prefetchMap;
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
        },
      };
    }
    return { ...prefetchMap, student: { ...base } };
  }, [planLevel, role, isSchoolPlan, prefetchMap]);

  const prefetchFor = (navId: string) => {
    const paths = planAwarePrefetchMap[role]?.[navId] || [];
    paths.forEach((p) => void prefetchApi(p));
  };

  const preloadChunk = (key: string, loader: () => Promise<unknown>) => {
    if (chunkPreloadedRef.current.has(key)) return;
    chunkPreloadedRef.current.add(key);
    void loader().catch(() => {
      chunkPreloadedRef.current.delete(key);
    });
  };

  const preloadForNav = (navId: string) => {
    if (role === "student") {
      if (navId === "dashboard") preloadChunk("student:dashboard", () => import("../pages/student/DashboardPage"));
      else if (navId === "courses") {
        preloadChunk("student:courses", () => import("../pages/student/CoursesPage"));
        preloadChunk("student:course-detail", () => import("../pages/student/CourseDetailPage"));
      } else if (navId === "tests") {
        preloadChunk("student:tests", () => import("../pages/student/TestsPage"));
        preloadChunk("student:quiz-assigned", () => import("../pages/student/QuizAssignedPage"));
        preloadChunk("student:quiz-practice", () => import("../pages/student/QuizPracticePage"));
      } else if (navId === "reports") preloadChunk("shared:reports", () => import("../pages/shared/ReportsPage"));
      else if (navId === "progress") {
        preloadChunk("student:weakness", () => import("../pages/student/WeaknessPage"));
        preloadChunk("student:evalbot", () => import("../pages/student/EvalBotPage"));
      }
      return;
    }

    if (role === "teacher") {
      if (navId === "dashboard") preloadChunk("teacher:dashboard", () => import("../pages/teacher/DashboardPage"));
      else if (navId === "studio") preloadChunk("teacher:studio", () => import("../pages/teacher/StudioPage"));
      else if (navId === "tests") preloadChunk("teacher:tests", () => import("../pages/teacher/TestsPage"));
      else if (navId === "reports") preloadChunk("teacher:reports", () => import("../pages/teacher/ReportsPage"));
      else if (navId === "support") preloadChunk("shared:support", () => import("../pages/shared/SupportPage"));
      return;
    }

    if (role === "admin") {
      if (navId === "dashboard") preloadChunk("admin:dashboard", () => import("../pages/admin/DashboardPage"));
      else if (navId === "users") preloadChunk("admin:users", () => import("../pages/admin/UsersPage"));
      else if (navId === "classes") preloadChunk("admin:classes", () => import("../pages/admin/ClassesPage"));
      else if (navId === "tests") preloadChunk("admin:tests", () => import("../pages/admin/TestsPage"));
      else if (navId === "reports") preloadChunk("admin:reports", () => import("../pages/admin/ReportsPage"));
      else if (navId === "support") preloadChunk("shared:support", () => import("../pages/shared/SupportPage"));
      return;
    }

    if (role === "superadmin") {
      if (navId === "dashboard") preloadChunk("superadmin:dashboard", () => import("../pages/superadmin/DashboardPage"));
      else if (navId === "support-tickets") preloadChunk("superadmin:support-tickets", () => import("../pages/superadmin/SupportTicketsPage"));
      else if (navId === "users") preloadChunk("admin:users", () => import("../pages/admin/UsersPage"));
      else if (navId === "schools") preloadChunk("superadmin:schools", () => import("../pages/superadmin/SchoolsPage"));
      else if (navId === "tests") preloadChunk("admin:tests", () => import("../pages/admin/TestsPage"));
      else if (navId === "settings") preloadChunk("shared:settings", () => import("../pages/shared/SettingsPage"));
    }
  };

  const preloadForMenu = (menuId: string) => {
    if (menuId === "profile") preloadChunk("shared:profile", () => import("../pages/shared/ProfilePage"));
    else if (menuId === "settings") preloadChunk("shared:settings", () => import("../pages/shared/SettingsPage"));
    else if (menuId === "subscription") preloadChunk("shared:subscription", () => import("../pages/shared/SubscriptionPage"));
    else if (menuId === "support") preloadChunk("shared:support", () => import("../pages/shared/SupportPage"));
  };

  const warmNav = (navId: string) => {
    prefetchFor(navId);
    preloadForNav(navId);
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
      if (segment === "assigned-tests") return "tests";
      if (segment === "practice") return sub === "courses" ? "courses" : "tests";
      if (segment === "quiz") return "tests";
      if (segment === "reports") return "reports";
      if (segment === "weaknesses" || segment === "Evalbot") return "progress";
      if (segment === "profile" || segment === "subscription") return "";
      if (segment === "settings" || segment === "support") return "";
      return "dashboard";
    }

    if (role === "teacher") {
      if (segment === "studio") return "studio";
      if (segment === "tests") return "tests";
      if (segment === "reports") return "reports";
      if (segment === "profile" || segment === "subscription") return "";
      if (segment === "settings" || segment === "support") return "";
      return "dashboard";
    }

    if (role === "admin") {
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

    const storageKey = `Eval.prefetchDone.${role}`;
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
      { id: "support", label: "Support" },
    ],
    student: [
      { id: "dashboard", label: "Dashboard" },
      { id: "courses", label: "Courses" },
      { id: "tests", label: "Tests" },
      { id: "reports", label: "Reports" },
      { id: "progress", label: "My progress" },
    ],
  };

  const items = useMemo(() => {
    if (role !== "student") {
      return navItems[role].filter((item) => !MENU_ONLY_IDS.has(item.id));
    }

    const allowed = new Set<string>(["dashboard", "courses", "tests"]);
    if (planLevel === "pro" || isSchoolPlan) {
      allowed.add("reports");
      allowed.add("progress");
    }
    return navItems.student.filter((item) => allowed.has(item.id));
  }, [navItems, planLevel, role, isSchoolPlan]);

  const menuItems = [
    { id: "profile", label: "Profile", icon: User },
    { id: "settings", label: "Settings", icon: Settings },
    { id: "subscription", label: "Subscription", icon: CreditCard },
    { id: "support", label: "Support", icon: Headphones },
  ];

  const handleMenuAction = (action: string) => {
    if (action === "logout") {
      onLogout();
      return;
    }
    onNavClick(action);
  };

  return (
    <div className="eval-shell min-h-screen flex flex-col">
      <div className="h-[4px] w-full bg-gradient-to-r from-[var(--eval-accent)] via-[var(--eval-accent-2)] to-transparent" />
      <motion.header
        initial={{ y: -12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="py-4"
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="eval-header flex flex-wrap items-center gap-4 px-5 py-4 md:px-7">
            <img src="/logo.svg" alt="Eval" className="w-auto" style={{ height: "60px" }} />

            <nav className="hidden lg:flex flex-1 justify-center overflow-x-auto no-scrollbar">
              <div className="eval-nav flex items-center gap-1 min-w-max">
                {items.map((item) => {
                  const isActive = resolvedActiveNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavClick(item.id)}
                      onPointerDown={() => warmNav(item.id)}
                      onMouseEnter={() => warmNav(item.id)}
                      onFocus={() => warmNav(item.id)}
                      className={`eval-nav-button ${isActive ? "is-active" : ""}`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div className="ml-auto flex items-center gap-3">
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  ref={triggerRef}
                  className="flex items-center gap-2 rounded-full bg-white/80 pr-3 pl-2 py-1.5 border border-white/60 shadow-sm hover:border-[var(--eval-border)] transition-colors"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                >
                  <div
                    className="eval-avatar w-11 h-11 rounded-full overflow-hidden flex items-center justify-center text-lg font-semibold"
                    style={{
                      backgroundImage: userPhotoUrl && !avatarError ? undefined : "linear-gradient(135deg, var(--eval-accent), var(--eval-accent-2))",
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

                {typeof document !== "undefined" && menuOpen && menuPos
                  ? createPortal(
                      <AnimatePresence>
                        <motion.div
                          ref={menuPanelRef}
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          className="eval-menu fixed w-72 bg-white overflow-hidden z-[9999] pointer-events-auto"
                          style={{ top: menuPos.top, right: menuPos.right }}
                        >
                          <div className="px-4 py-3 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-[#0f172a]">{userName}</p>
                            </div>
                            <span className="px-3 py-1 rounded-xl text-xs font-semibold text-white bg-[var(--eval-badge)]">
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
                                  onPointerDown={() => preloadForMenu(item.id)}
                                  onMouseEnter={() => preloadForMenu(item.id)}
                                  onFocus={() => preloadForMenu(item.id)}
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
                            className="w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold text-[var(--eval-badge)] hover:bg-[#fff1f1] transition-colors"
                          >
                            <LogOut size={18} />
                            Log out
                          </button>
                        </motion.div>
                      </AnimatePresence>,
                      document.body
                    )
                  : null}
              </div>
            </div>
          </div>

          <nav className="mt-3 lg:hidden overflow-x-auto no-scrollbar">
            <div className="eval-nav flex items-center gap-1 min-w-max">
              {items.map((item) => {
                const isActive = resolvedActiveNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavClick(item.id)}
                    onPointerDown={() => prefetchFor(item.id)}
                    className={`eval-nav-button ${isActive ? "is-active" : ""}`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
        <div className="mt-4 h-[4px] w-full bg-gradient-to-r from-[var(--eval-accent)] via-[var(--eval-accent-2)] to-transparent" aria-hidden="true" />
      </motion.header>

      <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 lg:p-8 bg-transparent">
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
