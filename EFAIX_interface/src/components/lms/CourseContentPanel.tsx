import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Lock } from "lucide-react";
import { Card } from "../Card";
import { Button } from "../Button";
import { lmsApi } from "../../utils/api";
import { LessonDetailModal } from "./LessonDetailModal";

interface Course {
  id: string;
  title: string;
}

interface Section {
  id: string;
  course_id: string;
  title: string;
  description?: string | null;
  position?: number | null;
}

interface ModuleRow {
  id: string;
  course_id: string;
  section_id?: string | null;
  title: string;
  description?: string | null;
  position?: number | null;
  release_at?: string | null;
}

interface LessonRow {
  id: string;
  module_id: string;
  title: string;
  content_type?: string | null;
  duration_minutes?: number | null;
  position?: number | null;
  release_at?: string | null;
}

interface LessonProgressRow {
  lesson_id: string;
  status?: string | null;
  completed_at?: string | null;
}

interface CourseProgress {
  completion_rate?: number | null;
  completed_lessons?: number | null;
  total_lessons?: number | null;
}

interface CourseContentPanelProps {
  courses: Course[];
}

const toDate = (value?: string | null) => {
  if (!value) return null;
  const dt = new Date(value);
  return Number.isNaN(dt.valueOf()) ? null : dt;
};

export function CourseContentPanel({ courses }: CourseContentPanelProps) {
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [sections, setSections] = useState<Section[]>([]);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [lessonsByModule, setLessonsByModule] = useState<Record<string, LessonRow[]>>({});
  const [lessonProgress, setLessonProgress] = useState<Record<string, LessonProgressRow>>({});
  const [courseProgress, setCourseProgress] = useState<CourseProgress | null>(null);
  const [activeLesson, setActiveLesson] = useState<LessonRow | null>(null);

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, selectedCourseId]);

  const loadStructure = async () => {
    if (!selectedCourseId) return;
    const [sectionsData, modulesData] = await Promise.all([
      lmsApi<{ sections: Section[] }>(`/api/courses/${selectedCourseId}/sections`),
      lmsApi<{ modules: ModuleRow[] }>(`/api/courses/${selectedCourseId}/modules`),
    ]);
    const nextSections = sectionsData.sections || [];
    const nextModules = modulesData.modules || [];
    setSections(nextSections);
    setModules(nextModules);
    const lessonEntries = await Promise.all(
      nextModules.map(async (moduleRow) => {
        const data = await lmsApi<{ lessons: LessonRow[] }>(`/api/modules/${moduleRow.id}/lessons`);
        return [moduleRow.id, data.lessons || []] as const;
      })
    );
    const nextLessons: Record<string, LessonRow[]> = {};
    lessonEntries.forEach(([moduleId, lessons]) => {
      nextLessons[moduleId] = lessons;
    });
    setLessonsByModule(nextLessons);
  };

  const loadProgress = async () => {
    if (!selectedCourseId) return;
    const [courseProgressData, lessonProgressData] = await Promise.all([
      lmsApi<{ progress: CourseProgress }>(`/api/courses/${selectedCourseId}/progress`),
      lmsApi<{ progress: LessonProgressRow[] }>(`/api/courses/${selectedCourseId}/lesson-progress`),
    ]);
    setCourseProgress(courseProgressData.progress || null);
    const map: Record<string, LessonProgressRow> = {};
    (lessonProgressData.progress || []).forEach((row) => {
      map[row.lesson_id] = row;
    });
    setLessonProgress(map);
  };

  useEffect(() => {
    if (!selectedCourseId) return;
    loadStructure().catch(() => {});
    loadProgress().catch(() => {});
  }, [selectedCourseId]);

  const modulesBySection = useMemo(() => {
    const map = new Map<string, ModuleRow[]>();
    modules.forEach((moduleRow) => {
      const key = moduleRow.section_id || "unassigned";
      const list = map.get(key) || [];
      list.push(moduleRow);
      map.set(key, list);
    });
    return map;
  }, [modules]);

  const progressLabel = useMemo(() => {
    if (!courseProgress) return "No progress yet.";
    const completed = courseProgress.completed_lessons || 0;
    const total = courseProgress.total_lessons || 0;
    const percent = courseProgress.completion_rate ? Math.round(courseProgress.completion_rate * 100) : 0;
    return `${completed}/${total} lessons completed · ${percent}%`;
  }, [courseProgress]);

  const isLessonLocked = (lesson: LessonRow, moduleRow?: ModuleRow) => {
    const now = new Date();
    const lessonRelease = toDate(lesson.release_at);
    const moduleRelease = toDate(moduleRow?.release_at);
    if (lessonRelease && lessonRelease > now) return true;
    if (moduleRelease && moduleRelease > now) return true;
    return false;
  };

  const isLessonCompleted = (lessonId: string) => {
    return lessonProgress[lessonId]?.status === "completed";
  };

  return (
    <Card>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Course content</h3>
          <p className="text-sm text-[#64748B]">Follow your syllabus and track completion.</p>
        </div>
        <select
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          className="h-10 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
        >
          {courses.map((course) => (
            <option key={course.id} value={course.id}>{course.title}</option>
          ))}
        </select>
      </div>

      <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-white/70 px-4 py-3 text-sm text-[#64748B]">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-[#1865c1]" />
          <span>{progressLabel}</span>
        </div>
      </div>

      <div className="mt-6 space-y-6">
        {sections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5F5] bg-white/60 p-6 text-sm text-[#64748B]">
            No sections yet. Your instructor will publish content soon.
          </div>
        ) : (
          sections.map((section) => (
            <div key={section.id} className="rounded-xl border border-[#E2E8F0] bg-white/60 p-4">
              <h4 className="text-base font-semibold text-[#0F172A]">{section.title}</h4>
              {section.description && <p className="text-sm text-[#64748B]">{section.description}</p>}
              <div className="mt-4 space-y-4">
                {(modulesBySection.get(section.id) || []).length === 0 ? (
                  <p className="text-sm text-[#94A3B8]">No modules yet.</p>
                ) : (
                  (modulesBySection.get(section.id) || []).map((moduleRow) => (
                    <div key={moduleRow.id} className="rounded-lg border border-[#E2E8F0] bg-white/80 p-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-semibold text-[#0F172A]">{moduleRow.title}</p>
                          {moduleRow.description && <p className="text-xs text-[#94A3B8]">{moduleRow.description}</p>}
                        </div>
                      </div>
                      <div className="mt-3 space-y-2">
                        {(lessonsByModule[moduleRow.id] || []).length === 0 ? (
                          <p className="text-xs text-[#94A3B8]">No lessons yet.</p>
                        ) : (
                          (lessonsByModule[moduleRow.id] || []).map((lesson) => {
                            const locked = isLessonLocked(lesson, moduleRow);
                            const completed = isLessonCompleted(lesson.id);
                            return (
                              <div key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2">
                                <div>
                                  <p className="text-sm font-medium text-[#0F172A]">{lesson.title}</p>
                                  <p className="text-xs text-[#94A3B8]">
                                    {lesson.content_type || "text"} · {lesson.duration_minutes ? `${lesson.duration_minutes} min` : "Quick read"}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  {completed && <CheckCircle2 size={16} className="text-emerald-500" />}
                                  {locked && <Lock size={14} className="text-[#94A3B8]" />}
                                  <Button size="sm" variant="secondary" disabled={locked} onClick={() => setActiveLesson(lesson)}>
                                    {locked ? "Locked" : "Open"}
                                  </Button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))
        )}

        {(modulesBySection.get("unassigned") || []).length > 0 && (
          <div className="rounded-xl border border-[#E2E8F0] bg-white/60 p-4">
            <h4 className="text-base font-semibold text-[#0F172A]">Additional modules</h4>
            <div className="mt-4 space-y-3">
              {(modulesBySection.get("unassigned") || []).map((moduleRow) => (
                <div key={moduleRow.id} className="rounded-lg border border-[#E2E8F0] bg-white/80 p-3">
                  <p className="text-sm font-semibold text-[#0F172A]">{moduleRow.title}</p>
                  <div className="mt-3 space-y-2">
                    {(lessonsByModule[moduleRow.id] || []).map((lesson) => {
                      const locked = isLessonLocked(lesson, moduleRow);
                      const completed = isLessonCompleted(lesson.id);
                      return (
                        <div key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2">
                          <div>
                            <p className="text-sm font-medium text-[#0F172A]">{lesson.title}</p>
                            <p className="text-xs text-[#94A3B8]">
                              {lesson.content_type || "text"} · {lesson.duration_minutes ? `${lesson.duration_minutes} min` : "Quick read"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {completed && <CheckCircle2 size={16} className="text-emerald-500" />}
                            {locked && <Lock size={14} className="text-[#94A3B8]" />}
                            <Button size="sm" variant="secondary" disabled={locked} onClick={() => setActiveLesson(lesson)}>
                              {locked ? "Locked" : "Open"}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <LessonDetailModal
        lesson={activeLesson}
        onClose={() => setActiveLesson(null)}
        canMarkComplete
        onProgressUpdated={() => {
          loadProgress().catch(() => {});
        }}
      />
    </Card>
  );
}
