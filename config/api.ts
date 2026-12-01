/**
 * Backend connection settings (server-side only: these read env vars that never reach the browser).
 * Set API_BASE_URL in .env, e.g. API_BASE_URL=http://192.168.1.7:3012 (the scheme is added if you leave it out).
 */
const raw = process.env.API_BASE_URL?.trim();

export const apiOrigin = raw ? (/^https?:\/\//i.test(raw) ? raw : `http://${raw}`).replace(/\/+$/, "") : undefined;

/**
 * Which backend areas exist yet. Flip a flag to true when its endpoints are live; until then the UI
 * shows its "not connected" state instead of calling endpoints that would 404.
 */
export const apiFeatures = {
  auth: true, // /api/auth/*  - login, captcha, session, logout
  adminModules: false, // TODO(backend): GET /api/admin/:module
  enquiries: false, // TODO(backend): POST /api/enquiries
} as const;
