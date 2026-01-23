import { useEffect, useMemo, useState } from "react";
import { Button } from "../Button";
import { Card } from "../Card";
import { Input, Select, TextArea } from "../Input";
import { Modal } from "../Modal";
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
  drip_offset_days?: number | null;
}

interface LessonRow {
  id: string;
  module_id: string;
  section_id?: string | null;
  title: string;
  content_type?: string | null;
  content?: string | null;
  content_url?: string | null;
  content_html?: string | null;
  duration_minutes?: number | null;
  position?: number | null;
  release_at?: string | null;
  drip_offset_days?: number | null;
  requires_completion?: boolean | null;
  version?: number | null;
}

interface CourseStructurePanelProps {
  courses: Course[];
}

const toDateTimeInput = (value?: string | null) => {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.valueOf())) return "";
  return dt.toISOString().slice(0, 16);
};

export function CourseStructurePanel({ courses }: CourseStructurePanelProps) {
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [sections, setSections] = useState<Section[]>([]);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [lessonsByModule, setLessonsByModule] = useState<Record<string, LessonRow[]>>({});
  const [loading, setLoading] = useState(false);

  const [activeLesson, setActiveLesson] = useState<LessonRow | null>(null);

  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [sectionForm, setSectionForm] = useState({ title: "", description: "", position: "0" });

  const [moduleModalOpen, setModuleModalOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<ModuleRow | null>(null);
  const [moduleForm, setModuleForm] = useState({
    title: "",
    description: "",
    position: "0",
    sectionId: "",
    releaseAt: "",
    dripOffsetDays: "",
  });

  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<LessonRow | null>(null);
  const [lessonForm, setLessonForm] = useState({
    moduleId: "",
    sectionId: "",
    title: "",
    contentType: "text",
    contentHtml: "",
    contentUrl: "",
    durationMinutes: "",
    position: "0",
    releaseAt: "",
    dripOffsetDays: "",
    requiresCompletion: true,
  });

  useEffect(() => {
    if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, selectedCourseId]);

  const loadStructure = async () => {
    if (!selectedCourseId) return;
    setLoading(true);
    try {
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
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStructure().catch(() => {});
  }, [selectedCourseId]);

  const sectionOptions = useMemo(
    () => [{ value: "", label: "No section" }, ...sections.map((s) => ({ value: s.id, label: s.title }))],
    [sections]
  );

  const moduleOptions = useMemo(
    () => modules.map((m) => ({ value: m.id, label: m.title })),
    [modules]
  );

  const moduleBySection = useMemo(() => {
    const map = new Map<string, ModuleRow[]>();
    modules.forEach((moduleRow) => {
      const key = moduleRow.section_id || "unassigned";
      const list = map.get(key) || [];
      list.push(moduleRow);
      map.set(key, list);
    });
    return map;
  }, [modules]);

  const openSectionModal = (section?: Section) => {
    setEditingSection(section || null);
    setSectionForm({
      title: section?.title || "",
      description: section?.description || "",
      position: section?.position ? String(section.position) : "0",
    });
    setSectionModalOpen(true);
  };

  const openModuleModal = (moduleRow?: ModuleRow) => {
    setEditingModule(moduleRow || null);
    setModuleForm({
      title: moduleRow?.title || "",
      description: moduleRow?.description || "",
      position: moduleRow?.position ? String(moduleRow.position) : "0",
      sectionId: moduleRow?.section_id || "",
      releaseAt: toDateTimeInput(moduleRow?.release_at),
      dripOffsetDays: moduleRow?.drip_offset_days ? String(moduleRow.drip_offset_days) : "",
    });
    setModuleModalOpen(true);
  };

  const openLessonModal = (lesson?: LessonRow, moduleId?: string, sectionId?: string | null) => {
    setEditingLesson(lesson || null);
    setLessonForm({
      moduleId: lesson?.module_id || moduleId || modules[0]?.id || "",
      sectionId: lesson?.section_id || sectionId || "",
      title: lesson?.title || "",
      contentType: lesson?.content_type || "text",
      contentHtml: lesson?.content_html || lesson?.content || "",
      contentUrl: lesson?.content_url || "",
      durationMinutes: lesson?.duration_minutes ? String(lesson.duration_minutes) : "",
      position: lesson?.position ? String(lesson.position) : "0",
      releaseAt: toDateTimeInput(lesson?.release_at),
      dripOffsetDays: lesson?.drip_offset_days ? String(lesson.drip_offset_days) : "",
      requiresCompletion: lesson?.requires_completion ?? true,
    });
    setLessonModalOpen(true);
  };

  const saveSection = async () => {
    if (!selectedCourseId || !sectionForm.title.trim()) return;
    const payload = {
      title: sectionForm.title.trim(),
      description: sectionForm.description.trim() || undefined,
      position: Number(sectionForm.position || 0),
    };
    if (editingSection) {
      await lmsApi(`/api/sections/${editingSection.id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await lmsApi(`/api/courses/${selectedCourseId}/sections`, { method: "POST", body: JSON.stringify(payload) });
    }
    setSectionModalOpen(false);
    await loadStructure();
  };

  const saveModule = async () => {
    if (!selectedCourseId || !moduleForm.title.trim()) return;
    const payload = {
      title: moduleForm.title.trim(),
      description: moduleForm.description.trim() || undefined,
      position: Number(moduleForm.position || 0),
      section_id: moduleForm.sectionId || null,
      release_at: moduleForm.releaseAt || undefined,
      drip_offset_days: moduleForm.dripOffsetDays ? Number(moduleForm.dripOffsetDays) : undefined,
    };
    if (editingModule) {
      await lmsApi(`/api/modules/${editingModule.id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await lmsApi(`/api/courses/${selectedCourseId}/modules`, { method: "POST", body: JSON.stringify(payload) });
    }
    setModuleModalOpen(false);
    await loadStructure();
  };

  const saveLesson = async () => {
    if (!lessonForm.moduleId || !lessonForm.title.trim()) return;
    const payload = {
      section_id: lessonForm.sectionId || null,
      title: lessonForm.title.trim(),
      content_type: lessonForm.contentType,
      content_html: lessonForm.contentType === "text" ? lessonForm.contentHtml.trim() : undefined,
      content_url: lessonForm.contentType !== "text" ? lessonForm.contentUrl.trim() || undefined : undefined,
      duration_minutes: lessonForm.durationMinutes ? Number(lessonForm.durationMinutes) : undefined,
      position: Number(lessonForm.position || 0),
      release_at: lessonForm.releaseAt || undefined,
      drip_offset_days: lessonForm.dripOffsetDays ? Number(lessonForm.dripOffsetDays) : undefined,
      requires_completion: lessonForm.requiresCompletion,
    };
    if (editingLesson) {
      await lmsApi(`/api/lessons/${editingLesson.id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await lmsApi(`/api/modules/${lessonForm.moduleId}/lessons`, { method: "POST", body: JSON.stringify(payload) });
    }
    setLessonModalOpen(false);
    await loadStructure();
  };

  const deleteSection = async (sectionId: string) => {
    if (!sectionId) return;
    await lmsApi(`/api/sections/${sectionId}`, { method: "DELETE" });
    await loadStructure();
  };

  const deleteModule = async (moduleId: string) => {
    if (!moduleId) return;
    await lmsApi(`/api/modules/${moduleId}`, { method: "DELETE" });
    await loadStructure();
  };

  const deleteLesson = async (lessonId: string) => {
    if (!lessonId) return;
    await lmsApi(`/api/lessons/${lessonId}`, { method: "DELETE" });
    await loadStructure();
  };

  return (
    <Card>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Course structure</h3>
          <p className="text-sm text-[#64748B]">Organize sections, modules, and lessons.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="h-10 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
          >
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.title}</option>
            ))}
          </select>
          <Button variant="secondary" onClick={() => openSectionModal()}>Add section</Button>
          <Button variant="secondary" onClick={() => openModuleModal()}>Add module</Button>
          <Button onClick={() => openLessonModal()} disabled={modules.length === 0}>Add lesson</Button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-[#94A3B8] mt-4">Loading structure...</p>
      ) : (
        <div className="mt-6 space-y-6">
          {sections.map((section) => (
            <div key={section.id} className="rounded-xl border border-[#E2E8F0] bg-white/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-base font-semibold text-[#0F172A]">{section.title}</h4>
                  {section.description && <p className="text-sm text-[#64748B]">{section.description}</p>}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openSectionModal(section)}>Edit</Button>
                  <Button size="sm" variant="destructive" onClick={() => deleteSection(section.id)}>Delete</Button>
                </div>
              </div>

              <div className="mt-4 space-y-4">
                {(moduleBySection.get(section.id) || []).length === 0 ? (
                  <p className="text-sm text-[#94A3B8]">No modules yet in this section.</p>
                ) : (
                  (moduleBySection.get(section.id) || []).map((moduleRow) => (
                    <div key={moduleRow.id} className="rounded-lg border border-[#E2E8F0] bg-white/80 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[#0F172A]">{moduleRow.title}</p>
                          {moduleRow.description && <p className="text-xs text-[#94A3B8]">{moduleRow.description}</p>}
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="secondary" onClick={() => openModuleModal(moduleRow)}>Edit</Button>
                          <Button size="sm" variant="destructive" onClick={() => deleteModule(moduleRow.id)}>Delete</Button>
                          <Button size="sm" onClick={() => openLessonModal(undefined, moduleRow.id, moduleRow.section_id || section.id)}>
                            Add lesson
                          </Button>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2">
                        {(lessonsByModule[moduleRow.id] || []).length === 0 ? (
                          <p className="text-xs text-[#94A3B8]">No lessons yet.</p>
                        ) : (
                          (lessonsByModule[moduleRow.id] || []).map((lesson) => (
                            <div key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2">
                              <div>
                                <p className="text-sm font-medium text-[#0F172A]">{lesson.title}</p>
                                <p className="text-xs text-[#94A3B8]">
                                  {lesson.content_type || "text"} · {lesson.duration_minutes ? `${lesson.duration_minutes} min` : "Short"}
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <Button size="sm" variant="secondary" onClick={() => setActiveLesson(lesson)}>
                                  Preview
                                </Button>
                                <Button size="sm" variant="secondary" onClick={() => openLessonModal(lesson)}>
                                  Edit
                                </Button>
                                <Button size="sm" variant="destructive" onClick={() => deleteLesson(lesson.id)}>
                                  Delete
                                </Button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}

          {sections.length === 0 && (
            <div className="rounded-xl border border-dashed border-[#CBD5F5] bg-white/60 p-6 text-sm text-[#64748B]">
              No sections created yet. Add a section to start structuring modules.
            </div>
          )}

          {(moduleBySection.get("unassigned") || []).length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white/60 p-4">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-semibold text-[#0F172A]">Unassigned modules</h4>
              </div>
              <div className="mt-4 space-y-3">
                {(moduleBySection.get("unassigned") || []).map((moduleRow) => (
                  <div key={moduleRow.id} className="rounded-lg border border-[#E2E8F0] bg-white/80 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#0F172A]">{moduleRow.title}</p>
                        {moduleRow.description && <p className="text-xs text-[#94A3B8]">{moduleRow.description}</p>}
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openModuleModal(moduleRow)}>Edit</Button>
                        <Button size="sm" variant="destructive" onClick={() => deleteModule(moduleRow.id)}>Delete</Button>
                        <Button size="sm" onClick={() => openLessonModal(undefined, moduleRow.id, moduleRow.section_id)}>
                          Add lesson
                        </Button>
                      </div>
                    </div>
                    <div className="mt-3 space-y-2">
                      {(lessonsByModule[moduleRow.id] || []).length === 0 ? (
                        <p className="text-xs text-[#94A3B8]">No lessons yet.</p>
                      ) : (
                        (lessonsByModule[moduleRow.id] || []).map((lesson) => (
                          <div key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2">
                            <div>
                              <p className="text-sm font-medium text-[#0F172A]">{lesson.title}</p>
                              <p className="text-xs text-[#94A3B8]">
                                {lesson.content_type || "text"} · {lesson.duration_minutes ? `${lesson.duration_minutes} min` : "Short"}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" variant="secondary" onClick={() => setActiveLesson(lesson)}>
                                Preview
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => openLessonModal(lesson)}>
                                Edit
                              </Button>
                              <Button size="sm" variant="destructive" onClick={() => deleteLesson(lesson.id)}>
                                Delete
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? "Edit section" : "Add section"}
        description="Group modules into sections to structure the syllabus."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSectionModalOpen(false)}>Cancel</Button>
            <Button onClick={saveSection}>{editingSection ? "Save" : "Create"}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Section title"
            value={sectionForm.title}
            onChange={(e) => setSectionForm((prev) => ({ ...prev, title: e.target.value }))}
          />
          <TextArea
            label="Description"
            rows={3}
            value={sectionForm.description}
            onChange={(e) => setSectionForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          <Input
            type="number"
            label="Position"
            value={sectionForm.position}
            onChange={(e) => setSectionForm((prev) => ({ ...prev, position: e.target.value }))}
          />
        </div>
      </Modal>

      <Modal
        isOpen={moduleModalOpen}
        onClose={() => setModuleModalOpen(false)}
        title={editingModule ? "Edit module" : "Add module"}
        description="Modules bundle lessons into structured learning units."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModuleModalOpen(false)}>Cancel</Button>
            <Button onClick={saveModule}>{editingModule ? "Save" : "Create"}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Module title"
            value={moduleForm.title}
            onChange={(e) => setModuleForm((prev) => ({ ...prev, title: e.target.value }))}
          />
          <TextArea
            label="Description"
            rows={3}
            value={moduleForm.description}
            onChange={(e) => setModuleForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          <Select
            label="Section"
            value={moduleForm.sectionId}
            onChange={(e) => setModuleForm((prev) => ({ ...prev, sectionId: e.target.value }))}
            options={sectionOptions}
          />
          <Input
            type="number"
            label="Position"
            value={moduleForm.position}
            onChange={(e) => setModuleForm((prev) => ({ ...prev, position: e.target.value }))}
          />
          <Input
            type="datetime-local"
            label="Release at"
            value={moduleForm.releaseAt}
            onChange={(e) => setModuleForm((prev) => ({ ...prev, releaseAt: e.target.value }))}
          />
          <Input
            type="number"
            label="Drip offset (days)"
            value={moduleForm.dripOffsetDays}
            onChange={(e) => setModuleForm((prev) => ({ ...prev, dripOffsetDays: e.target.value }))}
          />
        </div>
      </Modal>

      <Modal
        isOpen={lessonModalOpen}
        onClose={() => setLessonModalOpen(false)}
        title={editingLesson ? "Edit lesson" : "Add lesson"}
        description="Lessons deliver the core learning content."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLessonModalOpen(false)}>Cancel</Button>
            <Button onClick={saveLesson}>{editingLesson ? "Save" : "Create"}</Button>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label="Module"
            value={lessonForm.moduleId}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, moduleId: e.target.value }))}
            options={moduleOptions}
          />
          <Select
            label="Section"
            value={lessonForm.sectionId}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, sectionId: e.target.value }))}
            options={sectionOptions}
          />
          <Input
            label="Lesson title"
            value={lessonForm.title}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, title: e.target.value }))}
          />
            <Select
              label="Content type"
              value={lessonForm.contentType}
              onChange={(e) => setLessonForm((prev) => ({ ...prev, contentType: e.target.value }))}
              options={[
                { value: "text", label: "Text" },
                { value: "video", label: "Video" },
                { value: "pdf", label: "PDF" },
                { value: "link", label: "Link" },
                { value: "slides", label: "Slides" },
                { value: "scorm", label: "SCORM Package" },
                { value: "xapi", label: "xAPI Package" },
              ]}
            />
            <Input
              label="Content URL"
              value={lessonForm.contentUrl}
              onChange={(e) => setLessonForm((prev) => ({ ...prev, contentUrl: e.target.value }))}
            placeholder={lessonForm.contentType === "video" ? "https://..." : "https://..."}
          />
          <Input
            type="number"
            label="Duration (minutes)"
            value={lessonForm.durationMinutes}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, durationMinutes: e.target.value }))}
          />
          <Input
            type="number"
            label="Position"
            value={lessonForm.position}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, position: e.target.value }))}
          />
          <Input
            type="datetime-local"
            label="Release at"
            value={lessonForm.releaseAt}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, releaseAt: e.target.value }))}
          />
          <Input
            type="number"
            label="Drip offset (days)"
            value={lessonForm.dripOffsetDays}
            onChange={(e) => setLessonForm((prev) => ({ ...prev, dripOffsetDays: e.target.value }))}
          />
          <div className="flex items-center gap-2 md:col-span-2">
            <input
              id="requires-completion"
              type="checkbox"
              checked={lessonForm.requiresCompletion}
              onChange={(e) => setLessonForm((prev) => ({ ...prev, requiresCompletion: e.target.checked }))}
              className="h-4 w-4"
            />
            <label htmlFor="requires-completion" className="text-sm text-[#475569]">
              Require completion to count progress
            </label>
          </div>
          {lessonForm.contentType === "text" && (
            <div className="md:col-span-2">
              <TextArea
                label="Lesson content"
                rows={6}
                value={lessonForm.contentHtml}
                onChange={(e) => setLessonForm((prev) => ({ ...prev, contentHtml: e.target.value }))}
              />
            </div>
          )}
        </div>
      </Modal>

      <LessonDetailModal lesson={activeLesson} onClose={() => setActiveLesson(null)} />
    </Card>
  );
}
