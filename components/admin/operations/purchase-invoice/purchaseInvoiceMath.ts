import type { BookingBlock, Extra } from "@/lib/admin/salesInvoices";
import { type Edits, type Totals as SalesTotals, num, round2, totalsOf as salesTotalsOf } from "../invoice/invoiceMath";

export type Totals = SalesTotals & { tds: number };

/**
 * The money of a purchase invoice on the screen: the sales arithmetic (rows, discount, tax, notes, whole-rupee invoice value) plus the TDS row:
 * TDS = a percentage of the taxable value in whole rupees, taken off the invoice value to give the payable amount. Same rules as backend utils/purchaseInvoiceCalc.js.
 */
export function totalsOf(blocks: BookingBlock[], edits: Edits, extras: Extra[]): { totals: Totals; amounts: Map<string, number> } {
  const { totals, amounts } = salesTotalsOf(blocks, () => true, edits, extras.filter((x) => x.kind !== "tds"));
  let tds = 0;
  for (const x of extras) if (x.kind === "tds") { const a = Math.round((Math.max(totals.taxable, 0) * num(x.percent)) / 100); tds += a; amounts.set(x.uid, -a); }
  const payable = round2(totals.invoiceTotal - tds);
  const error = totals.error ?? (payable < 0 ? "The TDS is more than the invoice value." : undefined);
  return { totals: { ...totals, advance: 0, tds, payable, error }, amounts };
}
