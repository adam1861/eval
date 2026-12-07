export type DemoRole = "student" | "teacher" | "admin" | "superadmin";
export const roles: { id: DemoRole; label: string; description: string }[] = [
  { id: "student", label: "Student", description: "Practice with quizzes, explore courses, and understand your learning progress." },
  { id: "teacher", label: "Teacher", description: "Build assessments, assign tests, and spot where your class needs support." },
  { id: "admin", label: "School admin", description: "Manage classes and people, review assessments, and follow school performance." },
  { id: "superadmin", label: "Platform admin", description: "Explore institution management, platform analytics, and support workflows." },
];
export function demoUser(role: DemoRole) {
  const names = { student: "Alex Morgan", teacher: "Jordan Lee", admin: "Taylor Reed", superadmin: "Casey Parker" };
  return { id: `demo-${role}`, role, fullName: names[role], email: `${role}@example.com`,
    photoUrl: "", planLevel: "school" as const, schoolId: "school-1" };
}
export const questions = [
  { id: "q1", question: "Which data structure follows the first-in, first-out principle?", options: ["Stack", "Queue", "Tree", "Graph"], correct_answer: "Queue", section: "Data structures", difficulty: "easy", explanation: "A queue processes items in the same order they arrive: first in, first out." },
  { id: "q2", question: "What is the time complexity of binary search on a sorted array?", options: ["O(n)", "O(n²)", "O(log n)", "O(1)"], correct_answer: "O(log n)", section: "Algorithms", difficulty: "medium", explanation: "Each comparison halves the search space, giving logarithmic time complexity." },
  { id: "q3", question: "Which traversal visits the root before its children?", options: ["Inorder", "Postorder", "Preorder", "Reverse order"], correct_answer: "Preorder", section: "Trees", difficulty: "medium", explanation: "Preorder traversal visits the root, then its left subtree, then its right subtree." },
];
export function seedData() {
  const createdAt = new Date().toISOString();
  const users = roles.map(r => ({ ...demoUser(r.id), name: demoUser(r.id).fullName, full_name: demoUser(r.id).fullName,
    plan_level: "school", school_id: "school-1", status: "active", createdAt, created_at: createdAt }));
  const classes = [
    { id: "class-1", name: "Computer Science 101", description: "Foundations of algorithms and data structures", school_id: "school-1", teacherIds: ["demo-teacher"], studentIds: ["demo-student"], teachers: [users[1]], students: [users[0]], createdAt },
    { id: "class-2", name: "Applied Mathematics", description: "Problem solving through mathematical thinking", school_id: "school-1", teacherIds: ["demo-teacher"], studentIds: ["demo-student"], teachers: [users[1]], students: [users[0]], createdAt },
  ];
  const tests = ["Data Structures Essentials", "Algorithmic Thinking", "Trees & Traversal"].map((title, i) => ({
    id: `test-${i + 1}`, title, status: "ready", kind: i ? "practice" : "test", type: i ? "practice" : "test",
    createdAt, created_at: createdAt, questionLimit: 3, question_count: 3, limit: 3,
    courseId: "course-1", course_id: "course-1", createdBy: "demo-teacher", creatorName: "Jordan Lee",
    approved: true, approvedAt: createdAt, language: "en", difficulty: "mixed", questions,
  }));
  const assignments = [{ test: tests[0], id: "assignment-1", testId: "test-1", test_id: "test-1", title: tests[0].title,
    testTitle: tests[0].title, classId: "class-1", className: classes[0].name,
    classIds: ["class-1"], status: "pending", dueAt: new Date(Date.now() + 7 * 86400000).toISOString(),
    createdAt, questionLimit: 3, question_count: 3, timeLimitMinutes: 15,
    results: [{ studentId: "demo-student", studentName: "Alex Morgan", name: "Alex Morgan", percent: 80, score: 80, strengths: ["Data structures"], weaknesses: ["Algorithms"], completedAt: createdAt }],
  }];
  return { users, classes, tests, assignments,
    courses: [{ id: "course-1", name: "Computer Science Foundations", userId: "demo-student", createdAt, quizCount: 3 }],
    schools: [{ id: "school-1", name: "Northstar Academy", description: "Fictional demonstration school", country: "Demo", admin_id: "demo-admin", adminId: "demo-admin", admin_name: "Taylor Reed", createdAt }],
    tickets: [{ id: "ticket-1", user_id: "demo-student", category: "usability", severity: "low", status: "open", summary: "Suggestion: add more practice topics", created_at: createdAt, updated_at: createdAt }],
    projects: [{ id: "project-1", name: "Algorithms revision", description: "A sample study workspace", tags: ["Computer science"], createdAt, updatedAt: createdAt, lastAccessedAt: createdAt }],
    conversations: [{ id: "conversation-1", title: "Understanding binary search", contextType: "general", projectId: "project-1", messageCount: 1, createdAt, lastMessageAt: createdAt }],
    messages: { "conversation-1": [{ id: "message-1", role: "assistant", content: "Welcome to the demo! Binary search halves a sorted search space at each step. Try the sample quiz to put this idea into practice. Responses here are scripted examples.", timestamp: createdAt }] } as Record<string, any[]>,
    files: {} as Record<string, any[]>,
    config: { teacher_can_assign: true, feature_flags: {}, admin_permissions: {}, gamification: { enabled: true, xp_base: 10, daily_question_cap: 60 } },
  };
}
