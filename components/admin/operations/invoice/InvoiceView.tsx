"use client";

import { Printer } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { type InvoiceLineRow, type SavedInvoiceView, useSavedInvoice } from "@/lib/admin/salesInvoices";
import { inWords, inr, round2, showDate } from "./invoiceMath";

const INK = "text-slate-900";
const EDGE = "border-slate-800";
const th = `border ${EDGE} bg-slate-100 px-2 py-2 text-center text-[13px] font-bold uppercase tracking-wide`;
const td = `border ${EDGE} px-2.5 py-1.5 text-[13px]`;

/** "Sales invoice view & print": the saved invoice as a tax invoice page. Print uses the dialog's own print mode (everything else is hidden). */
export function InvoiceView({ invoiceId, onClose }: { invoiceId: number | null; onClose: () => void }) {
  const q = useSavedInvoice(invoiceId);
  const v = q.data;
  return (
    <Modal open={invoiceId !== null} onClose={onClose} size="xl" title={v ? `Invoice ${v.invoiceNo}` : "Invoice"} actions={v && <button type="button" onClick={() => window.print()} className={`${btnOutline} h-9`}><Printer className="size-4" aria-hidden /> Print</button>}>
      {!v ? (
        <div className="p-6">{q.isError ? <p role="alert" className="text-sm font-medium text-red-600">{q.error.message}</p> : <div className="h-64 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />}</div>
      ) : <Paper v={v} />}
    </Modal>
  );
}

const Detail = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex gap-2 leading-[1.55]"><dt className="w-[5.5rem] shrink-0 font-bold">{label}</dt><dd className="min-w-0"><span className="mr-2 text-slate-500">:</span>{children}</dd></div>
);
const Fact = ({ label, value }: { label: string; value?: string | null }) => value ? <p className="flex gap-2"><b className="w-24 shrink-0">{label}</b><span className="break-words"><span className="mr-2 text-slate-500">:</span>{value}</span></p> : null;

function Paper({ v }: { v: SavedInvoiceView }) {
  // one block per SR: the booking row then its sub rows; then the rows that belong to no booking
  const blocks: InvoiceLineRow[][] = [];
  const loose: InvoiceLineRow[] = [];
  for (const l of v.lines) {
    if (l.kind === "booking") blocks.push([l]);
    else if (l.kind === "extra") blocks[blocks.length - 1]?.push(l);
    else loose.push(l);
  }
  const taxes = loose.filter((l) => l.kind === "tax");
  const c = v.company;
  const grossTaxable = round2(v.taxable + v.discount - v.surcharge);
  const gross = round2(grossTaxable + v.nonTaxable);
  const stateLine = v.billState ? `${v.billState}${v.billStateCode ? ` (Code : ${String(v.billStateCode).padStart(2, "0")})` : ""}` : "";
  return (
    <div className={`p-5 text-[13px] ${INK} print:p-0`}>
      <style>{`@media print { @page { size: A4 portrait; margin: 7mm; } .invoice-sheet { font-size: 11.5px; } }`}</style>
      <div className={`invoice-sheet relative border-2 ${EDGE}`}>
        {v.status !== "1" && <span aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-hidden text-[7rem] font-black tracking-widest text-red-600/10 [transform:rotate(-30deg)]">CANCELLED</span>}
        {v.status !== "1" && <p className="bg-red-600 px-3 py-1 text-center text-sm font-bold tracking-wide text-white">CANCELLED INVOICE</p>}

        {/* letterhead */}
        <header className="grid grid-cols-[6.5rem_1fr_6.5rem] items-center gap-3 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain img prints reliably */}
          <img src="/images/logo.png" alt="" className="h-20 w-auto object-contain" />
          <div className="text-center">
            <h2 className="text-[34px] font-extrabold uppercase leading-none tracking-wide">{c?.name || v.billingName}</h2>
            {c?.address && <p className="mt-2 text-lg font-bold">{c.address}</p>}
            {c?.phones && <p className="mt-1 text-[13px]"><b>Ph:</b> {c.phones}</p>}
            {c?.email && <p className="text-[13px]"><b>Email:</b> {c.email}</p>}
          </div>
          <span aria-hidden />
        </header>
        <h3 className={`border-y ${EDGE} bg-slate-100 py-1.5 text-center text-base font-extrabold tracking-[0.2em]`}>TAX INVOICE</h3>

        {/* customer + invoice facts */}
        <section className={`grid gap-x-8 gap-y-1 border-b ${EDGE} px-4 py-3 sm:grid-cols-[1.6fr_1fr]`}>
          <div className="space-y-1">
            <p className="flex gap-2"><b className="w-24 shrink-0">{v.invoiceType === "B2C" ? "Guest" : "Customer"}</b><span><span className="mr-2 text-slate-500">:</span><b className="text-[15px]">{v.billName}</b>{v.billDivision && <span className="text-slate-600"> · {v.billDivision}</span>}</span></p>
            <Fact label="Address" value={v.billAddress} />
            {v.invoiceType !== "B2C" && <Fact label="State" value={stateLine} />}
            <Fact label="Phone" value={v.billPhone} />
            <div className="flex flex-wrap gap-x-8"><Fact label="GST No." value={v.invoiceType === "B2C" ? v.billGstin || "Un-Registered" : v.billGstin} /><Fact label="PAN No." value={v.invoiceType === "B2C" ? v.billPan || "Un-Registered" : v.billPan} /></div>
          </div>
          <div className="space-y-1 sm:border-l sm:border-slate-300 sm:pl-6">
            <p className="flex justify-between gap-3"><b>Invoice No</b><span className="text-[15px] font-bold tabular-nums">{v.invoiceNo}</span></p>
            <p className="flex justify-between gap-3"><b>Invoice Date</b><span className="font-semibold">{showDate(v.invoiceDate)}</span></p>
            {v.dueDate && <p className="flex justify-between gap-3"><b>Due Date</b><span>{showDate(v.dueDate)}</span></p>}
            {(v.periodFrom || v.periodTo) && <p className="flex justify-between gap-3"><b>Period</b><span>{showDate(v.periodFrom ?? "")} to {showDate(v.periodTo ?? "")}</span></p>}
            {v.poNumber && <p className="flex justify-between gap-3"><b>P.O. No</b><span>{v.poNumber}</span></p>}
          </div>
        </section>

        {/* the bookings */}
        <div className="p-3 pb-0">
          <table className={`w-full border-collapse border ${EDGE} text-left`}>
            <thead><tr><th className={`${th} w-10`}>Sr</th><th className={th}>Description</th><th className={`${th} w-24`}>Rate</th><th className={`${th} w-24`}>Quantity</th><th className={`${th} w-28`}>Amount</th><th className={`${th} w-28`}>Total Amount</th></tr></thead>
            {blocks.map((b) => {
              const d = b[0].detail;
              const sum = round2(b.reduce((t, l) => t + l.amount, 0));
              return (
                <tbody key={b[0].sr} className="break-inside-avoid">
                  <tr className="align-top">
                    <td rowSpan={b.length} className={`${td} text-center`}>{b[0].sr}</td>
                    <td className={td}>{d && (
                      <dl>
                        <Detail label="Booking ID"><b>{d.bookingNo}</b></Detail><Detail label="Guest Name">{d.guests}</Detail><Detail label="Date">{d.date}</Detail>
                        <Detail label="Vehicle No">{d.vehicleNo || "—"}<span className="mx-2 text-slate-400">|</span><b>Vehicle Type</b><span className="mx-2 text-slate-500">:</span>{d.vehicleType || "—"}</Detail>
                        <Detail label="Duty Type">{d.dutyType || "—"}<span className="mx-2 text-slate-400">|</span><b>City</b><span className="mx-2 text-slate-500">:</span>{d.city || "—"}</Detail>
                        <Detail label="Total Usage">{d.usage}</Detail>
                        {d.remarks && <Detail label="Remarks"><span className="whitespace-pre-line">{d.remarks}</span></Detail>}
                      </dl>)}</td>
                    <td className={`${td} text-right tabular-nums`}>{b[0].rate !== null ? inr(b[0].rate) : ""}</td>
                    <td className={`${td} text-center tabular-nums`}>{b[0].qty ?? ""}</td>
                    <td className={`${td} text-right tabular-nums`}>{inr(b[0].amount)}</td>
                    <td rowSpan={b.length} className={`${td} text-right align-middle text-[15px] font-bold tabular-nums`}>{inr(sum)}</td>
                  </tr>
                  {b.slice(1).map((l) => (
                    <tr key={l.key}>
                      <td className={td}>{l.description}</td>
                      <td className={`${td} text-right tabular-nums`}>{l.rate !== null ? inr(l.rate) : ""}</td>
                      <td className={`${td} text-center tabular-nums`}>{l.qty !== null ? `${l.qty}${l.unit ? ` ${l.unit}` : ""}` : ""}</td>
                      <td className={`${td} text-right tabular-nums ${l.amount < 0 ? "text-red-700" : ""}`}>{inr(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
            {loose.filter((l) => l.kind === "custom" || l.kind === "note").map((l, i) => (
              <tbody key={`c${i}`} className="break-inside-avoid">
                <tr>
                  <td className={td} />
                  <td className={td}>{l.description}</td>
                  <td className={`${td} text-right tabular-nums`}>{l.rate !== null ? inr(l.rate) : ""}</td>
                  <td className={`${td} text-center tabular-nums`}>{l.qty ?? ""}</td>
                  <td className={`${td} text-right tabular-nums`}>{l.kind === "note" ? "" : inr(l.amount)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{l.kind === "note" ? "" : inr(l.amount)}</td>
                </tr>
              </tbody>
            ))}
          </table>
        </div>

        {/* totals */}
        <section className="grid break-inside-avoid gap-3 p-3 sm:grid-cols-[1fr_20rem]">
          <div className="flex flex-col justify-end gap-2">
            <p><b>In words:</b> Rupees {inWords(v.payable)} Only</p>
            {v.notes && <p className="whitespace-pre-line text-slate-700"><b>Notes:</b> {v.notes}</p>}
          </div>
          <dl className={`border ${EDGE}`}>
            <Total label="Total" value={gross} />
            {v.discount > 0 && <Total label="Discount" value={v.discount} minus />}
            {v.surcharge > 0 && <Total label="Surcharge" value={v.surcharge} />}
            <Total label="Total Taxable Value" value={v.taxable} bold />
            {taxes.map((t, i) => <Total key={i} label={`${t.description} @ ${t.percent ?? 0}%`} value={t.amount} />)}
            {v.notesTotal !== 0 && <Total label={v.notesTotal > 0 ? "Debit Notes" : "Credit Notes"} value={Math.abs(v.notesTotal)} minus={v.notesTotal < 0} />}
            {v.roundOff !== 0 && <Total label="Round Off" value={v.roundOff} signed />}
            <Total label="TOTAL" value={v.total} big />
            {v.advance > 0 && <Total label="Less: Advance" value={v.advance} minus />}
            {v.advance > 0 && <Total label="Balance Payable" value={v.payable} big />}
          </dl>
        </section>

        {/* company, bank, signature */}
        <section className={`grid break-inside-avoid border-t ${EDGE} sm:grid-cols-[1fr_1fr_14rem]`}>
          <div className={`border-b ${EDGE} p-3 sm:border-b-0 sm:border-r`}>
            <h4 className="mb-2 text-center text-[13px] font-extrabold uppercase tracking-wide">Company Details</h4>
            <div className="space-y-1"><Fact label="GST No" value={c?.gstin} /><Fact label="PAN No" value={c?.pan} /><Fact label="SAC Code" value={c?.sac} /><Fact label="Note" value={c?.note} /></div>
            {v.gstApplicable === false && <p className="mt-2 text-[12px] font-semibold leading-snug">This Invoice is under reverse charge mechanism. Recipient of the Service will pay the amount under RCM.</p>}
          </div>
          <div className={`border-b ${EDGE} p-3 sm:border-b-0 sm:border-r`}>
            <h4 className="mb-2 text-center text-[13px] font-extrabold uppercase tracking-wide">Bank Details</h4>
            <div className="space-y-1"><Fact label="Bank Name" value={c?.bank.name} /><Fact label="Branch" value={c?.bank.branch} /><Fact label="A/C Type" value={c?.bank.type} /><Fact label="A/C Name" value={c?.bank.holder} /><Fact label="A/C No" value={c?.bank.number} /><Fact label="IFSC Code" value={c?.bank.ifsc} /></div>
          </div>
          <div className="flex min-h-36 flex-col justify-between p-3 text-center">
            <h4 className="text-[13px] font-extrabold uppercase tracking-wide">Stamp &amp; Signature</h4>
            <p className="text-[12px]">For <b>{c?.name || v.billingName}</b><br /><span className="font-bold">Authorised Signatory</span></p>
          </div>
        </section>
        <p className={`border-t ${EDGE} py-2 text-center text-[13px] font-bold`}>This is a computer generated tax invoice. Stamp &amp; signature not required.</p>
      </div>
    </div>
  );
}

const Total = ({ label, value, bold, big, minus, signed }: { label: string; value: number; bold?: boolean; big?: boolean; minus?: boolean; signed?: boolean }) => (
  <div className={`flex justify-between gap-4 border-b ${EDGE} px-3 py-1.5 last:border-b-0 ${big ? "bg-slate-100 text-[15px] font-extrabold" : bold ? "font-bold" : ""}`}>
    <dt>{label}</dt><dd className="tabular-nums">{minus ? "− " : signed && value > 0 ? "+ " : signed && value < 0 ? "− " : ""}₹ {inr(Math.abs(value))}</dd>
  </div>
);
