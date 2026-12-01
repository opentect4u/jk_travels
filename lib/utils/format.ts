/** "1990-05-15" -> "15 May 1990" (no timezone shifting). */
export function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/** "Rahul Sharma" -> "RS" */
export const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** "1500" -> "₹1,500.00" (Indian digit grouping); anything that is not a number is shown as it is. */
export function formatMoney(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n) ? `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : String(value);
}

/** Days from today to an ISO date (negative = already past). */
export function daysUntil(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const today = new Date();
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
}

/** "8:00" -> "08:00" (old records have times without the leading zero; a time field needs HH:MM). Anything else is returned as it is. */
export function normalizeTime(value: string | null | undefined) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : (value ?? "");
}

/** "expired" / "expiring" (within `warnDays`) / "valid" for a validity date. */
export function validityOf(iso: string | null | undefined, warnDays = 30): "expired" | "expiring" | "valid" | null {
  if (!iso) return null;
  const days = daysUntil(iso);
  return days < 0 ? "expired" : days <= warnDays ? "expiring" : "valid";
}
