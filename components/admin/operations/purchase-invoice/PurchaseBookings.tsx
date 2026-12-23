"use client";

import { useMemo } from "react";
import { ArrowRight, CalendarDays, Car, FileX2, Loader2 } from "lucide-react";
import { btnPrimary } from "@/components/admin/ui/buttons";
import type { DutyRow } from "@/lib/admin/purchaseInvoices";
import { cn } from "@/lib/utils/cn";
import { inr, showDate } from "../invoice/invoiceMath";

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-slate-400">{children}</span>;

/** Step 2: the supplier's closed, unbilled duties with a tick box each. The figures come from the closed purchase duty slip. */
export function PurchaseBookings({ rows, capped, max, selected, onToggle, onToggleAll, onContinue, continuing, hasDraft }: {
  rows: DutyRow[]; capped: boolean; max: number; selected: Set<number>; onToggle: (id: number) => void; onToggleAll: (all: boolean) => void; onContinue: () => void; continuing: boolean; hasDraft: boolean;
}) {
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const some = rows.some((r) => selected.has(r.id));
  const sum = useMemo(() => rows.filter((r) => selected.has(r.id)).reduce((t, r) => t + r.total, 0), [rows, selected]);
  if (!rows.length) {
    return (
      <div className="grid place-items-center gap-2 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><FileX2 className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">No duties to bill</h2>
        <p className="max-w-md text-sm text-slate-500">This supplier has no closed, unbilled duty in this city for these dates. Close the duty first in Purchase – Duties, or widen the dates or choose another city.</p>
      </div>
    );
  }
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="mr-auto">
          <h2 className="text-base font-bold text-slate-900">2. Choose the duties</h2>
          <p className="text-xs text-slate-500">{rows.length} duties found{capped ? ` (the first ${max}; narrow the filters to see the rest)` : ""}. Tick the ones that go on this invoice.</p>
        </div>
        <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand">{selected.size} selected · ₹ {inr(sum)}</span>
        <button type="button" onClick={onContinue} disabled={!selected.size || continuing} className={btnPrimary}>
          {continuing ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />} {hasDraft ? "Update invoice" : "Create invoice"}
        </button>
      </header>
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-11 px-4 py-3"><input type="checkbox" aria-label="Select all" checked={allOn} ref={(el) => { if (el) el.indeterminate = some && !allOn; }} onChange={(e) => onToggleAll(e.target.checked)} className="size-4 rounded border-slate-300 accent-brand" /></th>
              <th className="px-3 py-3">Booking no.</th><th className="px-3 py-3">Start</th><th className="px-3 py-3">End</th><th className="px-3 py-3">Usage</th><th className="px-3 py-3">Customer</th>
              <th className="px-3 py-3">Guest</th><th className="px-3 py-3">Vehicle</th><th className="px-3 py-3">Duty type</th><th className="px-4 py-3 text-right">Total (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const on = selected.has(r.id);
              return (
                <tr key={r.id} onClick={() => onToggle(r.id)} className={cn("cursor-pointer align-top transition-colors hover:bg-slate-50", on && "bg-brand/5 hover:bg-brand/10")}>
                  <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${r.bookingNo}`} checked={on} onClick={(e) => e.stopPropagation()} onChange={() => onToggle(r.id)} className="size-4 rounded border-slate-300 accent-brand" /></td>
                  <td className="px-3 py-3 font-semibold text-slate-900">{r.bookingNo}</td>
                  <td className="whitespace-nowrap px-3 py-3"><div className="flex items-center gap-1.5 text-slate-800"><CalendarDays className="size-3.5 text-slate-400" />{showDate(r.startDate)}</div><div className="text-xs text-slate-500">{r.startTime ?? ""}</div></td>
                  <td className="whitespace-nowrap px-3 py-3"><div className="text-slate-800">{showDate(r.endDate)}</div><div className="text-xs text-slate-500">{r.endTime ?? ""}</div></td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600"><div className="font-semibold text-slate-800">{r.usageDay} day(s)</div><div>{r.usageHr}h {r.usageMin}m</div><div>{r.usageKm} km</div></td>
                  <td className="min-w-44 px-3 py-3"><div className="font-semibold text-slate-900">{r.customer}</div><div className="text-xs text-slate-600">{r.division}</div></td>
                  <td className="min-w-36 px-3 py-3 text-slate-800">{r.guest ?? <Muted>No guest</Muted>}</td>
                  <td className="whitespace-nowrap px-3 py-3"><div className="flex items-center gap-1.5 font-medium text-slate-800"><Car className="size-3.5 text-slate-400" />{r.vehicleNo ?? <Muted>Not recorded</Muted>}</div><div className="text-xs text-slate-500">{r.usedVehicleType ?? r.billingVehicleType ?? ""}</div></td>
                  <td className="min-w-36 px-3 py-3 text-slate-800">{r.dutyType ?? <Muted>—</Muted>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{inr(r.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
