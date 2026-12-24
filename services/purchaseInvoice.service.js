/**
 * Operations > Purchase - Invoice > Add Purchase Invoice: the supplier's bill for closed (unbilled) purchase duties, built like the sales invoice (find -> tick duties -> check / edit the invoice -> save).
 *   GET  /purchase-invoices/options                  suppliers, today, the default date frame, limits, tax presets
 *   GET  /purchase-invoices/supplier/:id/cities      the cities the supplier has an address for (with its GST / TDS settings)
 *   GET  /purchase-invoices/search?supplierId&cityId&from&to   the supplier's address for the city + its closed, unbilled duties
 *   POST /purchase-invoices/preview                  { supplierId, cityId, bookingIds } -> the invoice as it would start: header, one block of editable rows per duty, GST / TDS rows from the supplier's address
 *   POST /purchase-invoices                          (multipart) the invoice as edited: the duties' rows (rate / qty / amount), extra rows, notes, the supplier's bill; saved as lines, the duties become "billed"
 *   GET  /purchase-invoices/:id/file                 the supplier's bill file
 * The server rebuilds every row from the saved duty slips and applies only what the user typed over them; the money is always worked out here (utils/purchaseInvoiceCalc.js).
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const Inv = require("../models/purchaseInvoice.model");
const BookingService = require("./booking.service");
const { stores } = require("../middleware/uploadPurchaseInvoiceFiles");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { priceLines, invoiceNumber, round2 } = require("../utils/purchaseInvoiceCalc");
const { financialYear } = require("../utils/invoiceCalc");
const Notify = require("./notify.service");
const { purchaseInvoicePdf } = require("./purchaseInvoicePdf.service");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const C = config.purchaseInvoices;
const D = config.purchaseDuties;
const U = config.upcomingBookings;
const { str, posInt, fieldsError, isRealDate, today, addDays } = BookingService;
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const supplierScope = (req) => scopeFilter(req, "v.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const cfgOf = { slipReceivedStatus: U.slipReceivedStatus, unbilled: D.unbilledBillType, supplierCarType: D.supplierCarType };
const showDate = (d) => (d ? d.split("-").reverse().join("-") : "");
const defaultFrame = () => { const to = today(); return { from: addDays(to, -(C.defaultDays - 1)), to }; };

async function options(req) {
  return {
    suppliers: await Inv.suppliers(supplierScope(req)), today: today(), ...defaultFrame(), homeStateCode: C.homeStateCode,
    gstPresets: C.gstPresets.map(({ key, label, taxes }) => ({ key, label, taxes })),
    limits: { maxRows: C.maxRows, maxBookings: C.maxBookings, maxAmount: C.maxAmount, supplierInvoiceNo: C.maxLength.supplierInvoiceNo, maxExtraRows: C.maxExtraRows, maxQty: C.maxQty, maxLength: C.maxLength },
  };
}

async function mySupplier(req, supplierId, tx) {
  const s = await Inv.supplierById(supplierId, supplierScope(req), tx);
  if (!s) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return s;
}

async function cities(req, supplierId) {
  await mySupplier(req, supplierId);
  return { cities: await Inv.citiesOf(supplierId) };
}

/** supplierId + cityId (+ optional from / to dates of the duty's start) from a query / body; errors per field. */
function readFilters(q) {
  const e = {}, v = { supplierId: posInt(q.supplierId), cityId: posInt(q.cityId) };
  if (!v.supplierId) e.supplierId = "Choose the supplier.";
  if (!v.cityId) e.cityId = "Choose the city.";
  for (const k of ["from", "to"]) { const d = str(q[k]); if (d) { if (isRealDate(d)) v[k] = d; else e[k] = "Enter a valid date."; } }
  if (v.from && v.to && v.to < v.from) e.to = "The to date is before the from date.";
  if (Object.keys(e).length) throw fieldsError(e);
  return v;
}

async function addressFor(supplierId, cityId, tx) {
  const a = await Inv.addressOf(supplierId, cityId, tx);
  if (!a) throw fieldsError({ cityId: "This supplier has no active address for this city." });
  return a;
}

async function search(req) {
  const f = readFilters(req.query);
  await mySupplier(req, f.supplierId);
  const address = await addressFor(f.supplierId, f.cityId);
  const rows = await Inv.eligible(bookingScope(req), f, cfgOf, { limit: C.maxRows + 1 });
  const capped = rows.length > C.maxRows;
  return { address, rows: (capped ? rows.slice(0, C.maxRows) : rows).map(({ total_rows, ...r }) => r), capped, max: C.maxRows };
}

// ---- the rows of one duty ------------------------------------------------------------------------------------------------------------------
/** The rows a saved duty slip is made of: `main` (basic rate x days), the counted sub rows, then the amount-only rows (toll, parking, billing items, extra amount, discount). A row is listed when it has a quantity and a rate. */
function rowsOf(s) {
  const n = (v) => Number(v) || 0;
  const kolkata = String(s.billType ?? "")[0] === "2"; // a Kolkata slip bills only the larger of extra km / extra hours although it stores both
  const km = n(s.extraKm) * n(s.extraKmRate), hr = round2(n(s.extraHr)) * n(s.extraHrRate);
  const dropKm = kolkata && !(km > hr), dropHr = kolkata && km > hr;
  const rows = [{ key: "main", label: "", unit: "", mode: "rateQty", rate: n(s.basicRate), qty: n(s.usageDay), sign: 1 }];
  const counted = [
    ["extraKm", "Extra Km", "Km", s.extraKmRate, s.extraKm], ["extraHr", "Extra Hour", "Hr", s.extraHrRate, round2(n(s.extraHr))], ["overTime", "Over Time", "Hr", s.overTimeRate, s.overTime],
    ["outstation", "Outstation Allowance", "Day(s)", s.osRate, s.osDays], ["overnight", "Outstation Overnight Allowance", "Day(s)", s.overnightRate, s.osDays], ["sunday", "Sunday Allowance", "Day(s)", s.sundayRate, s.sundays],
    ["early", "Early Start Allowance", "Day(s)", s.earlyRate, s.earlyCount], ["night", "Night Allowance", "Day(s)", s.nightRate, s.nightCount], ["extraDuty", "Extra Duty Allowance", "", s.extraDutyRate, s.extraDutyCount],
    ["driverDaily", "Driver Daily Allowance", "Day(s)", s.driverDailyRate, s.usageDay],
  ];
  for (const [key, label, unit, rate, qty] of counted) {
    if (n(qty) > 0 && n(rate) > 0 && !(key === "extraKm" && dropKm) && !(key === "extraHr" && dropHr)) rows.push({ key, label, unit, mode: "rateQty", rate: n(rate), qty: n(qty), sign: 1 });
  }
  const fixed = (key, label, amount, sign = 1) => { if (n(amount) > 0) rows.push({ key, label, unit: "", mode: "amount", amount: n(amount), sign }); };
  fixed("toll", "Toll Tax", s.toll); fixed("parking", "Parking", s.parking);
  (s.items ?? []).forEach((it) => fixed(`item${it.id}`, it.label || "Other charges", it.amount));
  fixed("addValue", "Additional Amount", s.addValue); fixed("discount", "Less: Discount", s.discount, -1);
  return rows.map((r) => ({ ...r, amount: r.mode === "rateQty" ? round2(r.rate * r.qty) : round2(r.amount) }));
}

/** The words of the duty row (the invoice shows them as written here) + the figures the printed table needs. */
function detailOf(b, s, address, guests) {
  const usage = `${b.usageHr || 0} Hours ${b.usageMin || 0} Min / ${Math.round((b.usageKm || 0) * 100) / 100} KMs`;
  return {
    bookingNo: b.bookingNo, guests: guests[0] ?? b.guest ?? "—", guestOptions: guests, date: b.startDate === b.endDate ? showDate(b.startDate) : `${showDate(b.startDate)} to ${showDate(b.endDate)}`,
    vehicleNo: b.vehicleNo ?? "", vehicleType: b.usedVehicleType ?? b.billingVehicleType ?? "", dutyType: b.dutyType ?? "", city: address.city ?? "", usage,
    startDate: b.startDate, usageHr: b.usageHr || 0, usageMin: b.usageMin || 0, usageKm: Math.round((b.usageKm || 0) * 100) / 100,
  };
}

/** The checked, ready-to-show block of each duty. */
async function blocksFor(bookings, address, tx) {
  const ids = bookings.map((b) => b.id);
  const slips = new Map((await Inv.slips(ids, tx)).map((x) => [x.bookingId, x]));
  const guests = new Map();
  for (const g of await Inv.guestsOf(ids, tx)) guests.set(g.id, [...(guests.get(g.id) ?? []), g.name]);
  return bookings.map((b) => {
    const s = slips.get(b.id);
    if (!s) throw new AppError(409, "NO_DUTY_SLIP", `Booking ${b.bookingNo} has no closed duty slip.`);
    const rows = rowsOf(s);
    const sum = round2(rows.reduce((t, r) => t + r.sign * r.amount, 0));
    return { id: b.id, purchaseId: s.purchaseId, bookingNo: b.bookingNo, detail: detailOf(b, s, address, guests.get(b.id) ?? []), rows, dutyTotal: s.totalValue, rowsTotal: sum, matchesDuty: Math.abs(sum - round2(s.totalValue)) < 0.5, taxable: true };
  });
}

/** The tax / TDS rows the supplier's address asks for: CGST + SGST in the home state, else IGST; TDS on the taxable value. The user may change or delete them. */
function defaultExtras(address) {
  const out = [];
  if (address.gstApplicable && address.gstPer > 0) {
    if (Number(address.stateCode) === C.homeStateCode) { const half = round2(address.gstPer / 2); out.push({ kind: "tax", description: "CGST", percent: half }, { kind: "tax", description: "SGST", percent: round2(address.gstPer - half) }); }
    else out.push({ kind: "tax", description: "IGST", percent: address.gstPer });
  }
  if (address.tdsApplicable && address.tdsPer > 0) out.push({ kind: "tds", description: "TDS", percent: address.tdsPer });
  return out;
}

/** The duties the request ticked (every one must still be this supplier's, in this city, closed and unbilled, inside the caller's branches). */
async function chosen(req, f, rawIds) {
  let raw = rawIds;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = raw.split(","); } }
  const ids = [...new Set((Array.isArray(raw) ? raw : []).map(posInt).filter(Boolean))];
  if (!ids.length) throw fieldsError({ bookings: "Tick at least one duty." });
  if (ids.length > C.maxBookings) throw fieldsError({ bookings: `An invoice can have at most ${C.maxBookings} duties.` });
  const found = await Inv.eligible(bookingScope(req), { supplierId: f.supplierId, cityId: f.cityId }, cfgOf, { ids });
  if (found.length !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the ticked duties can no longer be invoiced (already billed, changed or outside your branch). Search again.");
  return ids.map((id) => found.find((b) => b.id === id));
}

async function previewHeader(supplier, address, tx) {
  const invoiceDate = today();
  const fy = financialYear(invoiceDate);
  const next = (await Inv.lastSequence(fy, tx)) + 1;
  return { supplier: { id: supplier.id, name: supplier.name, owner: supplier.owner ?? null, phone: supplier.phone ?? null }, address, invoiceNo: invoiceNumber(C.prefix, fy, next, C.numberDigits), invoiceDate, defaultExtras: defaultExtras(address) };
}

/** POST /preview: the invoice as it starts (nothing is saved). */
async function preview(req) {
  const f = readFilters(req.body ?? {});
  const supplier = await mySupplier(req, f.supplierId);
  const address = await addressFor(f.supplierId, f.cityId);
  const bookings = await chosen(req, f, req.body?.bookingIds);
  const [header, blocks] = await Promise.all([previewHeader(supplier, address), blocksFor(bookings, address)]);
  return { header, blocks };
}

// ---- save -------------------------------------------------------------------------------------------------------------------------------
const EXTRA_KINDS = new Set(["custom", "note", "discount", "surcharge", "tax", "tds", "credit", "debit"]);

/** One typed number: a real number between 0 and `max` with at most `decimals` decimals; the error goes to `errors[key]`. */
function number(v, key, errors, { max = C.maxAmount, decimals = 2, required = true } = {}) {
  if (v === "" || v === null || v === undefined) { if (required) errors[key] = "Enter a number."; return 0; }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max || Math.round(n * 10 ** decimals) / 10 ** decimals !== n) { errors[key] = `Enter a number from 0 to ${max} (at most ${decimals} decimals).`; return 0; }
  return n;
}

/** The lines of the invoice from what the user sent (`given` = per duty edits, `extras` = extra rows) and the totals; field errors are thrown. */
function buildLines(blocks, given, extras) {
  const lines = [];
  let position = 0;
  const lineErrors = {};
  blocks.forEach((block, bi) => {
    const sr = bi + 1;
    const sent = given.find((g) => posInt(g?.id) === block.id) ?? {};
    const guestName = str(sent.guestName);
    if (guestName.length > C.maxLength.description) lineErrors[`guest.${block.id}`] = `At most ${C.maxLength.description} characters.`;
    block.rows.forEach((row) => {
      const typed = sent.rows?.[row.key] ?? {};
      const k = `row.${block.id}.${row.key}`;
      let rate = row.rate, qty = row.qty, amount;
      if (row.mode === "rateQty") {
        if (typed.rate !== undefined) rate = number(typed.rate, k, lineErrors);
        if (typed.qty !== undefined) qty = number(typed.qty, k, lineErrors, { max: C.maxQty, decimals: 3 });
        amount = round2(rate * qty);
      } else amount = typed.amount !== undefined ? number(typed.amount, k, lineErrors) : row.amount;
      const main = row.key === "main";
      lines.push({
        position: position++, sr, kind: main ? "booking" : "extra", line_key: row.key, booking_details_id: block.id, description: main ? "" : row.label, detail: main ? { ...block.detail, ...(guestName ? { guests: guestName } : {}) } : null,
        rate: row.mode === "rateQty" ? rate : null, qty: row.mode === "rateQty" ? qty : null, unit: row.unit, percent: null, amount: row.sign * amount, taxable: true,
      });
    });
  });
  extras.forEach((x, i) => {
    const k = `extra.${i}`;
    const kind = str(x?.kind);
    if (!EXTRA_KINDS.has(kind)) { lineErrors[k] = "Unknown row type."; return; }
    const description = str(x.description);
    if (description.length > C.maxLength.description) lineErrors[k] = `At most ${C.maxLength.description} characters.`;
    if ((kind === "custom" || kind === "note") && !description) lineErrors[k] = "Enter a description.";
    const l = { position: position++, sr: null, kind, line_key: "", booking_details_id: null, description, detail: null, rate: null, qty: null, unit: "", percent: null, amount: 0, taxable: kind === "custom" ? x.taxable !== false : true };
    if (kind === "custom") { l.rate = number(x.rate, k, lineErrors); l.qty = number(x.qty, k, lineErrors, { max: C.maxQty, decimals: 3 }); l.amount = round2(l.rate * l.qty); }
    else if (kind === "tax" || kind === "tds") { l.percent = number(x.percent, k, lineErrors, { max: C.maxPercent, decimals: 3 }); l.description = description || (kind === "tds" ? "TDS" : "Tax"); }
    else if (kind !== "note") {
      const mode = kind === "discount" || kind === "surcharge" ? (x.mode === "percent" ? "percent" : "amount") : "amount";
      l.mode = mode; l.value = number(x.value, k, lineErrors, mode === "percent" ? { max: C.maxPercent, decimals: 3 } : {});
      if (!description) l.description = { discount: "Discount", surcharge: "Surcharge", credit: "Credit note", debit: "Debit note" }[kind];
    }
    lines.push(l);
  });
  if (extras.filter((x) => str(x?.kind) === "tds").length > 1) lineErrors.extras = "Only one TDS row is allowed.";
  if (Object.keys(lineErrors).length) throw fieldsError(lineErrors);
  const priced = priceLines(lines.map((l) => ({ ...l })));
  if (priced.error) throw fieldsError({ extras: priced.error.message });
  if (priced.totals.invoiceTotal > C.maxAmount * 10) throw fieldsError({ extras: "The invoice value is too large." });
  return { lines: priced.lines, totals: priced.totals };
}

const dropUpload = (req) => stores.attachment.removeFiles(req.files?.attachment?.[0]?.filename);

/** The supplier's bill number / date / file typed on the screen. */
async function readBill(req, supplierId) {
  const b = req.body ?? {}, e = {};
  const no = str(b.supplierInvoiceNo), date = str(b.supplierInvoiceDate);
  if (no.length > C.maxLength.supplierInvoiceNo) e.supplierInvoiceNo = `At most ${C.maxLength.supplierInvoiceNo} characters.`;
  if (date && !isRealDate(date)) e.supplierInvoiceDate = "Enter a valid date.";
  else if (date && date > today()) e.supplierInvoiceDate = "The supplier invoice date cannot be in the future.";
  if (no && !e.supplierInvoiceNo && (await Inv.supplierInvoiceUsed(supplierId, no))) e.supplierInvoiceNo = "This supplier invoice number is already entered for this supplier.";
  const f = req.files?.attachment?.[0];
  if (f && !(await stores.attachment.hasValidSignature(f.filename))) e.attachment = "This file is not a valid PDF / image.";
  if (Object.keys(e).length) throw fieldsError(e);
  return { no, date: date || null, file: f?.filename ?? "" };
}

/** A JSON list sent as text (the request is multipart). */
function listOf(raw, key) {
  if (Array.isArray(raw)) return raw;
  if (raw === undefined || raw === null || str(raw) === "") return [];
  try { const v = JSON.parse(raw); if (Array.isArray(v)) return v; } catch { /* falls through */ }
  throw fieldsError({ [key]: "The data could not be read." });
}

async function create(req) {
  try {
    const body = req.body ?? {};
    const f = readFilters(body);
    const supplier = await mySupplier(req, f.supplierId);
    const address = await addressFor(f.supplierId, f.cityId);
    const given = listOf(body.bookings, "bookings");
    const extras = listOf(body.extras, "extras");
    if (extras.length > C.maxExtraRows) throw fieldsError({ extras: `At most ${C.maxExtraRows} extra rows are allowed.` });
    const bookings = await chosen(req, f, given.map((g) => g?.id));
    const invoiceDate = str(body.invoiceDate) || today(), notes = str(body.notes), e = {};
    if (!isRealDate(invoiceDate)) e.invoiceDate = "Enter the invoice date."; else if (invoiceDate > today()) e.invoiceDate = "The invoice date cannot be in the future.";
    if (notes.length > C.maxLength.notes) e.notes = `At most ${C.maxLength.notes} characters.`;
    if (Object.keys(e).length) throw fieldsError(e);
    const bill = await readBill(req, f.supplierId);

    return await withTransaction(async (tx) => {
      // a second look under lock: the same duties must still be unbilled and be this supplier's / city's
      const ids = bookings.map((b) => b.id);
      await Inv.lockBookings(ids, tx);
      const again = await Inv.eligible(bookingScope(req), { supplierId: f.supplierId, cityId: f.cityId }, cfgOf, { ids, tx });
      if (again.length !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the ticked duties were just billed or changed. Search again.");
      const blocks = await blocksFor(bookings, address, tx);
      const priced = buildLines(blocks, given, extras);
      const T = priced.totals;
      const tax = priced.lines.filter((l) => l.kind === "tax"), tdsLine = priced.lines.find((l) => l.kind === "tds");

      const fy = financialYear(invoiceDate);
      await Inv.lockNumbers(tx);
      const seq = (await Inv.lastSequence(fy, tx)) + 1;
      const invoiceNo = invoiceNumber(C.prefix, fy, seq, C.numberDigits);
      const invoiceId = await Inv.insertInvoice({
        company_details_id: supplier.branchId, financial_year: fy, invoice_seq: seq, invoice_no: invoiceNo, invoice_date: invoiceDate, vendor_details_id: f.supplierId, city_id: f.cityId, vendor_address_details_id: address.id,
        supplier_invoice_no: bill.no, supplier_invoice_date: bill.date, attachment: bill.file, bill_name: supplier.name, bill_address: address.address ?? "", bill_gstin: address.gstin ?? "", bill_pan: address.pan ?? "",
        state_id: address.stateId ?? 0, state_code: address.stateCode ?? 0, gross_total: round2(T.grossTaxable + T.nonTaxable), discount_total: T.discount, taxable_total: T.taxable, gst_applicable: tax.length ? "1" : "0",
        gst_per: round2(tax.reduce((t, l) => t + (Number(l.percent) || 0), 0)), gst_total: T.tax, round_off: T.roundOff, invoice_total: T.invoiceTotal, tds_applicable: tdsLine ? "1" : "0", tds_per: Number(tdsLine?.percent) || 0, tds_total: T.tds,
        payable_total: T.payable, notes, non_taxable_total: T.nonTaxable, surcharge_total: T.surcharge, note_total: T.notes, create_by: employeeOf(req),
      }, tx);
      for (const l of priced.lines) await Inv.insertLine({ ...l, purchase_invoice_id: invoiceId }, tx);
      for (const b of blocks) await Inv.insertInvoiceBooking(invoiceId, b.id, b.purchaseId, round2(priced.lines.filter((l) => l.booking_details_id === b.id).reduce((t, l) => t + l.amount, 0)), tx);
      const done = await Inv.markBilled(ids, invoiceId, D.billedBillType, D.unbilledBillType, tx);
      if (done !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the ticked duties were just billed. Search again.");
      for (const b of bookings) await Booking.insertActivity(b.id, `${C.activity.created}: ${invoiceNo}`, employeeOf(req), tx);
      await Inv.addActivity(invoiceId, C.activity.created, employeeOf(req), tx);
      return { id: invoiceId, invoiceNo, total: T.invoiceTotal, payable: T.payable, tds: T.tds, bookings: bookings.length };
    });
  } catch (err) { await dropUpload(req); throw err; }
}

// ---- lists, view / print, cancel ------------------------------------------------------------------------------------------------------------
const invScope = (req) => scopeFilter(req, "i.company_details_id");

/** GET /purchase-invoices?stage=unpaid|paid|cancelled|all&supplierId&cityId&invoiceNo&supplierInvoiceNo&from&to (+ standard list params). */
async function list(req) {
  const qy = req.query ?? {}, e = {};
  const stage = ["unpaid", "paid", "cancelled", "all"].includes(qy.stage) ? qy.stage : "unpaid";
  const f = { stage };
  if (stage === "all" && str(qy.status)) { if (["unpaid", "paid", "cancelled"].includes(str(qy.status))) f.stage = str(qy.status); else e.status = "Choose a valid status."; }
  f.supplierId = posInt(qy.supplierId) || 0; f.cityId = posInt(qy.cityId) || 0;
  f.invoiceNo = str(qy.invoiceNo).slice(0, 40); f.supplierInvoiceNo = str(qy.supplierInvoiceNo).slice(0, C.maxLength.supplierInvoiceNo);
  for (const k of ["from", "to"]) { const v = str(qy[k]); if (v) { if (isRealDate(v)) f[k] = v; else e[k] = "Enter a valid date."; } }
  if (f.from && f.to && f.to < f.from) e.to = "The to date is before the from date.";
  if (Object.keys(e).length) throw fieldsError(e);
  const q = parseListQuery(qy, { sortable: Inv.LIST_SORTABLE, defaultSort: "invoiceDate", defaultDir: "desc", searchable: Inv.LIST_SEARCHABLE });
  const { rows, total, sums } = await Inv.listPage(invScope(req), f, q);
  return { ...listResult(rows, total, q), sums, stage };
}

/** POST /:id/cancel : a live, unsettled invoice is cancelled and its duties go back to "unbilled". */
async function cancel(req, id) {
  const done = await withTransaction(async (tx) => {
    const r = await Inv.cancel(id, invScope(req), employeeOf(req), D.unbilledBillType, D.billedBillType, tx);
    if (!r) return null;
    for (const bid of r.bookingIds) await Booking.insertActivity(bid, `${C.activity.cancelled}: ${r.invoiceNo}`, employeeOf(req), tx);
    await Inv.addActivity(id, C.activity.cancelled, employeeOf(req), tx);
    return r;
  });
  if (!done) throw new AppError(409, "NOT_CANCELLABLE", "This invoice was not found, is already cancelled, or is settled (a settled invoice cannot be cancelled).");
  return { id, invoiceNo: done.invoiceNo, bookings: done.bookingIds.length };
}

/**
 * One duty as the printed table shows it. Subtotal = the duty's purchase value; Ex. Hr / Ex. Km / Driver Allowance / Toll / Parking / Others are taken out of the saved duty slip and
 * Price is what is left (the basic rate plus any add / discount typed on the duty), so a row always adds up to its subtotal.
 */
function printRow(r, sr) {
  const n = Number;
  let exKm = round2(n(r.extraKm) * n(r.extraKmRate)), exHr = round2(n(r.extraHr) * n(r.extraHrRate));
  if (String(r.billType).startsWith("2")) { if (exKm > exHr) exHr = 0; else exKm = 0; } // Kolkata pattern: only the larger of extra km / extra hours is billed
  const allowance = round2(n(r.osDays) * n(r.osRate) + n(r.osDays) * n(r.overnightRate) + n(r.sundays) * n(r.sundayRate) + n(r.earlyCount) * n(r.earlyRate) + n(r.nightCount) * n(r.nightRate)
    + n(r.days) * n(r.driverDailyRate) + n(r.overTime) * n(r.overTimeRate) + n(r.extraDutyCount) * n(r.extraDutyRate));
  const subtotal = round2(n(r.amount)), toll = round2(n(r.toll)), parking = round2(n(r.parking)), others = round2(n(r.others));
  return {
    sr, id: r.id, bookingNo: r.bookingNo, passenger: r.guest ?? "", vehicleType: r.vehicleType ?? "", vehicleNo: r.vehicleNo ?? "", dutyType: r.dutyType ?? "", startDate: r.startDate ?? "",
    usageHr: r.usageHr, usageMin: r.usageMin, usageKm: r.usageKm, price: round2(subtotal - exKm - exHr - allowance - toll - parking - others), exHr, exKm, toll, parking, driverAllowance: allowance, others, subtotal,
  };
}

/** The printed figures of an invoice that has saved lines: one row per duty (its lines folded into the printed columns) and the totals of the lines. */
function fromLines(inv, lines) {
  const bySr = new Map();
  for (const l of lines) if (l.kind === "booking" || l.kind === "extra") bySr.set(l.sr, [...(bySr.get(l.sr) ?? []), l]);
  const DRIVER = new Set(["overTime", "outstation", "overnight", "sunday", "early", "night", "extraDuty", "driverDaily"]);
  const rows = [...bySr.values()].map((ls, i) => {
    const d = ls.find((l) => l.kind === "booking")?.detail ?? {};
    const sum = (test) => round2(ls.filter((l) => test(l.key)).reduce((t, l) => t + l.amount, 0));
    return {
      sr: i + 1, id: ls[0].bookingId, bookingNo: d.bookingNo ?? "", passenger: d.guests ?? "", vehicleType: d.vehicleType ?? "", vehicleNo: d.vehicleNo ?? "", dutyType: d.dutyType ?? "", startDate: d.startDate ?? "",
      usageHr: d.usageHr ?? 0, usageMin: d.usageMin ?? 0, usageKm: d.usageKm ?? 0, price: sum((k) => ["main", "addValue", "discount"].includes(k)), exHr: sum((k) => k === "extraHr"), exKm: sum((k) => k === "extraKm"),
      toll: sum((k) => k === "toll"), parking: sum((k) => k === "parking"), driverAllowance: sum((k) => DRIVER.has(k)), others: sum((k) => k.startsWith("item")), subtotal: sum(() => true),
    };
  });
  const customRows = lines.filter((l) => l.kind === "custom").map((l) => ({ label: l.description, amount: l.amount }));
  const label = (l) => `${l.description || "Tax"} @ ${Number(l.percent || 0).toFixed(2)}%`;
  const tdsLine = lines.find((l) => l.kind === "tds");
  const money = {
    gross: round2(inv.gross), discount: inv.discount, surcharge: inv.surcharge, taxable: inv.taxable, nonTaxable: inv.nonTaxable, customRows,
    taxes: lines.filter((l) => l.kind === "tax").map((l) => ({ label: label(l), amount: l.amount })), notes: inv.notesTotal, roundOff: inv.roundOff, total: inv.total,
    tds: tdsLine ? { label: `${tdsLine.description || "TDS"} @ ${Number(tdsLine.percent || 0)}%`, amount: inv.tds } : null, payable: inv.payable,
  };
  return { rows, money };
}

/** The printed figures of an invoice made before lines existed: its duties as saved and the totals of its header. */
function fromHeader(inv) {
  const rows = inv.duties.map((d, i) => printRow(d, i + 1));
  const split = Number(inv.stateCode) === Number(C.homeStateCode);
  const half = round2(inv.gst / 2);
  const taxes = !inv.gstApplicable ? [] : split
    ? [{ label: `CGST @ ${(inv.gstPer / 2).toFixed(2)}%`, amount: half }, { label: `SGST @ ${(inv.gstPer / 2).toFixed(2)}%`, amount: round2(inv.gst - half) }]
    : [{ label: `IGST @ ${inv.gstPer.toFixed(2)}%`, amount: inv.gst }];
  return {
    rows, money: { gross: inv.gross, discount: inv.discount, surcharge: 0, taxable: inv.taxable, nonTaxable: 0, customRows: [], taxes, notes: 0, roundOff: inv.roundOff, total: inv.total, tds: inv.tdsApplicable ? { label: `TDS @ ${Number(inv.tdsPer)}%`, amount: inv.tds } : null, payable: inv.payable },
  };
}

/** GET /purchase-invoices/:id : a saved invoice for the view / print dialog. */
async function view(req, id, { quiet = false } = {}) {
  const inv = await Inv.invoiceById(id, invScope(req));
  if (!inv) throw new AppError(404, "NOT_FOUND", "Invoice not found.");
  const lines = await Inv.linesOf(id);
  const { rows, money } = lines.length ? fromLines(inv, lines) : fromHeader(inv);
  const sum = (k) => round2(rows.reduce((t, r) => t + r[k], 0));
  const minutes = rows.reduce((t, r) => t + r.usageHr * 60 + r.usageMin, 0);
  const totals = { hr: Math.floor(minutes / 60), min: minutes % 60, km: round2(rows.reduce((t, r) => t + r.usageKm, 0)), price: sum("price"), exHr: sum("exHr"), exKm: sum("exKm"), toll: sum("toll"), parking: sum("parking"), driverAllowance: sum("driverAllowance"), others: sum("others"), subtotal: sum("subtotal") };
  const jk = config.salesInvoices.billingFrom[0].company; // the company the invoice is addressed to ("To")
  if (!quiet) await Inv.addActivity(id, C.activity.viewed, employeeOf(req));
  return {
    id: inv.id, invoiceNo: inv.invoiceNo, status: inv.status, invoiceDate: inv.invoiceDate, supplierInvoiceNo: inv.supplierInvoiceNo, supplierInvoiceDate: inv.supplierInvoiceDate, cancelledAt: inv.cancelledAt, hasFile: inv.hasFile, notes: inv.notes ?? "",
    to: { name: C.printCompanyName, address: jk.address, phones: jk.phones, gstin: jk.gstin, pan: jk.pan, state: C.homeStateName, stateCode: C.homeStateCode },
    from: { name: inv.billName, address: inv.billAddress, phone: inv.supplierPhone, gstin: inv.billGstin, pan: inv.billPan, state: inv.billState, stateCode: inv.stateCode },
    rows, totals, money,
  };
}

/** The stored file of an invoice: its name on disk and the name to show. */
async function fileOf(req, id) {
  const r = await Inv.fileOf(id, scopeFilter(req, "i.company_details_id"));
  if (!r || !r.file) throw new AppError(404, "NOT_FOUND", "This invoice has no attachment.");
  return { name: r.file, label: `Supplier invoice ${r.invoiceNo}` };
}

/** The saved invoice head (404 when it is not the caller's). */
async function load(req, id) {
  const inv = await Inv.invoiceById(id, invScope(req));
  if (!inv) throw new AppError(404, "NOT_FOUND", "Invoice not found.");
  return inv;
}

/** GET /:id/activity : what happened to the invoice. */
async function activity(req, id) {
  const inv = await load(req, id);
  return { invoiceNo: inv.invoiceNo, rows: await Inv.activityOf(id) };
}

/** GET /:id/pdf : the invoice as a PDF file. */
async function pdf(req, id) {
  const v = await view(req, id, { quiet: true });
  const buffer = await purchaseInvoicePdf(v);
  await Inv.addActivity(id, C.activity.downloaded, employeeOf(req));
  return { buffer, name: `${v.invoiceNo}.pdf` };
}

/** GET /:id/email : who to send it to (the supplier's saved email) and the starting text. */
async function emailDefaults(req, id) {
  const inv = await load(req, id);
  if (inv.status !== "1") throw new AppError(409, "NOT_EMAILABLE", "A cancelled invoice cannot be emailed.");
  const known = await Inv.supplierEmail(inv.supplierId);
  const co = C.printCompanyName;
  return {
    invoiceNo: inv.invoiceNo, to: known ? [known.toLowerCase()] : [], subject: `Purchase invoice ${inv.invoiceNo} - ${co}`,
    message: `Dear ${inv.billName},\n\nPlease find our purchase invoice ${inv.invoiceNo} dated ${showDate(inv.invoiceDate)} attached.\n\nRegards,\n${co}`,
    limits: C.email,
  };
}

/** POST /:id/email {to, subject, message}: the PDF goes to the addresses (SIMULATED until an email service is connected: see notify.service.js). */
async function email(req, id) {
  const b = req.body ?? {};
  const inv = await load(req, id);
  if (inv.status !== "1") throw new AppError(409, "NOT_EMAILABLE", "A cancelled invoice cannot be emailed.");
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
  const attachment = { filename: `${inv.invoiceNo}.pdf`, content: await purchaseInvoicePdf(await view(req, id, { quiet: true })) };
  let simulated = false;
  for (const addr of to) { const d = await Notify.deliver("email", addr, `${subject}\n\n${message}`, { attachments: [attachment] }); if (!d.ok) throw new AppError(502, "EMAIL_FAILED", `The email to ${addr} could not be sent.`); simulated = simulated || d.simulated; }
  await Inv.addActivity(id, simulated ? `Invoice email recorded, NOT sent (no email service connected yet): ${to.join(", ")}` : `${C.activity.emailed} ${to.join(", ")}`, employeeOf(req));
  return { sent: to.length, simulated };
}

module.exports = { activity, pdf, emailDefaults, email, options, cities, search, preview, create, fileOf, list, view, cancel };
