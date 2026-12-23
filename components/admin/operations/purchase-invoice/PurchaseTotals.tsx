"use client";

import type { Extra } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";
import { inWords, inr } from "../invoice/invoiceMath";
import type { Totals } from "./purchaseInvoiceMath";

const Row = ({ label, value, strong, negative, big }: { label: string; value: number; strong?: boolean; negative?: boolean; big?: boolean }) => (
  <div className={cn("flex items-baseline justify-between gap-6 px-5 py-2.5", strong && "bg-white", big && "py-3.5")}>
    <dt className={cn("text-sm", strong ? "font-bold text-slate-900" : "font-medium text-slate-600", big && "text-base")}>{label}</dt>
    <dd className={cn("tabular-nums", strong ? "font-bold text-slate-900" : "font-semibold text-slate-800", negative && value > 0 && "text-red-600", big && "text-xl")}>{negative && value > 0 ? "− " : ""}₹ {inr(value)}</dd>
  </div>
);

/** The sums under the table (taxable, discount, taxes, total invoice value, TDS, payable), worked out from every row above. */
export function PurchaseTotals({ totals: t, extras, amounts }: { totals: Totals; extras: Extra[]; amounts: Map<string, number> }) {
  return (
    <div className="ml-auto w-full max-w-xl overflow-hidden rounded-2xl bg-slate-100/70 ring-1 ring-slate-200">
      <dl className="divide-y divide-slate-200">
        <Row label="Taxable sub total" value={t.grossTaxable} />
        {t.nonTaxable > 0 && <Row label="Non-taxable sub total" value={t.nonTaxable} />}
        {t.discount > 0 && <Row label="Less: discount" value={t.discount} negative />}
        {t.surcharge > 0 && <Row label="Add: surcharge" value={t.surcharge} />}
        {(t.discount > 0 || t.surcharge > 0) && <Row label="Taxable value" value={t.taxable} />}
        {extras.filter((x) => x.kind === "tax").map((x) => <Row key={x.uid} label={`${x.description || "Tax"} @ ${x.percent || 0}%`} value={amounts.get(x.uid) ?? 0} />)}
        {t.notes !== 0 && <Row label={t.notes > 0 ? "Debit notes" : "Credit notes"} value={Math.abs(t.notes)} negative={t.notes < 0} />}
        {t.roundOff !== 0 && <Row label="Round off" value={Math.abs(t.roundOff)} negative={t.roundOff < 0} />}
        <Row label="Total invoice value" value={t.invoiceTotal} strong big />
        {t.tds > 0 && <Row label="Less: TDS" value={t.tds} negative />}
        <Row label="Total payable amount" value={t.payable} strong />
      </dl>
      <p className="border-t border-slate-200 bg-white px-5 py-3 text-xs text-slate-600"><span className="font-semibold">In words:</span> Rupees {inWords(t.payable)} only</p>
    </div>
  );
}
