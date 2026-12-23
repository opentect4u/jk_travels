/**
 * The money of a purchase invoice (the screen has the same arithmetic for its live totals; the server always works the saved figures out again).
 *   gross (sum of the duties' purchase value) - discount = taxable value
 *   GST (when the supplier's address has it on) = taxable x GST % ; split CGST + SGST for a supplier in the home state, otherwise IGST
 *   invoice value = taxable + GST rounded to whole rupees (round off)
 *   TDS (when the supplier's address has it on) = taxable x TDS %, whole rupees
 *   payable = invoice value - TDS
 */
const { price: salesPrice } = require("./invoiceCalc");
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** { gross, discount, gstApplicable, gstPer, tdsApplicable, tdsPer, stateCode, homeStateCode } -> the totals, or { error } */
function price({ gross, discount = 0, gstApplicable, gstPer = 0, tdsApplicable, tdsPer = 0, stateCode, homeStateCode }) {
  gross = round2(Number(gross) || 0); discount = round2(Number(discount) || 0);
  if (discount < 0) return { error: "The discount cannot be negative." };
  if (discount > gross) return { error: "The discount cannot be more than the invoice value." };
  const taxable = round2(gross - discount);
  const gst = gstApplicable ? round2((taxable * (Number(gstPer) || 0)) / 100) : 0;
  const split = Number(stateCode) === Number(homeStateCode);
  const cgst = split ? round2(gst / 2) : 0;
  const sgst = split ? round2(gst - cgst) : 0;
  const igst = split ? 0 : gst;
  const afterTax = round2(taxable + gst);
  const invoiceTotal = Math.round(afterTax);
  const tds = tdsApplicable ? Math.round((taxable * (Number(tdsPer) || 0)) / 100) : 0;
  return { totals: { gross, discount, taxable, gst, cgst, sgst, igst, roundOff: round2(invoiceTotal - afterTax), invoiceTotal, tds, payable: invoiceTotal - tds } };
}

/** "PJKT" + "2627" + 493 -> PJKT262700000493 */
const invoiceNumber = (prefix, fy, seq, digits) => `${prefix}${fy}${String(seq).padStart(digits, "0")}`;

/**
 * The invoice built from rows (the sales invoice rules, utils/invoiceCalc.js: rows carry amounts, discount / surcharge, tax on the taxable value, credit / debit notes, round off to whole rupees)
 * plus TDS: a "tds" line is `percent` of the taxable value in whole rupees, taken off the payable amount only.
 * lines -> { lines (with final signed amounts), totals: { ..., tds, payable } } or { error: { message } }.
 */
function priceLines(lines) {
  const r = salesPrice(lines);
  if (r.error) return r;
  let tds = 0;
  r.lines.forEach((l) => {
    if (l.kind !== "tds") return;
    const a = Math.round((r.totals.taxable * (Number(l.percent) || 0)) / 100);
    l.amount = -a; tds += a;
  });
  const payable = round2(r.totals.invoiceTotal - tds);
  if (payable < 0) return { error: { message: "The TDS is more than the invoice value." } };
  return { lines: r.lines, totals: { ...r.totals, tds, payable } };
}

module.exports = { price, priceLines, invoiceNumber, round2 };
