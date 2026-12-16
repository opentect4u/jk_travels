/**
 * Operations > Sales - Receipts.
 *   GET  /sales-receipts/options            billing companies, customers, banks (per branch), payment types / modes
 *   GET  /sales-receipts?stage=...          the receipt list (unsettled | settled | cancelled | all) + totals
 *   GET  /sales-receipts/:id                one receipt (view / print)
 *   GET  /sales-receipts/:id/activity       what happened to it
 *   GET  /sales-receipts/:id/file           its attachment
 *   POST /sales-receipts                    add (multipart: fields + optional attachment)
 *   POST /sales-receipts/:id/edit           edit an unsettled receipt
 *   POST /sales-receipts/:id/cancel         cancel an unsettled receipt
 * The server checks everything again (customer and bank belong together, cheque / transaction details for non-cash, whole numbering under one lock).
 */
const config = require("../config");
const Rc = require("../models/salesReceipt.model");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { financialYear } = require("../utils/invoiceCalc");
const { stores } = require("../middleware/uploadSalesReceiptFiles");
const Notify = require("./notify.service");
const { receiptPdf } = require("./salesReceiptPdf.service");

const C = config.salesReceipts;
const { str, posInt, fieldsError, isRealDate, today } = BookingService;
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const billingOf = (v) => config.salesInvoices.billingFrom.find((b) => b.value === str(v)) ?? null;
const labelOf = (list, v) => list.find((x) => x.value === Number(v))?.label ?? "";
const customerScope = (req) => scopeFilter(req, "c.company_details_id");
const receiptScope = (req) => scopeFilter(req, "r.company_details_id");
const decorate = (r) => ({ ...r, billingLabel: billingOf(r.billingFrom)?.label ?? "", paymentType: labelOf(C.paymentTypes, r.paymentTypeId), paymentMode: labelOf(C.paymentModes, r.paymentModeId) });

async function options(req) {
  const customers = await Rc.customers(customerScope(req));
  const branchIds = [...new Set(customers.map((c) => c.branchId))];
  const banks = branchIds.length ? await Rc.banks(branchIds) : [];
  return {
    billingFrom: config.salesInvoices.billingFrom.map(({ value, label, code }) => ({ value, label, code })),
    customers, banks, paymentTypes: C.paymentTypes, paymentModes: C.paymentModes, cashModeId: C.cashModeId, today: today(),
    limits: { maxAmount: C.maxAmount, maxLength: C.maxLength },
  };
}

async function list(req) {
  const qy = req.query ?? {};
  const stage = ["unsettled", "settled", "cancelled", "all"].includes(qy.stage) ? qy.stage : "unsettled";
  const f = { stage }, e = {};
  if (str(qy.billingFrom)) { const b = billingOf(qy.billingFrom); if (b) f.billingFrom = b.value; else e.billingFrom = "Choose the receipt company."; }
  f.customerId = posInt(qy.customerId) || 0;
  f.receiptNo = str(qy.receiptNo).slice(0, 40);
  for (const k of ["from", "to"]) { const v = str(qy[k]); if (v) { if (isRealDate(v)) f[k] = v; else e[k] = "Enter a valid date."; } }
  if (f.from && f.to && f.to < f.from) e.to = "The to date is before the from date.";
  if (Object.keys(e).length) throw fieldsError(e);
  const q = parseListQuery(qy, { sortable: Rc.LIST_SORTABLE, defaultSort: "receiptDate", defaultDir: "desc", searchable: Rc.LIST_SEARCHABLE });
  const { rows, total, sums } = await Rc.listPage(receiptScope(req), f, q);
  return { ...listResult(rows.map(decorate), total, q), sums, stage };
}

/** The fields of the form, checked. `fixed` = the receipt being edited (its company and customer cannot change). */
async function readForm(req, fixed) {
  const b = req.body ?? {};
  const e = {}, v = {};
  let branchId = fixed?.branchId;
  if (!fixed) {
    const bill = billingOf(b.billingFrom);
    if (!bill) e.billingFrom = "Choose the receipt company."; else v.bill = bill;
    const customer = posInt(b.customerId) ? await Rc.customerById(posInt(b.customerId), customerScope(req)) : null;
    if (!customer) e.customerId = "Choose the customer."; else if (!customer.active) e.customerId = "This customer is not active."; else { v.customer = customer; branchId = customer.branchId; }
  }
  const date = str(b.receiptDate);
  if (!isRealDate(date)) e.receiptDate = "Enter the received date."; else if (date > today()) e.receiptDate = "The received date cannot be in the future."; else v.receipt_date = date;
  const type = Number(b.paymentTypeId), mode = Number(b.paymentModeId);
  if (!C.paymentTypes.some((t) => t.value === type)) e.paymentTypeId = "Choose the payment type."; else v.payment_type_id = type;
  if (!C.paymentModes.some((m) => m.value === mode)) e.paymentModeId = "Choose the payment mode."; else v.payment_mode_id = mode;
  const amount = Number(str(b.amount));
  if (!str(b.amount) || !Number.isFinite(amount) || amount <= 0) e.amount = "Enter the amount received.";
  else if (Math.round(amount * 100) / 100 !== amount) e.amount = "The amount can have at most two decimals.";
  else if (amount > C.maxAmount) e.amount = `The amount cannot be more than ${C.maxAmount.toLocaleString("en-IN")}.`;
  else v.amount = amount;
  v.remarks = str(b.remarks);
  if (v.remarks.length > C.maxLength.remarks) e.remarks = `At most ${C.maxLength.remarks} characters.`;
  // cheque / transaction details: cash has none, every other mode needs all three
  v.chq_txn_no = ""; v.chq_txn_date = null; v.bank_details_id = 0;
  if (mode && mode !== C.cashModeId && C.paymentModes.some((m) => m.value === mode)) {
    v.chq_txn_no = str(b.chqTxnNo);
    if (!v.chq_txn_no) e.chqTxnNo = "Enter the cheque / transaction number."; else if (v.chq_txn_no.length > C.maxLength.chqTxnNo) e.chqTxnNo = `At most ${C.maxLength.chqTxnNo} characters.`;
    const cd = str(b.chqTxnDate);
    if (!isRealDate(cd)) e.chqTxnDate = "Enter the cheque / transaction date."; else v.chq_txn_date = cd;
    const bank = posInt(b.bankId) && branchId ? await Rc.bankOfBranch(posInt(b.bankId), branchId) : null;
    if (!bank) e.bankId = "Choose the bank the money came to."; else v.bank_details_id = bank.id;
  }
  if (Object.keys(e).length) throw fieldsError(e);
  v.branchId = branchId;
  return v;
}

/** Remove the uploaded file again when the request fails after the upload. */
const dropUpload = (req) => stores.attachment.removeFiles(req.files?.attachment?.[0]?.filename);
async function checkedUpload(req) {
  const f = req.files?.attachment?.[0];
  if (f && !(await stores.attachment.hasValidSignature(f.filename))) throw fieldsError({ attachment: "This file is not a valid PDF / image." });
  return f?.filename ?? "";
}

async function create(req) {
  try {
    const v = await readForm(req, null);
    const fileName = await checkedUpload(req);
    const fy = financialYear(v.receipt_date);
    return await withTransaction(async (tx) => {
      await Rc.lockNumbers(tx);
      const seq = (await Rc.lastSequence(v.bill.value, fy, tx)) + 1;
      const receiptNo = `M${v.bill.code}${fy}${String(seq).padStart(C.numberDigits, "0")}`;
      const id = await Rc.insert({ ...v, company_details_id: v.branchId, billing_from: v.bill.value, financial_year: fy, receipt_seq: seq, receipt_no: receiptNo, company_customer_details_id: v.customer.id, attachment: fileName, create_by: employeeOf(req) }, tx);
      await Rc.addActivity(id, C.activity.created, employeeOf(req), tx);
      return { id, receiptNo, amount: v.amount };
    });
  } catch (err) { await dropUpload(req); throw err; }
}

const notFound = () => new AppError(404, "NOT_FOUND", "Receipt not found.");
const mustBeOpen = (r) => { if (r.status !== "1") throw new AppError(409, "NOT_EDITABLE", r.status === "3" ? "This receipt is cancelled." : "This receipt is settled and cannot be changed."); };

async function update(req, id) {
  try {
    const old = await Rc.byId(id, receiptScope(req));
    if (!old) throw notFound();
    mustBeOpen(old);
    const v = await readForm(req, old);
    const upload = await checkedUpload(req);
    const keep = str(req.body?.removeAttachment) === "1" ? "" : old.attachmentFile;
    const attachment = upload || keep;
    await withTransaction(async (tx) => {
      const cur = await Rc.byId(id, receiptScope(req), tx, true);
      if (!cur) throw notFound();
      mustBeOpen(cur);
      if (!(await Rc.update(id, { ...v, attachment }, employeeOf(req), tx))) throw new AppError(409, "NOT_EDITABLE", "This receipt can no longer be changed.");
      await Rc.addActivity(id, C.activity.edited, employeeOf(req), tx);
    });
    if (old.attachmentFile && old.attachmentFile !== attachment) await stores.attachment.removeFiles(old.attachmentFile);
    return { id, receiptNo: old.receiptNo };
  } catch (err) { await dropUpload(req); throw err; }
}

async function cancel(req, id) {
  const done = await withTransaction(async (tx) => {
    const r = await Rc.byId(id, receiptScope(req), tx, true);
    if (!r || r.status !== "1") return null;
    await Rc.cancel(id, employeeOf(req), tx);
    await Rc.addActivity(id, C.activity.cancelled, employeeOf(req), tx);
    return r;
  });
  if (!done) throw new AppError(409, "NOT_CANCELLABLE", "This receipt was not found, is already cancelled, or is settled (a settled receipt cannot be cancelled).");
  return { id, receiptNo: done.receiptNo };
}

/** GET /:id : the receipt for the view / print dialog (opening it is recorded in its activity). */
async function view(req, id) {
  const r = await Rc.byId(id, receiptScope(req));
  if (!r) throw notFound();
  await Rc.addActivity(id, C.activity.viewed, employeeOf(req));
  const { attachmentFile, ...row } = r;
  const company = billingOf(r.billingFrom);
  return { ...decorate(row), company: company?.company ?? null, billingName: company?.company?.name ?? "" };
}

async function activity(req, id) {
  const r = await Rc.byId(id, receiptScope(req));
  if (!r) throw notFound();
  return { receiptNo: r.receiptNo, rows: await Rc.activityOf(id) };
}

/** The stored attachment of a receipt: its name on disk and the name to show. */
async function fileOf(req, id) {
  const r = await Rc.byId(id, receiptScope(req));
  if (!r || !r.attachmentFile) throw new AppError(404, "NOT_FOUND", "This receipt has no attachment.");
  await Rc.addActivity(id, C.activity.opened, employeeOf(req));
  return { name: r.attachmentFile, label: `Receipt ${r.receiptNo}` };
}

/** A receipt with the billing company's printed details (nothing is recorded). */
async function load(req, id) {
  const r = await Rc.byId(id, receiptScope(req));
  if (!r) throw notFound();
  const { attachmentFile, ...row } = r;
  const company = billingOf(r.billingFrom);
  return { ...decorate(row), company: company?.company ?? null, billingName: company?.company?.name ?? "" };
}

/** GET /:id/pdf : the receipt as a PDF file. */
async function pdf(req, id) {
  const r = await load(req, id);
  const buffer = await receiptPdf(r);
  await Rc.addActivity(id, C.activity.downloaded, employeeOf(req));
  return { buffer, name: `${r.receiptNo}.pdf` };
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
const showDate = (s) => (s ? s.split("-").reverse().join("-") : "");

/** GET /:id/email : the words the email starts with and the address saved for the customer. */
async function emailDefaults(req, id) {
  const r = await load(req, id);
  if (r.status === "3") throw new AppError(409, "NOT_EMAILABLE", "A cancelled receipt cannot be emailed.");
  const known = await Rc.customerEmail(r.customerId);
  const company = r.company?.name || r.billingName;
  return {
    receiptNo: r.receiptNo, to: known ? [known.toLowerCase()] : [], subject: `Receipt ${r.receiptNo} from ${company}`,
    message: `Dear ${r.customer},\n\nWe have received Rs ${r.amount.toFixed(2)} on ${showDate(r.receiptDate)} by ${r.paymentMode}. Please find the receipt ${r.receiptNo} attached.\n\nRegards,\n${company}`,
    limits: C.email,
  };
}

/** POST /:id/email {to: [..], subject, message}: the PDF goes to the addresses (SIMULATED until an email service is connected: see notify.service.js). */
async function email(req, id) {
  const b = req.body ?? {};
  const r = await load(req, id);
  if (r.status === "3") throw new AppError(409, "NOT_EMAILABLE", "A cancelled receipt cannot be emailed.");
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
  const attachment = { filename: `${r.receiptNo}.pdf`, content: await receiptPdf(r) };
  let simulated = false;
  for (const addr of to) { const d = await Notify.deliver("email", addr, `${subject}\n\n${message}`, { attachments: [attachment] }); if (!d.ok) throw new AppError(502, "EMAIL_FAILED", `The email to ${addr} could not be sent.`); simulated = simulated || d.simulated; }
  await Rc.addActivity(id, simulated ? `Receipt email recorded, NOT sent (no email service connected yet): ${to.join(", ")}` : `${C.activity.emailed} ${to.join(", ")}`, employeeOf(req));
  return { sent: to.length, simulated };
}

module.exports = { options, list, create, update, cancel, view, activity, fileOf, pdf, emailDefaults, email };
