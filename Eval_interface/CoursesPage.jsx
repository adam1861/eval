import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, peekApiCache } from "./src/utils/api";

const COURSE_COLORS = ["#2563EB", "#06B6D4", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444"];

function hashToIndex(input, mod) {
  const s = String(input || "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return mod <= 0 ? 0 : h % mod;
}

function clamp01(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

function hexToRgb(hex) {
  const h = String(hex || "").replace("#", "").trim();
  if (h.length !== 6) return null;
  const n = parseInt(h, 16);
  if (!Number.isFinite(n)) return null;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function mixHex(baseHex, mixHexColor, mix) {
  const a = hexToRgb(baseHex);
  const b = hexToRgb(mixHexColor);
  if (!a || !b) return "#F8FAFC";
  const t = clamp01(mix);
  const r = Math.round(a.r * (1 - t) + b.r * t);
  const g = Math.round(a.g * (1 - t) + b.g * t);
  const bb = Math.round(a.b * (1 - t) + b.b * t);
  const out = (r << 16) | (g << 8) | bb;
  return `#${out.toString(16).padStart(6, "0")}`;
}

function formatDate(value) {
  const raw = value ? String(value) : "";
  const d = raw ? new Date(raw) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function normalizeCourse(raw) {
  const id = String(raw?.id ?? "");
  const name = String(raw?.name ?? "Course").trim() || "Course";
  const createdAt = raw?.createdAt || raw?.created_at || "";
  const updatedAt = raw?.updatedAt || raw?.updated_at || "";
  const quizCountRaw = raw?.quizCount ?? raw?.quiz_count ?? 0;
  const quizCount = Number.isFinite(Number(quizCountRaw)) ? Number(quizCountRaw) : 0;
  const idx = hashToIndex(id || name, COURSE_COLORS.length);
  const color = COURSE_COLORS[idx] || "#2563EB";
  const colorLight = mixHex(color, "#FFFFFF", 0.9);
  const icon = String(name.slice(0, 1) || "C").toUpperCase();
  const createdLabel = formatDate(createdAt);
  const updatedLabel = formatDate(updatedAt);
  return {
    id,
    name,
    subject: createdLabel ? `Created ${createdLabel}` : "Created recently",
    subtitle: quizCount > 0 ? `${quizCount} quizzes` : "No quizzes yet",
    quizCount,
    createdAt,
    updatedAt,
    updatedLabel,
    color,
    colorLight,
    icon,
  };
}

function CircleProgress({ value, color, size = 56 }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (value / 100) * circ;
  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E5E7EB" strokeWidth={5} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={5}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 1s ease" }}
      />
    </svg>
  );
}

function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(15,23,42,0.45)", backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#fff", borderRadius: 20, padding: "32px 36px",
          minWidth: 420, maxWidth: 520, width: "90%",
          boxShadow: "0 24px 64px rgba(0,0,0,0.18)",
          animation: "modalIn 0.22s cubic-bezier(.34,1.56,.64,1)",
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 20, color: "#0F172A", marginBottom: 24 }}>
          {title}
        </div>
        {children}
      </div>
    </div>
  );
}

function Toast({ toasts }) {
  return (
    <div style={{ position: "fixed", bottom: 28, right: 28, zIndex: 2000, display: "flex", flexDirection: "column", gap: 10 }}>
      {toasts.map(t => (
        <div key={t.id} style={{
          background: t.type === "error" ? "#FEF2F2" : "#F0FDF4",
          color: t.type === "error" ? "#DC2626" : "#16A34A",
          border: `1px solid ${t.type === "error" ? "#FCA5A5" : "#86EFAC"}`,
          borderRadius: 12, padding: "12px 20px",
          fontSize: 14, fontWeight: 600,
          boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
          animation: "slideUp 0.3s ease",
          fontFamily: "'Sora', sans-serif",
        }}>
          {t.type === "error" ? "âœ• " : "âœ“ "}{t.message}
        </div>
      ))}
    </div>
  );
}

export default function CoursesPage({ embedded = false } = {}) {
  const navigate = useNavigate();
  const cachedCourses = peekApiCache("/api/courses").value;
  const hasCachedCourses = Boolean(cachedCourses && cachedCourses.courses && cachedCourses.courses.length >= 0);

  const [courses, setCourses] = useState(() => {
    const raw = cachedCourses && cachedCourses.courses ? cachedCourses.courses : [];
    return Array.isArray(raw) ? raw.map(normalizeCourse) : [];
  });
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("created");
  const [view, setView] = useState("grid");
  const [createOpen, setCreateOpen] = useState(false);
  const [editCourse, setEditCourse] = useState(null);
  const [deleteCourse, setDeleteCourse] = useState(null);
  const [loading, setLoading] = useState(!hasCachedCourses);
  const [saving, setSaving] = useState(false);
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [toasts, setToasts] = useState([]);
  const [form, setForm] = useState({ name: "" });

  const addToast = (message, type = "success") => {
    const id = Date.now();
    setToasts(p => [...p, { id, message, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3000);
  };

  const fetchCourses = async () => {
    try {
      if (!hasCachedCourses) setLoading(true);
      const data = await api("/api/courses");
      const raw = data && data.courses ? data.courses : [];
      setCourses(Array.isArray(raw) ? raw.map(normalizeCourse) : []);
    } catch (err) {
      addToast(err?.message || "Failed to load courses", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = Array.isArray(courses) ? courses.slice() : [];
    const filteredList = !q
      ? list
      : list.filter((c) => {
          const hay = `${c.name || ""} ${c.subject || ""} ${c.subtitle || ""}`.toLowerCase();
          return hay.includes(q);
        });

    filteredList.sort((a, b) => {
      if (sortBy === "name") return String(a.name || "").localeCompare(String(b.name || ""));
      if (sortBy === "quizzes") return Number(b.quizCount || 0) - Number(a.quizCount || 0);
      if (sortBy === "created") {
        const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return db - da;
      }
      return 0;
    });
    return filteredList;
  }, [courses, search, sortBy]);

  const validateName = (name) => {
    const trimmed = String(name || "").trim();
    if (!trimmed) return "Please enter a course name.";
    if (trimmed.length > 200) return "Course name must be at most 200 characters.";
    return "";
  };

  const handleCreate = async () => {
    const error = validateName(form.name);
    if (error) return addToast(error, "error");
    try {
      setSaving(true);
      await api("/api/courses", { method: "POST", body: JSON.stringify({ name: form.name.trim() }) });
      addToast("Course created successfully");
      setCreateOpen(false);
      setForm({ name: "" });
      await fetchCourses();
    } catch (err) {
      addToast(err?.message || "Failed to create course", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async () => {
    if (!editCourse) return;
    const error = validateName(form.name);
    if (error) return addToast(error, "error");
    try {
      setSaving(true);
      await api(`/api/courses/${editCourse.id}`, { method: "PUT", body: JSON.stringify({ name: form.name.trim() }) });
      addToast("Course updated successfully");
      setEditCourse(null);
      setForm({ name: "" });
      await fetchCourses();
    } catch (err) {
      addToast(err?.message || "Failed to update course", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteCourse) return;
    try {
      setDeletingIds((prev) => new Set(prev).add(deleteCourse.id));
      await api(`/api/courses/${deleteCourse.id}`, { method: "DELETE" });
      addToast("Course deleted successfully");
      setDeleteCourse(null);
      await fetchCourses();
    } catch (err) {
      addToast(err?.message || "Failed to delete course", "error");
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        if (deleteCourse?.id) next.delete(deleteCourse.id);
        return next;
      });
    }
  };

  const openEdit = (course, e) => {
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    setEditCourse(course);
    setForm({ name: course?.name || "" });
  };

  const openCreate = () => {
    setForm({ name: "" });
    setCreateOpen(true);
  };

  const openCourse = (course, e) => {
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    const id = String(course?.id || "").trim();
    if (!id) return;
    navigate(`/student/practice/courses/${encodeURIComponent(id)}`, { state: { courseName: course?.name || "Course" } });
  };

  const CourseForm = ({ onSubmit, submitLabel }) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <label style={labelStyle}>Course Name *</label>
        <input
          style={inputStyle}
          placeholder="e.g. Mathematics"
          value={form.name}
          onChange={(e) => setForm({ name: e.target.value })}
        />
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 8, justifyContent: "flex-end" }}>
        <button
          style={btnSecondary}
          disabled={saving}
          onClick={() => {
            setCreateOpen(false);
            setEditCourse(null);
            setForm({ name: "" });
          }}
        >
          Cancel
        </button>
        <button style={btnPrimary} disabled={saving} onClick={onSubmit}>
          {saving ? "Saving..." : submitLabel}
        </button>
      </div>
    </div>
  );

  if (loading) return (
    <div style={{ minHeight: "100vh", background: "#F1F5F9", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Sora', sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 16, animation: "spin 1s linear infinite", display: "inline-block" }}>âš™ï¸</div>
        <div style={{ color: "#64748B", fontWeight: 600 }}>Loading your courses...</div>
      </div>
    </div>
  );

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Sora:wght@300;400;500;600;700;800&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Sora', sans-serif; }
        @keyframes modalIn { from { opacity: 0; transform: scale(0.92) translateY(20px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
        .course-card:hover { transform: translateY(-4px) !important; box-shadow: 0 20px 50px rgba(0,0,0,0.13) !important; }
        .course-card { transition: transform 0.25s ease, box-shadow 0.25s ease !important; }
        .action-btn:hover { opacity: 0.8; transform: scale(1.08); }
        .action-btn { transition: all 0.15s ease; }
        .filter-btn:hover { background: #E2E8F0 !important; }
        .filter-btn { transition: all 0.15s ease; }
        .quick-btn:hover { background: #F8FAFC !important; border-color: #CBD5E1 !important; }
        .quick-btn { transition: all 0.15s ease; }
        input:focus, select:focus { outline: 2px solid #3B82F6 !important; outline-offset: 1px; }
        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-track { background: #F1F5F9; } ::-webkit-scrollbar-thumb { background: #CBD5E1; border-radius: 3px; }
      `}</style>

      <div
        style={{
          minHeight: embedded ? "auto" : "100vh",
          background: "#F1F5F9",
          fontFamily: "'Sora', sans-serif",
          ...(embedded
            ? {
                width: "100vw",
                // Full-bleed inside Shell's centered/max-width container without shifting content off-screen.
                marginLeft: "calc(50% - 50vw)",
                marginRight: "calc(50% - 50vw)",
                overflowX: "hidden",
              }
            : null),
        }}
      >
        {!embedded && (
          <>
            {/* NAV */}
            <nav style={{
              background: "#fff", borderBottom: "1px solid #E2E8F0",
              padding: "0 32px", height: 64, display: "flex", alignItems: "center", justifyContent: "space-between",
              position: "sticky", top: 0, zIndex: 100, boxShadow: "0 1px 8px rgba(0,0,0,0.04)",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
                <span style={{ fontWeight: 800, fontSize: 18, color: "#3B82F6", letterSpacing: "-0.5px" }}>Efaix eval</span>
                {["Dashboard", "Courses", "Tests", "Reports", "My Progress"].map(item => (
                  <button key={item} style={{
                    background: item === "Courses" ? "#3B82F6" : "transparent",
                    color: item === "Courses" ? "#fff" : "#64748B",
                    border: "none", borderRadius: 24, padding: "6px 18px",
                    fontWeight: 600, fontSize: 14, cursor: "pointer",
                    fontFamily: "'Sora', sans-serif",
                  }}>{item}</button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ background: "#F1F5F9", borderRadius: 20, padding: "6px 14px", fontSize: 13, fontWeight: 600, color: "#475569", display: "flex", alignItems: "center", gap: 6 }}>
                  â­ Level 3 Â· <span style={{ color: "#F59E0B" }}>200 XP</span>
                </div>
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: "linear-gradient(135deg, #3B82F6, #8B5CF6)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700, fontSize: 14 }}>E</div>
              </div>
            </nav>
          </>
        )}

        <div
          style={{
            maxWidth: embedded ? "none" : 1300,
            margin: embedded ? 0 : "0 auto",
            padding: embedded ? "28px 28px" : "32px 24px",
          }}
        >
          {/* HERO */}
          <div style={{
            background: "linear-gradient(135deg, #FFFFFF 0%, #EEF6FF 55%, #DBEAFE 100%)",
            border: "1.5px solid #DBEAFE",
            boxShadow: "0 18px 50px rgba(15,23,42,0.08)",
            borderRadius: 24, padding: "40px 48px", marginBottom: 32, position: "relative", overflow: "hidden",
          }}>
            <div style={{ position: "absolute", top: -60, right: -60, width: 240, height: 240, borderRadius: "50%", background: "rgba(59,130,246,0.10)" }} />
            <div style={{ position: "absolute", bottom: -40, right: 100, width: 160, height: 160, borderRadius: "50%", background: "rgba(99,102,241,0.08)" }} />
            <div style={{ position: "relative", zIndex: 1 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(37,99,235,0.12)", border: "1px solid rgba(37,99,235,0.18)", borderRadius: 20, padding: "5px 14px", marginBottom: 16 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#2563EB", display: "inline-block", animation: "spin 3s linear infinite" }} />
                <span style={{ color: "#1D4ED8", fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>AI TUTOR ACTIVE</span>
              </div>
              <h1 style={{ color: "#0F172A", fontSize: 36, fontWeight: 800, marginBottom: 10, letterSpacing: "-1px", lineHeight: 1.2 }}>
                My Courses
              </h1>
              <p style={{ color: "#475569", fontSize: 15, marginBottom: 28, maxWidth: 480, lineHeight: 1.6 }}>
                Manage your learning journey. Create, organize, and track progress across all your subjects.
              </p>
              <div style={{ display: "flex", gap: 12 }}>
                <button style={{ ...btnPrimary, background: "#3B82F6", fontSize: 15, padding: "12px 28px", display: "flex", alignItems: "center", gap: 8 }} onClick={openCreate}>
                  <span style={{ fontSize: 18 }}>+</span> New Course
                </button>
                <button
                  style={{ background: "#FFFFFF", color: "#0F172A", border: "1px solid #DBEAFE", borderRadius: 12, padding: "12px 24px", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "'Sora', sans-serif", boxShadow: "0 10px 24px rgba(15,111,255,0.10)" }}
                  onClick={() => navigate("/student/reports")}
                >
                  ðŸ“Š View Reports
                </button>
              </div>
            </div>
            {/* Stats row */}
            <div style={{ display: "flex", gap: 24, marginTop: 32, paddingTop: 28, borderTop: "1px solid rgba(15,23,42,0.08)" }}>
              {[
                { label: "Total Courses", value: courses.length, icon: "ðŸ“š" },
                { label: "Total Quizzes", value: courses.reduce((a, c) => a + Number(c.quizCount || 0), 0), icon: "ðŸ§ " },
                { label: "Courses With Quizzes", value: courses.filter((c) => Number(c.quizCount || 0) > 0).length, icon: "âœ…" },
                {
                  label: "Most Recent",
                  value: (() => {
                    const best = courses.reduce(
                      (acc, c) => {
                        const t = c.createdAt ? new Date(c.createdAt).getTime() : 0;
                        if (!acc) return { t, name: c.name };
                        return t > acc.t ? { t, name: c.name } : acc;
                      },
                      null,
                    );
                    return best?.name || "â€”";
                  })(),
                  icon: "â±ï¸",
                },
              ].map(stat => (
                <div key={stat.label}>
                  <div style={{ color: "#1D4ED8", fontSize: 12, fontWeight: 800, marginBottom: 4 }}>{stat.icon} {stat.label}</div>
                  <div style={{ color: "#0F172A", fontSize: 24, fontWeight: 900 }}>{stat.value}</div>
                </div>
              ))}
            </div>
          </div>

          {/* FILTERS ROW */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
            {/* Search */}
            <div style={{ position: "relative", flex: "1 1 260px" }}>
              <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", fontSize: 15, opacity: 0.4 }}>ðŸ”</span>
              <input
                style={{ ...inputStyle, paddingLeft: 40, maxWidth: 340, border: "1.5px solid #E2E8F0" }}
                placeholder="Search courses..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {/* Sort */}
            <select style={{ ...inputStyle, width: "auto", padding: "8px 14px", border: "1.5px solid #E2E8F0" }} value={sortBy} onChange={e => setSortBy(e.target.value)}>
              <option value="name">Sort: Name</option>
              <option value="created">Sort: Created</option>
              <option value="quizzes">Sort: Quizzes</option>
            </select>
            {/* View toggle */}
            <div style={{ display: "flex", background: "#fff", border: "1.5px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
              {[["grid", "âŠž"], ["list", "â˜°"]].map(([v, icon]) => (
                <button key={v} style={{
                  padding: "8px 14px", background: view === v ? "#EFF6FF" : "transparent",
                  color: view === v ? "#3B82F6" : "#94A3B8", border: "none", cursor: "pointer", fontSize: 16,
                }} onClick={() => setView(v)}>{icon}</button>
              ))}
            </div>
            <button style={{ ...btnPrimary, padding: "9px 20px", fontSize: 14, display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }} onClick={openCreate}>
              + New Course
            </button>
          </div>

          {/* EMPTY STATE */}
          {filtered.length === 0 && (
            <div style={{ textAlign: "center", padding: "80px 20px", background: "#fff", borderRadius: 20, border: "1.5px dashed #E2E8F0" }}>
              <div style={{ fontSize: 56, marginBottom: 16 }}>ðŸ“­</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#0F172A", marginBottom: 8 }}>No courses found</div>
              <div style={{ color: "#94A3B8", marginBottom: 24 }}>Try adjusting your search or filters.</div>
              <button style={{ ...btnPrimary, margin: "0 auto" }} onClick={openCreate}>+ Create Your First Course</button>
            </div>
          )}

          {/* GRID VIEW */}
          {view === "grid" && filtered.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 20 }}>
              {filtered.map((course, i) => {
                return (
                  <div
                    key={course.id}
                    className="course-card"
                    style={{
                      background: "#fff", borderRadius: 20, overflow: "hidden",
                      boxShadow: "0 2px 16px rgba(0,0,0,0.06)",
                      border: "1.5px solid #F1F5F9", cursor: "pointer",
                      animation: `fadeIn 0.4s ease both`, animationDelay: `${i * 0.07}s`,
                    }}
                    onClick={() => openCourse(course)}
                  >
                    {/* Top bar */}
                    <div style={{ height: 5, background: course.color }} />
                    <div style={{ padding: "22px 24px 20px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                          <div style={{ width: 52, height: 52, borderRadius: 14, background: course.colorLight, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
                            {course.icon}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 17, color: "#0F172A", marginBottom: 2 }}>{course.name}</div>
                            <div style={{ color: "#94A3B8", fontSize: 13 }}>{course.subject} Â· {course.subtitle}</div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="action-btn" style={{ width: 32, height: 32, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }} onClick={e => openEdit(course, e)} title="Edit">âœï¸</button>
                          <button className="action-btn" style={{ width: 32, height: 32, borderRadius: 8, background: "#FEF2F2", border: "1px solid #FEE2E2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }} onClick={e => { e.stopPropagation(); setDeleteCourse(course); }} title="Delete">ðŸ—‘ï¸</button>
                        </div>
                      </div>

                      {/* Meta */}
                      <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
                        <div style={{ flex: 1, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 14, padding: "12px 14px" }}>
                          <div style={{ fontSize: 12, color: "#94A3B8", fontWeight: 700, letterSpacing: 0.4, marginBottom: 6 }}>QUIZZES</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: "#0F172A" }}>{Number(course.quizCount || 0)}</div>
                        </div>
                        <div style={{ flex: 1, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 14, padding: "12px 14px" }}>
                          <div style={{ fontSize: 12, color: "#94A3B8", fontWeight: 700, letterSpacing: 0.4, marginBottom: 6 }}>LAST UPDATE</div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: "#0F172A" }}>
                            {course.updatedLabel || formatDate(course.createdAt) || "â€”"}
                          </div>
                        </div>
                      </div>

                      {/* Bottom row */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <span style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", color: "#475569", fontSize: 11, fontWeight: 700, borderRadius: 999, padding: "4px 10px" }}>
                          {course.subtitle}
                        </span>
                        <button
                          style={{ ...btnPrimary, background: course.color, padding: "7px 16px", fontSize: 13, display: "flex", alignItems: "center", gap: 5 }}
                          onClick={(e) => openCourse(course, e)}
                        >
                          Open â€º
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* LIST VIEW */}
          {view === "list" && filtered.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filtered.map((course, i) => {
                return (
                  <div
                    key={course.id}
                    className="course-card"
                    style={{
                    background: "#fff", borderRadius: 16, padding: "18px 24px",
                    display: "flex", alignItems: "center", gap: 20,
                    boxShadow: "0 2px 8px rgba(0,0,0,0.05)", border: "1.5px solid #F1F5F9",
                    animation: `fadeIn 0.3s ease both`, animationDelay: `${i * 0.04}s`,
                    cursor: "pointer",
                  }}
                    onClick={() => openCourse(course)}
                  >
                    <div style={{ width: 4, height: 52, borderRadius: 4, background: course.color, flexShrink: 0 }} />
                    <div style={{ width: 44, height: 44, borderRadius: 12, background: course.colorLight, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, flexShrink: 0 }}>{course.icon}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 16, color: "#0F172A" }}>{course.name}</div>
                      <div style={{ color: "#94A3B8", fontSize: 13 }}>{course.subject} Â· {course.subtitle}</div>
                    </div>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", color: "#475569", fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap" }}>
                        Quizzes: {Number(course.quizCount || 0)}
                      </span>
                      <span style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", color: "#475569", fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap" }}>
                        Updated: {course.updatedLabel || formatDate(course.createdAt) || "â€”"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <button className="action-btn" style={{ width: 34, height: 34, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={e => openEdit(course, e)} title="Edit">âœï¸</button>
                      <button
                        className="action-btn"
                        style={{ width: 34, height: 34, borderRadius: 8, background: "#FEF2F2", border: "1px solid #FEE2E2", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", opacity: deletingIds.has(course.id) ? 0.6 : 1 }}
                        onClick={(e) => { e.stopPropagation(); setDeleteCourse(course); }}
                        disabled={deletingIds.has(course.id)}
                        title="Delete"
                      >
                        ðŸ—‘ï¸
                      </button>
                      <button style={{ ...btnPrimary, background: course.color, padding: "7px 18px", fontSize: 13 }} onClick={(e) => openCourse(course, e)}>
                        Open â€º
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* QUICK ACTIONS */}
          <div style={{ marginTop: 40 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: "#94A3B8", letterSpacing: 1, marginBottom: 16 }}>QUICK ACTIONS</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              {[
                { icon: "ðŸ“", label: "Take a Test", sub: "0 assigned" },
                { icon: "ðŸ¤–", label: "Ask EvalBot", sub: "AI assistant" },
                { icon: "ðŸ“Š", label: "View Reports", sub: "Full analytics" },
                { icon: "ðŸ†", label: "Challenges", sub: "2 active" },
              ].map(a => (
                <button key={a.label} className="quick-btn" style={{
                  background: "#fff", border: "1.5px solid #E2E8F0", borderRadius: 16,
                  padding: "18px 20px", cursor: "pointer", textAlign: "left", fontFamily: "'Sora', sans-serif",
                  display: "flex", alignItems: "center", gap: 14,
                }} onClick={() => {
                  if (a.label === "Take a Test") navigate("/student/tests");
                  else if (a.label === "Ask EvalBot") navigate("/student/Evalbot");
                  else if (a.label === "View Reports") navigate("/student/reports");
                  else addToast(`Opening ${a.label}...`);
                }}>
                  <span style={{ fontSize: 22 }}>{a.icon}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: "#0F172A" }}>{a.label}</div>
                    <div style={{ fontSize: 12, color: "#94A3B8" }}>{a.sub}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* CREATE MODAL */}
        <Modal open={createOpen} onClose={() => { setCreateOpen(false); setForm({ name: "" }); }} title="âœ¨ Create New Course">
          <CourseForm onSubmit={handleCreate} submitLabel="Create Course" />
        </Modal>

        {/* EDIT MODAL */}
        <Modal open={!!editCourse} onClose={() => { setEditCourse(null); setForm({ name: "" }); }} title="âœï¸ Edit Course">
          <CourseForm onSubmit={handleEdit} submitLabel="Save Changes" />
        </Modal>

        {/* DELETE MODAL */}
        <Modal open={!!deleteCourse} onClose={() => setDeleteCourse(null)} title="ðŸ—‘ï¸ Delete Course">
          <p style={{ color: "#475569", marginBottom: 24, lineHeight: 1.6 }}>
            Are you sure you want to delete <strong>{deleteCourse?.name}</strong>? This action cannot be undone.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button style={btnSecondary} disabled={deleteCourse && deletingIds.has(deleteCourse.id)} onClick={() => setDeleteCourse(null)}>
              Cancel
            </button>
            <button
              style={{ ...btnPrimary, background: "#EF4444", opacity: deleteCourse && deletingIds.has(deleteCourse.id) ? 0.7 : 1 }}
              disabled={deleteCourse && deletingIds.has(deleteCourse.id)}
              onClick={handleDelete}
            >
              {deleteCourse && deletingIds.has(deleteCourse.id) ? "Deleting..." : "Delete Course"}
            </button>
          </div>
        </Modal>

        <Toast toasts={toasts} />
      </div>
    </>
  );
}

// Shared styles
const btnPrimary = {
  background: "#3B82F6", color: "#fff", border: "none", borderRadius: 10,
  padding: "10px 20px", fontWeight: 700, fontSize: 14, cursor: "pointer",
  fontFamily: "'Sora', sans-serif", display: "inline-flex", alignItems: "center", gap: 6,
};
const btnSecondary = {
  background: "#F8FAFC", color: "#475569", border: "1.5px solid #E2E8F0", borderRadius: 10,
  padding: "10px 20px", fontWeight: 600, fontSize: 14, cursor: "pointer",
  fontFamily: "'Sora', sans-serif",
};
const inputStyle = {
  width: "100%", padding: "10px 14px", border: "1.5px solid #E2E8F0", borderRadius: 10,
  fontSize: 14, fontFamily: "'Sora', sans-serif", color: "#0F172A", background: "#fff",
  outline: "none",
};
const labelStyle = {
  display: "block", fontSize: 12, fontWeight: 700, color: "#64748B",
  marginBottom: 6, letterSpacing: 0.4,
};
