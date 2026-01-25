import { useEffect, useMemo, useState } from "react";
import { Play, Target, BookOpen, List, ChevronRight , Trash2 } from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { StatusChip } from "../Chip";
import { PillFilter } from "../Tabs";
import { motion } from "motion/react";
import { api, peekApiCache } from "../../utils/api";
import { useToast } from "../Toast";
import { SearchBar } from "../SearchBar";
import { GenerationFailedCard } from "../GenerationFailedCard";
import { SkeletonListItem, SkeletonCourseCard, Skeleton } from "../LoadingSkeleton";

// Default course name for tests without an assigned course
const DEFAULT_COURSE_NAME = "General";

// Helper function to map assignment data
const mapAssignment = (a: any) => {
  const quality = a.test?.quality || {};
  const conceptDist = quality.concept_distribution || {};
  const conceptList = Object.entries(conceptDist)
    .sort((first: any, second: any) => second[1] - first[1])
    .slice(0, 3)
    .map(([concept]) => concept);
  const fallbackConcepts = Array.isArray(a.concepts) ? a.concepts : [];
  const questions = a.test?.questionLimit || a.test?.limit || 0;
  const estimatedMinutes = questions ? Math.max(5, Math.round((questions * 20) / 60)) : 0;
  const rawStatus = (a.status || "").toLowerCase();
  let status: string;
  if (rawStatus === "completed") status = "completed";
  else if (rawStatus === "in_progress") status = "in_progress";
  else status = "not_started";
  return {
    id: a.id || a.assignment_id,
    testId: a.test?.id || a.test_id,
    title: a.test?.title || 'Test',
    class: a.class_name || a.class || a.class_id || 'Class',
    course: a.course_name || a.courseName || DEFAULT_COURSE_NAME,
    teacher: a.test?.ownerName || a.test?.owner || 'Teacher',
    dueDate: a.dueDate || a.createdAt || '',
    status,
    questions,
    estimatedMinutes,
    timeLimit: a.test?.timeLimit || 0,
    description: a.test?.comment || '',
    score: a.finalScore,
    progress: a.progress,
    ready: a.ready !== false,
    error: a.error,
    concepts: conceptList.length > 0 ? conceptList : fallbackConcepts,
  };
};

interface AssignedTestsProps {
  onStartTest: (assignmentId: string) => void;
  onViewReports: () => void;
}

export function AssignedTests({ onStartTest, onViewReports }: AssignedTestsProps) {
  const [filterStatus, setFilterStatus] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  
  // Initialize from cache for instant display
  const cachedAssignments = peekApiCache<{ assignments: any[] }>('/api/assignments/my-assignments').value;
  const cachedOverview = peekApiCache<any>("/api/student/overview").value;
  
  const [tests, setTests] = useState<any[]>(() => {
    if (!cachedAssignments?.assignments) return [];
    return cachedAssignments.assignments.map(mapAssignment);
  });
  const [overview, setOverview] = useState<any>(cachedOverview);
  const [loading, setLoading] = useState(!cachedAssignments);
  const [viewMode, setViewMode] = useState<"courses" | "list">("courses");
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const { showToast } = useToast();

  const fetchAssignments = async () => {
    try {
      const data = await api<{ assignments: any[] }>('/api/assignments/my-assignments');
      const mapped = (data.assignments || []).map(mapAssignment);
      setTests(mapped);
    } catch (err: any) {
      showToast(err?.message || "Failed to load assignments", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (assignmentId: string, testTitle: string) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete the assignment "${testTitle}"? This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await api(`/api/assignments/${assignmentId}`, { method: "DELETE" });
      showToast("Assignment deleted successfully", "success");
      // Refresh the assignments list
      fetchAssignments();
    } catch (err: any) {
      showToast(err?.message || "Failed to delete assignment", "error");
    }
  };

  useEffect(() => {
    fetchAssignments();
    api<any>("/api/student/overview")
      .then((res) => setOverview(res))
      .catch(() => setOverview(null));
  }, []);

  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (tests || []).filter((test) => {
      if (filterStatus !== "all" && test.status !== filterStatus) return false;
      if (selectedCourse && test.course !== selectedCourse) return false;
      if (!q) return true;
      const hay = [
        test.title,
        test.class,
        test.course,
        test.teacher,
        test.description,
        ...(Array.isArray(test.concepts) ? test.concepts : []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [tests, filterStatus, searchQuery, selectedCourse]);

  const courseGroups = useMemo(() => {
    const groups: Record<string, any[]> = {};
    filteredTests.forEach((test) => {
      const course = test.course || DEFAULT_COURSE_NAME;
      if (!groups[course]) {
        groups[course] = [];
      }
      groups[course].push(test);
    });
    return groups;
  }, [filteredTests]);

  // Get sorted course names with DEFAULT_COURSE_NAME first, then alphabetically
  const sortedCourseNames = useMemo(() => {
    const names = Object.keys(courseGroups);
    return names.sort((a, b) => {
      if (a === DEFAULT_COURSE_NAME) return -1;
      if (b === DEFAULT_COURSE_NAME) return 1;
      return a.localeCompare(b);
    });
  }, [courseGroups]);

  const focusConcepts = useMemo(() => {
    const weak = overview?.mastery?.weak || [];
    return weak.slice(0, 3);
  }, [overview]);

  const statusFilters = [
    { id: "all", label: "All" },
    { id: "not_started", label: "Not Started" },
    { id: "in_progress", label: "In Progress" },
    { id: "completed", label: "Completed" },
  ];

  return (
    <div>
      <Hero
        title="Assigned Tests"
        description="View and take tests assigned by your teachers"
        badge={{
          label: `${tests.filter((t) => t.status !== "completed").length} active tests`,
          variant: "info",
        }}
      />

      <div className="glass rounded-2xl p-4 mb-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold">AI Focus for You</p>
          <p className="text-xs text-[#9CA3AF]">Based on recent mistakes and mastery.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {focusConcepts.length === 0 ? (
            <span className="text-xs text-[#9CA3AF]">No weak concepts yet</span>
          ) : (
            focusConcepts.map((c: any) => (
              <span key={c.concept} className="text-xs px-3 py-1 rounded-full bg-[#F97316]/10 text-[#F97316]">
                {c.concept}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="mb-6 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <PillFilter filters={statusFilters} activeFilter={filterStatus} onChange={setFilterStatus} />
          {!selectedCourse && (
            <div className="flex gap-2 ml-4">
              <Button
                variant={viewMode === "courses" ? "primary" : "secondary"}
                size="sm"
                icon={BookOpen}
                onClick={() => setViewMode("courses")}
              >
                By Course
              </Button>
              <Button
                variant={viewMode === "list" ? "primary" : "secondary"}
                size="sm"
                icon={List}
                onClick={() => setViewMode("list")}
              >
                List View
              </Button>
            </div>
          )}
          {selectedCourse && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedCourse(null)}
            >
              ← Back to Courses
            </Button>
          )}
        </div>
        <div className="w-full lg:max-w-md">
          <SearchBar value={searchQuery} onChange={setSearchQuery} placeholder="Search assigned tests..." />
        </div>
      </div>

      <div className="grid gap-6">
        {selectedCourse && (
          <div className="glass rounded-2xl p-4 flex items-center gap-3">
            <BookOpen className="w-6 h-6 text-[#1865c1]" />
            <div>
              <h3 className="font-semibold text-lg">{selectedCourse}</h3>
              <p className="text-sm text-[#9CA3AF]">
                {filteredTests.length} test{filteredTests.length !== 1 ? 's' : ''} in this course
              </p>
            </div>
          </div>
        )}
        {loading && (
          <div className="space-y-4">
            {viewMode === "courses" ? (
              <>
                <SkeletonCourseCard />
                <SkeletonCourseCard />
              </>
            ) : (
              <>
                <SkeletonListItem />
                <SkeletonListItem />
              </>
            )}
          </div>
        )}
        {!loading && filteredTests.length === 0 && (
          <Card>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg mb-1">No assigned tests yet</h3>
                <p className="text-sm text-[#9CA3AF]">
                  Ask your teacher to assign a test or join a class to get started.
                </p>
              </div>
            </div>
          </Card>
        )}
        {!loading && viewMode === "courses" && !selectedCourse && filteredTests.length > 0 && (
          <>
            {sortedCourseNames.map((courseName, index) => {
              const courseTests = courseGroups[courseName] || [];
              const notStarted = courseTests.filter(t => t.status === "not_started").length;
              const inProgress = courseTests.filter(t => t.status === "in_progress").length;
              const completed = courseTests.filter(t => t.status === "completed").length;
              
              return (
                <motion.div
                  key={courseName}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                >
                  <Card hover onClick={() => setSelectedCourse(courseName)} className="cursor-pointer">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-16 h-16 rounded-2xl bg-[#1865c1] flex items-center justify-center">
                          <BookOpen className="w-8 h-8 text-white" />
                        </div>
                        <div>
                          <h3 className="text-xl font-semibold mb-1">{courseName}</h3>
                          <p className="text-sm text-[#9CA3AF]">
                            {courseTests.length} test{courseTests.length !== 1 ? 's' : ''} assigned
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="flex gap-4 text-sm">
                          {notStarted > 0 && (
                            <div className="text-center">
                              <div className="text-2xl font-bold text-[#1865c1]">{notStarted}</div>
                              <div className="text-xs text-[#9CA3AF]">Not Started</div>
                            </div>
                          )}
                          {inProgress > 0 && (
                            <div className="text-center">
                              <div className="text-2xl font-bold text-[#F97316]">{inProgress}</div>
                              <div className="text-xs text-[#9CA3AF]">In Progress</div>
                            </div>
                          )}
                          {completed > 0 && (
                            <div className="text-center">
                              <div className="text-2xl font-bold text-[#22C55E]">{completed}</div>
                              <div className="text-xs text-[#9CA3AF]">Completed</div>
                            </div>
                          )}
                        </div>
                        <ChevronRight className="w-6 h-6 text-[#9CA3AF]" />
                      </div>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </>
        )}
        {!loading && (viewMode === "list" || selectedCourse) && filteredTests.map((test, index) => (
          <motion.div
            key={test.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
          >
            <Card hover>
              <div className="flex flex-col lg:flex-row lg:items-start gap-6">
                {/* Test Info */}
                <div className="flex-1">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="text-xl mb-1">{test.title}</h3>
                      <p className="text-[#9CA3AF]">{test.description}</p>
                    </div>
                    <StatusChip status={test.status} />
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                    {!selectedCourse && (
                      <div>
                        <p className="text-xs text-[#9CA3AF] mb-1">Course</p>
                        <p className="text-sm font-medium text-[#4169E1]">{test.course}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-[#9CA3AF] mb-1">Class</p>
                      <p className="text-sm">{test.class}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9CA3AF] mb-1">Teacher</p>
                      <p className="text-sm">{test.teacher}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9CA3AF] mb-1">Questions</p>
                      <p className="text-sm">{test.questions}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9CA3AF] mb-1">Est. Time</p>
                      <p className="text-sm">{test.estimatedMinutes} min</p>
                    </div>
                  </div>

                  {test.concepts?.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-4">
                      {test.concepts.map((concept: string) => (
                        <span key={concept} className="text-xs px-3 py-1 rounded-full bg-[#1865c1]/10 text-[#1865c1]">
                          {concept}
                        </span>
                      ))}
                    </div>
                  )}

                  {test.status === "in_progress" && test.progress && (
                    <div className="mb-4">
                      <div className="flex justify-between items-center mb-2">
                        <p className="text-sm text-[#475569]">Progress</p>
                        <p className="text-sm text-[#1865c1]">{test.progress}%</p>
                      </div>
                      <div className="h-2 bg-[#1865c1]/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1865c1]"
                          style={{ width: `${test.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {test.status === "completed" && test.score !== undefined && (
                    <div className="glass rounded-xl p-4 bg-[#22C55E]/5 inline-block">
                      <p className="text-sm text-[#9CA3AF] mb-1">Your Score</p>
                      <p className="text-3xl text-[#22C55E]">{test.score}%</p>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 lg:w-48">
                  {test.ready === false && test.error && (
                    <GenerationFailedCard
                      error={test.error}
                      testId={test.testId}
                      compact
                    />
                  )}
                  {test.status === "not_started" && (
                    <>
                      <Button
                        variant="primary"
                        icon={Play}
                        disabled={test.ready === false}
                        onClick={() => onStartTest(test.id)}
                      >
                        {test.ready === false ? "Not Ready" : "Start Test"}
                      </Button>
                      <p className="text-xs text-[#9CA3AF] text-center">Due: {test.dueDate}</p>
                      <Button
                        variant="destructive"
                        size="sm"
                        icon={Trash2}
                        onClick={() => handleDelete(test.id, test.title)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                  {test.status === "in_progress" && (
                    <>
                      <Button
                        variant="primary"
                        icon={Target}
                        disabled={test.ready === false}
                        onClick={() => onStartTest(test.id)}
                      >
                        {test.ready === false ? "Not Ready" : "Continue"}
                      </Button>
                      <p className="text-xs text-[#F97316] text-center">Due: {test.dueDate}</p>
                      <Button
                        variant="destructive"
                        size="sm"
                        icon={Trash2}
                        onClick={() => handleDelete(test.id, test.title)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                  {test.status === "completed" && (
                    <>
                      <Button variant="secondary" onClick={onViewReports}>
                        Review
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        icon={Trash2}
                        onClick={() => handleDelete(test.id, test.title)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
