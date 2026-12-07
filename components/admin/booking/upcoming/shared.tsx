import { AlertTriangle, Clock } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import type { DispatchAlert, UpcomingRow } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";

/** 2026-12-25 -> 25-12-2026 */
export const showDate = (s: string | null | undefined) => (s ? s.split("-").reverse().join("-") : "");
export const dateSpan = (a: string, b: string) => (a === b ? showDate(a) : `${showDate(a)} to ${showDate(b)}`);

export const STATUS: Record<string, { label: string; tone: string }> = {
  "2": { label: "Booked", tone: "bg-sky-100 text-sky-700" },
  "3": { label: "Allotted", tone: "bg-emerald-100 text-emerald-700" },
  "4": { label: "Dispatched", tone: "bg-violet-100 text-violet-700" },
  "5": { label: "Duty slip received", tone: "bg-amber-100 text-amber-700" },
  "6": { label: "Completed", tone: "bg-teal-100 text-teal-700" },
  "7": { label: "Billed", tone: "bg-indigo-100 text-indigo-700" },
  "8": { label: "Cancelled", tone: "bg-slate-200 text-slate-600" },
};
/** `unconfirmed`: a booking that was unconfirmed shows "Unconfirmed" in place of Booked / Allotted. */
export const StatusPill = ({ status, unconfirmed }: { status: string; unconfirmed?: boolean }) => {
  const s = unconfirmed && (status === "2" || status === "3") ? { label: "Unconfirmed", tone: "bg-amber-100 text-amber-800" } : STATUS[status] ?? { label: status, tone: "bg-slate-100 text-slate-600" };
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", s.tone)}>{s.label}</span>;
};

/** Row tint of the colour code: yellow = leaves within the warning window, red = the dispatch time has passed. */
export const rowTint = (alert: DispatchAlert) =>
  alert === "late" ? "bg-red-50 hover:bg-red-100/70 [&>td:first-child]:shadow-[inset_4px_0_0_#dc2626]"
  : alert === "soon" ? "bg-amber-50 hover:bg-amber-100/70 [&>td:first-child]:shadow-[inset_4px_0_0_#f59e0b]" : undefined;

/** The words beside the colour, so the code does not depend on colour alone. */
export function AlertBadge({ row }: { row: Pick<UpcomingRow, "alert" | "dispatchAt"> }) {
  if (row.alert === "none") return null;
  const at = row.dispatchAt?.slice(11) ?? "";
  const late = row.alert === "late";
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold", late ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")}>
      {late ? <AlertTriangle className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
      {late ? `Not dispatched · due ${at}` : `Dispatch due ${at}`}
    </span>
  );
}

/** Label colour chips (a dot and the name). */
export function LabelChips({ labels, max = 3 }: { labels: { id: number; name: string; color: string }[]; max?: number }) {
  if (!labels.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {labels.slice(0, max).map((l) => (
        <span key={l.id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
          <span className="size-2 shrink-0 rounded-full" style={{ background: l.color || "#94a3b8" }} aria-hidden /><span className="truncate">{l.name}</span>
        </span>
      ))}
      {labels.length > max && <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">+{labels.length - max}</span>}
    </div>
  );
}

/** A friendly message for a failed request (field messages joined). */
export const errorText = (e: unknown) =>
  e instanceof ApiError ? (Object.values(e.fields)[0] ?? e.message) : e instanceof Error ? e.message : "Something went wrong. Please try again.";
export const fieldErrors = (e: unknown): Record<string, string> => (e instanceof ApiError ? e.fields : {});

export const printNow = () => window.print();
