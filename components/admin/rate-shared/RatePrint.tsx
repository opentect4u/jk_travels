"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, Printer, X } from "lucide-react";
import { useRatePrintData, type PrintData, type PrintSet, type RateApi } from "@/lib/admin/contractFiles";
import { formatDate } from "@/lib/utils/format";

const COMPANY = "JK Travels";
const PERIOD: Record<string, string> = { current: "Running", upcoming: "Starts later", expired: "Ended" };
const inr = (n: number | string | null | undefined) => (n === null || n === undefined || n === "" ? "—" : `₹ ${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2 })}`);
const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-IN"));
const clock = (t: string | null) => { // "06:00" -> "6:00 AM"
  const m = /^(\d{2}):(\d{2})/.exec(t ?? "");
  if (!m) return "—";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
};

/** Print and PDF buttons of the rate screen: both open the same print preview of the whole contract. */
export function RatePrintSection({ api, agreementId }: { api: RateApi; agreementId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <section className="mb-5 h-full rounded-2xl bg-white ring-1 ring-slate-200" aria-label="Print or download the rate chart">
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Printer className="size-[18px]" /></span>
          <div><h2 className="text-base font-bold text-slate-900">Print or download</h2><p className="text-xs text-slate-500">The complete rate chart of the selected contract: every city and vehicle group, with all saved figures.</p></div>
        </header>
        <div className="flex gap-2 p-4 sm:p-5">
          <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><Printer className="size-4" /> Print</button>
          <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark"><Download className="size-4" /> Download PDF</button>
        </div>
      </section>
      {open && <PrintPreview api={api} agreementId={agreementId} onClose={() => setOpen(false)} />}
    </>
  );
}

const PRINT_CSS = `
@page { size: A4; margin: 12mm; }
@media print {
  body > *:not(#rate-print-root) { display: none !important; }
  #rate-print-root { position: static !important; inset: auto !important; overflow: visible !important; background: #fff !important; }
  #rate-print-root .sheet { box-shadow: none !important; margin: 0 !important; max-width: none !important; padding: 0 !important; }
  #rate-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .keep { break-inside: avoid; page-break-inside: avoid; }
}`;

function PrintPreview({ api, agreementId, onClose }: { api: RateApi; agreementId: number; onClose: () => void }) {
  const q = useRatePrintData(api, agreementId, true);
  const d = q.data;

  useEffect(() => { // Escape closes the preview
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [onClose]);

  /** The browser names a saved PDF after the page title, so set a meaningful one while the dialog is open. */
  function print() {
    if (!d) return;
    const before = document.title;
    document.title = `Rate chart - ${partyTitle(d)} - ${d.contract.fromDate} to ${d.contract.toDate}`.replace(/[\\/:*?"<>|]+/g, " ");
    const restore = () => { document.title = before; window.removeEventListener("afterprint", restore); };
    window.addEventListener("afterprint", restore);
    window.print();
  }

  return createPortal(
    <div id="rate-print-root" role="dialog" aria-modal="true" aria-label="Rate chart print preview" className="fixed inset-0 z-[100] overflow-auto bg-slate-200">
      <style>{PRINT_CSS}</style>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-white px-4 py-3 print:hidden md:px-6">
        <p className="text-sm font-semibold text-slate-800">Print preview</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-xs text-slate-500 md:inline">To save a PDF, choose “Save as PDF” as the printer.</span>
          <button type="button" onClick={print} disabled={!d} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10 disabled:opacity-50"><Printer className="size-4" /> Print</button>
          <button type="button" onClick={print} disabled={!d} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"><Download className="size-4" /> Download PDF</button>
          <button type="button" onClick={onClose} className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"><X className="size-4" /> Close</button>
        </div>
      </div>
      {q.isError ? <p role="alert" className="p-10 text-center text-sm font-medium text-red-700 print:hidden">Could not load the rate chart. Close this and try again.</p>
        : !d ? <div className="grid place-items-center p-20 text-slate-500 print:hidden" aria-busy><Loader2 className="size-6 animate-spin" /></div>
        : <Sheet d={d} />}
    </div>,
    document.body,
  );
}

/** "Customer - Division" or "Supplier" (for the title, the saved file name and the footer). */
const partyTitle = (d: PrintData) => (d.division ? `${d.division.customerName} - ${d.division.name}` : (d.supplier?.name ?? ""));

function Sheet({ d }: { d: PrintData }) {
  const printedOn = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  return (
    <article className="sheet mx-auto my-6 max-w-[210mm] bg-white p-8 text-[13px] leading-relaxed text-slate-800 shadow-lg print:my-0">
      <header className="flex items-start justify-between gap-6 border-b-2 border-slate-800 pb-4">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo.png" alt={COMPANY} className="h-14 w-auto" />
          <div>
            <p className="text-xl font-extrabold tracking-tight text-slate-900">{COMPANY}</p>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Car rental rate chart</p>
          </div>
        </div>
        <div className="text-right text-xs text-slate-500"><p>Printed on</p><p className="font-semibold text-slate-800">{printedOn}</p></div>
      </header>

      <section className="keep mt-5 grid grid-cols-2 gap-x-8 gap-y-3 rounded-lg border border-slate-300 bg-slate-50 p-4">
        {d.division && <><Info label="Customer" value={d.division.customerName} /><Info label="Division" value={d.division.name} /></>}
        {d.supplier && <><Info label="Supplier" value={d.supplier.name} /><Info label="Owner" value={d.supplier.owner || "—"} />{d.supplier.mobile && <Info label="Phone" value={d.supplier.mobile} />}</>}
        <Info label="Contract period" value={`${formatDate(d.contract.fromDate)} to ${formatDate(d.contract.toDate)}`} />
        <Info label="Contract status" value={PERIOD[d.contract.period] ?? d.contract.period} />
        {(d.division?.branchName ?? d.supplier?.branchName) && <Info label="Branch" value={(d.division?.branchName ?? d.supplier?.branchName)!} />}
        <Info label="Rate sets" value={`${d.sets.length} (${new Set(d.sets.map((s) => s.vehicleType)).size} vehicle group${new Set(d.sets.map((s) => s.vehicleType)).size === 1 ? "" : "s"})`} />
      </section>

      {d.sets.length === 0 ? <p className="mt-8 rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500">No rates have been saved for this contract yet.</p>
        : d.sets.map((s) => <SetBlock key={s.id} s={s} />)}

      {d.documents.length > 0 && (
        <section className="keep mt-6">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-700">Documents on file</h3>
          <ul className="list-disc space-y-0.5 pl-5 text-slate-700">{d.documents.map((x) => <li key={x.id}>{x.name} <span className="text-slate-400">· added {formatDate(x.addedOn)}</span></li>)}</ul>
        </section>
      )}

      <footer className="mt-8 border-t border-slate-300 pt-3 text-center text-[11px] text-slate-500">
        {COMPANY} · {partyTitle(d)} · Rates valid {formatDate(d.contract.fromDate)} to {formatDate(d.contract.toDate)}
      </footer>
    </article>
  );
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p><p className="break-words font-semibold text-slate-900">{value}</p></div>
);

function SetBlock({ s }: { s: PrintSet }) {
  const allowances: [string, string][] = [
    ["Overtime / hour", inr(s.overTime)], ["Driver daily allowance", inr(s.driverDaily)], ["Outstation allowance", inr(s.outstation)],
    ["Outstation overnight allowance", inr(s.outstationOvernight)], ["Sunday allowance", inr(s.sunday)], ["Extra duty allowance", inr(s.extraDuty)],
    [`Early start allowance (before ${clock(s.earlyStartTime)})`, inr(s.earlyStart)], [`Night allowance (after ${clock(s.nightTime)})`, inr(s.night)],
  ];
  return (
    <section className="keep mt-6 overflow-hidden rounded-lg border border-slate-300">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-800 px-4 py-2 text-white">
        <p className="font-bold">{s.vehicleType} <span className="font-normal text-slate-300">· {s.city === "All cities" ? "All cities" : `${s.city}${s.state ? `, ${s.state}` : ""}`}</span></p>
        {s.billingPattern && <p className="text-xs text-slate-300">Billing: {s.billingPattern}</p>}
      </div>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-600">
            {["Duty type", "Min. hours", "Min. KM", "Basic rate", "Extra hour", "Extra KM"].map((h, i) => <th key={h} className={`border-b border-slate-300 px-3 py-2 ${i ? "text-right" : ""}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {s.duties.length === 0 ? <tr><td colSpan={6} className="px-3 py-3 text-center text-slate-500">No duty types are applicable.</td></tr>
            : s.duties.map((r) => (
              <tr key={r.dutyType} className="border-b border-slate-200 last:border-0">
                <td className="px-3 py-1.5 font-semibold text-slate-900">{r.dutyType}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{num(r.minHr)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{num(r.minKm)}</td>
                <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{inr(r.basicRate)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{inr(r.extraHrRate)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{inr(r.extraKmRate)}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <div className="grid grid-cols-2 gap-x-8 border-t border-slate-300 bg-slate-50 px-4 py-3">
        {allowances.map(([label, value]) => (
          <p key={label} className="flex items-baseline justify-between gap-3 border-b border-dotted border-slate-300 py-1 last:border-0"><span className="text-slate-600">{label}</span><span className="font-semibold tabular-nums text-slate-900">{value}</span></p>
        ))}
      </div>
    </section>
  );
}
