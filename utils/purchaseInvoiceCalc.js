/**
 * The money of a purchase invoice (the screen has the same arithmetic for its live totals; the server always works the saved figures out again).
 *   gross (sum of the duties' purchase value) - discount = taxable value
 *   GST (when the supplier's address has it on) = taxable x GST % ; split CGST + SGST for a supplier in the home state, otherwise IGST
 *   invoice value = taxable + GST rounded to whole rupees (round off)
 *   TDS (when the supplier's address has it on) = taxable x TDS %, whole rupees
 *   payable = invoice value - TDS
 */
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

module.exports = { price, invoiceNumber, round2 };
