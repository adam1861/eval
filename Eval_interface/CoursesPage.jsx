import { useState, useEffect } from "react";

const INITIAL_COURSES = [
  {
    id: 1,
    name: "Mathematics",
    subject: "Algebra",
    subtitle: "Boost mastery",
    progress: 82,
    color: "#3B82F6",
    colorLight: "#EFF6FF",
    icon: "📐",
    topics: 14,
    completed: 11,
    streak: 5,
    nextTopic: "Quadratic Equations",
    lastStudied: "2h ago",
    difficulty: "Intermediate",
    totalXP: 1240,
  },
  {
    id: 2,
    name: "Sciences",
    subject: "Biology",
    subtitle: "2 pending",
    progress: 61,
    color: "#10B981",
    colorLight: "#ECFDF5",
    icon: "🔬",
    topics: 18,
    completed: 11,
    streak: 3,
    nextTopic: "Cell Division",
    lastStudied: "Yesterday",
    difficulty: "Advanced",
    totalXP: 890,
  },
  {
    id: 3,
    name: "History",
    subject: "Contemporary",
    subtitle: "Focus area",
    progress: 44,
    color: "#F59E0B",
    colorLight: "#FFFBEB",
    icon: "🏛️",
    topics: 12,
    completed: 5,
    streak: 1,
    nextTopic: "WW2 Assessment",
    lastStudied: "3 days ago",
    difficulty: "Beginner",
    totalXP: 430,
  },
  {
    id: 4,
    name: "Languages",
    subject: "English",
    subtitle: "Strong performance",
    progress: 91,
    color: "#8B5CF6",
    colorLight: "#F5F3FF",
    icon: "📚",
    topics: 10,
    completed: 9,
    streak: 12,
    nextTopic: "Advanced Grammar",
    lastStudied: "Today",
    difficulty: "Advanced",
    totalXP: 2100,
  },
  {
    id: 5,
    name: "Physics",
    subject: "Mechanics",
    subtitle: "New course",
    progress: 12,
    color: "#EF4444",
    colorLight: "#FEF2F2",
    icon: "⚛️",
    topics: 16,
    completed: 2,
    streak: 0,
    nextTopic: "Newton's Laws",
    lastStudied: "Never",
    difficulty: "Intermediate",
    totalXP: 120,
  },
  {
    id: 6,
    name: "Geography",
    subject: "Physical",
    subtitle: "In progress",
    progress: 35,
    color: "#06B6D4",
    colorLight: "#ECFEFF",
    icon: "🌍",
    topics: 11,
    completed: 4,
    streak: 2,
    nextTopic: "Climate Zones",
    lastStudied: "4 days ago",
    difficulty: "Beginner",
    totalXP: 310,
  },
];

const difficultyColors = {
  Beginner: { bg: "#F0FDF4", text: "#16A34A" },
  Intermediate: { bg: "#FFF7ED", text: "#EA580C" },
  Advanced: { bg: "#FDF2F8", text: "#9333EA" },
};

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
          {t.type === "error" ? "✕ " : "✓ "}{t.message}
        </div>
      ))}
    </div>
  );
}

export default function CoursesPage({ embedded = false } = {}) {
  const [courses, setCourses] = useState(INITIAL_COURSES);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [sortBy, setSortBy] = useState("name");
  const [view, setView] = useState("grid");
  const [createOpen, setCreateOpen] = useState(false);
  const [editCourse, setEditCourse] = useState(null);
  const [deleteCourse, setDeleteCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [form, setForm] = useState({ name: "", subject: "", subtitle: "", difficulty: "Beginner", icon: "📘", color: "#3B82F6" });
  const [activeCourse, setActiveCourse] = useState(null);

  useEffect(() => {
    setTimeout(() => setLoading(false), 800);
  }, []);

  const addToast = (message, type = "success") => {
    const id = Date.now();
    setToasts(p => [...p, { id, message, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3000);
  };

  const filtered = courses
    .filter(c => {
      const q = search.toLowerCase();
      return c.name.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q);
    })
    .filter(c => filter === "All" || c.difficulty === filter)
    .sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "progress") return b.progress - a.progress;
      if (sortBy === "xp") return b.totalXP - a.totalXP;
      return 0;
    });

  const handleCreate = () => {
    if (!form.name.trim() || !form.subject.trim()) {
      addToast("Name and subject are required.", "error"); return;
    }
    const newCourse = {
      ...form, id: Date.now(), progress: 0, topics: 10, completed: 0,
      streak: 0, nextTopic: "Introduction", lastStudied: "Never", totalXP: 0,
      colorLight: "#F8FAFC", subtitle: form.subtitle || "New course",
    };
    setCourses(p => [...p, newCourse]);
    setCreateOpen(false);
    setForm({ name: "", subject: "", subtitle: "", difficulty: "Beginner", icon: "📘", color: "#3B82F6" });
    addToast(`"${newCourse.name}" course created!`);
  };

  const handleEdit = () => {
    if (!form.name.trim() || !form.subject.trim()) {
      addToast("Name and subject are required.", "error"); return;
    }
    setCourses(p => p.map(c => c.id === editCourse.id ? { ...c, ...form } : c));
    setEditCourse(null);
    addToast(`"${form.name}" updated!`);
  };

  const handleDelete = () => {
    setCourses(p => p.filter(c => c.id !== deleteCourse.id));
    setDeleteCourse(null);
    addToast(`Course deleted.`);
  };

  const openEdit = (course, e) => {
    e.stopPropagation();
    setEditCourse(course);
    setForm({ name: course.name, subject: course.subject, subtitle: course.subtitle, difficulty: course.difficulty, icon: course.icon, color: course.color });
  };

  const openCreate = () => {
    setForm({ name: "", subject: "", subtitle: "", difficulty: "Beginner", icon: "📘", color: "#3B82F6" });
    setCreateOpen(true);
  };

  const CourseForm = ({ onSubmit, submitLabel }) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <label style={labelStyle}>Course Name *</label>
          <input style={inputStyle} placeholder="e.g. Mathematics" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
        </div>
        <div>
          <label style={labelStyle}>Subject *</label>
          <input style={inputStyle} placeholder="e.g. Algebra" value={form.subject} onChange={e => setForm(p => ({ ...p, subject: e.target.value }))} />
        </div>
      </div>
      <div>
        <label style={labelStyle}>Subtitle</label>
        <input style={inputStyle} placeholder="e.g. Boost mastery" value={form.subtitle} onChange={e => setForm(p => ({ ...p, subtitle: e.target.value }))} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <div>
          <label style={labelStyle}>Icon</label>
          <input style={inputStyle} placeholder="📘" value={form.icon} onChange={e => setForm(p => ({ ...p, icon: e.target.value }))} />
        </div>
        <div>
          <label style={labelStyle}>Color</label>
          <input type="color" style={{ ...inputStyle, padding: 4, height: 42, cursor: "pointer" }} value={form.color} onChange={e => setForm(p => ({ ...p, color: e.target.value }))} />
        </div>
        <div>
          <label style={labelStyle}>Difficulty</label>
          <select style={inputStyle} value={form.difficulty} onChange={e => setForm(p => ({ ...p, difficulty: e.target.value }))}>
            <option>Beginner</option>
            <option>Intermediate</option>
            <option>Advanced</option>
          </select>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 8, justifyContent: "flex-end" }}>
        <button style={btnSecondary} onClick={() => { setCreateOpen(false); setEditCourse(null); }}>Cancel</button>
        <button style={{ ...btnPrimary, background: form.color }} onClick={onSubmit}>{submitLabel}</button>
      </div>
    </div>
  );

  if (loading) return (
    <div style={{ minHeight: "100vh", background: "#F1F5F9", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Sora', sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 16, animation: "spin 1s linear infinite", display: "inline-block" }}>⚙️</div>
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
                position: "relative",
                left: "50%",
                right: "50%",
                marginLeft: "-50vw",
                marginRight: "-50vw",
                overflowX: "clip",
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
                  ⭐ Level 3 · <span style={{ color: "#F59E0B" }}>200 XP</span>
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
                <button style={{ background: "#FFFFFF", color: "#0F172A", border: "1px solid #DBEAFE", borderRadius: 12, padding: "12px 24px", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "'Sora', sans-serif", boxShadow: "0 10px 24px rgba(15,111,255,0.10)" }}>
                  📊 View Reports
                </button>
              </div>
            </div>
            {/* Stats row */}
            <div style={{ display: "flex", gap: 24, marginTop: 32, paddingTop: 28, borderTop: "1px solid rgba(15,23,42,0.08)" }}>
              {[
                { label: "Total Courses", value: courses.length, icon: "📚" },
                { label: "Avg Progress", value: `${Math.round(courses.reduce((a, c) => a + c.progress, 0) / courses.length)}%`, icon: "📈" },
                { label: "Total XP Earned", value: `${courses.reduce((a, c) => a + c.totalXP, 0).toLocaleString()}`, icon: "⭐" },
                { label: "Active Streaks", value: courses.filter(c => c.streak > 0).length, icon: "🔥" },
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
              <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", fontSize: 15, opacity: 0.4 }}>🔍</span>
              <input
                style={{ ...inputStyle, paddingLeft: 40, maxWidth: 340, border: "1.5px solid #E2E8F0" }}
                placeholder="Search courses..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {/* Difficulty filter */}
            <div style={{ display: "flex", gap: 6 }}>
              {["All", "Beginner", "Intermediate", "Advanced"].map(f => (
                <button key={f} className="filter-btn" style={{
                  padding: "8px 16px", borderRadius: 20, border: "1.5px solid",
                  borderColor: filter === f ? "#3B82F6" : "#E2E8F0",
                  background: filter === f ? "#EFF6FF" : "#fff",
                  color: filter === f ? "#3B82F6" : "#64748B",
                  fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "'Sora', sans-serif",
                }} onClick={() => setFilter(f)}>{f}</button>
              ))}
            </div>
            {/* Sort */}
            <select style={{ ...inputStyle, width: "auto", padding: "8px 14px", border: "1.5px solid #E2E8F0" }} value={sortBy} onChange={e => setSortBy(e.target.value)}>
              <option value="name">Sort: Name</option>
              <option value="progress">Sort: Progress</option>
              <option value="xp">Sort: XP</option>
            </select>
            {/* View toggle */}
            <div style={{ display: "flex", background: "#fff", border: "1.5px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
              {[["grid", "⊞"], ["list", "☰"]].map(([v, icon]) => (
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
              <div style={{ fontSize: 56, marginBottom: 16 }}>📭</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#0F172A", marginBottom: 8 }}>No courses found</div>
              <div style={{ color: "#94A3B8", marginBottom: 24 }}>Try adjusting your search or filters.</div>
              <button style={{ ...btnPrimary, margin: "0 auto" }} onClick={openCreate}>+ Create Your First Course</button>
            </div>
          )}

          {/* GRID VIEW */}
          {view === "grid" && filtered.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 20 }}>
              {filtered.map((course, i) => {
                const diff = difficultyColors[course.difficulty];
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
                    onClick={() => setActiveCourse(activeCourse?.id === course.id ? null : course)}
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
                            <div style={{ color: "#94A3B8", fontSize: 13 }}>{course.subject} · {course.subtitle}</div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="action-btn" style={{ width: 32, height: 32, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }} onClick={e => openEdit(course, e)} title="Edit">✏️</button>
                          <button className="action-btn" style={{ width: 32, height: 32, borderRadius: 8, background: "#FEF2F2", border: "1px solid #FEE2E2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }} onClick={e => { e.stopPropagation(); setDeleteCourse(course); }} title="Delete">🗑️</button>
                        </div>
                      </div>

                      {/* Progress */}
                      <div style={{ marginBottom: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 7 }}>
                          <span style={{ fontSize: 12, color: "#94A3B8", fontWeight: 600 }}>PROGRESS</span>
                          <span style={{ fontSize: 13, fontWeight: 700, color: course.color }}>{course.progress}%</span>
                        </div>
                        <div style={{ height: 7, background: "#F1F5F9", borderRadius: 10, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${course.progress}%`, background: course.color, borderRadius: 10, transition: "width 1s ease" }} />
                        </div>
                      </div>

                      {/* Stats row */}
                      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                        <div style={{ flex: 1, background: "#F8FAFC", borderRadius: 10, padding: "10px 12px", textAlign: "center" }}>
                          <div style={{ fontSize: 16, fontWeight: 700, color: "#0F172A" }}>{course.completed}/{course.topics}</div>
                          <div style={{ fontSize: 11, color: "#94A3B8", fontWeight: 600 }}>TOPICS</div>
                        </div>
                        <div style={{ flex: 1, background: "#F8FAFC", borderRadius: 10, padding: "10px 12px", textAlign: "center" }}>
                          <div style={{ fontSize: 16, fontWeight: 700, color: course.streak > 0 ? "#F59E0B" : "#CBD5E1" }}>{course.streak > 0 ? `🔥 ${course.streak}` : "—"}</div>
                          <div style={{ fontSize: 11, color: "#94A3B8", fontWeight: 600 }}>STREAK</div>
                        </div>
                        <div style={{ flex: 1, background: "#F8FAFC", borderRadius: 10, padding: "10px 12px", textAlign: "center" }}>
                          <div style={{ fontSize: 16, fontWeight: 700, color: "#8B5CF6" }}>{course.totalXP.toLocaleString()}</div>
                          <div style={{ fontSize: 11, color: "#94A3B8", fontWeight: 600 }}>XP</div>
                        </div>
                      </div>

                      {/* Bottom row */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span style={{ background: diff.bg, color: diff.text, fontSize: 11, fontWeight: 700, borderRadius: 6, padding: "3px 8px" }}>{course.difficulty}</span>
                          <span style={{ fontSize: 12, color: "#CBD5E1" }}>· {course.lastStudied}</span>
                        </div>
                        <button
                          style={{ ...btnPrimary, background: course.color, padding: "7px 16px", fontSize: 13, display: "flex", alignItems: "center", gap: 5 }}
                          onClick={e => { e.stopPropagation(); addToast(`Opening ${course.name} practice...`); }}
                        >
                          Practice ›
                        </button>
                      </div>

                      {/* Expanded details */}
                      {activeCourse?.id === course.id && (
                        <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid #F1F5F9", animation: "fadeIn 0.2s ease" }}>
                          <div style={{ fontSize: 12, color: "#64748B", fontWeight: 600, marginBottom: 10 }}>NEXT UP</div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: course.colorLight, borderRadius: 12, padding: "12px 14px" }}>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14, color: "#0F172A" }}>{course.nextTopic}</div>
                              <div style={{ fontSize: 12, color: "#94A3B8", marginTop: 2 }}>Recommended by AI tutor</div>
                            </div>
                            <button style={{ ...btnPrimary, background: course.color, padding: "8px 16px", fontSize: 13 }}
                              onClick={e => { e.stopPropagation(); addToast(`Starting ${course.nextTopic}...`); }}>
                              Start →
                            </button>
                          </div>
                        </div>
                      )}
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
                const diff = difficultyColors[course.difficulty];
                return (
                  <div key={course.id} className="course-card" style={{
                    background: "#fff", borderRadius: 16, padding: "18px 24px",
                    display: "flex", alignItems: "center", gap: 20,
                    boxShadow: "0 2px 8px rgba(0,0,0,0.05)", border: "1.5px solid #F1F5F9",
                    animation: `fadeIn 0.3s ease both`, animationDelay: `${i * 0.04}s`,
                  }}>
                    <div style={{ width: 4, height: 52, borderRadius: 4, background: course.color, flexShrink: 0 }} />
                    <div style={{ width: 44, height: 44, borderRadius: 12, background: course.colorLight, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, flexShrink: 0 }}>{course.icon}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 16, color: "#0F172A" }}>{course.name}</div>
                      <div style={{ color: "#94A3B8", fontSize: 13 }}>{course.subject} · {course.subtitle}</div>
                    </div>
                    <div style={{ width: 180 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                        <span style={{ fontSize: 12, color: "#94A3B8" }}>Progress</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: course.color }}>{course.progress}%</span>
                      </div>
                      <div style={{ height: 6, background: "#F1F5F9", borderRadius: 10, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${course.progress}%`, background: course.color, borderRadius: 10 }} />
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontWeight: 700, color: "#0F172A" }}>{course.completed}/{course.topics}</div>
                        <div style={{ fontSize: 11, color: "#94A3B8" }}>Topics</div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontWeight: 700, color: "#8B5CF6" }}>{course.totalXP.toLocaleString()}</div>
                        <div style={{ fontSize: 11, color: "#94A3B8" }}>XP</div>
                      </div>
                      <span style={{ background: diff.bg, color: diff.text, fontSize: 11, fontWeight: 700, borderRadius: 6, padding: "4px 10px" }}>{course.difficulty}</span>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <button className="action-btn" style={{ width: 34, height: 34, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={e => openEdit(course, e)}>✏️</button>
                      <button className="action-btn" style={{ width: 34, height: 34, borderRadius: 8, background: "#FEF2F2", border: "1px solid #FEE2E2", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => setDeleteCourse(course)}>🗑️</button>
                      <button style={{ ...btnPrimary, background: course.color, padding: "7px 18px", fontSize: 13 }} onClick={() => addToast(`Opening ${course.name} practice...`)}>
                        Practice ›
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
                { icon: "📝", label: "Take a Test", sub: "0 assigned" },
                { icon: "🤖", label: "Ask EvalBot", sub: "AI assistant" },
                { icon: "📊", label: "View Reports", sub: "Full analytics" },
                { icon: "🏆", label: "Challenges", sub: "2 active" },
              ].map(a => (
                <button key={a.label} className="quick-btn" style={{
                  background: "#fff", border: "1.5px solid #E2E8F0", borderRadius: 16,
                  padding: "18px 20px", cursor: "pointer", textAlign: "left", fontFamily: "'Sora', sans-serif",
                  display: "flex", alignItems: "center", gap: 14,
                }} onClick={() => addToast(`Opening ${a.label}...`)}>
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
        <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="✨ Create New Course">
          <CourseForm onSubmit={handleCreate} submitLabel="Create Course" />
        </Modal>

        {/* EDIT MODAL */}
        <Modal open={!!editCourse} onClose={() => setEditCourse(null)} title="✏️ Edit Course">
          <CourseForm onSubmit={handleEdit} submitLabel="Save Changes" />
        </Modal>

        {/* DELETE MODAL */}
        <Modal open={!!deleteCourse} onClose={() => setDeleteCourse(null)} title="🗑️ Delete Course">
          <p style={{ color: "#475569", marginBottom: 24, lineHeight: 1.6 }}>
            Are you sure you want to delete <strong>{deleteCourse?.name}</strong>? This action cannot be undone.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button style={btnSecondary} onClick={() => setDeleteCourse(null)}>Cancel</button>
            <button style={{ ...btnPrimary, background: "#EF4444" }} onClick={handleDelete}>Delete Course</button>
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
