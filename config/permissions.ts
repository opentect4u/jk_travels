/**
 * Which permission a screen needs. The keys are the backend's permission catalog (backend/config/permissions.js): "<page>.<operation>".
 * A screen's address decides the operation: ".../new" = add, ".../edit" = edit, anything else = view.
 * Screens that are not listed (and not open to everybody) are only for the Superadmin.
 */
import { REPORTS } from "./reports";

export type Operation = "view" | "add" | "edit" | "delete" | "lock" | "reset" | "labels" | "remarks" | "dutyslip" | "placard" | "clone" | "details" | "cancel" | "confirm" | "allot" | "dispatch" | "notify" | "export" | "email" | "attach";

/** Opened by everybody who is signed in. */
const OPEN_PATHS = ["/admin/dashboard", "/admin/settings", "/admin/notifications", "/admin/select-scope"];

/** Address -> page key. First match wins, so the more specific addresses come first. */
const PAGE_OF_PATH: [RegExp, string][] = [
  [/^\/admin\/master\/suppliers\/[^/]+\/vehicles(\/|$)/, "supplier-vehicles"],
  [/^\/admin\/master\/suppliers\/[^/]+\/drivers(\/|$)/, "supplier-drivers"],
  [/^\/admin\/master\/suppliers(\/|$)/, "suppliers"],
  [/^\/admin\/master\/supplier-rate-details(\/|$)/, "supplier-rate-view"],
  [/^\/admin\/master\/supplier-rates(\/|$)/, "supplier-rates"],
  [/^\/admin\/report\/vendor-rates(\/|$)/, "supplier-rate-view"],
  ...REPORTS.map((r) => [new RegExp(`^/admin/report/${r.key}(/|$)`), r.perm] as [RegExp, string]),
  [/^\/admin\/master\/division-rates(\/|$)/, "division-rates"],
  [/^\/admin\/master\/divisions(\/|$)/, "divisions"],
  [/^\/admin\/master\/customers(\/|$)/, "customers"],
  [/^\/admin\/master\/booking-persons(\/|$)/, "booking-persons"],
  [/^\/admin\/booking\/new(\/|$)/, "bookings"],
  [/^\/admin\/booking\/group(\/|$)/, "group-bookings"],
  [/^\/admin\/operations\/sales-duties(\/|$)/, "sales-duty-slips"],
  [/^\/admin\/operations\/purchase-duties(\/|$)/, "purchase-duty-slips"],
  [/^\/admin\/operations\/sales-settlement\/(new|settled|cancelled|all)(\/|$)/, "sales-settlements"],
  [/^\/admin\/operations\/sales-receipts\/(new|unsettled|settled|cancelled|all)(\/|$)/, "sales-receipts"],
  [/^\/admin\/operations\/purchase-settlement\/(new|settled|cancelled|all)(\/|$)/, "purchase-settlements"],
  [/^\/admin\/operations\/purchase-payment\/(new|unsettled|settled|cancelled|all)(\/|$)/, "purchase-payments"],
  [/^\/admin\/operations\/purchase-invoice\/(new|unpaid|paid|cancelled|all)(\/|$)/, "purchase-invoices"],
  [/^\/admin\/operations\/sales-invoice\/(new|unpaid|paid|cancelled|all)(\/|$)/, "sales-invoices"],
  [/^\/admin\/operations\/sales-invoice\/[^/]+\/edit$/, "sales-invoices"],
  [/^\/admin\/booking\/list\/(upcoming|booked|allotted|dispatched|cancelled|all)(\/|$)/, "upcoming-bookings"],
  [/^\/admin\/master\/companies(\/|$)/, "companies"],
  [/^\/admin\/master\/employees(\/|$)/, "employees"],
  [/^\/admin\/master\/drivers(\/|$)/, "drivers"],
  [/^\/admin\/master\/vehicles(\/|$)/, "vehicles"],
  // the simple masters: the page key is their address name
  [/^\/admin\/master\/(states|cities|vehicle-types|banks|billing-items|expense-heads|labels|duty-types|service-types)(\/|$)/, "$1"],
  [/^\/admin\/role\/audit-trail(\/|$)/, "audit"],
];

/** Editing a user's permissions is the Superadmin's alone (no page key can be granted for it). */
const SUPERADMIN_ONLY = [/^\/admin\/role\/users\/[^/]+\/permissions(\/|$)/];
const USERS_PAGE = /^\/admin\/role\/users(\/|$)/;

/** What opening this address needs: null = nothing (open to everybody), { page, op } = a permission, "superadmin" = Superadmin only. */
export function permissionForPath(pathname: string): { page: string; op: Operation } | "superadmin" | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (OPEN_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  if (SUPERADMIN_ONLY.some((re) => re.test(path))) return "superadmin";
  const op: Operation = /\/new$/.test(path) ? "add" : /\/edit$/.test(path) ? "edit" : "view";
  if (USERS_PAGE.test(path)) return { page: "users", op: "view" };
  for (const [re, page] of PAGE_OF_PATH) {
    const m = re.exec(path);
    if (m) return { page: page.replace("$1", m[1] ?? ""), op };
  }
  return "superadmin"; // a screen nobody can be granted yet (not built, or not in the catalog)
}

/** Has this user the permission? `permissions` is the session's list (["*"] = Superadmin). */
export const hasPermission = (permissions: readonly string[] | undefined, page: string, op: Operation = "view") =>
  Boolean(permissions && (permissions.includes("*") || permissions.includes(`${page}.${op}`)));

/** May this user open this address? */
export function canOpen(pathname: string, permissions: readonly string[] | undefined): boolean {
  const need = permissionForPath(pathname);
  if (need === null) return true;
  if (need === "superadmin") return Boolean(permissions?.includes("*"));
  return hasPermission(permissions, need.page, need.op);
}
