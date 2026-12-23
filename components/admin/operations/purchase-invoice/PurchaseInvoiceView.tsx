"use client";

import { Printer } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { type PurchaseInvoiceView, usePurchaseInvoiceView } from "@/lib/admin/purchaseInvoices";
import { inr, showDate } from "../invoice/invoiceMath";

const EDGE = "border-black";
const th = `border ${EDGE} bg-slate-100 px-1.5 py-1 text-center text-[12px] font-bold print:px-1 print:py-0.5 print:text-[9.5px]`;
const td = `border ${EDGE} px-1.5 py-[3px] text-[12px] print:px-1 print:py-px print:text-[9.5px]`;
const num = `${td} text-right tabular-nums`;

/** Purchase invoice "View & print": the saved invoice laid out like the old purchase invoice (To / From, the duties, the totals). Print uses the dialog's own print mode. */
export function PurchaseInvoicePrint({ invoiceId, onClose }: { invoiceId: number | null; onClose: () => void }) {
  const q = usePurchaseInvoiceView(invoiceId);
  const v = q.data;
  return (
    <Modal open={invoiceId !== null} onClose={onClose} size="wide" title={v ? `Purchase invoice ${v.invoiceNo}` : "Purchase invoice"} actions={v && <button type="button" onClick={() => window.print()} className={`${btnOutline} h-9`}><Printer className="size-4" aria-hidden /> Print</button>}>
      {!v ? (
        <div className="p-6">{q.isError ? <p role="alert" className="text-sm font-medium text-red-600">{q.error.message}</p> : <div className="h-64 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />}</div>
      ) : <Paper v={v} />}
    </Modal>
  );
}

const Fact = ({ label, children }: { label: string; children?: React.ReactNode }) => <p className="min-w-0 break-words"><b>{label} :</b> {children || "—"}</p>;

function Party({ heading, p, phone, extra }: { heading: string; p: PurchaseInvoiceView["to"] | PurchaseInvoiceView["from"]; phone?: string | null; extra: [string, string | null][] }) {
  const code = p.stateCode !== null && p.stateCode !== "" && p.stateCode !== 0 ? String(p.stateCode).padStart(2, "0") : "";
  return (
    <div className="min-w-0 px-4 py-3 text-[13px] print:py-2 print:text-[11px]">
      <p>{heading}</p>
      <h3 className="mt-2 text-[20px] font-extrabold uppercase leading-tight print:text-[16px]">{p.name}</h3>
      <p className="mt-2 whitespace-pre-line">{p.address}</p>
      {phone && <p className="mt-1"><b>Ph No :</b> {phone}</p>}
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
        <Fact label="GST No">{p.gstin}</Fact><Fact label="PAN">{p.pan}</Fact>
        <Fact label="State Name">{p.state}</Fact><Fact label="State Code">{code}</Fact>
        {extra.map(([l, t]) => <Fact key={l} label={l}>{t}</Fact>)}
      </div>
    </div>
  );
}

function Paper({ v }: { v: PurchaseInvoiceView }) {
  const m = v.money, t = v.totals;
  const carHire = Math.round((t.price + t.exHr + t.exKm) * 100) / 100;
  const cancelled = v.status !== "1";
  const sum: [string, string, boolean?][] = [
    ["Sub Total", inr(m.gross), true],
    ...(m.discount > 0 ? [["Discount", `-${inr(m.discount)}`]] as [string, string][] : []),
    ...(m.surcharge > 0 ? [["Surcharge", inr(m.surcharge)]] as [string, string][] : []),
    ...m.customRows.map((c) => [c.label, inr(c.amount)] as [string, string]),
    ["Taxable Amount", inr(m.taxable)],
    ...m.taxes.map((x) => [x.label, inr(x.amount)] as [string, string]),
    ...(m.notes !== 0 ? [[m.notes > 0 ? "Debit Note" : "Credit Note", inr(Math.abs(m.notes))]] as [string, string][] : []),
    ...(m.roundOff !== 0 ? [["Round Off", `${m.roundOff > 0 ? "" : "-"}${inr(Math.abs(m.roundOff))}`]] as [string, string][] : []),
    ["Total Invoice Value", inr(m.total), true],
    ...(m.tds ? [[m.tds.label, inr(m.tds.amount)]] as [string, string][] : []),
    ["Total Payable Amount", inr(m.payable), true],
  ];
  return (
    <div className="p-5 text-black print:p-0">
      <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } .purchase-sheet { font-size: 10.5px; } }`}</style>
      <div className="purchase-sheet relative">
        {cancelled && <span aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-hidden text-[7rem] font-black tracking-widest text-red-600/10 [transform:rotate(-20deg)]">CANCELLED</span>}
        {cancelled && <p className="mb-2 bg-red-600 px-3 py-1 text-center text-sm font-bold tracking-wide text-white">CANCELLED INVOICE{v.cancelledAt ? ` · ${showDate(v.cancelledAt.slice(0, 10))}` : ""}</p>}
        <h2 className="pb-4 pt-2 text-center text-[26px] font-extrabold uppercase tracking-wide">Purchase Invoice</h2>

        <div className={`grid border-2 ${EDGE} sm:grid-cols-2 sm:divide-x-2 sm:divide-black`}>
          <Party heading="To," p={v.to} phone={v.to.phones} extra={[["Invoice No", v.invoiceNo], ["Invoice Date", showDate(v.invoiceDate)]]} />
          <Party heading="From," p={v.from} phone={v.from.phone} extra={[["Supplier Invoice No", v.supplierInvoiceNo], ["Supplier Invoice Date", v.supplierInvoiceDate ? showDate(v.supplierInvoiceDate) : null]]} />
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className={`w-full min-w-[62rem] border-collapse border-x-2 border-b-2 ${EDGE} text-left`}>
            <thead>
              <tr>{["Sr.", "Booking No", "Passenger", "Vehicle Type", "Vehicle No.", "Duty Type", "S.Date", "T.Time", "T.km", "Price", "Ex. Hr Amt.", "Ex. Km Amt.", "Toll Tax", "Parking", "Driver Allowance", "Others", "Subtotal"].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {v.rows.map((r) => (
                <tr key={r.id} className="break-inside-avoid">
                  <td className={`${td} text-center`}>{r.sr}</td><td className={`${td} whitespace-nowrap`}>{r.bookingNo}</td><td className={`${td} uppercase`}>{r.passenger}</td>
                  <td className={`${td} uppercase`}>{r.vehicleType}</td><td className={td}>{r.vehicleNo}</td><td className={`${td} whitespace-nowrap`}>{r.dutyType}</td><td className={`${td} whitespace-nowrap`}>{showDate(r.startDate)}</td>
                  <td className={`${td} whitespace-nowrap`}>{r.usageHr}Hrs. : {r.usageMin} Min.</td><td className={`${td} whitespace-nowrap`}>{inr(r.usageKm).replace(/\.00$/, "")} KM</td>
                  <td className={num}>{inr(r.price)}</td><td className={num}>{inr(r.exHr)}</td><td className={num}>{inr(r.exKm)}</td><td className={num}>{inr(r.toll)}</td><td className={num}>{inr(r.parking)}</td>
                  <td className={num}>{inr(r.driverAllowance)}</td><td className={num}>{inr(r.others)}</td><td className={num}>{inr(r.subtotal)}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td colSpan={7} className={`${td} text-right`}>Total</td>
                <td className={`${td} whitespace-nowrap`}>{t.hr}Hrs. : {t.min} Min.</td><td className={`${td} whitespace-nowrap`}>{inr(t.km).replace(/\.00$/, "")} KM</td>
                <td className={td} /><td className={td} /><td className={td} />
                <td className={num}>{inr(t.toll)}</td><td className={num}>{inr(t.parking)}</td><td className={num}>{inr(t.driverAllowance)}</td><td className={num}>{inr(t.others)}</td><td className={num}>{inr(t.subtotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <table className={`mt-5 w-full break-inside-avoid border-collapse border-y-2 ${EDGE} text-[13px] print:mt-3 print:text-[11px]`}>
          <colgroup><col /><col className="w-[20%]" /><col className="w-[14%]" /></colgroup>
          <thead><tr className="bg-slate-100"><th colSpan={2} className={`border-b ${EDGE} px-2 py-2 print:py-1 text-left text-[14px] font-bold`}>Description</th><th className={`border-b ${EDGE} px-2 py-2 print:py-1 text-right text-[14px] font-bold`}>Amount</th></tr></thead>
          <tbody>
            {([["Total Car Hire Charges", carHire], ["Total Toll Tax Charges", t.toll], ["Total Parking Charges", t.parking], ["Total Others Charge", t.others], ["Total Driver Allowance", t.driverAllowance]] as [string, number][]).map(([l, a]) => (
              <tr key={l}><td colSpan={2} className={`border-b ${EDGE} px-2 py-2 print:py-1`}>{l}</td><td className={`border-b ${EDGE} px-2 py-2 print:py-1 text-right tabular-nums`}>{inr(a)}</td></tr>
            ))}
            <tr><td colSpan={2} className={`border-b-2 ${EDGE} px-2 py-2 print:py-1`}>Total Discount</td><td className={`border-b-2 ${EDGE} px-2 py-2 print:py-1 text-right tabular-nums`}>-{inr(m.discount)}</td></tr>
            {sum.map(([l, a, bold]) => (
              <tr key={l} className={bold ? "bg-slate-100 text-[15px] font-bold" : ""}>
                <td className={`border-b ${EDGE} ${bold ? "border-b-2" : ""}`} /><td className={`border-b ${EDGE} px-2 py-2 print:py-1 text-right ${bold ? "border-b-2" : ""}`}>{l}</td><td className={`border-b ${EDGE} px-2 py-2 print:py-1 text-right tabular-nums ${bold ? "border-b-2" : ""}`}>{a}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
