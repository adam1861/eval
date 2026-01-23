import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  Bot,
  ClipboardList,
  FileText,
  GraduationCap,
  Headphones,
  LayoutGrid,
  LogOut,
  Mail,
  Menu,
  Settings,
  Sparkles,
  Target,
  Users,
  X,
} from "lucide-react";
import { Chip } from "./Chip";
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

export function Shell({ children, role, userName, userPhotoUrl, planLevel = "free", activeNav, onNavClick, onLogout }: ShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const isSchoolPlan = planLevel === "school" || planLevel === "school_advanced";
  const lmsEnabled = planLevel === "school_advanced";

  useEffect(() => {
    // If the user updates their profile photo (or we correct an old cached URL),
    // retry loading the image instead of getting stuck on initials forever.
    setAvatarError(false);
  }, [userPhotoUrl]);

  const prefetchMap: Record<ShellProps["role"], Record<string, string[]>> = {
    admin: {
      dashboard: ["/api/admin/overview"],
      users: ["/api/users", "/api/classes", "/api/audit?limit=6"],
      classes: ["/api/classes", "/api/classes/health"],
      tests: ["/api/tests", "/api/classes"],
      reports: ["/api/classes", "/api/assignments/results"],
      "lms-courses": ["/api/lms/courses", "/api/lms/enrollments"],
      "lms-groups": ["/api/lms/groups", "/api/lms/courses", "/api/lms/assignments"],
      "lms-calendar": ["/api/lms/calendar/events", "/api/lms/classes"],
      "lms-messages": ["/api/lms/messages"],
      "lms-notifications": ["/api/lms/notifications"],
      "lms-evaluations": ["/api/lms/teacher-evaluations", "/api/lms/courses"],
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
      "lms-assignments": ["/api/lms/assignments", "/api/lms/courses"],
      "lms-gradebook": ["/api/lms/gradebook"],
      "lms-calendar": ["/api/lms/calendar/events"],
      "lms-analytics": ["/api/lms/teacher/analytics"],
      "lms-messages": ["/api/lms/messages"],
      "lms-notifications": ["/api/lms/notifications"],
      "lms-groups": ["/api/lms/groups", "/api/lms/courses", "/api/lms/assignments"],
      "lms-evaluations": ["/api/lms/teacher-evaluations", "/api/lms/courses"],
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
    student: {
      dashboard: ["/api/student/overview", "/api/student/plan"],
      assigned: ["/api/assignments/my-assignments"],
      practice: ["/api/tests/my-tests", "/api/student/practice/history", "/api/student/overview", "/api/courses", "/api/system/meta"],
      reports: ["/api/reports/insights"],
      EFAIXbot: ["/api/student/overview"],
      weaknesses: ["/api/reports/insights", "/api/student/overview"],
      "lms-courses": ["/api/lms/courses"],
      "lms-assignments": ["/api/lms/assignments"],
      "lms-grades": ["/api/lms/grades"],
      "lms-calendar": ["/api/lms/calendar/events"],
      "lms-messages": ["/api/lms/messages"],
      "lms-notifications": ["/api/lms/notifications"],
      "lms-groups": ["/api/lms/groups", "/api/lms/assignments"],
      "lms-evaluations": ["/api/lms/teacher-evaluations", "/api/lms/courses"],
      settings: ["/api/config", "/api/system/meta"],
      support: ["/api/support/health", "/api/system/meta"],
    },
  };

  const prefetchFor = (navId: string) => {
    const paths = planAwarePrefetchMap[role]?.[navId] || [];
    paths.forEach((p) => void prefetchApi(p));
  };

  const planAwarePrefetchMap = useMemo(() => {
    if (role !== "student") return prefetchMap;
    const lms = lmsEnabled
      ? {
          "lms-courses": prefetchMap.student["lms-courses"],
          "lms-assignments": prefetchMap.student["lms-assignments"],
          "lms-grades": prefetchMap.student["lms-grades"],
          "lms-calendar": prefetchMap.student["lms-calendar"],
          "lms-messages": prefetchMap.student["lms-messages"],
          "lms-notifications": prefetchMap.student["lms-notifications"],
          "lms-groups": prefetchMap.student["lms-groups"],
          "lms-evaluations": prefetchMap.student["lms-evaluations"],
        }
      : {};
    const base = {
      dashboard: prefetchMap.student.dashboard,
      practice: prefetchMap.student.practice,
      EFAIXbot: prefetchMap.student.EFAIXbot,
      settings: prefetchMap.student.settings,
      support: prefetchMap.student.support,
    };
    if (isSchoolPlan) {
      return {
        ...prefetchMap,
        student: {
          ...base,
          assigned: prefetchMap.student.assigned,
          reports: prefetchMap.student.reports,
          weaknesses: prefetchMap.student.weaknesses,
          ...lms,
        },
      };
    }
    if (planLevel === "pro") {
      return {
        ...prefetchMap,
        student: {
          ...base,
          reports: prefetchMap.student.reports,
          weaknesses: prefetchMap.student.weaknesses,
          ...lms,
        },
      };
    }
    return { ...prefetchMap, student: { ...base, ...lms } };
  }, [planLevel, role, isSchoolPlan, lmsEnabled]);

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

  useEffect(() => {
    prefetchFor(activeNav);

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
  }, [activeNav, role, rolePrefetchPaths]);

  useEffect(() => {
    const intervalMs = 120_000; // 2 minutes
    const id = window.setInterval(() => {
      void prefetchApi("/api/system/meta");
    }, intervalMs);
    return () => window.clearInterval(id);
  }, []);

  // Reset avatar error when photo URL changes
  useEffect(() => {
    setAvatarError(false);
  }, [userPhotoUrl]);

  const navItems = {
    admin: [
      { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
      { id: "users", label: "Users", icon: Users },
      { id: "classes", label: "Classes", icon: GraduationCap },
      { id: "tests", label: "Tests", icon: FileText },
      { id: "reports", label: "Reports", icon: BarChart3 },
      { id: "lms-courses", label: "LMS Courses", icon: BookOpen },
      { id: "lms-groups", label: "LMS Groups", icon: Users },
      { id: "lms-calendar", label: "LMS Calendar", icon: CalendarDays },
      { id: "lms-evaluations", label: "LMS Evaluations", icon: Target },
      { id: "lms-messages", label: "LMS Messages", icon: Mail },
      { id: "lms-notifications", label: "LMS Notifications", icon: Bell },
      { id: "support", label: "Support", icon: Headphones },
    ],
    superadmin: [
      { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
      { id: "support-tickets", label: "Support Tickets", icon: Headphones },
      { id: "users", label: "Users", icon: Users },
      { id: "schools", label: "Schools", icon: GraduationCap },
      { id: "tests", label: "Tests", icon: FileText },
      { id: "settings", label: "Settings", icon: Settings },
    ],
    teacher: [
      { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
      { id: "studio", label: "Quiz Studio", icon: Sparkles },
      { id: "tests", label: "My Tests", icon: FileText },
      { id: "reports", label: "Reports", icon: BarChart3 },
      { id: "lms-courses", label: "LMS Courses", icon: BookOpen },
      { id: "lms-groups", label: "LMS Groups", icon: Users },
      { id: "lms-assignments", label: "LMS Assignments", icon: ClipboardList },
      { id: "lms-gradebook", label: "LMS Gradebook", icon: FileText },
      { id: "lms-calendar", label: "LMS Calendar", icon: CalendarDays },
      { id: "lms-analytics", label: "LMS Analytics", icon: BarChart3 },
      { id: "lms-evaluations", label: "LMS Evaluations", icon: Target },
      { id: "lms-messages", label: "LMS Messages", icon: Mail },
      { id: "lms-notifications", label: "LMS Notifications", icon: Bell },
      { id: "support", label: "Support", icon: Headphones },
    ],
    student: [
      { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
      { id: "assigned", label: "Assigned Tests", icon: Target },
      { id: "practice", label: "Practice", icon: BookOpen },
      { id: "reports", label: "Reports", icon: BarChart3 },
      { id: "EFAIXbot", label: "EFAIXBot", icon: Bot },
      { id: "weaknesses", label: "Your Weaknesses", icon: AlertTriangle },
      { id: "lms-courses", label: "LMS Courses", icon: BookOpen },
      { id: "lms-assignments", label: "LMS Assignments", icon: ClipboardList },
      { id: "lms-grades", label: "LMS Grades", icon: FileText },
      { id: "lms-groups", label: "LMS Groups", icon: Users },
      { id: "lms-calendar", label: "LMS Calendar", icon: CalendarDays },
      { id: "lms-evaluations", label: "LMS Evaluations", icon: Target },
      { id: "lms-messages", label: "LMS Messages", icon: Mail },
      { id: "lms-notifications", label: "LMS Notifications", icon: Bell },
      { id: "support", label: "Support", icon: Headphones },
    ],
  };

  const roleColors = {
    admin: "#EF4444",
    superadmin: "#1865c1",
    teacher: "#1865c1",
    student: "#1865c1",
  };

  const items = useMemo(() => {
    const stripLms = (list: typeof navItems.admin) =>
      lmsEnabled ? list : list.filter((item) => !item.id.startsWith("lms-"));

    if (role !== "student") return stripLms(navItems[role]);

    const getStudentItem = (id: string) => navItems.student.find((item) => item.id === id)!;
    const baseIds = isSchoolPlan
      ? ["dashboard", "assigned", "practice", "reports", "EFAIXbot", "weaknesses", "support"]
      : planLevel === "pro"
        ? ["dashboard", "practice", "reports", "EFAIXbot", "weaknesses", "support"]
        : ["dashboard", "practice", "EFAIXbot", "support"];
    const core = baseIds.map(getStudentItem);
    if (!lmsEnabled) return core;
    const lmsItems = navItems.student.filter((item) => item.id.startsWith("lms-"));
    return [...core, ...lmsItems];
  }, [navItems, planLevel, role, isSchoolPlan, lmsEnabled]);
  const hasSettingsInNav = items.some((item) => item.id === "settings");

  const handleNavClick = (navId: string) => {
    onNavClick(navId);
    setMobileMenuOpen(false);
  };

  const RoleChip = (
    <Chip variant={role === "admin" || role === "superadmin" ? "error" : role === "teacher" ? "secondary" : "primary"} size="md">
      {role === "superadmin" ? "Superadmin" : role.charAt(0).toUpperCase() + role.slice(1)}
    </Chip>
  );

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#f5f7fb]">
      {/* Top Header (GitHub-style horizontal nav; no sidebar) */}
      <motion.header
        initial={{ y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="glass border-b border-[#1E293B]/10"
      >
        <div className="px-4 md:px-6 py-3 grid grid-cols-3 items-center gap-4">
          {/* Left side: Mobile menu & Role */}
          <div className="flex items-center gap-3 justify-start">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden w-10 h-10 rounded-lg bg-white shadow-sm flex items-center justify-center text-[#0F172A] hover:bg-[#E3EBFF] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169E1]/60 focus-visible:ring-offset-2"
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            {RoleChip}
          </div>

          {/* Center: Logo */}
          <div className="flex justify-center">
            <img
              src="/logo.svg"
              alt="EFAIX"
              className="h-14 w-auto object-contain mix-blend-multiply select-none"
            />
          </div>

          {/* Right side: User info, Profile photo */}
          <div className="flex justify-end">
            <div className="flex items-center gap-4">
              <div className="text-right hidden sm:flex items-center gap-3">
                <div>
                  <p className="text-sm font-medium leading-tight text-slate-800">{userName}</p>
                </div>
              </div>
              
              <div
                className="w-14 h-14 rounded-full bg-gradient-to-br flex items-center justify-center text-white overflow-hidden text-2xl shrink-0 border-2 border-white shadow-md"
                style={{
                  backgroundImage: userPhotoUrl && !avatarError ? undefined : `linear-gradient(135deg, ${roleColors[role]}, ${roleColors[role]}CC)`,
                }}
              >
                {userPhotoUrl && !avatarError ? (
                  <img 
                    key={userPhotoUrl}
                    src={userPhotoUrl} 
                    alt={userName} 
                    className="w-full h-full object-contain"
                    onError={() => setAvatarError(true)}
                    onLoad={() => setAvatarError(false)}
                  />
                ) : (
                  userName.charAt(0).toUpperCase()
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Desktop tab row */}
        <nav className="hidden md:block px-4 md:px-6 border-t border-slate-200">
          <div className="flex items-center gap-2 py-2 overflow-x-auto overflow-y-hidden whitespace-nowrap no-scrollbar">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  onPointerDown={() => prefetchFor(item.id)}
                  onMouseEnter={() => prefetchFor(item.id)}
                  onFocus={() => prefetchFor(item.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
                    isActive
                      ? "bg-[#1865c1]/10 text-[#1865c1]"
                      : "text-slate-600 hover:bg-slate-200 hover:text-slate-800"
                  }`}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {!hasSettingsInNav && (
              <button
                type="button"
                onClick={() => handleNavClick("settings")}
                onMouseEnter={() => prefetchFor("settings")}
                onFocus={() => prefetchFor("settings")}
                className={`ml-auto inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
                  activeNav === "settings"
                    ? "bg-[#E3EBFF] text-[#4169E1]"
                    : "text-slate-600 hover:bg-slate-200 hover:text-slate-800"
                }`}
              >
                <Settings size={16} />
                <span>Settings</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
                hasSettingsInNav ? "ml-auto" : ""
              } text-red-600 hover:bg-red-100`}
            >
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          </div>
        </nav>
      </motion.header>

      {/* Mobile dropdown menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/30 z-40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="fixed left-4 right-4 top-[4.5rem] z-50 glass border border-[#1E293B]/10 shadow-xl rounded-xl overflow-hidden"
            >
              <nav className="p-2">
                <div className="px-2 pt-2 pb-2 flex items-center justify-between">
                  {RoleChip}
                  <div className="text-sm text-slate-500">{userName}</div>
                </div>
                <div className="h-px bg-slate-200 mx-2 my-1"></div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNavClick(item.id)}
                      onPointerDown={() => prefetchFor(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-medium transition-all ${
                        isActive ? "bg-[#1865c1] text-white" : "text-slate-700 hover:bg-[#1865c1]/10"
                      }`}
                    >
                      <Icon size={20} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}

                <div className="h-px bg-slate-200 mx-2 my-1"></div>

                {!hasSettingsInNav && (
                  <button
                    type="button"
                    onClick={() => handleNavClick("settings")}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-medium transition-all ${
                      activeNav === "settings" ? "bg-[#1865c1] text-white" : "text-slate-700 hover:bg-[#1865c1]/10"
                    }`}
                  >
                    <Settings size={20} />
                    <span>Settings</span>
                  </button>
                )}
                <button
                  onClick={onLogout}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-medium text-red-600 hover:bg-red-100 transition-all"
                >
                  <LogOut size={20} />
                  <span>Logout</span>
                </button>
              </nav>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
