/** The money of a purchase invoice: the same arithmetic as backend utils/purchaseInvoiceCalc.js (the server always works the saved figures out again). */
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface Totals { gross: number; discount: number; taxable: number; gst: number; cgst: number; sgst: number; igst: number; roundOff: number; invoiceTotal: number; tds: number; payable: number; error?: string }

export function priceOf(a: { gross: number; discount: number; gstApplicable: boolean; gstPer: number; tdsApplicable: boolean; tdsPer: number; stateCode: string | null; homeStateCode: number }): Totals {
  const gross = round2(a.gross), discount = round2(a.discount);
  const none = { gross, discount: 0, taxable: gross, gst: 0, cgst: 0, sgst: 0, igst: 0, roundOff: 0, invoiceTotal: Math.round(gross), tds: 0, payable: Math.round(gross) };
  if (discount > gross) return { ...none, error: "The discount cannot be more than the invoice value." };
  const taxable = round2(gross - discount);
  const gst = a.gstApplicable ? round2((taxable * a.gstPer) / 100) : 0;
  const split = Number(a.stateCode) === a.homeStateCode;
  const cgst = split ? round2(gst / 2) : 0;
  const sgst = split ? round2(gst - cgst) : 0;
  const afterTax = round2(taxable + gst);
  const invoiceTotal = Math.round(afterTax);
  const tds = a.tdsApplicable ? Math.round((taxable * a.tdsPer) / 100) : 0;
  return { gross, discount, taxable, gst, cgst, sgst, igst: split ? 0 : gst, roundOff: round2(invoiceTotal - afterTax), invoiceTotal, tds, payable: invoiceTotal - tds };
}
