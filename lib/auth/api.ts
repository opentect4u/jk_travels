/**
 * Browser calls to the backend's /api/auth routes (via the same-origin proxy in next.config.ts).
 * The session cookie is HttpOnly - the browser attaches it automatically and JavaScript never sees it.
 */
export interface SessionUser {
  id: number;
  name: string;
  /** All four are null while the employee has no role yet: the portal then shows a "no role assigned" dashboard with the menus disabled. */
  roleId: number | null; // 1 Superadmin, 2 Admin, 3 Employee, 4 Other
  role: "SUPERADMIN" | "ADMIN" | "EMPLOYEE" | "OTHER" | null;
  roleName: string | null; // label to display
  roleLevel: number | null; // 1 = most powerful
}

/** Where the user is working: everything (Superadmin only) or one branch. null = not chosen yet. */
export interface Scope {
  mode: "GLOBAL" | "BRANCH";
  branchId: number | null;
  branchName: string | null;
}
export interface Branch {
  id: number;
  name: string;
  code: string;
  type: string;
}
export interface ScopeOptions {
  canGlobal: boolean;
  branches: Branch[];
}
export type ScopeInput = { mode: "GLOBAL" } | { mode: "BRANCH"; branchId: number };

export interface SessionData {
  user: SessionUser;
  /** What the user may do: "<page>.<operation>" keys, or ["*"] for the Superadmin (see config/permissions.ts). */
  permissions: string[];
  scope: Scope | null;
  scopeOptions: ScopeOptions;
  csrfToken: string;
  permissionVersion: number;
  permissionsRefreshed?: boolean;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
}

export interface CaptchaData {
  captchaId: string;
  image: string; // SVG data-URI
  expiresInSeconds: number;
}

export interface LoginInput {
  username: string;
  captchaId: string;
  captchaAnswer: string;
  encryptedPassword: string;
}

export class AuthApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function call<T>(path: string, opts: { method?: string; body?: unknown; csrfToken?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/auth${path}`, {
      method: opts.method ?? "GET",
      cache: "no-store",
      headers: {
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
        ...(opts.csrfToken ? { "X-CSRF-Token": opts.csrfToken } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new AuthApiError("Cannot reach the server. Check your connection and try again.", 0, "NETWORK");
  }

  let json: { success?: boolean; data?: T; error?: { code?: string; message?: string } } | null = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body: the proxy could not reach the backend */
  }
  if (!json) throw new AuthApiError("The server is not responding. Please try again shortly.", res.status, "BAD_RESPONSE");
  if (!res.ok || !json.success) {
    const { code, message, ...extra } = json.error ?? {};
    throw new AuthApiError(message ?? "Request failed.", res.status, code ?? "ERROR", extra);
  }
  return json.data as T;
}

let publicKeyPromise: Promise<{ keyId: string; publicKey: string }> | null = null;

/** The server's RSA public key (fetched once per page load; call resetPublicKey() if decryption fails). */
export function getPublicKey() {
  publicKeyPromise ??= call<{ keyId: string; publicKey: string }>("/public-key").catch((err) => {
    publicKeyPromise = null;
    throw err;
  });
  return publicKeyPromise;
}
export const resetPublicKey = () => {
  publicKeyPromise = null;
};

export const getCaptcha = () => call<CaptchaData>("/captcha");
export const login = (input: LoginInput) => call<SessionData>("/login", { method: "POST", body: input });
export const fetchSession = () => call<SessionData>("/session");
export const logout = (csrfToken: string) => call<{ message: string }>("/logout", { method: "POST", csrfToken });
export const selectScope = (csrfToken: string, input: ScopeInput) =>
  call<{ scope: Scope }>("/scope", { method: "PUT", body: input, csrfToken });
