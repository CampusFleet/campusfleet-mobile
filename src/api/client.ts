/**
 * Typed client for the CampusFleet platform API (`/api/*` on the web app, Bearer token from lib/auth).
 *
 * - Every call goes through `apiFetch` (adds the token, refreshes once on 401).
 * - Errors are thrown as `ApiError` with the server's own message, so screens can show it as-is.
 * - Pass a zod schema to check the response shape at the trust boundary; a mismatch throws instead of
 *   rendering half-parsed data.
 */
import type { ZodType } from "zod";
import { apiFetch } from "@/lib/auth";

export class ApiError extends Error {
  readonly status: number;
  /** True when the request never reached the server (no network, DNS, timeout). */
  readonly offline: boolean;
  constructor(message: string, status: number, offline = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.offline = offline;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

type Query = Record<string, string | number | boolean | null | undefined>;

function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return qs ? `${path}${path.includes("?") ? "&" : "?"}${qs}` : path;
}

async function request<T>(method: string, path: string, opts: { body?: unknown; query?: Query; schema?: ZodType<T> } = {}): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(withQuery(path, opts.query), {
      method,
      headers: { accept: "application/json" },
      ...(opts.body === undefined ? {} : { body: opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body) }),
    });
  } catch {
    throw new ApiError("You are offline. Check your connection and try again.", 0, true);
  }
  const data: any = await res.json().catch(() => null);
  if (!res.ok || (data && data.success === false)) {
    const message =
      (data && (data.error || data.message)) ||
      (res.status === 401 ? "Your session ended. Sign in again." : res.status === 403 ? "You do not have access to this." : "Something went wrong. Try again.");
    throw new ApiError(String(message), res.status);
  }
  if (opts.schema) {
    const parsed = opts.schema.safeParse(data);
    if (!parsed.success) throw new ApiError("The server sent data this app version does not understand. Update the app.", res.status);
    return parsed.data;
  }
  return data as T;
}

export const api = {
  get: <T = unknown>(path: string, opts?: { query?: Query; schema?: ZodType<T> }) => request<T>("GET", path, opts),
  post: <T = unknown>(path: string, body?: unknown, opts?: { query?: Query; schema?: ZodType<T> }) => request<T>("POST", path, { ...opts, body }),
  put: <T = unknown>(path: string, body?: unknown, opts?: { query?: Query; schema?: ZodType<T> }) => request<T>("PUT", path, { ...opts, body }),
  patch: <T = unknown>(path: string, body?: unknown, opts?: { query?: Query; schema?: ZodType<T> }) => request<T>("PATCH", path, { ...opts, body }),
  delete: <T = unknown>(path: string, opts?: { query?: Query; body?: unknown; schema?: ZodType<T> }) => request<T>("DELETE", path, opts),
};
