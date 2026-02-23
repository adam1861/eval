import type { PlanLevel } from "../../auth/AuthContext";

interface StudentDashboardProps {
  onNavigate: (page: string) => void;
  onStartTest: (assignmentId: string) => void;
  onStartPractice?: (testId: string) => void;
  planLevel?: PlanLevel;
}

export function StudentDashboard({ onNavigate }: StudentDashboardProps) {
  return (
    <div className="glass rounded-3xl p-6 md:p-10">
      <h1 className="text-2xl md:text-3xl font-semibold text-[#0f172a]">Student Dashboard</h1>
      <p className="mt-3 text-sm md:text-base text-[#475569] max-w-2xl">
        The dashboard UI has been temporarily removed. We will rebuild it cleanly later.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          className="px-5 py-3 rounded-full bg-[var(--eval-accent)] text-white font-semibold shadow-md hover:opacity-90 transition-opacity"
          onClick={() => onNavigate("tests")}
        >
          Go to Tests
        </button>
        <button
          type="button"
          className="px-5 py-3 rounded-full glass font-semibold text-[#0f172a] hover:bg-[#1865c1]/10 transition-colors"
          onClick={() => onNavigate("practice/courses")}
        >
          Go to Courses
        </button>
      </div>
    </div>
  );
}

