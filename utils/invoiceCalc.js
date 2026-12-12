/**
 * The money of a sales invoice. Shared rules (the screen has the same arithmetic for its live totals; the server always works the saved figures out again):
 *   - rows that carry an amount: booking rows (+ their sub rows) and custom rows. Each is taxable or not.
 *   - discount / surcharge: an amount or a percent of the taxable rows; they change the taxable value.
 *   - tax: a percent of the taxable value (after discounts and surcharges).
 *   - debit note (+) / credit note (-): applied after tax.   - advance (-): taken off the payable amount only.
 *   - the invoice value is rounded to whole rupees (round off line).
 * A line looks like { kind, amount?, mode?, value?, percent?, taxable? } and comes back with its final signed `amount`.
 */
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const CARRIES_AMOUNT = new Set(["booking", "extra", "custom"]);

/** lines -> { lines (with amount), totals } or { error: { index, message } } */
function price(lines) {
  let gross = 0, nonTaxable = 0;
  for (const l of lines) {
    if (!CARRIES_AMOUNT.has(l.kind)) continue;
    const a = round2(Number(l.amount) || 0);
    if (l.taxable === false) nonTaxable += a; else gross += a;
  }
  gross = round2(gross); nonTaxable = round2(nonTaxable);

  const out = lines.map((l) => ({ ...l }));
  let discount = 0, surcharge = 0;
  out.forEach((l) => {
    if (l.kind !== "discount" && l.kind !== "surcharge") return;
    const v = l.mode === "percent" ? round2((gross * (Number(l.value) || 0)) / 100) : round2(Number(l.value) || 0);
    l.percent = l.mode === "percent" ? Number(l.value) || 0 : null;
    if (l.kind === "discount") { l.amount = -v; discount += v; } else { l.amount = v; surcharge += v; }
  });
  discount = round2(discount); surcharge = round2(surcharge);
  const taxable = round2(gross - discount + surcharge);
  if (taxable < 0) return { error: { message: "The discount is more than the taxable value." } };

  let tax = 0;
  out.forEach((l) => { if (l.kind === "tax") { l.amount = round2((taxable * (Number(l.percent) || 0)) / 100); tax += l.amount; } });
  tax = round2(tax);

  let notes = 0, advance = 0;
  out.forEach((l) => {
    if (l.kind === "debit") { l.amount = round2(Number(l.value) || 0); notes += l.amount; }
    else if (l.kind === "credit") { l.amount = -round2(Number(l.value) || 0); notes += l.amount; }
    else if (l.kind === "advance") { l.amount = -round2(Number(l.value) || 0); advance += -l.amount; }
    else if (l.kind === "note") l.amount = 0;
  });
  notes = round2(notes); advance = round2(advance);

  const exact = round2(taxable + nonTaxable + tax + notes);
  const invoiceTotal = Math.round(exact);
  if (invoiceTotal < 0) return { error: { message: "The credit notes are more than the invoice value." } };
  const payable = round2(invoiceTotal - advance);
  if (payable < 0) return { error: { message: "The advances are more than the invoice value." } };
  return { lines: out, totals: { grossTaxable: gross, nonTaxable, discount, surcharge, taxable, tax, notes, advance, roundOff: round2(invoiceTotal - exact), invoiceTotal, payable } };
}

/** The financial year (April - March) of a "YYYY-MM-DD" date as the legacy numbers show it: 2026-12-12 -> "2627". */
function financialYear(date) {
  const [y, m] = date.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}

const invoiceNumber = (code, fy, seq, digits) => `${code}${fy}${String(seq).padStart(digits, "0")}`;

module.exports = { round2, price, financialYear, invoiceNumber };
