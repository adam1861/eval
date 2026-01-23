import { useEffect, useState } from "react";
import { Card } from "../../components/Card";
import { Button } from "../../components/Button";
import { TextArea } from "../../components/Input";
import { Modal } from "../../components/Modal";
import { useToast } from "../../components/Toast";
import { lmsApi, lmsApiUrl } from "../../utils/api";

interface Assignment {
  id: string;
  title: string;
  course_title?: string;
  due_at?: string;
  instructions?: string | null;
  assignment_type?: string | null;
  attempts_allowed?: number | null;
  passing_score?: number | null;
}

interface Submission {
  id: string;
  assignment_id: string;
  submitted_at?: string | null;
  text_response?: string | null;
  file_url?: string | null;
  download_url?: string | null;
  status?: string | null;
  grade?: number | null;
  feedback?: string | null;
  attempt_count?: number | null;
}

export function StudentLmsAssignmentsPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [textResponse, setTextResponse] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [fileDownloadUrl, setFileDownloadUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    let mounted = true;
    lmsApi<{ assignments: Assignment[] }>("/api/assignments")
      .then((data) => {
        if (mounted) setAssignments(data.assignments || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const openSubmission = async (assignment: Assignment) => {
    setActiveAssignment(assignment);
    setTextResponse("");
    setFileUrl("");
    setFileDownloadUrl("");
    setSubmission(null);
    try {
      const data = await lmsApi<{ submissions: Submission[] }>(`/api/assignments/${assignment.id}/submissions`);
      const existing = data.submissions?.[0];
      if (existing) {
        setSubmission(existing);
        setTextResponse(existing.text_response || "");
        setFileUrl(existing.file_url || "");
        setFileDownloadUrl(existing.download_url || "");
      }
    } catch {
      // ignore
    }
  };

  const handleUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file || !activeAssignment) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("EFAIX.access_token") || "";
      const res = await fetch(lmsApiUrl(`/api/assignments/${activeAssignment.id}/submission-file`), {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || `Upload failed: ${res.status}`);
      }
      const data = await res.json();
      setFileUrl(data.file_url || "");
      setFileDownloadUrl(data.download_url || data.file_url || "");
      showToast("File uploaded successfully.", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to upload file", "error");
    } finally {
      setUploading(false);
      ev.target.value = "";
    }
  };

  const handleSubmit = async () => {
    if (!activeAssignment) return;
    setSaving(true);
    try {
      const data = await lmsApi<{ submission: Submission }>(`/api/assignments/${activeAssignment.id}/submissions`, {
        method: "POST",
        body: JSON.stringify({
          text_response: textResponse.trim() || undefined,
          file_url: fileUrl || undefined,
        }),
      });
      setSubmission(data.submission || null);
      if (data.submission?.download_url) {
        setFileDownloadUrl(data.submission.download_url || "");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8]">Student</p>
        <h1 className="text-3xl font-semibold text-[#0F172A]">Assignments</h1>
        <p className="text-[#64748B] mt-2">Stay on top of upcoming tasks and due dates.</p>
      </div>

      <div className="grid gap-4">
        {assignments.length === 0 ? (
          <Card>
            <p className="text-sm text-[#64748B]">No assignments yet.</p>
          </Card>
        ) : (
          assignments.map((assignment) => (
            <Card key={assignment.id}>
              <p className="text-sm text-[#94A3B8]">{assignment.course_title || "Course"}</p>
              <h3 className="text-lg font-semibold mt-2">{assignment.title}</h3>
              <p className="text-sm text-[#64748B] mt-2">
                Due {assignment.due_at ? new Date(assignment.due_at).toLocaleString() : "TBD"}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => openSubmission(assignment)}>
                  Submit work
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>

      <Modal
        isOpen={!!activeAssignment}
        onClose={() => setActiveAssignment(null)}
        title={activeAssignment?.title || "Assignment submission"}
        description="Upload your work and submit for review."
        footer={
          <>
            <Button variant="secondary" onClick={() => setActiveAssignment(null)}>
              Close
            </Button>
            <Button onClick={handleSubmit} loading={saving}>
              {submission ? "Update submission" : "Submit assignment"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {activeAssignment?.instructions && (
            <div className="text-sm text-[#64748B] whitespace-pre-line">
              {activeAssignment.instructions}
            </div>
          )}
          {activeAssignment?.assignment_type !== "file" && (
            <TextArea
              label="Text response"
              rows={4}
              value={textResponse}
              onChange={(e) => setTextResponse(e.target.value)}
              placeholder="Write your response or notes."
            />
          )}
          {activeAssignment?.assignment_type !== "text" && (
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center">
                <input type="file" className="hidden" onChange={handleUpload} />
                <Button variant="secondary" disabled={uploading}>
                  {uploading ? "Uploading..." : "Upload file"}
                </Button>
              </label>
              {(fileDownloadUrl || fileUrl) && (
                <a
                  className="text-sm text-[#1865c1] hover:underline"
                  href={fileDownloadUrl || fileUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  View uploaded file
                </a>
              )}
            </div>
          )}
          {activeAssignment?.attempts_allowed ? (
            <p className="text-xs text-[#94A3B8]">
              Attempts: {submission?.attempt_count ?? 0}/{activeAssignment.attempts_allowed}
            </p>
          ) : null}
          {submission && (
            <div className="rounded-lg border border-[#E2E8F0] bg-white/70 p-3 text-sm text-[#64748B]">
              <p>Status: {submission.status || "submitted"}</p>
              {submission.submitted_at && <p>Submitted {new Date(submission.submitted_at).toLocaleString()}</p>}
              {submission.grade != null && <p>Grade: {submission.grade}</p>}
              {submission.grade != null && activeAssignment?.passing_score != null && (
                <p>
                  Result: {submission.grade >= activeAssignment.passing_score ? "Passed" : "Needs improvement"}
                </p>
              )}
              {submission.feedback && <p>Feedback: {submission.feedback}</p>}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
