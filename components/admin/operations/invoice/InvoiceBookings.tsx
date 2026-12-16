"use client";

import { useMemo } from "react";
import { ArrowRight, CalendarDays, Car, FileX2, Loader2, Phone, Users } from "lucide-react";
import { btnPrimary } from "@/components/admin/ui/buttons";
import type { BookingRow } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";
import { inr, showDate } from "./invoiceMath";

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-slate-400">{children}</span>;

/** Step 2: the matching duties with a tick box each. The figures come from the closed duty slip, so a corrected duty slip shows here at once. */
/** Editing an invoice: a booking billed on ANOTHER invoice cannot be ticked. */
const taken = (r: BookingRow) => Boolean(r.onInvoice) && !r.own;

function BillingBadge({ r }: { r: BookingRow }) {
  if (r.own) return <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">On this invoice</span>;
  if (r.onInvoice) return (
    <div className="space-y-0.5">
      <span className="inline-block rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 ring-1 ring-red-200">Billed on another invoice</span>
      <p className="break-all font-mono text-[11px] font-semibold text-slate-700">{r.onInvoice.no}</p>
      <p className="text-[11px] text-slate-500">{r.onInvoice.paid ? "Paid" : "Unpaid"}</p>
    </div>
  );
  return <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">Not billed</span>;
}

export function InvoiceBookings({ rows, capped, max, selected, onToggle, onToggleAll, onContinue, continuing, hasDraft, editing = false }: {
  rows: BookingRow[]; capped: boolean; max: number; selected: Set<number>; onToggle: (id: number) => void; onToggleAll: (all: boolean) => void; onContinue: () => void; continuing: boolean; hasDraft: boolean;
  /** Editing a saved invoice: show which invoice each booking is on, and lock the ones on another invoice. */
  editing?: boolean;
}) {
  const free = rows.filter((r) => !taken(r));
  const allOn = free.length > 0 && free.every((r) => selected.has(r.id));
  const some = free.some((r) => selected.has(r.id));
  const lockedCount = rows.length - free.length;
  const sum = useMemo(() => rows.filter((r) => selected.has(r.id)).reduce((t, r) => t + r.total, 0), [rows, selected]);

  if (!rows.length) {
    return (
      <div className="grid place-items-center gap-2 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><FileX2 className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">No duties to bill</h2>
        <p className="max-w-md text-sm text-slate-500">There is no closed, unbilled duty for these filters. Close the duty first in Sales – Duties, or widen the dates or the city.</p>
      </div>
    );
  }
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="mr-auto">
          <h2 className="text-base font-bold text-slate-900">{editing ? "Bookings of this invoice" : "2. Choose the bookings"}</h2>
          <p className="text-xs text-slate-500">{rows.length} duties found{capped ? ` (the first ${max}; narrow the filters to see the rest)` : ""}. Tick the ones that go on this invoice{lockedCount > 0 ? `; ${lockedCount} are billed on another invoice and cannot be added` : ""}.</p>
        </div>
        <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand">{selected.size} selected · ₹ {inr(sum)}</span>
        <button type="button" onClick={onContinue} disabled={!selected.size || continuing} className={btnPrimary}>
          {continuing ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />} {hasDraft ? "Update invoice" : "Create invoice"}
        </button>
      </header>
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[1180px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-11 px-4 py-3"><input type="checkbox" aria-label="Select all" checked={allOn} ref={(el) => { if (el) el.indeterminate = some && !allOn; }} onChange={(e) => onToggleAll(e.target.checked)} className="size-4 rounded border-slate-300 accent-brand" /></th>
              <th className="px-3 py-3">Booking no.</th>{editing && <th className="px-3 py-3">Billing</th>}<th className="px-3 py-3">Start</th><th className="px-3 py-3">End</th><th className="px-3 py-3">Usage</th>
              <th className="px-3 py-3">Customer</th><th className="px-3 py-3">Guest</th><th className="px-3 py-3">Used vehicle</th><th className="px-3 py-3">Billing vehicle</th><th className="px-3 py-3">Duty type</th>
              <th className="px-4 py-3 text-right">Total (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const on = selected.has(r.id);
              const g = r.guests[0];
              return (
                <tr key={r.id} onClick={() => !taken(r) && onToggle(r.id)} className={cn("align-top transition-colors", taken(r) ? "cursor-not-allowed bg-slate-50/80 text-slate-500" : "cursor-pointer hover:bg-slate-50", on && "bg-brand/5 hover:bg-brand/10")}>
                  <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${r.bookingNo}`} checked={on} disabled={taken(r)} title={taken(r) ? `Billed on invoice ${r.onInvoice?.no}` : undefined} onClick={(e) => e.stopPropagation()} onChange={() => onToggle(r.id)} className="size-4 rounded border-slate-300 accent-brand disabled:cursor-not-allowed disabled:opacity-40" /></td>
                  <td className="px-3 py-3 font-semibold text-slate-900">{r.bookingNo}</td>
                  {editing && <td className="px-3 py-3"><BillingBadge r={r} /></td>}
                  <td className="whitespace-nowrap px-3 py-3"><div className="flex items-center gap-1.5 text-slate-800"><CalendarDays className="size-3.5 text-slate-400" />{showDate(r.startDate)}</div><div className="text-xs text-slate-500">{r.startTime ?? ""}</div></td>
                  <td className="whitespace-nowrap px-3 py-3"><div className="text-slate-800">{showDate(r.endDate)}</div><div className="text-xs text-slate-500">{r.endTime ?? ""}</div></td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600"><div className="font-semibold text-slate-800">{r.usageDay} day(s)</div><div>{r.usageHr}h {r.usageMin}m</div><div>{r.usageKm} km</div></td>
                  <td className="min-w-52 px-3 py-3">
                    <div className="font-semibold text-slate-900">{r.customer}</div><div className="text-xs text-slate-600">{r.division}</div>
                    <div className="mt-1 text-xs text-slate-500">{r.personName ? <>Booked by {r.personName}</> : <Muted>No booker</Muted>}{r.personExternalId ? <> · ID {r.personExternalId}</> : null}</div>
                    {(r.personPhone || r.personEmail) && <div className="text-xs text-slate-500">{r.personPhone}{r.personPhone && r.personEmail ? " · " : ""}{r.personEmail}</div>}
                  </td>
                  <td className="min-w-44 px-3 py-3">
                    {g ? <>
                      <div className="flex items-center gap-1.5 font-medium text-slate-800"><Users className="size-3.5 text-slate-400" />{g.name}{r.guests.length > 1 && <span className="rounded bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600">+{r.guests.length - 1}</span>}</div>
                      {g.phone && <div className="flex items-center gap-1 text-xs text-slate-500"><Phone className="size-3" />{g.phone}</div>}
                      {g.email && <div className="text-xs text-slate-500">{g.email}</div>}
                      {g.externalId && <div className="text-xs text-slate-500">ID {g.externalId}</div>}
                    </> : <Muted>No guest</Muted>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3"><div className="flex items-center gap-1.5 font-medium text-slate-800"><Car className="size-3.5 text-slate-400" />{r.vehicleNo ?? <Muted>Not recorded</Muted>}</div><div className="text-xs text-slate-500">{r.usedVehicleType ?? ""}</div></td>
                  <td className="px-3 py-3 text-slate-800">{r.billingVehicleType ?? <Muted>—</Muted>}</td>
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
