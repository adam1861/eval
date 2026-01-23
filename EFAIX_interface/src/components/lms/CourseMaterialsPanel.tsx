import { useEffect, useMemo, useState } from "react";
import { lmsApi, lmsApiUrl } from "../../utils/api";
import { Button } from "../Button";
import { Card } from "../Card";
import { useToast } from "../Toast";

interface Course {
  id: string;
  title: string;
}

interface CourseFile {
  id: string;
  title?: string;
  file_url?: string;
  download_url?: string | null;
  file_type?: string | null;
  size_bytes?: number | null;
  created_at?: string;
}

interface CourseMaterialsPanelProps {
  courses: Course[];
  canUpload?: boolean;
}

export function CourseMaterialsPanel({ courses, canUpload = false }: CourseMaterialsPanelProps) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [files, setFiles] = useState<CourseFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    if (!selectedId && courses.length > 0) {
      setSelectedId(courses[0].id);
    }
  }, [courses, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let mounted = true;
    lmsApi<{ files: CourseFile[] }>(`/api/courses/${selectedId}/files`)
      .then((data) => {
        if (mounted) setFiles(data.files || []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [selectedId]);

  const handleUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const selection = Array.from(ev.target.files || []);
    if (!selection.length || !selectedId) return;
    setUploading(true);
    try {
      const formData = new FormData();
      selection.forEach((file) => formData.append("files", file));
      const token = localStorage.getItem("EFAIX.access_token") || "";
      const response = await fetch(lmsApiUrl(`/api/courses/${selectedId}/files`), {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || `Upload failed: ${response.status}`);
      }
      const data = await lmsApi<{ files: CourseFile[] }>(`/api/courses/${selectedId}/files`);
      setFiles(data.files || []);
      showToast("Files uploaded successfully.", "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to upload files", "error");
    } finally {
      setUploading(false);
      ev.target.value = "";
    }
  };

  const selectedCourse = useMemo(() => courses.find((c) => c.id === selectedId), [courses, selectedId]);
  const formatBytes = (value?: number | null) => {
    if (!value) return "";
    const units = ["B", "KB", "MB", "GB"];
    let size = value;
    let idx = 0;
    while (size >= 1024 && idx < units.length - 1) {
      size /= 1024;
      idx += 1;
    }
    return `${size.toFixed(size >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
  };

  return (
    <Card>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Course materials</h3>
          <p className="text-sm text-[#64748B]">Upload and share files for enrolled learners.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-10 rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm"
          >
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.title}</option>
            ))}
          </select>
          {canUpload && (
            <label className="inline-flex items-center">
              <input type="file" multiple className="hidden" onChange={handleUpload} />
              <Button variant="secondary" disabled={uploading || !selectedId}>
                {uploading ? "Uploading..." : "Upload files"}
              </Button>
            </label>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {files.length === 0 ? (
          <p className="text-sm text-[#64748B]">No materials uploaded yet for {selectedCourse?.title || "this course"}.</p>
        ) : (
          files.map((file) => (
            <div key={file.id} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-white/70 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-[#0F172A]">{file.title || "File"}</p>
                <p className="text-xs text-[#94A3B8]">
                  {[file.file_type, formatBytes(file.size_bytes)]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
                <p className="text-xs text-[#94A3B8]">
                  {file.created_at ? new Date(file.created_at).toLocaleDateString() : ""}
                </p>
              </div>
              <a
                className="text-sm text-[#1865c1] hover:underline"
                href={file.download_url || file.file_url || "#"}
                target="_blank"
                rel="noreferrer"
              >
                Download
              </a>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
