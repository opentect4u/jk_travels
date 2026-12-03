"use client";

import { CheckCircle2, CircleAlert, FileText, Loader2, Plus, RotateCw } from "lucide-react";
import type { CreatedBookings } from "@/lib/admin/bookings";
import { cn } from "@/lib/utils/cn";

export interface UploadRow { name: string; size: number; status: "waiting" | "done" | "failed"; message?: string }

const showDate = (s: string) => s.split("-").reverse().join("-");

/** What the user sees after saving: the booking number(s) and how the document uploads went. */
export function BookingDone({ result, uploads, busy, onAnother, onHome, onRetry }: { result: CreatedBookings; uploads: UploadRow[]; busy: boolean; onAnother: () => void; onHome: () => void; onRetry: () => void }) {
  const many = result.bookings.length > 1;
  const failed = uploads.filter((u) => u.status === "failed");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section role="status" className="rounded-2xl bg-white p-6 ring-1 ring-emerald-200 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-7" /></span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900">{many ? `${result.bookings.length} bookings created` : "Booking created"}</h2>
            <p className="mt-1 text-sm text-slate-600">{many ? "A Local duty is saved as one booking per day. Each has its own number." : "The booking is saved and ready for allotment."}</p>
          </div>
        </div>
        <ul className="mt-5 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {result.bookings.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span className="font-mono text-sm font-bold text-slate-900">{b.bookingNo}</span>
              <span className="text-sm text-slate-600">{b.startDate === b.endDate ? showDate(b.startDate) : `${showDate(b.startDate)} to ${showDate(b.endDate)}`}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Basic rate ₹ {result.price.basicRate.toLocaleString("en-IN")} · Min {result.price.minHr} Hr / {result.price.minKm} KM · Extra ₹ {result.price.extraHrRate.toLocaleString("en-IN")} per Hr, ₹ {result.price.extraKmRate.toLocaleString("en-IN")} per KM</p>
      </section>

      {uploads.length > 0 && (
        <section className="rounded-2xl bg-white ring-1 ring-slate-200" aria-label="Documents">
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-bold text-slate-900">Documents</h3>
            {busy && <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500"><Loader2 className="size-3.5 animate-spin" /> Uploading…</span>}
          </header>
          <ul className="divide-y divide-slate-100">
            {uploads.map((u) => (
              <li key={`${u.name}-${u.size}`} className="flex items-center gap-3 px-5 py-3">
                <FileText className="size-4 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-800">{u.name}</span>{u.message && <span className="block text-xs text-red-600">{u.message}</span>}</span>
                <span className={cn("text-xs font-semibold", u.status === "done" ? "text-emerald-600" : u.status === "failed" ? "text-red-600" : "text-slate-400")}>{u.status === "done" ? "Uploaded" : u.status === "failed" ? "Failed" : "Waiting"}</span>
              </li>
            ))}
          </ul>
          {!busy && failed.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-red-50/50 px-5 py-3">
              <p className="flex items-center gap-2 text-sm font-medium text-red-700"><CircleAlert className="size-4" /> {failed.length} {failed.length === 1 ? "document was" : "documents were"} not uploaded. The booking itself is saved.</p>
              <button type="button" onClick={onRetry} className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><RotateCw className="size-4" /> Try again</button>
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onAnother} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-60"><Plus className="size-4" /> Add another booking</button>
        <button type="button" onClick={onHome} disabled={busy} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Go to dashboard</button>
      </div>
    </div>
  );
}
