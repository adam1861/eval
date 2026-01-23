import { useEffect, useMemo, useState } from "react";
import { Upload, Play, Download, Sparkles, Wand2, BookOpen } from "lucide-react";
import { Hero } from "../Hero";
import { Card } from "../Card";
import { Button } from "../Button";
import { Input, Select } from "../Input";
import { Modal } from "../Modal";
import { StatusChip } from "../Chip";
import { useToast } from "../Toast";
import { motion } from "motion/react";
import { api, downloadFileFromApi, peekApiCache } from "../../utils/api";
import { Stepper } from "../ProgressBar";
import { SearchBar } from "../SearchBar";
import { useAuth } from "../../auth/AuthContext";
import { uploadCourseFiles } from "../../utils/supabaseClient";
import { MAX_UPLOAD_FILES, MAX_UPLOAD_FILE_SIZE } from "../../constants/upload";
import { GenerationFailedCard } from "../GenerationFailedCard";
import { SkeletonListItem, Skeleton } from "../LoadingSkeleton";

interface PracticeProps {
  onStartPractice: (practiceId: string) => void;
  courseId?: string;
  courseName?: string;
}

export function Practice({ onStartPractice, courseId, courseName }: PracticeProps) {
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const { showToast } = useToast();
  const { user } = useAuth();
  const [serverWorkerMode, setServerWorkerMode] = useState<boolean>(false);
  const [retryBaseTestId, setRetryBaseTestId] = useState<string | null>(null);
  const [retrySourceFiles, setRetrySourceFiles] = useState<string[]>([]);

  // Initialize from cache for instant display
  const cachedTests = peekApiCache<{ tests: any[] }>("/api/tests/my-tests").value;
  const cachedHistory = peekApiCache<{ sessions: any[] }>("/api/student/practice/history").value;
  const cachedOverview = peekApiCache<any>("/api/student/overview").value;

  const mapPractice = (t: any) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    questions: t.questionLimit || t.limit,
    createdAt: t.createdAt || t.created_at || "",
    error: t.error,
    ready: t.status === "ready",
    sourceFiles: Array.isArray(t.sourceFiles || t.source_files) ? (t.sourceFiles || t.source_files) : [],
    questionType: t.questionType || t.question_type,
    mcqRatio: t.mcqRatio || t.mcq_ratio,
  });

  const [practices, setPractices] = useState<any[]>(() => {
    if (!cachedTests?.tests) return [];
    return cachedTests.tests.filter((t: any) => t.kind === "practice").map(mapPractice);
  });
  const [history, setHistory] = useState<any[]>(cachedHistory?.sessions || []);
  const [overview, setOverview] = useState<any>(cachedOverview);
  const [loading, setLoading] = useState(!cachedTests);
  const [searchQuery, setSearchQuery] = useState("");

  const [formData, setFormData] = useState({
    files: [] as File[],
    title: "",
    model: "llama-3.3-70b",
    questionLimit: "20",
    topics: "",
    difficulty: "mixed",
    duration: "",
    quizLanguage: "",
    questionType: "mcq",
    mcqRatio: "50",
  });

  const [createStatus, setCreateStatus] = useState<"idle" | "creating" | "ready" | "failed">("idle");
  const [createdTestId, setCreatedTestId] = useState<string | null>(null);
  const [previewQuestions, setPreviewQuestions] = useState<any[]>([]);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [deletingPractices, setDeletingPractices] = useState<Set<string>>(new Set());

  const models = [
    { value: "llama-3.3-70b", label: "Llama 3.3 70B (Recommended)" },
    { value: "llama-3.1-8b", label: "Llama 3.1 8B (Fast)" },
    { value: "mixtral-8x7b", label: "Mixtral 8x7B (Balanced)" },
  ];

  const difficultyOptions = [
    { value: "mixed", label: "Mixed" },
    { value: "easy", label: "Mostly Easy" },
    { value: "medium", label: "Balanced" },
    { value: "hard", label: "Challenge Mode" },
  ];

  const questionTypeOptions = [
    { value: "mcq", label: "Multiple choice (QCM)" },
    { value: "open", label: "Open response" },
    { value: "mixed", label: "Mixed (QCM + Open)" },
  ];

  const wizardSteps = ["Upload", "Goals", "Preview"];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []).filter((f) =>
      [".pdf", ".pptx", ".docx"].some((ext) => f.name.toLowerCase().endsWith(ext)),
    );
    
    // Check file count limit
    if (selectedFiles.length > MAX_UPLOAD_FILES) {
      showToast(`Maximum ${MAX_UPLOAD_FILES} files allowed`, "error");
      return;
    }
    
    // Check individual file size limit
    const oversizedFiles = selectedFiles.filter(f => f.size > MAX_UPLOAD_FILE_SIZE);
    if (oversizedFiles.length > 0) {
      showToast(`Each file must be at most 10MB. ${oversizedFiles[0].name} is too large.`, "error");
      return;
    }
    
    setFormData((prev) => ({ ...prev, files: selectedFiles }));
  };

  const fetchPractices = async () => {
    try {
      let data;
      if (courseId) {
        // Fetch quizzes for specific course
        data = await api<{ tests: any[] }>(`/api/courses/${courseId}/quizzes`);
      } else {
        // Fetch all user's quizzes
        data = await api<{ tests: any[] }>("/api/tests/my-tests");
      }
      const filtered = (data.tests || []).filter((t) => t.kind === "practice");
      const mapped = filtered.map(mapPractice);
      setPractices(mapped);
    } catch (err: any) {
      showToast(err?.message || "Failed to load practice tests", "error");
    }
  };

  const fetchHistory = async () => {
    try {
      const data = await api<{ sessions: any[] }>("/api/student/practice/history");
      setHistory(data.sessions || []);
    } catch {
      setHistory([]);
    }
  };

  const fetchOverview = async () => {
    try {
      const data = await api<any>("/api/student/overview");
      setOverview(data);
    } catch {
      setOverview(null);
    }
  };

  useEffect(() => {
    // Only show loading state if we didn't have initial cached data
    if (!cachedTests) {
      setLoading(true);
    }
    Promise.all([fetchPractices(), fetchHistory(), fetchOverview()]).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    api<any>("/api/system/meta")
      .then((m) => {
        setServerWorkerMode(!!m?.worker_mode);
      })
      .catch(() => {
        setServerWorkerMode(false);
      });
  }, []);

  useEffect(() => {
    const raw = localStorage.getItem("EFAIX.practice.prefill");
    if (!raw) return;
    try {
      const prefill = JSON.parse(raw);
      if (prefill?.base_test_id || prefill?.baseTestId) {
        const baseTestId = String(prefill?.base_test_id || prefill?.baseTestId || "").trim();
        const topics =
          String(prefill?.topics || "").trim() ||
          (Array.isArray(prefill?.weaknesses) ? prefill.weaknesses.filter(Boolean).join(", ") : "");
        const title = String(prefill?.title || "").trim();
        if (baseTestId) setRetryBaseTestId(baseTestId);
        setFormData((prev) => ({
          ...prev,
          title: title || prev.title || "Practice (Retry)",
          topics: topics || prev.topics,
        }));
        setShowWizard(true);
        setWizardStep(1);
      } else if (prefill?.topic) {
        setFormData((prev) => ({ ...prev, topics: prefill.topic }));
        setShowWizard(true);
        setWizardStep(1);
      }
    } catch {
      // ignore
    } finally {
      localStorage.removeItem("EFAIX.practice.prefill");
    }
  }, []);

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const extractPreviewQuestions = (root: any): { question: string; options: string[]; context: string }[] => {
    const results: { question: string; options: string[]; context: string }[] = [];

    const walk = (node: any, trail: string[]) => {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach((child) => walk(child, trail));
        return;
      }
      if (typeof node !== "object") return;

      const title = node.title || node.name;
      const nextTrail = title ? [...trail, String(title)] : trail;

      if (Array.isArray(node.questions)) {
        const context = nextTrail.filter(Boolean).join(" > ") || "General";
        node.questions.forEach((q: any) => {
          results.push({
            question: q.question || "",
            options: Array.isArray(q.options) ? q.options : [],
            context,
          });
        });
      }

      Object.entries(node).forEach(([key, value]) => {
        if (key === "questions") return;
        walk(value, nextTrail);
      });
    };

    walk(root, []);
    return results.slice(0, 3);
  };

  const resetWizard = () => {
    setWizardStep(0);
    setCreateStatus("idle");
    setCreatedTestId(null);
    setPreviewQuestions([]);
    setPreviewError(null);
    setRetryBaseTestId(null);
    setRetrySourceFiles([]);
    setFormData({
      files: [],
      title: "",
      model: "llama-3.3-70b",
      questionLimit: "20",
      topics: "",
      difficulty: "mixed",
      duration: "",
      quizLanguage: "",
      questionType: "mcq",
      mcqRatio: "50",
    });
  };

  const handleGenerate = async () => {
    if (!retryBaseTestId && (formData.files.length === 0 || !formData.title)) {
      showToast("Please upload course file(s) and a title", "error");
      return;
    }
    try {
      setCreateStatus("creating");
      setPreviewError(null);
      setPreviewQuestions([]);
      setCreatedTestId(null);
      setWizardStep(2);
      const limit = Math.min(100, Math.max(1, parseInt(formData.questionLimit, 10) || 10));
      const durationMinutesRaw = parseInt(String(formData.duration || "").trim(), 10);
      const durationMinutes = !Number.isNaN(durationMinutesRaw) && durationMinutesRaw > 0 ? durationMinutesRaw : null;
      const goals: any = {
        topics: formData.topics,
        difficulty: formData.difficulty,
      };
      if (durationMinutes != null) goals.duration_minutes = durationMinutes;
      const questionType = formData.questionType;
      const mcqRatio = formData.questionType === "mixed" ? parseInt(formData.mcqRatio || "50", 10) : undefined;

      let res: any;
      if (retryBaseTestId) {
        const payload = {
          base_test_id: retryBaseTestId,
          title: formData.title || "Practice (Retry)",
          questionLimit: limit,
          model: formData.model,
          kind: "practice",
          comment: "Practice retry",
          quizLanguage: formData.quizLanguage || undefined,
          goals,
          durationMinutes: durationMinutes ?? undefined,
          sourceFiles: retrySourceFiles.length ? retrySourceFiles : undefined,
          questionType,
          mcqRatio,
        };
        res = await api<any>("/api/practice/retry", { method: "POST", body: JSON.stringify(payload) });
      } else {
        let files: any[] | null = null;
        try {
          if (!user?.id) throw new Error("Sign in required to upload course files.");
          files = await uploadCourseFiles(formData.files, user.id);
        } catch (uploadErr: any) {
          if (serverWorkerMode) throw uploadErr;
          files = await Promise.all(
            formData.files.map(async (file) => ({ name: file.name, base64: await fileToBase64(file) })),
          );
        }
        const payload = {
          title: formData.title,
          questionLimit: limit,
          model: formData.model,
          kind: "practice",
          comment: "Practice test",
          quizLanguage: formData.quizLanguage || undefined,
          files: files || [],
          goals,
          courseId: courseId || undefined,
          questionType,
          mcqRatio,
        };
        res = await api<any>("/api/tests", { method: "POST", body: JSON.stringify(payload) });
      }
      setCreatedTestId(res?.test?.id || null);
      fetchPractices();
    } catch (err: any) {
      setCreateStatus("failed");
      setPreviewError(err?.message || "Failed to generate quiz");
    }
  };

  useEffect(() => {
    if (createStatus !== "creating" || !createdTestId) return;
    let active = true;
    const interval = setInterval(async () => {
      try {
        const data = await api<{ tests: any[] }>("/api/tests/my-tests");
        const test = (data.tests || []).find((t) => t.id === createdTestId);
        if (!test) return;
        if (String(test.status).startsWith("failed")) {
          if (!active) return;
          setCreateStatus("failed");
          setPreviewError(test.error || "Generation failed");
          clearInterval(interval);
        }
        if (test.status === "ready") {
          const quiz = await api<any>(`/api/tests/${createdTestId}/quiz`);
          if (!active) return;
          setPreviewQuestions(extractPreviewQuestions(quiz));
          setCreateStatus("ready");
          clearInterval(interval);
        }
      } catch (err: any) {
        if (!active) return;
        setCreateStatus("failed");
        setPreviewError(err?.message || "Failed to fetch preview");
        clearInterval(interval);
      }
    }, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [createStatus, createdTestId]);

  const focusConcepts = useMemo(() => {
    const weak = overview?.mastery?.weak || [];
    return weak.slice(0, 3);
  }, [overview]);

  const openRetryWizard = (session: any) => {
    const weaknesses = Array.isArray(session?.weaknesses) ? session.weaknesses.filter(Boolean) : [];
    let topics = weaknesses.join(", ");
    if (!topics) {
      const globalWeak = Array.isArray(overview?.mastery?.weak) ? overview.mastery.weak : [];
      topics = globalWeak
        .slice(0, 2)
        .map((w: any) => String(w?.concept || "").trim())
        .filter(Boolean)
        .join(", ");
    }
    const baseTestId = String(session?.test_id || "").trim();
    setRetryBaseTestId(baseTestId || null);
    setRetrySourceFiles([]);
    setFormData((prev) => ({
      ...prev,
      files: [],
      title: String(session?.title || "Practice").trim() || "Practice",
      topics,
      questionType: String(session?.questionType || session?.question_type || prev.questionType || "mcq"),
      mcqRatio: String(session?.mcqRatio || session?.mcq_ratio || prev.mcqRatio || "50"),
    }));
    setCreateStatus("idle");
    setCreatedTestId(null);
    setPreviewQuestions([]);
    setPreviewError(null);
    setShowWizard(true);
    setWizardStep(1);
  };

  const openRetryFailedPractice = (practice: any) => {
    const baseTestId = String(practice?.id || "").trim();
    if (!baseTestId) {
      showToast("Unable to retry this quiz", "error");
      return;
    }
    setRetryBaseTestId(baseTestId);
    setRetrySourceFiles(Array.isArray(practice?.sourceFiles) ? practice.sourceFiles : []);
    setFormData((prev) => ({
      ...prev,
      files: [],
      title: String(practice?.title || prev.title || "Practice").trim() || "Practice",
      questionLimit: String(practice?.questions ?? prev.questionLimit ?? "20"),
      questionType: String(practice?.questionType || practice?.question_type || prev.questionType || "mcq"),
      mcqRatio: String(practice?.mcqRatio || practice?.mcq_ratio || prev.mcqRatio || "50"),
    }));
    setCreateStatus("idle");
    setCreatedTestId(null);
    setPreviewQuestions([]);
    setPreviewError(null);
    setShowWizard(true);
    setWizardStep(1);
  };
  const visiblePractices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return practices;
    return (practices || []).filter((p) => String(p?.title || "").toLowerCase().includes(q));
  }, [practices, searchQuery]);

  const visibleHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return (history || []).filter((h) => String(h?.title || "").toLowerCase().includes(q));
  }, [history, searchQuery]);

  return (
    <div>
      <Hero
        title={courseName ? courseName : "Practice Studio"}
        description={
          courseName
            ? `Create and manage practice quizzes for ${courseName}.`
            : "Upload your own materials and build a focused practice session."
        }
        primaryAction={{
          label: "Create Practice Quiz",
          icon: Upload,
          onClick: () => {
            resetWizard();
            setShowWizard(true);
          },
        }}
        secondaryAction={
          !courseId
            ? {
                label: "Organize by Course",
                icon: BookOpen,
                onClick: () => {
                  window.location.href = "/student/practice/courses";
                },
              }
            : undefined
        }
      />

      <div className="glass rounded-2xl p-4 mb-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold">AI Focus for You</p>
          <p className="text-xs text-[#9CA3AF]">Practice the concepts you need most.</p>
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

      <div className="mb-6">
        <SearchBar value={searchQuery} onChange={setSearchQuery} placeholder="Search practice quizzes..." />
      </div>

      <div className="grid gap-6">
        {loading && (
          <div className="space-y-4">
            <SkeletonListItem />
            <SkeletonListItem />
          </div>
        )}
        {!loading && visiblePractices.length === 0 && (
          <Card>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg mb-1">No practice sessions yet</h3>
                <p className="text-sm text-[#9CA3AF]">
                  Upload your course file(s) to generate a personalized practice quiz.
                </p>
              </div>
              <Button variant="secondary" icon={Wand2} onClick={() => setShowWizard(true)}>
                Start Practice
              </Button>
            </div>
          </Card>
        )}
        {visiblePractices.map((practice, index) => (
          <motion.div
            key={practice.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
          >
            <Card hover>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-xl">{practice.title}</h3>
                    <StatusChip status={practice.status} />
                  </div>
                  <div className="flex items-center gap-6 text-sm text-[#9CA3AF]">
                    <span>{practice.questions} questions</span>
                    <span>Created: {practice.createdAt || "--"}</span>
                  </div>
                  {practice.status !== "ready" && practice.status !== "failed" && (
                    <div className="mt-2 text-sm text-[#F97316]">
                      Quiz not ready yet. Please check back soon.
                    </div>
                  )}
                  {practice.status === "failed" && (
                    <div className="mt-2">
                      <GenerationFailedCard
                        error={practice.error || "Quiz generation failed"}
                        testId={practice.id}
                        compact
                      />
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  {practice.status === "ready" && (
                    <>
                      <Button variant="primary" icon={Play} onClick={() => onStartPractice(practice.id)}>
                        Start Practice
                      </Button>
                      <Button
                        variant="secondary"
                        icon={Download}
                        onClick={() => {
                          const safeTitle = String(practice.title || practice.id || "quiz")
                            .trim()
                            .replace(/[^\w\-()]+/g, "_")
                            .slice(0, 80);
                          void downloadFileFromApi(`/api/tests/${practice.id}/quiz?format=pdf`, `${safeTitle}.pdf`).catch(
                            (err: any) => showToast(err?.message || "Download failed", "error"),
                          );
                        }}
                      >
                        Download PDF
                      </Button>
                    </>
                  )}
                  {practice.status === "processing" && (
                    <div className="glass rounded-xl px-4 py-2 flex items-center gap-2">
                      <div className="w-2 h-2 bg-[#F97316] rounded-full animate-pulse" />
                      <span className="text-sm text-[#F97316]">Processing...</span>
                    </div>
                  )}
                  <Button
                    variant="tertiary"
                    loading={deletingPractices.has(practice.id)}
                    onClick={async () => {
                      if (!window.confirm("Delete this practice quiz permanently? This cannot be undone.")) return;
                      setDeletingPractices((prev) => new Set(prev).add(practice.id));
                      try {
                        await api(`/api/tests/${practice.id}`, { method: "DELETE" });
                        showToast("Practice quiz deleted", "success");
                        fetchPractices();
                        fetchHistory();
                      } catch (err: any) {
                        showToast(err?.message || "Failed to delete practice quiz", "error");
                      } finally {
                        setDeletingPractices((prev) => {
                          const next = new Set(prev);
                          next.delete(practice.id);
                          return next;
                        });
                      }
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="mt-8">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl">Recent Practice Sessions</h3>
            <Button variant="tertiary" size="sm" onClick={fetchHistory}>
              Refresh
            </Button>
          </div>
          {visibleHistory.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">No completed practice sessions yet.</p>
          ) : (
            <div className="space-y-3">
              {visibleHistory.map((session: any) => (
                <div key={session.test_id} className="glass rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{session.title}</p>
                      <p className="text-xs text-[#9CA3AF]">
                        {session.question_count} questions - {session.time_spent ?? "--"} mins
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
                        {session.score ?? "--"}%
                      </p>
                      <p className="text-xs text-[#9CA3AF]">{session.completed_at || ""}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {(session.strengths || []).slice(0, 2).map((c: string) => (
                      <span key={c} className="text-xs px-3 py-1 rounded-full bg-[#22C55E]/10 text-[#16A34A]">
                        {c}
                      </span>
                    ))}
                    {(session.weaknesses || []).slice(0, 2).map((c: string) => (
                      <span key={c} className="text-xs px-3 py-1 rounded-full bg-[#F97316]/10 text-[#F97316]">
                        {c}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        openRetryWizard(session);
                      }}
                    >
                      Retry weak concepts
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal
        isOpen={showWizard}
        onClose={() => {
          setShowWizard(false);
          setRetryBaseTestId(null);
        }}
        title="Create Practice Quiz"
        description="Build a focused session in three quick steps."
        footer={
          <>
            <Button
              variant="tertiary"
              onClick={() => {
                setShowWizard(false);
                setRetryBaseTestId(null);
              }}
            >
              Cancel
            </Button>
            {wizardStep === 0 && (
              <Button
                variant="primary"
                onClick={() => setWizardStep(1)}
                disabled={formData.files.length === 0 || !formData.title}
              >
                Next
              </Button>
            )}
            {wizardStep === 1 && (
              <Button variant="primary" icon={Sparkles} onClick={handleGenerate}>
                Generate Preview
              </Button>
            )}
            {wizardStep === 2 && createStatus === "ready" && createdTestId && (
              <Button variant="primary" icon={Play} onClick={() => onStartPractice(createdTestId)}>
                Start Practice
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-6">
          <Stepper steps={wizardSteps} currentStep={wizardStep} />

          {wizardStep === 0 && (
            <div className="space-y-4">
              <Input
                label="Quiz Title *"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g., Calculus Practice"
              />

              <div>
                <label className="block mb-2 text-sm text-[#475569]">Upload course file(s) *</label>
                <div className="glass rounded-xl p-6 border-2 border-dashed border-[#1865c1]/30 hover:border-[#1865c1] transition-colors cursor-pointer">
                  <input
                    type="file"
                    accept=".pdf,.pptx,.docx"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                    id="practice-file-upload"
                  />
                  <label htmlFor="practice-file-upload" className="cursor-pointer flex flex-col items-center">
                    <Upload size={32} className="text-[#4169E1] mb-2" />
                    {formData.files.length > 0 ? (
                      <div className="text-[#4169E1] text-sm text-center space-y-1">
                        {formData.files.slice(0, 3).map((f) => (
                          <div key={f.name}>{f.name}</div>
                        ))}
                        {formData.files.length > 3 && <div>+{formData.files.length - 3} more</div>}
                      </div>
                    ) : (
                      <>
                        <p className="text-sm mb-1">Click to upload PDF/DOCX/PPTX</p>
                        <p className="text-xs text-[#9CA3AF]">Max 10 files, 10MB each</p>
                      </>
                    )}
                  </label>
                </div>
              </div>
            </div>
          )}

          {wizardStep === 1 && (
            <div className="space-y-4">
              {retryBaseTestId && (
                <div className="glass rounded-xl p-4 bg-[#1865c1]/10">
                  <p className="text-sm text-[#0F172A] font-medium">Using your previous course</p>
                  <p className="text-xs text-[#64748B]">
                    This generates a new quiz from the same uploaded course. Edit goals below, then generate a preview.
                  </p>
                </div>
              )}
              <Input
                label="Focus Topics"
                value={formData.topics}
                onChange={(e) => setFormData({ ...formData, topics: e.target.value })}
                placeholder="e.g., Loops, Functions"
                helperText="Comma-separated topics to emphasize."
              />
              <Select
                label="Difficulty"
                options={difficultyOptions}
                value={formData.difficulty}
                onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
              />
              <Input
                label="Question Limit"
                type="number"
                placeholder="20"
                value={formData.questionLimit}
                onChange={(e) => setFormData({ ...formData, questionLimit: e.target.value })}
                min={1}
                max={100}
              />
              <Select
                label="Question Type"
                options={questionTypeOptions}
                value={formData.questionType}
                onChange={(e) => setFormData({ ...formData, questionType: e.target.value })}
                helperText="Choose between multiple choice, open response, or a mix."
              />
              {formData.questionType === "mixed" && (
                <Input
                  label="QCM Ratio (%)"
                  type="number"
                  placeholder="50"
                  value={formData.mcqRatio}
                  onChange={(e) => setFormData({ ...formData, mcqRatio: e.target.value })}
                  min={0}
                  max={100}
                  helperText="Percent of multiple-choice questions in a mixed quiz."
                />
              )}
              <Input
                label="Duration (mins) (optional)"
                type="number"
                placeholder="Leave blank for untimed"
                value={formData.duration}
                onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                min={1}
                max={240}
                helperText="If set, the quiz auto-submits when time is up."
              />
              <Select
                label="Quiz Language"
                options={[
                  { value: "", label: "Auto (course language)" },
                  { value: "en", label: "English" },
                  { value: "fr", label: "French" },
                ]}
                value={formData.quizLanguage}
                onChange={(e) => setFormData({ ...formData, quizLanguage: e.target.value })}
                helperText="If different from the course language (English/French), EFAIX translates the generated quiz."
              />
              <Select
                label="AI Model"
                options={models}
                value={formData.model}
                onChange={(e) => setFormData({ ...formData, model: e.target.value })}
              />
            </div>
          )}

          {wizardStep === 2 && (
            <div className="space-y-4">
              {createStatus === "creating" && (
                <div className="glass rounded-xl p-4">
                  <p className="text-sm text-[#9CA3AF]">Generating your quiz preview...</p>
                </div>
              )}
              {createStatus === "failed" && (
                <div className="glass rounded-xl p-4 bg-[#FEF2F2]">
                  <p className="text-sm text-[#EF4444]">{previewError || "Preview failed"}</p>
                </div>
              )}
              {createStatus === "ready" && (
                <>
                  <div className="glass rounded-xl p-4 bg-[#1865c1]/10">
                    <p className="text-sm text-[#9CA3AF] mb-1">Preview</p>
                    <p className="text-sm">Here are the first questions your quiz will include.</p>
                  </div>
                  {previewQuestions.length === 0 ? (
                    <p className="text-sm text-[#9CA3AF]">No questions found in quiz preview.</p>
                  ) : (
                    previewQuestions.map((q, idx) => (
                      <div key={`${q.context}-${idx}`} className="glass rounded-xl p-4">
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-xs text-[#9CA3AF]">{q.context}</p>
                          <span className="text-xs text-[#9CA3AF]">Q{idx + 1}</span>
                        </div>
                        <p className="text-sm text-[#0F172A] mb-2">{q.question}</p>
                        {q.options && q.options.length > 0 ? (
                          <ul className="list-disc ml-5 text-sm text-[#475569] space-y-1">
                            {q.options.map((opt: string, i: number) => (
                              <li key={i}>{opt}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-[#94A3B8]">Open response</p>
                        )}
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
