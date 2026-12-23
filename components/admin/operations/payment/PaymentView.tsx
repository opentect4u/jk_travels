"use client";

import { Printer } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { type PaymentView, usePaymentView } from "@/lib/admin/purchasePayments";
import { inWords, inr, showDate } from "@/components/admin/operations/invoice/invoiceMath";

const EDGE = "border-slate-800";

/** "View & print" of a purchase payment: a payment voucher page. Print uses the dialog's own print mode (everything else is hidden). */
export function PaymentViewDialog({ paymentId, onClose }: { paymentId: number | null; onClose: () => void }) {
  const q = usePaymentView(paymentId);
  const v = q.data;
  return (
    <Modal open={paymentId !== null} onClose={onClose} size="lg" title={v ? `Payment ${v.paymentNo}` : "Payment"} actions={v && <button type="button" onClick={() => window.print()} className={`${btnOutline} h-9`}><Printer className="size-4" aria-hidden /> Print</button>}>
      {!v ? <div className="p-6">{q.isError ? <p role="alert" className="text-sm font-medium text-red-600">{q.error.message}</p> : <div className="h-64 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />}</div> : <Paper v={v} />}
    </Modal>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex gap-2 py-1"><dt className="w-40 shrink-0 font-bold">{label}</dt><dd className="min-w-0 break-words"><span className="mr-2 text-slate-500">:</span>{children}</dd></div>
);

function Paper({ v }: { v: PaymentView }) {
  const c = v.company;
  const cash = v.chqTxnNo === "" && !v.bankId;
  const paise = Math.round((v.amount - Math.floor(v.amount)) * 100);
  return (
    <div className="p-5 text-[13px] text-slate-900 print:p-0">
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>
      <div className={`relative border-2 ${EDGE}`}>
        {v.status === "3" && <span aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-hidden text-[6rem] font-black tracking-widest text-red-600/10 [transform:rotate(-30deg)]">CANCELLED</span>}
        {v.status === "3" && <p className="bg-red-600 px-3 py-1 text-center text-sm font-bold tracking-wide text-white">CANCELLED PAYMENT</p>}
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
        <h3 className={`border-y ${EDGE} bg-slate-100 py-1.5 text-center text-base font-extrabold tracking-[0.2em]`}>PAYMENT VOUCHER</h3>
        <dl className="px-5 py-4">
          <Row label="Payment no."><b className="font-mono">{v.paymentNo}</b></Row>
          <Row label="Payment date">{showDate(v.paymentDate)}</Row>
          <Row label="Paid to"><b className="text-[15px]">{v.supplier}</b></Row>
          <Row label="Payment type">{v.paymentType}</Row>
          <Row label="Payment mode">{v.paymentMode}</Row>
          {!cash && <Row label="Cheque / txn. no.">{v.chqTxnNo}</Row>}
          {!cash && v.chqTxnDate && <Row label="Cheque / txn. date">{showDate(v.chqTxnDate)}</Row>}
          {!cash && v.bankName && <Row label="Paid from bank">{v.bankAccountNo} ({v.bankHolder} - {v.bankName}{v.bankBranch ? `, ${v.bankBranch}` : ""})</Row>}
          {v.remarks && <Row label="Remarks">{v.remarks}</Row>}
        </dl>
        <div className={`mx-5 mb-4 flex items-center justify-between border ${EDGE} bg-slate-50 px-4 py-3`}>
          <span className="text-sm font-bold uppercase tracking-wide">Amount paid</span>
          <span className="text-2xl font-extrabold tabular-nums">₹ {inr(v.amount)}</span>
        </div>
        <p className="px-5 pb-4"><b>In words:</b> Rupees {inWords(Math.floor(v.amount))}{paise > 0 ? ` and ${inWords(paise)} Paise` : ""} Only</p>
        <footer className={`grid grid-cols-2 gap-6 border-t ${EDGE} px-5 pb-6 pt-14 text-center text-xs font-bold`}>
          <span className={`border-t ${EDGE} pt-1`}>Supplier signature</span>
          <span className={`border-t ${EDGE} pt-1`}>For {c?.name || v.billingName} — Authorised signatory</span>
        </footer>
      </div>
      <p className="mt-2 text-center text-[11px] text-slate-500 print:hidden">This is a computer generated payment voucher.</p>
    </div>
  );
}
