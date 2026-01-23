import { useEffect, useMemo, useState } from "react";
import { Modal } from "../Modal";
import { Button } from "../Button";
import { TextArea } from "../Input";
import { lmsApi } from "../../utils/api";
import { useAuth } from "../../auth/AuthContext";

interface Lesson {
  id: string;
  title: string;
  content?: string | null;
  content_type?: string | null;
  content_url?: string | null;
  content_html?: string | null;
  duration_minutes?: number | null;
  release_at?: string | null;
  requires_completion?: boolean | null;
}

interface CommentRow {
  id: string;
  author_id: string;
  body: string;
  created_at?: string | null;
}

interface LessonDetailModalProps {
  lesson: Lesson | null;
  onClose: () => void;
  canMarkComplete?: boolean;
  onProgressUpdated?: () => void;
}

export function LessonDetailModal({ lesson, onClose, canMarkComplete = false, onProgressUpdated }: LessonDetailModalProps) {
  const { user } = useAuth();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [openedAt, setOpenedAt] = useState<number | null>(null);

  const lessonId = lesson?.id || "";

  const isOwnerOrAdmin = (comment: CommentRow) => {
    if (!user) return false;
    return comment.author_id === user.id || user.role === "admin" || user.role === "superadmin";
  };

  useEffect(() => {
    if (!lessonId) {
      setComments([]);
      setOpenedAt(null);
      return;
    }
    setOpenedAt(Date.now());
    let mounted = true;
    lmsApi<{ comments: CommentRow[] }>(`/api/lessons/${lessonId}/comments`)
      .then((data) => {
        if (mounted) setComments(data.comments || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [lessonId]);

  const handleSubmitComment = async () => {
    if (!lessonId || !commentBody.trim()) return;
    setSaving(true);
    try {
      await lmsApi(`/api/lessons/${lessonId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      const data = await lmsApi<{ comments: CommentRow[] }>(`/api/lessons/${lessonId}/comments`);
      setComments(data.comments || []);
      setCommentBody("");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!lessonId || !commentId) return;
    setLoading(true);
    try {
      await lmsApi(`/api/lessons/${lessonId}/comments/${commentId}`, { method: "DELETE" });
      setComments((prev) => prev.filter((row) => row.id !== commentId));
    } finally {
      setLoading(false);
    }
  };

  const handleMarkComplete = async () => {
    if (!lessonId) return;
    setLoading(true);
    try {
      const timeSpentSeconds = openedAt ? Math.max(60, Math.floor((Date.now() - openedAt) / 1000)) : 0;
      await lmsApi(`/api/lessons/${lessonId}/progress`, {
        method: "POST",
        body: JSON.stringify({ status: "completed", time_spent_seconds: timeSpentSeconds }),
      });
      onProgressUpdated?.();
    } finally {
      setLoading(false);
    }
  };

  const contentType = (lesson?.content_type || "text").toLowerCase();
  const contentHtml = lesson?.content_html || "";
  const contentText = lesson?.content || "";
  const contentUrl = lesson?.content_url || "";

  const readableRelease = useMemo(() => {
    if (!lesson?.release_at) return null;
    const dt = new Date(lesson.release_at);
    return Number.isNaN(dt.valueOf()) ? null : dt.toLocaleString();
  }, [lesson?.release_at]);

  return (
    <Modal
      isOpen={!!lesson}
      onClose={onClose}
      title={lesson?.title || "Lesson"}
      description="Review the lesson content, resources, and discussion."
      size="lg"
      footer={
        <div className="flex flex-wrap gap-2 justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canMarkComplete && (
            <Button onClick={handleMarkComplete} loading={loading}>
              Mark complete
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <div className="space-y-2">
          {readableRelease && (
            <p className="text-xs text-[#94A3B8]">Scheduled release: {readableRelease}</p>
          )}
          {lesson?.duration_minutes ? (
            <p className="text-xs text-[#94A3B8]">Estimated time: {lesson.duration_minutes} min</p>
          ) : null}
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white/80 p-4">
          {contentType === "video" && contentUrl ? (
            <video className="w-full rounded-lg" controls>
              <source src={contentUrl} />
            </video>
          ) : contentType === "pdf" && contentUrl ? (
            <div className="space-y-2">
              <p className="text-sm text-[#64748B]">PDF resource</p>
              <a className="text-[#1865c1] hover:underline" href={contentUrl} target="_blank" rel="noreferrer">
                Open PDF in a new tab
              </a>
            </div>
          ) : ["slides", "scorm", "xapi"].includes(contentType) && contentUrl ? (
            <div className="space-y-2">
              <p className="text-sm text-[#64748B]">
                {contentType === "slides"
                  ? "Slides deck"
                  : contentType === "scorm"
                    ? "SCORM package"
                    : "xAPI package"}
              </p>
              <a className="text-[#1865c1] hover:underline" href={contentUrl} target="_blank" rel="noreferrer">
                Open resource in a new tab
              </a>
            </div>
          ) : contentType === "link" && contentUrl ? (
            <div className="space-y-2">
              <p className="text-sm text-[#64748B]">External resource</p>
              <a className="text-[#1865c1] hover:underline" href={contentUrl} target="_blank" rel="noreferrer">
                {contentUrl}
              </a>
            </div>
          ) : contentHtml ? (
            <div className="prose prose-sm max-w-none text-[#1E293B]" dangerouslySetInnerHTML={{ __html: contentHtml }} />
          ) : (
            <p className="text-sm text-[#1E293B] whitespace-pre-line">{contentText || "No lesson content yet."}</p>
          )}
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-[#0F172A]">Discussion</h4>
          <TextArea
            rows={3}
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Share feedback or questions about this lesson."
          />
          <div className="flex justify-end">
            <Button variant="secondary" onClick={handleSubmitComment} loading={saving}>
              Post comment
            </Button>
          </div>

          {comments.length === 0 ? (
            <p className="text-sm text-[#94A3B8]">No comments yet.</p>
          ) : (
            <div className="space-y-3">
              {comments.map((comment) => (
                <div key={comment.id} className="rounded-lg border border-[#E2E8F0] bg-white/80 p-3">
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-sm text-[#0F172A] whitespace-pre-line">{comment.body}</p>
                    {isOwnerOrAdmin(comment) && (
                      <button
                        className="text-xs text-[#EF4444] hover:underline"
                        onClick={() => handleDeleteComment(comment.id)}
                        disabled={loading}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                  {comment.created_at && (
                    <p className="text-xs text-[#94A3B8] mt-2">
                      {new Date(comment.created_at).toLocaleString()}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
