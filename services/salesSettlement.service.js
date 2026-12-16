/**
 * Operations > Sales - Settlement.
 *   GET  /sales-settlements/options        billing companies, customers, divisions, cities
 *   GET  /sales-settlements/candidates     the unsettled receipts and unpaid invoices of one customer (the two lists the user ticks)
 *   GET  /sales-settlements                the settlement list (settled | cancelled | all) + totals
 *   GET  /sales-settlements/:id            one settlement with what it settled (view / print)
 *   GET  /sales-settlements/:id/activity
 *   POST /sales-settlements                create: receipts + TDS + adjustment are applied to the ticked invoices (oldest first, or the amounts given in `applied`);
 *                                          what is left on an invoice stays its outstanding balance (a part settlement)
 *   POST /sales-settlements/:id/cancel     the applied amounts go back to the invoices and the receipts are unsettled again
 * Amounts are always read from the database after the rows are locked; the browser only says WHICH invoices / receipts.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const List = require("../models/bookingList.model");
const Rc = require("../models/salesReceipt.model");
const St = require("../models/salesSettlement.model");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { financialYear } = require("../utils/invoiceCalc");
const Notify = require("./notify.service");
const { settlementPdf } = require("./salesSettlementPdf.service");

const C = config.salesSettlements;
const { str, posInt, fieldsError, isRealDate, today } = BookingService;
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const billingOf = (v) => config.salesInvoices.billingFrom.find((b) => b.value === str(v)) ?? null;
const customerScope = (req) => scopeFilter(req, "c.company_details_id");
const settlementScope = (req) => scopeFilter(req, "s.company_details_id");
const cents = (n) => Math.round((Number(n) + Number.EPSILON) * 100);
const money = (c) => c / 100;
const labelOf = (list, v) => list.find((x) => x.value === Number(v))?.label ?? "";
const decorate = (r) => ({ ...r, billingLabel: billingOf(r.billingFrom)?.label ?? "" });
const notFound = () => new AppError(404, "NOT_FOUND", "Settlement not found.");

async function options(req) {
  const [customers, divisions, cities] = await Promise.all([Rc.customers(customerScope(req)), Booking.divisionOptions(scopeFilter(req, "d.company_details_id")), List.cities()]);
  return {
    billingFrom: config.salesInvoices.billingFrom.map(({ value, label, code }) => ({ value, label, code })), customers, divisions, cities, today: today(),
    limits: { maxAmount: C.maxAmount, maxPicked: C.maxPicked, maxLength: C.maxLength },
  };
}

/** The company, customer (and the optional invoice filters) every call starts with. */
async function readParty(req, q, { filters }) {
  const e = {}, p = {};
  const bill = billingOf(q.billingFrom);
  if (!bill) e.billingFrom = "Choose the settlement company."; else p.bill = bill;
  const customer = posInt(q.customerId) ? await Rc.customerById(posInt(q.customerId), customerScope(req)) : null;
  if (!customer) e.customerId = "Choose the customer."; else p.customer = customer;
  p.divisionId = posInt(q.divisionId) || 0; p.cityId = posInt(q.cityId) || 0;
  if (filters) {
    for (const k of ["from", "to"]) { const v = str(q[k]); if (v) { if (isRealDate(v)) p[k] = v; else e[k] = "Enter a valid date."; } }
    if (p.from && p.to && p.to < p.from) e.to = "The to date is before the from date.";
  }
  if (p.divisionId && p.customer) {
    const d = await Booking.findDivision(p.divisionId, scopeFilter(req, "d.company_details_id"));
    if (!d || d.customerId !== p.customer.id) e.divisionId = "This division does not belong to the customer.";
  }
  if (Object.keys(e).length) throw fieldsError(e);
  return p;
}

/** GET /candidates : what can be settled for this company and customer. Receipts are all the customer's unsettled ones; invoices may be narrowed by division, city and date. */
async function candidates(req) {
  const p = await readParty(req, req.query ?? {}, { filters: true });
  const f = { customerId: p.customer.id, billingFrom: p.bill.value, divisionId: p.divisionId, cityId: p.cityId, from: p.from, to: p.to };
  const [receipts, invoices] = await Promise.all([St.receiptsOf(p.customer.id, p.bill.value, p.customer.branchId, C.maxRows + 1), St.invoicesOf(f, p.customer.branchId, C.maxRows + 1)]);
  return {
    receipts: receipts.slice(0, C.maxRows).map((r) => ({ ...r, paymentType: labelOf(config.salesReceipts.paymentTypes, r.paymentTypeId), paymentMode: labelOf(config.salesReceipts.paymentModes, r.paymentModeId) })),
    invoices: invoices.slice(0, C.maxRows), capped: receipts.length > C.maxRows || invoices.length > C.maxRows, max: C.maxRows,
  };
}

async function list(req) {
  const qy = req.query ?? {};
  const stage = ["settled", "cancelled", "all"].includes(qy.stage) ? qy.stage : "all";
  const f = { stage }, e = {};
  if (str(qy.billingFrom)) { const b = billingOf(qy.billingFrom); if (b) f.billingFrom = b.value; else e.billingFrom = "Choose the settlement company."; }
  f.customerId = posInt(qy.customerId) || 0;
  f.settlementNo = str(qy.settlementNo).slice(0, 40);
  for (const k of ["from", "to"]) { const v = str(qy[k]); if (v) { if (isRealDate(v)) f[k] = v; else e[k] = "Enter a valid date."; } }
  if (f.from && f.to && f.to < f.from) e.to = "The to date is before the from date.";
  if (Object.keys(e).length) throw fieldsError(e);
  const q = parseListQuery(qy, { sortable: St.LIST_SORTABLE, defaultSort: "settlementDate", defaultDir: "desc", searchable: St.LIST_SEARCHABLE });
  const { rows, total, sums } = await St.listPage(settlementScope(req), f, q);
  return { ...listResult(rows.map(decorate), total, q), sums, stage };
}

/** A list of ids from the body: whole numbers, no repeats. */
const idsOf = (raw) => [...new Set((Array.isArray(raw) ? raw : []).map(posInt).filter(Boolean))];
const amountOf = (raw, label, e, key) => {
  const t = str(String(raw ?? "")) || "0";
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) { e[key] = `Enter a valid ${label}.`; return 0; }
  if (cents(n) / 100 !== n) { e[key] = `The ${label} can have at most two decimals.`; return 0; }
  if (n > C.maxAmount) { e[key] = `The ${label} cannot be more than ${C.maxAmount.toLocaleString("en-IN")}.`; return 0; }
  return cents(n);
};

async function create(req) {
  const body = req.body ?? {};
  const p = await readParty(req, body, { filters: false });
  const e = {};
  const invoiceIds = idsOf(body.invoiceIds), receiptIds = idsOf(body.receiptIds);
  if (!invoiceIds.length) e.invoiceIds = "Tick at least one invoice to settle.";
  if (invoiceIds.length > C.maxPicked) e.invoiceIds = `At most ${C.maxPicked} invoices in one settlement.`;
  if (receiptIds.length > C.maxPicked) e.receiptIds = `At most ${C.maxPicked} receipts in one settlement.`;
  const tds = amountOf(body.tds, "TDS", e, "tds"), adjustment = amountOf(body.adjustment, "adjustment", e, "adjustment");
  const remarks = str(body.remarks);
  if (remarks.length > C.maxLength.remarks) e.remarks = `At most ${C.maxLength.remarks} characters.`;
  if (Object.keys(e).length) throw fieldsError(e);

  return withTransaction(async (tx) => {
    const branchId = p.customer.branchId;
    const invoices = await St.lockInvoices(invoiceIds, p.customer.id, p.bill.value, branchId, tx);
    const receipts = receiptIds.length ? await St.lockReceipts(receiptIds, p.customer.id, p.bill.value, branchId, tx) : [];
    if (invoices.length !== invoiceIds.length || receipts.length !== receiptIds.length) throw new AppError(409, "NOT_SETTLEABLE", "Some of the ticked invoices or receipts changed meanwhile (settled, cancelled or edited). Search again.");
    const rec = receipts.reduce((t, x) => t + cents(x.amount), 0);
    const money_ = rec + tds + adjustment; // what is applied to the invoices
    if (money_ <= 0) throw fieldsError({ adjustment: "Tick receipts, or enter TDS or an adjustment: there is nothing to settle." });
    const balance = invoices.reduce((t, x) => t + cents(x.amount), 0);
    if (money_ > balance) throw fieldsError({ adjustment: `Receipts + TDS + adjustment (₹ ${money(money_).toFixed(2)}) are more than the balance of the ticked invoices (₹ ${money(balance).toFixed(2)}). Tick more invoices or reduce the amounts.` });
    // the share of each invoice: the amounts typed on the screen, or oldest first
    const ordered = [...invoices].sort((a, b) => (a.docDate < b.docDate ? -1 : a.docDate > b.docDate ? 1 : a.id - b.id));
    const share = new Map();
    if (body.applied && typeof body.applied === "object") {
      const ae = {};
      for (const x of ordered) {
        const raw = body.applied[x.id] ?? body.applied[String(x.id)];
        const c = raw === undefined ? NaN : amountOf(raw, `amount for ${x.docNo}`, ae, `applied_${x.id}`);
        if (Number.isNaN(c)) { ae[`applied_${x.id}`] = ae[`applied_${x.id}`] || `Enter the amount for ${x.docNo}.`; continue; }
        if (c > cents(x.amount)) ae[`applied_${x.id}`] = `More than the balance of ${x.docNo} (₹ ${x.amount.toFixed(2)}).`;
        share.set(x.id, c);
      }
      if (Object.keys(ae).length) throw fieldsError(ae);
      const sum = [...share.values()].reduce((t, v) => t + v, 0);
      if (sum !== money_) throw fieldsError({ adjustment: `The amounts applied to the invoices (₹ ${money(sum).toFixed(2)}) must equal receipts + TDS + adjustment (₹ ${money(money_).toFixed(2)}).` });
    } else {
      let left = money_;
      for (const x of ordered) { const c = Math.min(left, cents(x.amount)); share.set(x.id, c); left -= c; }
    }
    const applied = ordered.filter((x) => share.get(x.id) > 0).map((x) => ({ ...x, applied: money(share.get(x.id)) }));
    const inv = applied.reduce((t, x) => t + cents(x.amount), 0); // balance of the invoices taken in (before)
    const date = today(), fy = financialYear(date);
    await St.lockNumbers(tx);
    const seq = (await St.lastSequence(p.bill.value, fy, tx)) + 1;
    const settlementNo = `S${p.bill.code}${fy}${String(seq).padStart(C.numberDigits, "0")}`;
    const id = await St.insert({
      company_details_id: branchId, billing_from: p.bill.value, financial_year: fy, settlement_seq: seq, settlement_no: settlementNo, settlement_date: date, company_customer_details_id: p.customer.id,
      company_customer_division_details_id: p.divisionId, city_id: p.cityId, invoice_value: money(inv), receipt_value: money(rec), tds: money(tds), adjustment: money(adjustment), remarks, create_by: employeeOf(req),
    }, tx);
    for (const x of applied) await St.insertItem(id, "invoice", x, tx);
    for (const x of receipts) await St.insertItem(id, "receipt", x, tx);
    if ((await St.settleInvoices(applied, tx)) !== applied.length || (await St.settleReceipts(id, receiptIds, tx)) !== receipts.length) throw new AppError(409, "NOT_SETTLEABLE", "Some of the ticked invoices or receipts changed meanwhile. Search again.");
    await St.addActivity(id, C.activity.created, employeeOf(req), tx);
    return { id, settlementNo, invoices: applied.length, receipts: receipts.length, invoiceValue: money(inv), applied: money(money_), outstanding: money(inv - money_) };
  });
}

async function cancel(req, id) {
  const done = await withTransaction(async (tx) => {
    const r = await St.cancel(id, settlementScope(req), employeeOf(req), tx);
    if (!r) return null;
    await St.addActivity(id, C.activity.cancelled, employeeOf(req), tx);
    return r;
  });
  if (!done) throw new AppError(409, "NOT_CANCELLABLE", "This settlement was not found or is already cancelled.");
  return { id, settlementNo: done.settlementNo };
}

async function view(req, id) {
  const s = await St.byId(id, settlementScope(req));
  if (!s) throw notFound();
  await St.addActivity(id, C.activity.viewed, employeeOf(req));
  const company = billingOf(s.billingFrom);
  return { ...decorate(s), company: company?.company ?? null, billingName: company?.company?.name ?? "" };
}

async function activity(req, id) {
  const s = await St.byId(id, settlementScope(req));
  if (!s) throw notFound();
  return { settlementNo: s.settlementNo, rows: await St.activityOf(id) };
}

/** A settlement with the company's printed details (nothing is recorded). */
async function load(req, id) {
  const s = await St.byId(id, settlementScope(req));
  if (!s) throw notFound();
  const company = billingOf(s.billingFrom);
  return { ...decorate(s), company: company?.company ?? null, billingName: company?.company?.name ?? "" };
}

/** GET /:id/pdf : the settlement statement as a PDF file. */
async function pdf(req, id) {
  const s = await load(req, id);
  const buffer = await settlementPdf(s);
  await St.addActivity(id, C.activity.downloaded, employeeOf(req));
  return { buffer, name: `${s.settlementNo}.pdf` };
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
const showDate = (d) => (d ? d.split("-").reverse().join("-") : "");
const applied = (s) => money(cents(s.receiptValue) + cents(s.tds) + cents(s.adjustment));

/** GET /:id/email : the words the email starts with and the address saved for the customer. */
async function emailDefaults(req, id) {
  const s = await load(req, id);
  if (s.status === "2") throw new AppError(409, "NOT_EMAILABLE", "A cancelled settlement cannot be emailed.");
  const known = await St.customerEmail(s.customerId);
  const company = s.company?.name || s.billingName;
  return {
    settlementNo: s.settlementNo, to: known ? [known.toLowerCase()] : [], subject: `Settlement statement ${s.settlementNo} from ${company}`,
    message: `Dear ${s.customer},\n\nPlease find attached the settlement statement ${s.settlementNo} dated ${showDate(s.settlementDate)}: Rs ${applied(s).toFixed(2)} was applied to your invoice(s)${s.outstanding > 0 ? `, and Rs ${s.outstanding.toFixed(2)} remains outstanding` : ""}.\n\nRegards,\n${company}`,
    limits: C.email,
  };
}

/** POST /:id/email {to: [..], subject, message}: the PDF goes to the addresses (SIMULATED until an email service is connected: see notify.service.js). */
async function email(req, id) {
  const b = req.body ?? {};
  const s = await load(req, id);
  if (s.status === "2") throw new AppError(409, "NOT_EMAILABLE", "A cancelled settlement cannot be emailed.");
  const e = {};
  const raw = Array.isArray(b.to) ? b.to : str(b.to).split(/[,;\s]+/);
  const to = [...new Set(raw.map((x) => str(x).toLowerCase()).filter(Boolean))];
  if (!to.length) e.to = "Enter at least one email address.";
  else if (to.length > C.email.maxRecipients) e.to = `At most ${C.email.maxRecipients} addresses.`;
  else { const bad = to.find((x) => !EMAIL.test(x)); if (bad) e.to = `"${bad}" is not a valid email address.`; }
  const subject = str(b.subject), message = str(b.message);
  if (!subject) e.subject = "Enter the subject."; else if (subject.length > C.email.maxSubject) e.subject = `At most ${C.email.maxSubject} characters.`;
  if (message.length > C.email.maxMessage) e.message = `At most ${C.email.maxMessage} characters.`;
  if (Object.keys(e).length) throw fieldsError(e);
  const attachment = { filename: `${s.settlementNo}.pdf`, content: await settlementPdf(s) };
  let simulated = false;
  for (const addr of to) { const d = await Notify.deliver("email", addr, `${subject}\n\n${message}`, { attachments: [attachment] }); if (!d.ok) throw new AppError(502, "EMAIL_FAILED", `The email to ${addr} could not be sent.`); simulated = simulated || d.simulated; }
  await St.addActivity(id, simulated ? `Settlement email recorded, NOT sent (no email service connected yet): ${to.join(", ")}` : `${C.activity.emailed} ${to.join(", ")}`, employeeOf(req));
  return { sent: to.length, simulated };
}

module.exports = { options, candidates, list, create, cancel, view, activity, pdf, emailDefaults, email };
