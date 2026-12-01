/** Auth constants shared by the proxy, the guard and the login screen (no imports: usable in proxy.ts). */

/** Session cookie set by the backend ("__Host-" prefixed in production). Must match backend config.auth.cookie.name. */
export const sessionCookieNames = ["jkt_sid", "__Host-jkt_sid"];

export const authRoutes = {
  login: "/admin/login",
  selectScope: "/admin/select-scope",
  home: "/admin/dashboard",
} as const;

/** Why the user landed on the login page (`?reason=`), mapped to a message. Keys come from the backend's error codes/reasons. */
export const loginReasonMessages: Record<string, string> = {
  IDLE: "You were signed out due to inactivity. Please sign in again.",
  ABSOLUTE: "Your session has ended for security. Please sign in again.",
  NEW_LOGIN: "You were signed out because your account was used to sign in on another device.",
  PASSWORD_CHANGED: "Your password was changed. Please sign in again.",
  USER_DEACTIVATED: "Your account has been deactivated.",
  ACCOUNT_DISABLED: "Your account has been deactivated.",
  ACCOUNT_LOCKED: "Your account is locked. Please contact the administrator.",
  LOGOUT: "You have been signed out.",
};
