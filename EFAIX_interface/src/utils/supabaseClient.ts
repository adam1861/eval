import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { MAX_UPLOAD_FILES, MAX_UPLOAD_FILE_SIZE } from "../constants/upload";
import { apiUrl } from "./api";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = String(import.meta.env.VITE_SUPABASE_URL || "").trim();
  const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) {
    throw new Error("Supabase is not configured (set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY).");
  }

  client = createClient(url, key, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

export function storageBucket(): string {
  return String(import.meta.env.VITE_STORAGE_BUCKET || "EFAIX-artifacts").trim() || "EFAIX-artifacts";
}

export async function uploadCourseFiles(files: File[], userId: string): Promise<Array<{ bucket: string; key: string; name: string; size_bytes: number; content_type: string }>> {
  // Validate file count
  if (files.length > MAX_UPLOAD_FILES) {
    throw new Error(`Maximum ${MAX_UPLOAD_FILES} files allowed`);
  }
  
  // Validate individual file sizes
  for (const file of files) {
    if (file.size > MAX_UPLOAD_FILE_SIZE) {
      const limitMB = Math.round(MAX_UPLOAD_FILE_SIZE / (1024 * 1024));
      throw new Error(`File "${file.name}" exceeds ${limitMB}MB limit`);
    }
  }
  
  void userId;

  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  const token = localStorage.getItem("EFAIX.access_token") || "";
  const response = await fetch(apiUrl("/api/uploads/course-files"), {
    method: "POST",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || `Upload failed: ${response.status}`);
  }
  const data = await response.json();
  return (data.files || []).map((file: any) => ({
    bucket: String(file.bucket || storageBucket()),
    key: String(file.key || ""),
    name: String(file.name || ""),
    size_bytes: Number(file.size_bytes || 0),
    content_type: String(file.content_type || "application/octet-stream"),
  }));
}

