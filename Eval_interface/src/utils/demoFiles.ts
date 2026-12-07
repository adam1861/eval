import { MAX_UPLOAD_FILES, MAX_UPLOAD_FILE_SIZE } from "../constants/upload";
export async function uploadCourseFiles(files: File[], _userId: string) {
  if (files.length > MAX_UPLOAD_FILES) throw new Error(`Maximum ${MAX_UPLOAD_FILES} files allowed`);
  if (files.some(file => file.size > MAX_UPLOAD_FILE_SIZE)) throw new Error("File exceeds the demo size limit");
  // Contents never leave the browser. Generation uses a fixed sample quiz.
  return files.map(file => ({ bucket: "demo", key: crypto.randomUUID(), name: file.name,
    size_bytes: file.size, content_type: file.type || "application/octet-stream" }));
}
