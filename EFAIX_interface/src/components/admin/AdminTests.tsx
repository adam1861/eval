import { useEffect, useMemo, useState } from "react";
import { CheckCircle, FileText, Download } from "lucide-react";
import { Hero } from "../Hero";
import { Table } from "../Table";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { Select, Input } from "../Input";
import { StatusChip, Chip } from "../Chip";
import { Tabs } from "../Tabs";
import { useToast } from "../Toast";
import { api, downloadFileFromApi, peekApiCache } from "../../utils/api";
import { SearchBar } from "../SearchBar";
import { GenerationFailedCard } from "../GenerationFailedCard";

function normalizeReviewNotes(notes: unknown): string[] {
  if (notes == null) return [];
  if (Array.isArray(notes)) return notes.map((n) => String(n ?? "").trim()).filter(Boolean);
  if (typeof notes === "string") {
    const trimmed = notes.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((n) => String(n ?? "").trim()).filter(Boolean);
    } catch {}
    const split = trimmed
      .split(/\r?\n|•/g)
      .map((s) => s.trim())
      .filter(Boolean);
    return split.length > 1 ? split : [trimmed];
  }
  return [String(notes)];
}

export function AdminTests() {
  const [activeTab, setActiveTab] = useState("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [selectedTest, setSelectedTest] = useState<any>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewQuiz, setPreviewQuiz] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const { showToast } = useToast();

  // Initialize from cache for instant display
  const cachedTests = peekApiCache<{ tests: any[] }>("/api/tests").value;
  const cachedClasses = peekApiCache<{ classes: any[] }>("/api/classes").value;

  const [pendingTests, setPendingTests] = useState<any[]>(() => {
    if (!cachedTests?.tests) return [];
    return cachedTests.tests.filter((t: any) => (t.status || "").toLowerCase().startsWith("pending"));
  });
  const [approvedTests, setApprovedTests] = useState<any[]>(() => {
    if (!cachedTests?.tests) return [];
    return cachedTests.tests.filter((t: any) => (t.status || "").toLowerCase() === "ready");
  });
  const [selectedClass, setSelectedClass] = useState("");
  const [allClasses, setAllClasses] = useState<any[]>(cachedClasses?.classes || []);
  const [classOptions, setClassOptions] = useState<{ value: string; label: string }[]>(() => {
    if (!cachedClasses?.classes) return [{ value: "", label: "Select class..." }];
    return [
      { value: "", label: "Select class..." },
      ...cachedClasses.classes.map((c: any) => ({ value: c.id, label: c.name || c.id })),
    ];
  });
  const [loadingPending, setLoadingPending] = useState(!cachedTests);
  const [loadingApproved, setLoadingApproved] = useState(!cachedTests);
  const [approveLoading, setApproveLoading] = useState(false);
  const [deletingTests, setDeletingTests] = useState<Set<string>>(new Set());

  const fetchTests = async () => {
    try {
      const data = await api<{ tests: any[] }>('/api/tests');
      const pendingRaw = (data.tests || []).filter((t) => (t.kind === 'class_test'));
      const pending = pendingRaw.filter(
        (t) => (t.status || '').startsWith('pending') || (t.status || '').startsWith('failed')
      );
      const approved = (data.tests || []).filter((t) => (t.kind === 'class_test') && (t.status === 'ready' || t.status === 'approved'));
      const normalize = (test: any) => ({
        id: test.id,
        title: test.title,
        owner: test.ownerName || test.owner || test.ownerId || 'Unknown',
        ownerId: test.ownerId || test.owner_id || "",
        questionLimit: test.questionLimit || test.limit,
        comment: test.comment,
        status: test.status,
        assignedClass: test.assignedClass,
        quizPdfPath: test.quizPdfPath || test.paths?.quiz_pdf,
        hasQuiz: !!(test.quizJsonPath || test.paths?.quiz_json || test.quizPdfPath || test.paths?.quiz_pdf),
        error: test.error || (test.status && test.status.startsWith('failed') ? test.status : ""),
        quality: test.quality,
        review: test.review,
        pipeline: test.pipeline,
      });
      setPendingTests(pending.map(normalize));
      setApprovedTests(approved.map(normalize));
    } catch (err: any) {
      showToast(err?.message || "Failed to load tests", "error");
    } finally {
      setLoadingPending(false);
      setLoadingApproved(false);
    }
  };

  const fetchClasses = async () => {
    try {
      const data = await api<{ classes: any[] }>('/api/classes');
      setAllClasses(data.classes || []);
      const opts = (data.classes || []).map((c: any) => ({ value: c.id, label: c.name }));
      setClassOptions([{ value: "", label: "Select a class" }, ...opts]);
    } catch (err: any) {
      showToast(err?.message || "Failed to load classes", "error");
    }
  };

  useEffect(() => {
    fetchTests();
    fetchClasses();
  }, []);

  const visiblePendingTests = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return pendingTests;
    return pendingTests.filter((test) => {
      const reviewNotes = normalizeReviewNotes(test.review?.notes).join(" ");
      const pipelineStage =
        typeof test.pipeline === "string"
          ? test.pipeline
          : test.pipeline?.stage || test.pipeline?.step || "";
      const haystack = [
        test.title,
        test.owner,
        test.status,
        test.comment,
        test.assignedClass,
        test.error,
        reviewNotes,
        pipelineStage,
        test.questionLimit,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [pendingTests, searchQuery]);

  const visibleApprovedTests = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return approvedTests;
    return approvedTests.filter((test) => {
      const haystack = [
        test.title,
        test.owner,
        test.status,
        test.assignedClass,
        test.comment,
        test.error,
        test.questionLimit,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [approvedTests, searchQuery]);

  const approveClasses = useMemo(() => {
    const teacherId = String(selectedTest?.ownerId || selectedTest?.owner_id || "").trim();
    if (!teacherId) return allClasses;
    return (allClasses || []).filter((c: any) => {
      if (!Array.isArray(c?.teachers)) return false;
      return c.teachers.map((t: any) => String(t)).includes(teacherId);
    });
  }, [allClasses, selectedTest]);

  const approveClassOptions = useMemo(() => {
    const opts = (approveClasses || []).map((c: any) => ({ value: c.id, label: c.name }));
    const placeholder = opts.length ? "Select a class" : "No classes assigned to this teacher";
    return [{ value: "", label: placeholder }, ...opts];
  }, [approveClasses]);

  const openPreview = async (test: any) => {
    try {
      setPreviewLoading(true);
      setSelectedTest(test);
      const quiz = await api<any>(`/api/tests/${test.id}/quiz`);
      setPreviewQuiz(quiz);
      setShowPreviewModal(true);
    } catch (err: any) {
      showToast(err?.message || "Failed to load quiz preview", "error");
    } finally {
      setPreviewLoading(false);
    }
  };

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
        const context = nextTrail.filter(Boolean).join(" › ") || "General";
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
    return results;
  };

  const renderDistribution = (dist: Record<string, number> | undefined, color: string) => {
    const entries = Object.entries(dist || {}).filter(([, count]) => count);
    if (!entries.length) return <p className="text-xs text-[#9CA3AF]">No data</p>;
    const total = entries.reduce((sum, [, count]) => sum + count, 0) || 1;
    return (
      <div className="space-y-2">
        {entries.map(([label, count]) => (
          <div key={label} className="space-y-1">
            <div className="flex justify-between text-xs text-[#475569]">
              <span>{label.replace(/_/g, " ")}</span>
              <span>{count}</span>
            </div>
            <div className="h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
              <div className="h-full" style={{ width: `${Math.round((count / total) * 100)}%`, backgroundColor: color }} />
            </div>
          </div>
        ))}
      </div>
    );
  };

  const handleApprove = async () => {
    if (!selectedClass) {
      showToast("Please select a class", "error");
      return;
    }
    if (!selectedTest) return;
    const testId = selectedTest.id;
    const classId = selectedClass;
    // Close immediately for snappy UX.
    setShowApproveModal(false);
    setSelectedTest(null);
    setSelectedClass("");
    try {
      setApproveLoading(true);
      showToast("Approving and assigning...", "info");
      await api('/api/tests/approve', {
        method: 'POST',
        body: JSON.stringify({ test_id: testId, class_id: classId }),
      });
      showToast("Test approved and assigned", "success");
      void fetchTests();
    } catch (err: any) {
      showToast(err?.message || "Failed to approve test", "error");
    } finally {
      setApproveLoading(false);
    }
  };

  const pendingColumns = [
    { key: "title", label: "Test Title" },
    { key: "owner", label: "Created By" },
    { key: "questionLimit", label: "Questions" },
    { key: "comment", label: "Comment" },
    {
      key: "quality",
      label: "Quality",
      render: (test: any) => {
        const score = test.quality?.quality_score;
        if (score == null) return <span className="text-xs text-[#9CA3AF]">—</span>;
        const variant = score >= 75 ? "success" : score >= 55 ? "warning" : "error";
        return (
          <Chip variant={variant as any} size="sm">
            {score}%
          </Chip>
        );
      },
    },
    {
      key: "status",
      label: "Status",
      render: (test: any) => (
        <StatusChip status={test.status && test.status.startsWith("failed") ? "failed" : "pending"} />
      ),
    },
    {
      key: "review",
      label: "AI Review",
      render: (test: any) => {
        const notes = test.review?.notes || [];
        const severity = test.review?.severity || "info";
        const variant =
          severity === "critical" ? "error" : severity === "warning" ? "warning" : "info";
        return notes.length ? (
          <Chip variant={variant as any} size="sm">
            {notes[0]}
          </Chip>
        ) : (
          <span className="text-xs text-[#9CA3AF]">No notes</span>
        );
      },
    },
    {
      key: "actions",
      label: "Actions",
      render: (test: any) => (
        <div className="flex gap-2">
          {!(test.error && !test.hasQuiz) && (
            <Button
              variant="primary"
              size="sm"
              icon={CheckCircle}
              disabled={!!test.error || !test.hasQuiz}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedTest(test);
                setSelectedClass("");
                setShowApproveModal(true);
              }}
            >
              Approve
            </Button>
          )}
          {test.error && test.hasQuiz && (
            <div className="min-w-[200px]">
              <GenerationFailedCard
                error={test.error}
                testId={test.id}
                status={test.status}
                compact
              />
            </div>
          )}
          {test.error && !test.hasQuiz && (
            <div className="min-w-[200px]">
              <GenerationFailedCard
                error={test.error}
                testId={test.id}
                status={test.status}
                compact
              />
            </div>
          )}
          <Button
            variant="tertiary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              openPreview(test);
            }}
          >
            {previewLoading && selectedTest?.id === test.id ? "Loading..." : "Preview"}
          </Button>
          <Button
            variant="tertiary"
            size="sm"
            loading={deletingTests.has(test.id)}
            onClick={async () => {
              if (!window.confirm("Delete this test permanently? This will also remove related assignments.")) return;
              setDeletingTests((prev) => new Set(prev).add(test.id));
              try {
                await api(`/api/tests/${test.id}`, { method: "DELETE" });
                showToast("Test deleted", "success");
                fetchTests();
              } catch (err: any) {
                showToast(err?.message || "Failed to delete test", "error");
              } finally {
                setDeletingTests((prev) => {
                  const next = new Set(prev);
                  next.delete(test.id);
                  return next;
                });
              }
            }}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const approvedColumns = [
    { key: "title", label: "Test Title" },
    { key: "owner", label: "Created By" },
    { key: "questionLimit", label: "Questions" },
    { key: "assignedClass", label: "Assigned To" },
    {
      key: "quality",
      label: "Quality",
      render: (test: any) => {
        const score = test.quality?.quality_score;
        if (score == null) return <span className="text-xs text-[#9CA3AF]">—</span>;
        const variant = score >= 75 ? "success" : score >= 55 ? "warning" : "error";
        return (
          <Chip variant={variant as any} size="sm">
            {score}%
          </Chip>
        );
      },
    },
    {
      key: "status",
      label: "Status",
      render: (test: any) => <StatusChip status="approved" />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (test: any) => (
        <div className="flex flex-col gap-1">
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
	              onClick={async (e) => {
	                e.stopPropagation();
	                const safeTitle = String(test.title || test.id || "quiz")
	                  .trim()
	                  .replace(/[^\w\-()]+/g, "_")
	                  .slice(0, 80);
	                try {
	                  await downloadFileFromApi(`/api/tests/${test.id}/quiz?format=pdf`, `${safeTitle}.pdf`);
	                } catch (err: any) {
	                  showToast(err?.message || "Download failed", "error");
	                }
	              }}
	            >
	              Download PDF
	            </Button>
            <Button
              variant="tertiary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                openPreview(test);
              }}
            >
              Preview
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              icon={CheckCircle}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedTest(test);
                setSelectedClass("");
                setShowApproveModal(true);
              }}
            >
              Assign to Class
            </Button>
            <Button
              variant="tertiary"
              size="sm"
              loading={deletingTests.has(test.id)}
              onClick={async (e) => {
                e.stopPropagation();
                if (!window.confirm("Delete this test permanently? This will also remove related assignments.")) {
                  return;
                }
                setDeletingTests((prev) => new Set(prev).add(test.id));
                try {
                  await api(`/api/tests/${test.id}`, { method: "DELETE" });
                  showToast("Test deleted", "success");
                  fetchTests();
                } catch (err: any) {
                  showToast(err?.message || "Failed to delete test", "error");
                } finally {
                  setDeletingTests((prev) => {
                    const next = new Set(prev);
                    next.delete(test.id);
                    return next;
                  });
                }
              }}
            >
              Delete
            </Button>
          </div>
          {test.error && (
            <div className="text-xs text-[#EF4444]">Error: {test.error}</div>
          )}
        </div>
      ),
    },
  ];

  const tabs = [
    { id: "pending", label: "Pending", count: visiblePendingTests.length },
    { id: "approved", label: "Approved", count: visibleApprovedTests.length },
  ];

  return (
    <div>
      <Hero
        title="Test Management"
        description="Review and approve teacher-submitted tests, assign to classes"
      />

      <div className="mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={`Search ${activeTab === "pending" ? "pending" : "approved"} tests...`}
          className="w-full lg:w-96"
        />
      </div>

      {activeTab === "pending" ? (
        <Table data={visiblePendingTests} columns={pendingColumns} loading={loadingPending} />
      ) : (
        <Table data={visibleApprovedTests} columns={approvedColumns} loading={loadingApproved} />
      )}

      {/* Preview Modal */}
      <Modal
        isOpen={showPreviewModal}
        onClose={() => {
          setShowPreviewModal(false);
          setPreviewQuiz(null);
          setSelectedTest(null);
        }}
        title={selectedTest?.title || "Quiz Preview"}
        description="Preview the generated questions and structure for this test"
        size="xl"
      >
        {previewLoading && <p className="text-sm text-[#9CA3AF]">Loading quiz...</p>}
        {!previewLoading && !previewQuiz && (
          <p className="text-sm text-[#EF4444]">No quiz data available for this test.</p>
        )}
        {!previewLoading && previewQuiz && (
          <div className="space-y-4">
            <div className="glass rounded-xl p-4 bg-[#1865c1]/10">
              <p className="text-sm text-[#9CA3AF] mb-1">
                {previewQuiz.course?.title || previewQuiz.title || selectedTest?.title || "Preview"}
              </p>
              {previewQuiz.course?.description && (
                <p className="text-sm text-[#475569]">{previewQuiz.course.description}</p>
              )}
            </div>
            {selectedTest?.quality && (
              <div className="glass rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-sm text-[#9CA3AF]">Test Quality</p>
                    <p className="text-lg font-semibold">{selectedTest.quality.quality_score}% score</p>
                  </div>
                  {selectedTest.review && (
                    <Chip variant="info" size="sm">
                      {selectedTest.review.summary || "Auto review"}
                    </Chip>
                  )}
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-[#9CA3AF] mb-2">Difficulty Distribution</p>
                    {renderDistribution(selectedTest.quality.difficulty_distribution, "#1865c1")}
                  </div>
                  <div>
                    <p className="text-xs text-[#9CA3AF] mb-2">Bloom Coverage</p>
                    {renderDistribution(selectedTest.quality.bloom_distribution, "#1865c1")}
                  </div>
                </div>
                <div className="mt-4">
                  <p className="text-xs text-[#9CA3AF] mb-2">Concept Coverage</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(selectedTest.quality.concept_distribution || {})
                      .slice(0, 8)
                      .map(([concept, count]) => (
                        <Chip key={concept} variant="secondary" size="sm">
                          {concept} · {count}
                        </Chip>
                      ))}
                    {Object.keys(selectedTest.quality.concept_distribution || {}).length === 0 && (
                      <span className="text-xs text-[#9CA3AF]">No concepts detected</span>
                    )}
                  </div>
                </div>
                {normalizeReviewNotes(selectedTest.review?.notes).length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs text-[#9CA3AF] mb-2">AI Review Notes</p>
                    <ul className="text-xs text-[#475569] space-y-1">
                      {normalizeReviewNotes(selectedTest.review?.notes).map((note: string, idx: number) => (
                        <li key={idx}>• {note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {(() => {
              const questions = extractPreviewQuestions(previewQuiz);
              if (!questions.length) {
                return <p className="text-sm text-[#9CA3AF]">No questions found in quiz JSON.</p>;
              }
              return (
                <div className="space-y-3">
                  <p className="text-sm text-[#9CA3AF]">
                    Showing {questions.length} questions extracted from the quiz.
                  </p>
                  {questions.map((q, idx) => (
                    <div key={`${q.context}-${idx}`} className="glass rounded-xl p-4">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs text-[#9CA3AF]">{q.context}</p>
                        <span className="text-xs text-[#9CA3AF]">Q{idx + 1}</span>
                      </div>
                      <p className="text-sm text-[#0F172A] mb-2">{q.question}</p>
                      {q.options && q.options.length > 0 && (
                        <ul className="list-disc ml-5 text-sm text-[#475569] space-y-1">
                          {q.options.map((opt: string, i: number) => (
                            <li key={i}>{opt}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* Approve Modal */}
      <Modal
        isOpen={showApproveModal}
        onClose={() => {
          setShowApproveModal(false);
          setSelectedTest(null);
          setSelectedClass("");
        }}
        title="Approve & Assign Test"
        description={`Approve "${selectedTest?.title}" and assign it to a class`}
        footer={
          <>
            <Button
              variant="tertiary"
              onClick={() => {
                setShowApproveModal(false);
                setSelectedTest(null);
                setSelectedClass("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={CheckCircle}
              onClick={handleApprove}
              disabled={!selectedTest || !selectedClass || approveClasses.length === 0}
              loading={approveLoading}
            >
              Approve & Assign
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="glass rounded-xl p-4 bg-[#E3EBFF]/30">
            <p className="text-sm text-[#9CA3AF] mb-1">Test Details</p>
            <p className="mb-1">{selectedTest?.title}</p>
            <p className="text-sm text-[#9CA3AF]">
              {selectedTest?.questionLimit} questions · by {selectedTest?.owner}
            </p>
            {selectedTest?.comment && (
              <p className="text-sm text-[#475569] mt-2 italic">"{selectedTest.comment}"</p>
            )}
          </div>
        <Select
          label="Assign to Class *"
          options={approveClassOptions}
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          helperText={
            approveClasses.length
              ? "Select which class should have access to this test"
              : "This teacher is not assigned to any classes yet."
          }
        />
      </div>
      </Modal>
    </div>
  );
}
