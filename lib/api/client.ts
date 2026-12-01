import { apiOrigin } from "@/config/api";

/**
 * Thin fetch wrapper for the Node backend's /api routes.
 *  - Server side (server actions, 'use cache' getters): calls the backend directly at API_BASE_URL.
 *  - Browser: calls the same-origin /api path, which next.config.ts proxies to the backend, so the session
 *    cookie stays same-origin and no CORS is needed. (Auth calls live in lib/auth/api.ts.)
 * Paths are relative to /api, e.g. apiRequest("/enquiries").
 */
const isServer = typeof window === "undefined";
const base = isServer ? (apiOrigin ? `${apiOrigin}/api` : undefined) : "/api";

export const isApiConfigured = Boolean(base);

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code = "ERROR",
    /** Per-field messages from the backend's VALIDATION_ERROR (field name -> message). */
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/**
 * Send a request to the backend. Pass `body` as a JSON string, or as FormData for file uploads (the browser then sets the
 * multipart header itself). State-changing admin calls must also send the session's CSRF token: headers: { "X-CSRF-Token": t }.
 * Failures throw ApiError carrying the backend's own message, its error code and any per-field messages.
 */
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!base) throw new ApiError("API base URL is not configured", 0, "NOT_CONFIGURED");

  const isForm = typeof FormData !== "undefined" && init?.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...(isForm ? {} : { "Content-Type": "application/json" }), ...init?.headers },
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0, "NETWORK");
  }

  let json: { success?: boolean; data?: unknown; error?: { code?: string; message?: string; fields?: Record<string, string> } } | null = null;
  try {
    json = await res.json();
  } catch {
    /* not JSON (e.g. the proxy could not reach the backend) */
  }
  if (!res.ok || json?.success === false) {
    throw new ApiError(json?.error?.message ?? `Request failed (${res.status})`, res.status, json?.error?.code ?? "ERROR", json?.error?.fields ?? {});
  }
  return (json?.success && "data" in json ? json.data : json) as T; // unwrap the backend's { success, data } envelope
}
