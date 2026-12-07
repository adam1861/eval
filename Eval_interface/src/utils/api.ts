import { demoRequest } from "../demo/store";
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export class ApiError extends Error {
  constructor(message: string, public status = 400, public body?: unknown) { super(message); this.name = "ApiError"; }
}
type ApiOptions = RequestInit & { skipAuthRedirect?: boolean };
export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return demoRequest(path, options) as T;
}
export function peekApiCache<T = any>(path: string): { value: T | null; stale: boolean } {
  try { return { value: demoRequest(path) as T, stale: false }; }
  catch { return { value: null, stale: false }; }
}
export function clearApiCache() { /* All data is already local and current. */ }
export async function prefetchApi(_path: string) { /* No network or cache to warm. */ }
export function prefetchCriticalDataForRole(_role: string, _planLevel?: string) {}
export async function downloadFileFromApi(_path: string, _filename: string): Promise<void> {
  throw new ApiError("PDF exports are unavailable in this browser-only demo. Explore the on-screen quiz and reports instead.");
}
export async function openFileFromApi(_path: string): Promise<void> {
  throw new ApiError("Document previews are unavailable in this demo. Uploaded file contents stay on your device.");
}
