import { demoUser, questions, seedData, type DemoRole } from "./data";

let state = seedData();
const sessions = new Map<string, { index: number; score: number; testId: string }>();
export function resetDemo() { state = seedData(); sessions.clear(); }
function currentRole(): DemoRole {
  const segment = window.location.pathname.split("/")[1];
  return ["student", "teacher", "admin", "superadmin"].includes(segment) ? segment as DemoRole : "student";
}
const clone = <T,>(value: T): T => structuredClone(value);
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const insights = {
  concept_mastery: [
    { concept: "Data structures", avg_mastery: 85, attempts: 12, incorrect: 2 },
    { concept: "Algorithms", avg_mastery: 58, attempts: 9, incorrect: 4 },
    { concept: "Trees", avg_mastery: 65, attempts: 6, incorrect: 2 },
  ],
  misconceptions: [{ concept: "Algorithms", frequency: 4, count: 4 }],
  weak_concepts: [{ concept: "Algorithms", mastery: 58, avg_mastery: 58 }],
  recommendations: ["Review binary search before your next practice session."],
};
const reply = "Demo response: break the problem into smaller steps. A queue is first-in, first-out; binary search halves a sorted list; preorder visits the root first. Try the sample assessment to check your understanding. This is a scripted preview, not a live AI response.";

/** In-memory adapter for the existing UI. Never makes a network request. */
export function demoRequest(path: string, options: RequestInit = {}): any {
  if (!path.startsWith("/api/")) throw new Error("The demo only supports local sample actions.");
  const url = new URL(path, "https://demo.invalid");
  const p = url.pathname;
  const parts = p.split("/").filter(Boolean);
  const method = (options.method || "GET").toUpperCase();
  const body = typeof options.body === "string" ? JSON.parse(options.body) : {};
  const read = method === "GET" || method === "HEAD";
  const user = state.users.find(u => u.role === currentRole())!;

  if (p === "/api/auth/me") {
    if (!read) {
      if (body.password) throw new Error("Passwords are not used in this demo.");
      Object.assign(user, body, { fullName: body.full_name || body.fullName || user.fullName });
    }
    return clone({ user });
  }
  if (p === "/api/student/overview") return {
    mastery: { overall: 74, weak: [{ concept: "Algorithms", mastery: 58, avg_mastery: 58 }], strong: [{ concept: "Data structures", mastery: 85 }] },
    streak: { days: 7 }, gamification: { xp_total: 1240, level: 5 }, base_test_id: "test-1",
    continue: { type: "assignment", assignment_id: "assignment-1" },
    progress: Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.now() - (6-i)*86400000).toISOString().slice(0,10), mastery: 56+i*3, questions: 5+i })),
    activity: [], plan: { level: "school" },
  };
  if (p === "/api/student/plan") return { plan_level: "school", daily_question_cap: 60, used_today: 12, remaining: 48 };
  if (p === "/api/student/practice/history") return { sessions: [{ id: "practice-1", testId: "test-2", test_id: "test-2", title: "Algorithmic Thinking", question_count: 3, score: 2, percent: 67, completedAt: now(), completed_at: now(), created_at: now(), time_spent: 180, strengths: ["Data structures"], weaknesses: ["Algorithms"] }] };
  if (p === "/api/reports/insights") return clone(insights);
  if (p === "/api/admin/overview") return { totals: { users: state.users.length, classes: state.classes.length, tests: state.tests.length, ready_tests: state.tests.filter(t => t.status === "ready").length }, mastery: { average: 74, at_risk_students: 1, at_risk_percent: 12 }, recent_activity: [{ id: "audit-1", actor: "Jordan Lee", action: "test_assigned", created_at: now() }] };
  if (p === "/api/superadmin/overview") return {
    totals: { institutions: state.schools.length, users: state.users.length, courses: state.courses.length, evaluations: 36, active_subscriptions: 1 },
    plans: { free_users: 0, pro_users: 0, school: 4 }, system: { uptime: "Demo", errors_24h: 0, api_health: "Simulated", storage_used: "In memory" },
    revenue: { mrr: 0, arr: 0, active_subs: 0, upgrades_this_month: 0 },
    analytics: { active_users_30d: 4, engagement_rate: 0.85, tests_completed_30d: 36 },
    features: [{ id: "quizzes", name: "Assessment studio", enabled: true, usage: 36 }],
    security: { failed_logins_24h: 0, active_sessions: 0, sso_enabled: false, last_backup: "Demo only", recent_audit: [] },
    config: { environment: "Portfolio demo", model_mode: "Scripted", gamification_enabled: true, daily_question_cap: 60, xp_base: 10 },
  };
  if (p === "/api/classes/health") return { classes: Object.fromEntries(state.classes.map(c => [c.id, { name: c.name, avg_mastery: 74, struggling_percent: 12, last_activity_at: now(), students: c.studentIds.length }])) };
  if (p.endsWith("/analytics") && parts[1] === "classes") return { avg_mastery: 74, students: [], concept_mastery: insights.concept_mastery, weak_concepts: insights.weak_concepts };
  if (p === "/api/teacher/engagement") return { active_students: 1, total_students: 1, engagement_rate: 85, completion_rate: 80, avg_streak: 7, students: 1, avg_xp_per_day: 40, streak_participation: "100%" };
  if (p === "/api/config") {
    if (!read) Object.assign(state.config, body);
    return clone({ config: state.config });
  }
  if (p === "/api/system/meta") return { environment: { name: "demo" }, model_meta: { mode: "scripted" }, languages: ["en"], limits: { max_files: 5 }, demo: true };
  if (p === "/api/audit") return { logs: [{ id: "audit-1", actor: "Jordan Lee", action: "test_assigned", created_at: now() }] };

  if (p === "/api/support/health") return { status: "demo", healthy: true, available: true };
  if (p === "/api/support/config") return { support_ticket_limit: 5, support_ticket_period: "day", rate_limit_window_hours: 24, ...body };
  if (p === "/api/support/stats") return { total: state.tickets.length, ...Object.fromEntries(["open", "in_progress", "waiting_user", "resolved", "closed"].map(s => [s, state.tickets.filter(t => t.status === s).length])), by_severity: { high: 0, medium: 0, low: state.tickets.length }, by_category: { usability: state.tickets.length } };
  if (p === "/api/support/chatbot") return { response: reply, message: reply, session_id: "demo-support" };
  if (parts[1] === "support" && parts[2] === "tickets") {
    const ticket = state.tickets.find(t => t.id === parts[3]);
    if (parts[3]) {
      if (method === "DELETE") state.tickets = state.tickets.filter(t => t.id !== parts[3]);
      else if (!read && ticket) Object.assign(ticket, body);
      return { ticket, success: true };
    }
    if (!read) state.tickets.push({ id: id(), user_id: user.id, category: "other", severity: "low", status: "open", summary: body.summary || body.description || "Demo ticket", created_at: now(), updated_at: now() });
    return { tickets: clone(state.tickets.filter(t => !url.searchParams.get("status") || t.status === url.searchParams.get("status"))), ticket: state.tickets.at(-1) };
  }
  if (p.startsWith("/api/chatbot/")) return { session_id: "demo-chat", response: reply, thinking: "Scripted demo", files: [] };

  if (parts[1] === "practice" || parts[1] === "sessions") {
    const key = `${parts[1]}:${body.test_id || body.assignment_id || "default"}`;
    if (parts[2] === "start") {
      sessions.set(key, { index: 0, score: 0, testId: body.test_id || state.assignments.find(a => a.id === body.assignment_id)?.testId || "test-1" });
      return { question: clone(questions[0]), totalQuestions: questions.length, total: questions.length, remaining: 2, questionNumber: 1, test_id: sessions.get(key)!.testId, started_at: now() };
    }
    const session = sessions.get(key);
    if (!session) throw new Error("Start the sample quiz first.");
    if (["answer", "submit-answer"].includes(parts[2])) {
      const q = questions[session.index];
      if (!q) throw new Error("This sample quiz is already complete.");
      const correct = body.student_answer === q.correct_answer;
      session.score += correct ? 1 : 0;
      session.index++;
      return { done: session.index >= questions.length, next_question: clone(questions[session.index] || null),
        score: session.score, answered: session.index, remaining: questions.length - session.index, limit: questions.length,
        test_id: session.testId, correct, is_correct: correct, correct_answer: q.correct_answer, explanation: q.explanation,
        feedback: q.explanation, xp_awarded: correct ? 10 : 0, xp_total: 1240 + session.score * 10, level: 5 };
    }
    if (parts[2] === "submit") return { done: true, score: session.score, limit: questions.length, test_id: session.testId };
  }
  if (p === "/api/assignments/my-assignments" || p === "/api/assignments/results") return clone({ assignments: state.assignments });
  if (p === "/api/tests/my-tests") return clone({ tests: state.tests });
  if (p === "/api/tests/approve") {
    const test = state.tests.find(t => t.id === (body.test_id || body.testId));
    if (test) test.status = "ready";
    return { success: true, test };
  }
  if (p === "/api/tests/assign") {
    const test = state.tests.find(t => t.id === (body.test_id || body.testId)) || state.tests[0];
    if (!test) throw new Error("Create a sample assessment first.");
    const assignment = { ...state.assignments[0], ...body, id: id(), testId: test.id, test_id: test.id, title: test.title, testTitle: test.title, status: "pending", createdAt: now(), results: [] };
    state.assignments.push(assignment);
    return clone({ assignment, assignments: [assignment], assigned: 1 });
  }
  if (parts[1] === "tests" && parts[3] === "quiz") return { title: state.tests.find(t => t.id === parts[2])?.title || "Sample quiz", questions: clone(questions), sections: [{ title: "Computer science", questions: clone(questions) }] };
  if (parts[1] === "tests" && parts[3] === "assigned-classes") return clone({ classes: state.classes });
  if (parts[1] === "tests" && parts[3] === "mastery-report") return { overall_mastery: 74, student: user, concept_mastery: clone(insights.concept_mastery), weak_concepts: insights.weak_concepts, recommendations: insights.recommendations };
  if (parts[1] === "courses" && parts[3] === "quizzes") return clone({ tests: state.tests.filter(t => t.courseId === parts[2]) });

  if (parts[1] === "bot") {
    if (parts[2] === "projects" && parts[4] === "files") {
      const files = state.files[parts[3]] ||= [];
      if (method === "DELETE") state.files[parts[3]] = files.filter(f => f.id !== parts[5]);
      if (method === "POST") {
        const file = options.body instanceof FormData ? options.body.get("file") as File : null;
        const entry = { id: id(), filename: file?.name || "Sample file", fileType: file?.type || "text/plain", fileSize: file?.size || 0, createdAt: now() };
        files.push(entry); return clone({ file: entry });
      }
      return clone({ files });
    }
    if (parts[2] === "conversations" && parts[4] === "messages") {
      const messages = state.messages[parts[3]] ||= [];
      const messageId = id();
      messages.push({ id: id(), role: "user", content: body.message, timestamp: now() }, { id: messageId, role: "assistant", content: reply, timestamp: now() });
      return { response: reply, messageId };
    }
    const isProject = parts[2] === "projects";
    const collection = isProject ? state.projects : state.conversations;
    const singular = isProject ? "project" : "conversation";
    if (parts[3]) {
      const entry = collection.find(row => row.id === parts[3]);
      if (!entry) throw new Error("Demo item not found");
      if (method === "DELETE") collection.splice(collection.indexOf(entry), 1);
      else if (!read) Object.assign(entry, body, { projectId: body.project_id ?? (entry as any).projectId });
      return clone({ [singular]: entry, files: state.files[entry.id] || [], conversations: state.conversations.filter(c => c.projectId === entry.id), messages: state.messages[entry.id] || [] });
    }
    if (!read) {
      const entry = { id: id(), name: body.name, title: body.title || "New demo conversation", description: body.description || "", tags: body.tags || [], projectId: body.project_id, contextType: body.context_type || "general", messageCount: 0, createdAt: now(), updatedAt: now(), lastAccessedAt: now() };
      (collection as any[]).push(entry);
      return clone({ [singular]: entry });
    }
    const filtered = isProject ? collection : state.conversations.filter(c => {
      const projectId = url.searchParams.get("project_id");
      const search = url.searchParams.get("search")?.toLowerCase();
      return (!projectId || (projectId === "standalone" ? !c.projectId : c.projectId === projectId)) && (!search || c.title.toLowerCase().includes(search));
    });
    return clone({ [parts[2]]: filtered });
  }
  if (parts[1] === "classes" && /^(assign|remove)-(teacher|student)$/.test(parts[2]) && !read) {
    const classroom = state.classes.find(c => c.id === body.class_id);
    const teacher = parts[2].endsWith("teacher");
    const memberId = teacher ? body.teacher_id : body.student_id;
    const member = state.users.find(u => u.id === memberId);
    if (!classroom || !member) throw new Error("Choose a sample class and member.");
    const ids = teacher ? classroom.teacherIds : classroom.studentIds;
    const members = teacher ? classroom.teachers : classroom.students;
    if (parts[2].startsWith("remove")) {
      const index = ids.indexOf(memberId);
      if (index >= 0) ids.splice(index, 1);
      const memberIndex = members.findIndex(u => u.id === memberId);
      if (memberIndex >= 0) members.splice(memberIndex, 1);
    } else if (!ids.includes(memberId)) { ids.push(memberId); members.push(member); }
    return { success: true };
  }
  // Shared CRUD for the local school-management and assessment views.
  const collections: Record<string, any[]> = { users: state.users, classes: state.classes, tests: state.tests, courses: state.courses, schools: state.schools, assignments: state.assignments };
  const collection = collections[parts[1]];
  if (collection && parts.length <= 3) {
    const singular: Record<string, string> = { classes: "class", users: "user", tests: "test", courses: "course", schools: "school", assignments: "assignment" };
    if (parts[2]) {
      const row = collection.find(r => r.id === parts[2]);
      if (!row) throw new Error("Sample item not found");
      if (method === "DELETE") collection.splice(collection.indexOf(row), 1);
      else if (!read) Object.assign(row, body);
      return clone({ [singular[parts[1]]]: row, success: true });
    }
    if (!read) {
      if (body.password) delete body.password;
      const row = { id: id(), createdAt: now(), created_at: now(), status: "ready", teacherIds: [], studentIds: [], teachers: [], students: [], ...body };
      if (parts[1] === "tests") Object.assign(row, { title: body.title || "Sample assessment", questionLimit: 3, question_count: 3, limit: 3, questions, courseId: body.course_id || body.courseId || "course-1" });
      collection.push(row);
      return clone({ [singular[parts[1]]]: row });
    }
    const schoolId = url.searchParams.get("school_id");
    return clone({ [parts[1]]: schoolId ? collection.filter(r => (r.school_id || r.schoolId) === schoolId) : collection });
  }
  throw new Error("This action is not available in the portfolio demo.");
}
