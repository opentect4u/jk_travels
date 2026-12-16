"use client";

import { Printer } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { type SettlementItem, type SettlementView, useSettlementView } from "@/lib/admin/salesSettlements";
import { inWords, inr, showDate } from "@/components/admin/operations/invoice/invoiceMath";

const EDGE = "border-slate-800";
const th = `border ${EDGE} bg-slate-100 px-2 py-1.5 text-left text-[12px] font-bold uppercase tracking-wide`;
const td = `border ${EDGE} px-2 py-1.5 text-[13px]`;

/** "View & print" of a sales settlement: the receipts and invoices it matched, with TDS and adjustment. */
export function SettlementViewDialog({ settlementId, onClose }: { settlementId: number | null; onClose: () => void }) {
  const q = useSettlementView(settlementId);
  const v = q.data;
  return (
    <Modal open={settlementId !== null} onClose={onClose} size="lg" title={v ? `Settlement ${v.settlementNo}` : "Settlement"} actions={v && <button type="button" onClick={() => window.print()} className={`${btnOutline} h-9`}><Printer className="size-4" aria-hidden /> Print</button>}>
      {!v ? <div className="p-6">{q.isError ? <p role="alert" className="text-sm font-medium text-red-600">{q.error.message}</p> : <div className="h-64 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />}</div> : <Paper v={v} />}
    </Modal>
  );
}

function Items({ title, rows, noLabel, split }: { title: string; rows: SettlementItem[]; noLabel: string; split?: boolean }) {
  return (
    <div className="px-5 pb-4">
      <h4 className="mb-1.5 text-sm font-extrabold uppercase tracking-wide">{title}</h4>
      <table className="w-full border-collapse">
        <thead><tr><th className={th}>Sr</th><th className={th}>{noLabel}</th><th className={th}>Date</th>{split && <th className={`${th} text-right`}>Balance (₹)</th>}<th className={`${th} text-right`}>{split ? "Applied (₹)" : "Amount (₹)"}</th></tr></thead>
        <tbody>
          {rows.length === 0 ? <tr><td colSpan={split ? 5 : 4} className={`${td} text-center text-slate-500`}>None</td></tr> : rows.map((r, i) => (
            <tr key={r.refId}><td className={`${td} w-10`}>{i + 1}</td><td className={`${td} font-mono`}>{r.docNo}</td><td className={td}>{showDate(r.docDate)}</td>{split && <td className={`${td} text-right tabular-nums`}>{inr(r.amount)}</td>}<td className={`${td} text-right tabular-nums`}>{inr(split ? r.applied : r.amount)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Paper({ v }: { v: SettlementView }) {
  const applied = Math.round((v.receiptValue + v.tds + v.adjustment) * 100) / 100;
  const c = v.company;
  const cancelled = v.status === "2";
  const line = (label: string, value: number, strong = false) => (
    <tr className={strong ? "font-extrabold" : undefined}><td className={td}>{label}</td><td className={`${td} text-right tabular-nums`}>{inr(value)}</td></tr>
  );
  return (
    <div className="p-5 text-[13px] text-slate-900 print:p-0">
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>
      <div className={`relative border-2 ${EDGE}`}>
        {cancelled && <span aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-hidden text-[6rem] font-black tracking-widest text-red-600/10 [transform:rotate(-30deg)]">CANCELLED</span>}
        {cancelled && <p className="bg-red-600 px-3 py-1 text-center text-sm font-bold tracking-wide text-white">CANCELLED SETTLEMENT</p>}
        <header className="grid grid-cols-[6rem_1fr_6rem] items-center gap-3 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain img prints reliably */}
          <img src="/images/logo.png" alt="" className="h-16 w-auto object-contain" />
          <div className="text-center">
            <h2 className="text-[30px] font-extrabold uppercase leading-none tracking-wide">{c?.name || v.billingName}</h2>
            {c?.address && <p className="mt-2 text-base font-bold">{c.address}</p>}
            {c?.phones && <p className="mt-1 text-[13px]"><b>Ph:</b> {c.phones}</p>}
            {c?.email && <p className="text-[13px]"><b>Email:</b> {c.email}</p>}
          </div>
          <span aria-hidden />
        </header>
        <h3 className={`border-y ${EDGE} bg-slate-100 py-1.5 text-center text-base font-extrabold tracking-[0.2em]`}>SETTLEMENT STATEMENT</h3>
        <div className="grid gap-x-8 px-5 py-3 sm:grid-cols-2">
          <p className="py-0.5"><b className="inline-block w-28">Customer</b>: <b>{v.customer}</b></p>
          <p className="py-0.5"><b className="inline-block w-28">Settlement no.</b>: <b className="font-mono">{v.settlementNo}</b></p>
          <p className="py-0.5 sm:col-start-2"><b className="inline-block w-28">Date</b>: {showDate(v.settlementDate)}</p>
        </div>
        <Items title="Receipts settled" rows={v.receipts} noLabel="Receipt no." />
        <Items title="Invoices settled against" rows={v.invoices} noLabel="Invoice no." split />
        <div className="px-5 pb-4">
          <table className="ml-auto w-full max-w-sm border-collapse">
            <tbody>
              {line("Invoice balance", v.invoiceValue)}{line("Receipt value", v.receiptValue)}{line("TDS", v.tds)}{line("Adjustment", v.adjustment)}
              <tr className="font-extrabold"><td className={td}>Outstanding</td><td className={`${td} text-right tabular-nums`}>{inr(Math.round((v.invoiceValue - v.receiptValue - v.tds - v.adjustment) * 100) / 100)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-right text-xs text-slate-600">Rupees {inWords(Math.floor(applied))}{Math.round((applied % 1) * 100) > 0 ? ` and ${inWords(Math.round((applied % 1) * 100))} Paise` : ""} Only applied to the invoices{v.outstanding > 0 ? `; ₹ ${inr(v.outstanding)} remains outstanding` : ""}.</p>
        </div>
        {v.remarks && <p className="px-5 pb-4"><b>Remarks:</b> {v.remarks}</p>}
        <footer className={`grid grid-cols-2 gap-6 border-t ${EDGE} px-5 pb-6 pt-12 text-center text-xs font-bold`}>
          <span className={`border-t ${EDGE} pt-1`}>Customer</span>
          <span className={`border-t ${EDGE} pt-1`}>For {c?.name || v.billingName} — Authorised signatory</span>
        </footer>
      </div>
      <p className="mt-2 text-center text-[11px] text-slate-500 print:hidden">This is a computer generated statement.</p>
    </div>
  );
}
