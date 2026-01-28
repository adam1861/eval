import { recordNetworkRequest } from "./diagnostics";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiError extends Error {
  status: number;
  body: any;
  constructor(message: string, status: number, body?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

type CacheEntry = {
  expiresAt: number;
  value: any;
};

const GET_CACHE = new Map<string, CacheEntry>();
const INFLIGHT = new Map<string, Promise<any>>();
const CACHE_STORAGE_KEY = "Eval.apiCache.v1";
let cachePersistTimer: number | null = null;

function clearAuthCache(): void {
  try {
    localStorage.removeItem("Eval.access_token");
    localStorage.removeItem("Eval.user_role");
    localStorage.removeItem("Eval.user_full_name");
    localStorage.removeItem("Eval.user_photo_url");
    localStorage.removeItem("Eval.user_plan_level");
    localStorage.removeItem("Eval.user_school_id");
  } catch {}
}

function handleAuthFailure(status: number): void {
  if (status !== 401 && status !== 403) return;
  clearAuthCache();
  try {
    const path = window.location.pathname || "";
    if (!path.startsWith("/login") && !path.startsWith("/signup")) {
      window.location.assign("/login");
    }
  } catch {}
}

function parseCacheKey(key: string): { method: string; url: string; token: string } | null {
  const sep = " :: ";
  const sepIdx = key.indexOf(sep);
  const left = sepIdx === -1 ? key : key.slice(0, sepIdx);
  const token = sepIdx === -1 ? "" : key.slice(sepIdx + sep.length);
  const spaceIdx = left.indexOf(" ");
  if (spaceIdx === -1) return null;
  return { method: left.slice(0, spaceIdx), url: left.slice(spaceIdx + 1), token };
}

function apiPrefixFromResolvedUrl(resolvedUrl: string): string | null {
  let pathname = "";
  try {
    pathname = new URL(resolvedUrl, window.location.origin).pathname;
  } catch {
    pathname = resolvedUrl;
  }
  pathname = pathname.split("?")[0].split("#")[0];
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length >= 2 && parts[0] === "api") return `/${parts[0]}/${parts[1]}`;
  if (parts.length >= 1 && parts[0] === "api") return "/api";
  return null;
}

function invalidateGetCacheByPrefixes(prefixes: string[]): void {
  if (!prefixes.length) return;
  const resolvedPrefixes = prefixes.map((p) => resolveUrl(p));
  for (const key of GET_CACHE.keys()) {
    const parsed = parseCacheKey(key);
    if (!parsed) continue;
    if (parsed.method !== "GET" && parsed.method !== "HEAD") continue;
    if (resolvedPrefixes.some((pref) => parsed.url.startsWith(pref))) {
      GET_CACHE.delete(key);
    }
  }
  schedulePersistCache();
}

function invalidateRelatedCacheOnWrite(resolvedUrl: string): void {
  const basePrefix = apiPrefixFromResolvedUrl(resolvedUrl);
  if (!basePrefix) return;

  const related: Record<string, string[]> = {
    "/api/users": ["/api/admin/overview"],
    "/api/classes": ["/api/classes/health", "/api/admin/overview", "/api/teacher/engagement"],
    "/api/tests": [
      "/api/admin/overview",
      "/api/teacher/engagement",
      "/api/student/overview",
      "/api/student/plan",
      "/api/assignments/my-assignments",
      "/api/assignments/results",
    ],
    "/api/assignments": ["/api/assignments/my-assignments", "/api/assignments/results", "/api/student/overview", "/api/student/plan"],
    "/api/practice": ["/api/tests", "/api/student/practice/history", "/api/student/overview", "/api/student/plan"],
  };

  invalidateGetCacheByPrefixes([basePrefix, ...(related[basePrefix] || [])]);
}

function resolveUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = String(import.meta.env.VITE_API_BASE_URL || "").trim();
  if (!base) return path;
  return base.replace(/\/+$/, "") + path;
}

export function apiUrl(path: string): string {
  return resolveUrl(path);
}

function urlPathname(url: string): string {
  try {
    return new URL(url, window.location.origin).pathname;
  } catch {
    return url;
  }
}

function shouldBypassCache(url: string): boolean {
  // Prefer stale-while-revalidate over outright bypass so navigation stays instant.
  // Callers can still bypass via `{ cache: "no-store" }` in request options.
  void url;
  return false;
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem("Eval.access_token") || "";
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

function authTokenForCacheKey(): string {
  return localStorage.getItem("Eval.access_token") || "";
}

function apiCacheTtlMs(): number {
  const raw = Number((import.meta as any).env?.VITE_API_CACHE_TTL_MS ?? 120_000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 120_000;
}

function apiCacheTtlMsForUrl(url: string): number {
  const pathname = urlPathname(url);
  // This endpoint changes frequently (processing statuses), but caching it briefly enables
  // instant navigation while still revalidating often.
  if (pathname === "/api/tests/my-tests") {
    const raw = Number((import.meta as any).env?.VITE_API_CACHE_TTL_MY_TESTS_MS ?? 10_000);
    return Number.isFinite(raw) && raw >= 0 ? raw : 10_000;
  }
  return apiCacheTtlMs();
}

function apiCacheMaxStaleMs(): number {
  // Allow serving stale data for longer to keep navigation instant, while
  // revalidating in the background (stale-while-revalidate).
  const raw = Number((import.meta as any).env?.VITE_API_CACHE_MAX_STALE_MS ?? 3_600_000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 3_600_000;
}

function isSerializable(value: any): boolean {
  if (value == null) return true;
  if (value instanceof Blob) return false;
  if (typeof value === "string") return true;
  if (typeof value === "number") return true;
  if (typeof value === "boolean") return true;
  if (Array.isArray(value)) return true;
  if (typeof value === "object") return true;
  return false;
}

function schedulePersistCache(): void {
  if (cachePersistTimer != null) return;
  cachePersistTimer = window.setTimeout(() => {
    cachePersistTimer = null;
    try {
      const entries: Array<[string, CacheEntry]> = [];
      const now = Date.now();
      const maxStale = apiCacheMaxStaleMs();
      for (const [k, v] of GET_CACHE.entries()) {
        if (v.expiresAt <= 0) continue;
        if (maxStale > 0 && now - v.expiresAt > maxStale) continue;
        if (!isSerializable(v.value)) continue;
        entries.push([k, v]);
      }
      // Keep storage bounded.
      const maxEntries = 200;
      const trimmed = entries.slice(-maxEntries);
      const payload = JSON.stringify(trimmed);
      // ~1MB guard (UTF-16 chars, rough bound).
      if (payload.length > 1_000_000) return;
      localStorage.setItem(CACHE_STORAGE_KEY, payload);
    } catch {
      // best-effort
    }
  }, 250);
}

function hydrateCacheFromSession(): void {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Array<[string, CacheEntry]>;
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    const maxStale = apiCacheMaxStaleMs();
    for (const item of parsed) {
      if (!Array.isArray(item) || item.length !== 2) continue;
      const key = String(item[0] ?? "");
      const entry = item[1] as CacheEntry;
      if (!key || !entry) continue;
      const parsedKey = parseCacheKey(key);
      if (parsedKey && shouldBypassCache(parsedKey.url)) continue;
      const expiresAt = Number((entry as any).expiresAt);
      if (!Number.isFinite(expiresAt) || expiresAt <= 0) continue;
      if (maxStale > 0 && now - expiresAt > maxStale) continue;
      GET_CACHE.set(key, { expiresAt, value: (entry as any).value });
    }
  } catch {
    // best-effort
  }
}

function isAbortError(err: any): boolean {
  const name = String(err?.name || "");
  if (name === "AbortError") return true;
  const msg = String(err?.message || "").toLowerCase();
  return msg.includes("aborted") || msg.includes("abort");
}

function isCacheableGet(url: string, method: string, options: RequestInit): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  if (options.signal) return false;
  if (options.cache === "no-store" || options.cache === "reload") return false;
  if (shouldBypassCache(url)) return false;
  // Avoid caching binary downloads / large payloads.
  if (/[?&]format=pdf\b/i.test(url) || /\.pdf(\?|$)/i.test(url)) return false;
  return true;
}

function cacheKey(url: string, method: string): string {
  return `${method} ${url} :: ${authTokenForCacheKey()}`;
}

export function clearApiCache(): void {
  GET_CACHE.clear();
  INFLIGHT.clear();
  try {
    localStorage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function peekApiCache<T = any>(path: string): { value: T | null; stale: boolean } {
  const resolved = resolveUrl(path);
  const key = cacheKey(resolved, "GET");
  const hit = GET_CACHE.get(key);
  if (!hit) return { value: null, stale: false };
  const now = Date.now();
  const stale = hit.expiresAt <= now;
  const maxStale = apiCacheMaxStaleMs();
  if (maxStale > 0 && stale && now - hit.expiresAt > maxStale) {
    return { value: null, stale: false };
  }
  return { value: hit.value as T, stale };
}

export async function downloadFileFromApi(path: string, filename: string): Promise<void> {
  const blob = await api<Blob>(path);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "download";
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export async function openFileFromApi(path: string): Promise<void> {
  const blob = await api<Blob>(path);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function prefetchApi(path: string): Promise<void> {
  try {
    await api(path, { method: "GET", skipAuthRedirect: true });
  } catch {
    // best-effort
  }
}

let LAST_PREFETCH_KEY = "";

/**
 * Prefetch critical dashboard data for a given role immediately after authentication.
 * This ensures data is cached before the user navigates to their dashboard,
 * reducing perceived loading time significantly.
 */
export function prefetchCriticalDataForRole(role: "admin" | "teacher" | "student" | "superadmin", planLevel?: string): void {
  const token = localStorage.getItem("Eval.access_token") || "";
  const key = `${token}::${role}::${planLevel || ""}`;
  if (key && key === LAST_PREFETCH_KEY) return;
  LAST_PREFETCH_KEY = key;

  const roleEndpoints: Record<string, readonly string[]> = {
    student: [
      "/api/student/overview",
      "/api/student/plan",
    ],
    teacher: [
      "/api/tests/my-tests",
      "/api/classes/health",
      "/api/teacher/engagement",
    ],
    admin: [
      "/api/admin/overview",
      "/api/users",
      "/api/classes",
    ],
    superadmin: [
      "/api/support/tickets",
      "/api/support/stats",
      "/api/users",
      "/api/schools",
    ],
  };

  // Create a copy of the endpoints array to avoid mutating the original
  const endpoints = [...(roleEndpoints[role] || [])];
  
  // For School plan students, also prefetch assignments
  if (role === "student" && planLevel === "school") {
    endpoints.push("/api/assignments/my-assignments");
  }

  const schedule = (fn: () => void) => {
    const ric = (window as any).requestIdleCallback as undefined | ((cb: () => void, opts?: any) => any);
    if (typeof ric === "function") {
      ric(fn, { timeout: 1500 });
      return;
    }
    window.setTimeout(fn, 50);
  };

  // Prefetch best-effort, scheduled on idle so it doesn't compete with first paint/navigation.
  schedule(() => {
    for (const endpoint of endpoints) {
      void prefetchApi(endpoint);
    }
  });
}

type ApiOptions = RequestInit & { skipAuthRedirect?: boolean };

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = String(options.method || "GET").toUpperCase();
  const retryable = method === "GET" || method === "HEAD";
  const maxRetries = retryable ? 2 : 0;
  const timeoutMsRaw = Number((import.meta as any).env?.VITE_API_TIMEOUT_MS ?? 30_000);
  const timeoutMs = Number.isFinite(timeoutMsRaw) && timeoutMsRaw > 0 ? timeoutMsRaw : 30_000;
  const resolved = resolveUrl(path);

  const cacheable = isCacheableGet(resolved, method, options);
  const key = cacheable ? cacheKey(resolved, method) : "";

  const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  const run = async (): Promise<T> => {
    let res: Response | null = null;
    let lastErr: any = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
      const signal =
        options.signal && typeof (AbortSignal as any).any === "function"
          ? (AbortSignal as any).any([options.signal, controller.signal])
          : options.signal || controller.signal;

      try {
        const started = performance.now();
        res = await fetch(resolved, {
          headers: {
            "Content-Type": "application/json",
            ...authHeaders(),
            ...(options.headers || {}),
          },
          ...options,
          signal,
        });
        try {
          const duration = Math.round(performance.now() - started);
          recordNetworkRequest({
            endpoint: resolved,
            method,
            status: res.status,
            duration,
          });
        } catch {}
        if (retryable && res && [502, 503, 504].includes(res.status) && attempt < maxRetries) {
          await sleep(400 * (2 ** attempt));
          continue;
        }
        break;
      } catch (err: any) {
        lastErr = err;
        try {
          recordNetworkRequest({
            endpoint: resolved,
            method,
            status: undefined,
            duration: undefined,
            error: isAbortError(err) ? "aborted" : String(err?.message || "network error"),
          });
        } catch {}
        if (isAbortError(err)) {
          const externalAborted = !!options.signal?.aborted;
          const timeoutAborted = controller.signal.aborted && !externalAborted;
          const status = timeoutAborted ? 408 : 499;
          const message = timeoutAborted ? "Request timed out" : "Request canceled";
          throw new ApiError(message, status, null);
        }
        if (!options.skipAuthRedirect && err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          handleAuthFailure(err.status);
        }
        if (retryable && attempt < maxRetries) {
          await sleep(400 * (2 ** attempt));
          continue;
        }
        throw new ApiError(err?.message || "Network error", 0, null);
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    if (!res) throw new ApiError(lastErr?.message || "Network error", 0, null);

    if (!res.ok) {
      if (!options.skipAuthRedirect) handleAuthFailure(res.status);
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = await res.json().catch(() => null);
        const message =
          body?.detail ||
          body?.message ||
          body?.error ||
          (typeof body === "string" ? body : null) ||
          `Request failed: ${res.status}`;
        throw new ApiError(String(message), res.status, body);
      }
      const text = await res.text().catch(() => "");
      throw new ApiError(text || `Request failed: ${res.status}`, res.status, text);
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as T;
    }
    if (contentType.includes("application/pdf") || contentType.includes("application/octet-stream")) {
      // @ts-expect-error allow binary responses
      return (await res.blob()) as T;
    }
    const text = await res.text().catch(() => "");
    // @ts-expect-error allow non-json
    return text as T;
  };

  const startAndCache = (): Promise<T> => {
    const promise = (async () => {
      try {
        const out = await run();
        const ttlMs = apiCacheTtlMsForUrl(resolved);
        if (ttlMs > 0 && !(out instanceof Blob)) {
          GET_CACHE.set(key, { expiresAt: Date.now() + ttlMs, value: out });
          schedulePersistCache();
        }
        return out;
      } finally {
        INFLIGHT.delete(key);
      }
    })();

    // Prevent "Uncaught (in promise)" noise for fire-and-forget callers.
    void promise.catch(() => {});

    INFLIGHT.set(key, promise);
    return promise;
  };

  if (!cacheable) {
    const out = await run();
    if (method !== "GET" && method !== "HEAD") invalidateRelatedCacheOnWrite(resolved);
    return out;
  }

  const now = Date.now();
  const hit = GET_CACHE.get(key);
  if (hit) {
    if (hit.expiresAt > now) return hit.value as T;
    const maxStale = apiCacheMaxStaleMs();
    if (maxStale > 0 && now - hit.expiresAt <= maxStale) {
      if (!INFLIGHT.get(key)) {
        // Refresh in background; return stale data immediately.
        void startAndCache();
      }
      return hit.value as T;
    }
    GET_CACHE.delete(key);
  }

  const inflight = INFLIGHT.get(key);
  if (inflight) return inflight as Promise<T>;

  return startAndCache();
}

hydrateCacheFromSession();
