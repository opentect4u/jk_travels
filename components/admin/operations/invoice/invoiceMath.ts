import type { Address, BookingBlock, Extra, InvoiceOptions } from "@/lib/admin/salesInvoices";

/** The arithmetic of the invoice screen. The server (backend utils/invoiceCalc.js) works the saved figures out again with the same rules. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const num = (s: string | number | undefined) => { const n = Number(s); return Number.isFinite(n) ? n : 0; };
export const inr = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const showDate = (s: string) => (s ? s.split("-").reverse().join("-") : "");

/** What the user typed in one booking row (strings, so a half-typed number is kept as typed). */
export type RowEdit = { rate?: string; qty?: string; amount?: string };
export type Edits = Record<number, Record<string, RowEdit>>;

export const rowRate = (b: BookingBlock, key: string, edits: Edits) => edits[b.id]?.[key]?.rate ?? String(b.rows.find((r) => r.key === key)?.rate ?? 0);
export const rowQty = (b: BookingBlock, key: string, edits: Edits) => edits[b.id]?.[key]?.qty ?? String(b.rows.find((r) => r.key === key)?.qty ?? 0);
export const rowAmountText = (b: BookingBlock, key: string, edits: Edits) => edits[b.id]?.[key]?.amount ?? String(b.rows.find((r) => r.key === key)?.amount ?? 0);

/** The (signed) amount of one row with the user's edits. */
export function rowAmount(b: BookingBlock, key: string, edits: Edits): number {
  const r = b.rows.find((x) => x.key === key);
  if (!r) return 0;
  return r.sign * (r.mode === "rateQty" ? round2(num(rowRate(b, key, edits)) * num(rowQty(b, key, edits))) : round2(num(rowAmountText(b, key, edits))));
}
export const blockTotal = (b: BookingBlock, edits: Edits) => round2(b.rows.reduce((t, r) => t + rowAmount(b, r.key, edits), 0));

export interface Totals { grossTaxable: number; nonTaxable: number; discount: number; surcharge: number; taxable: number; tax: number; notes: number; advance: number; roundOff: number; invoiceTotal: number; payable: number; error?: string }
export interface ExtraAmount { uid: string; amount: number }

/** Every extra row's own amount + the totals. */
export function totalsOf(blocks: BookingBlock[], taxableOf: (id: number) => boolean, edits: Edits, extras: Extra[]): { totals: Totals; amounts: Map<string, number> } {
  let gross = 0, non = 0;
  for (const b of blocks) { const t = blockTotal(b, edits); if (taxableOf(b.id)) gross += t; else non += t; }
  for (const x of extras) if (x.kind === "custom") { const a = round2(num(x.rate) * num(x.qty)); if (x.taxable) gross += a; else non += a; }
  gross = round2(gross); non = round2(non);
  const amounts = new Map<string, number>();
  let discount = 0, surcharge = 0;
  for (const x of extras) {
    if (x.kind === "custom") amounts.set(x.uid, round2(num(x.rate) * num(x.qty)));
    if (x.kind === "discount" || x.kind === "surcharge") {
      const v = x.mode === "percent" ? round2((gross * num(x.value)) / 100) : round2(num(x.value));
      if (x.kind === "discount") { discount += v; amounts.set(x.uid, -v); } else { surcharge += v; amounts.set(x.uid, v); }
    }
  }
  discount = round2(discount); surcharge = round2(surcharge);
  const taxable = round2(gross - discount + surcharge);
  let tax = 0, notes = 0, advance = 0;
  for (const x of extras) {
    if (x.kind === "tax") { const a = round2((Math.max(taxable, 0) * num(x.percent)) / 100); tax += a; amounts.set(x.uid, a); }
    if (x.kind === "debit") { notes += round2(num(x.value)); amounts.set(x.uid, round2(num(x.value))); }
    if (x.kind === "credit") { notes -= round2(num(x.value)); amounts.set(x.uid, -round2(num(x.value))); }
    if (x.kind === "advance") { advance += round2(num(x.value)); amounts.set(x.uid, -round2(num(x.value))); }
  }
  tax = round2(tax); notes = round2(notes); advance = round2(advance);
  const exact = round2(taxable + non + tax + notes);
  const invoiceTotal = Math.round(exact);
  const payable = round2(invoiceTotal - advance);
  const error = taxable < 0 ? "The discount is more than the taxable value." : invoiceTotal < 0 ? "The credit notes are more than the invoice value." : payable < 0 ? "The advances are more than the invoice value." : undefined;
  return { totals: { grossTaxable: gross, nonTaxable: non, discount, surcharge, taxable, tax, notes, advance, roundOff: round2(invoiceTotal - exact), invoiceTotal, payable, error }, amounts };
}

/**
 * The taxes of a sales invoice come from the bill-to address (the server decides the same way): GST applicable = No, or no address: nothing is taxable and no tax is added
 * (the invoice carries the reverse charge narration); in West Bengal CGST + SGST; any other state IGST.
 */
export function gstPlan(address: Address | null, o: Pick<InvoiceOptions, "gstPresets" | "homeState">): { applicable: boolean; taxes: Extra[] } {
  if (!address || address.gstApplicable !== "1") return { applicable: false, taxes: [] };
  const home = (address.state ?? "").trim().toLowerCase() === o.homeState.trim().toLowerCase();
  const preset = o.gstPresets.find((p) => p.key === (home ? "gst" : "igst"));
  return { applicable: true, taxes: (preset?.taxes ?? []).map(([name, pct]) => ({ uid: `auto-${name}`, kind: "tax" as const, description: name, rate: "", qty: "1", taxable: true, mode: "amount" as const, value: "", percent: String(pct), auto: true })) };
}
/** The extra rows as they print: the user's rows, the automatic taxes, then credit / debit notes and advances. */
export function withTaxes(extras: Extra[], taxes: Extra[]): Extra[] {
  const last = (x: Extra) => x.kind === "credit" || x.kind === "debit" || x.kind === "advance";
  return [...extras.filter((x) => !last(x)), ...taxes, ...extras.filter(last)];
}

/** The amount in words for rupees ("Rupees One Thousand Two Hundred Only"), Indian grouping. */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const below100 = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`);
const below1000 = (n: number) => (n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${below100(n % 100)}` : ""}` : below100(n));
export function inWords(n: number): string {
  if (n <= 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7), lakh = Math.floor((n % 1e7) / 1e5), thousand = Math.floor((n % 1e5) / 1e3), rest = n % 1e3;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  return parts.join(" ");
}
