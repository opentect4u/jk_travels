/**
 * Operations > Sales - Invoice > Add Sales Invoice.
 *   GET  /sales-invoices/options              billing companies, customers / divisions, cities, the date frame
 *   GET  /sales-invoices/division/:id         guests and groups of one division (the optional filters)
 *   GET  /sales-invoices/search?...           the closed, unbilled duties that match the filters
 *   POST /sales-invoices/preview              the invoice as it would begin (header + the rows of each chosen booking), nothing saved
 *   POST /sales-invoices                      the invoice is checked again and saved; its bookings become "billed"
 * The rows of a booking are read live from its closed duty slip (utils below), so a corrected duty slip shows here at once. Rate, quantity and amount of a row may be edited on the
 * invoice; the server accepts only rows the duty slip has, works every amount out again and adds the totals itself (utils/invoiceCalc.js).
 * The list actions: GET /:id/activity, GET /:id/pdf, GET|POST /:id/email, GET /:id/edit + POST /:id/edit-preview + POST /:id/update (full edit), GET|POST /:id/attachments, GET /:id/attachments/:aid/file, POST /:id/attachments/:aid/remove.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const List = require("../models/bookingList.model");
const Inv = require("../models/salesInvoice.model");
const BookingService = require("./booking.service");
const Notify = require("./notify.service");
const { invoicePdf } = require("./salesInvoicePdf.service");
const { stores } = require("../middleware/uploadSalesInvoiceFiles");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { round2, price, financialYear, invoiceNumber } = require("../utils/invoiceCalc");

const C = config.salesInvoices;
const D = config.salesDuties;
const U = config.upcomingBookings;
const { str, posInt, fieldsError, isRealDate, today, addDays } = BookingService;
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const cfgOf = { statusSlipReceived: U.slipReceivedStatus, unbilled: D.unbilledBillType };
const billingOf = (v) => C.billingFrom.find((b) => b.value === str(v)) ?? null;
const showDate = (s) => (s ? s.split("-").reverse().join("-") : "");

// ---- the rows of one booking ------------------------------------------------------------------------------------------------------------
/** The sub rows a duty slip can have: [key, label, unit, rate, qty]. A row is listed when it has a quantity and a rate. */
const countRows = (s) => [
  ["extraKm", "Extra Km", "Km", s.extraKmRate, s.extraKm],
  ["extraHr", "Extra Hour", "Hr", s.extraHrRate, round2(s.extraHr)],
  ["overTime", "Over Time", "Hr", s.overTimeRate, s.overTime],
  ["outstation", "Outstation Allowance", "Day(s)", s.outstationRate, s.outstationDays],
  ["overnight", "Outstation Overnight Allowance", "Day(s)", s.overnightRate, s.overnightDays],
  ["sunday", "Sunday Allowance", "Day(s)", s.sundayRate, s.sundays],
  ["early", "Early Start Allowance", "Day(s)", s.earlyRate, s.earlyCount],
  ["night", "Night Allowance", "Day(s)", s.nightRate, s.nightCount],
  ["extraDuty", "Extra Duty Allowance", "", s.extraDutyRate, s.extraDutyCount],
  ["driverDaily", "Driver Daily Allowance", "Day(s)", s.driverDailyRate, s.usageDay],
];

/** All rows of one booking's block: `main` (rate x qty), the counted sub rows, then the amount-only rows (toll, parking, billing items, extra amount, discount). */
function rowsOf(s) {
  // the duty slip keeps the overnight RATE but not the number of nights: it is what is left of the saved subtotal once every other line is taken out.
  // A Kolkata (pattern 2) slip bills only the larger of extra km / extra hour although it stores both counts: the option that leaves a whole number of nights is the one used.
  const base = (Number(s.basicRate) || 0) * (Number(s.usageDay) || 0) + (Number(s.toll) || 0) + (Number(s.parking) || 0) + (s.items ?? []).reduce((t, it) => t + (Number(it.amount) || 0), 0);
  const money = (rate, qty) => (Number(rate) || 0) * (Number(qty) || 0);
  const km = money(s.extraKmRate, s.extraKm), hr = money(s.extraHrRate, round2(s.extraHr));
  const options = [{ km: true, hr: true }];
  if (String(s.billType ?? "")[0] === "2" && km > 0 && hr > 0) options.unshift(km > hr ? { km: true, hr: false } : { km: false, hr: true }, km > hr ? { km: false, hr: true } : { km: true, hr: false });
  const rate = Number(s.overnightRate) || 0;
  const leftOf = (o) => round2((Number(s.salesValue) || 0) - base - countRows({ ...s, overnightDays: 0 }).reduce((t, [key, , , r, q]) => t + ((key === "extraKm" && !o.km) || (key === "extraHr" && !o.hr) ? 0 : money(r, q)), 0));
  const fits = (left) => Math.abs(left) < 0.01 || (rate > 0 && left > 0 && Math.abs(left / rate - Math.round(left / rate)) < 0.001);
  const pick = options.find((o) => fits(leftOf(o))) ?? options[options.length - 1];
  const left = leftOf(pick);
  s = { ...s, overnightDays: rate > 0 && left > 0 ? Math.round((left / rate) * 1000) / 1000 : 0, dropKm: !pick.km, dropHr: !pick.hr };
  const rows = [{ key: "main", label: "", unit: "", rate: Number(s.basicRate) || 0, qty: Number(s.usageDay) || 0, sign: 1, mode: "rateQty" }];
  for (const [key, label, unit, rate, qty] of countRows(s)) if (Number(qty) > 0 && Number(rate) > 0 && !(key === "extraKm" && s.dropKm) && !(key === "extraHr" && s.dropHr)) rows.push({ key, label, unit, rate: Number(rate), qty: Number(qty), sign: 1, mode: "rateQty" });
  const fixed = (key, label, amount, sign = 1) => { if (Number(amount) > 0) rows.push({ key, label, unit: "", amount: Number(amount), sign, mode: "amount" }); };
  fixed("toll", "Toll Tax", s.toll);
  fixed("parking", "Parking", s.parking);
  (s.items ?? []).forEach((it) => fixed(`item${it.id}`, it.label || "Other charges", it.amount));
  fixed("addValue", "Additional Amount", s.addValue);
  fixed("discount", "Less: Discount", s.discount, -1);
  return rows.map((r) => ({ ...r, amount: r.mode === "rateQty" ? round2(r.rate * r.qty) : round2(r.amount) }));
}

/** The words of the booking row (the invoice shows them as written here). */
function detailOf(b, remarks) {
  const guests = (b.guests ?? []).map((g) => [g.name, g.externalId ? `(ID : ${g.externalId})` : ""].filter(Boolean).join(" ")).filter(Boolean);
  // the invoice shows the FIRST guest; the user may pick another guest of the booking or type a name (guestOptions = all guests of the booking)
  const usage = `${b.usageHr || 0} Hours ${b.usageMin || 0} Min / ${Math.round((b.usageKm || 0) * 100) / 100} KMs`;
  return {
    bookingNo: b.bookingNo, guests: guests[0] ?? "—", guestOptions: guests,
    date: b.startDate === b.endDate ? showDate(b.startDate) : `${showDate(b.startDate)} to ${showDate(b.endDate)}`,
    vehicleNo: b.vehicleNo ?? "", vehicleType: b.billingVehicleType ?? b.usedVehicleType ?? "", dutyType: b.dutyType ?? "", city: b.city ?? "", usage,
    ...(remarks ? { remarks } : {}), // what was written in the duty slip's Remarks when the duty was closed
  };
}

/** The checked, ready-to-show block of each booking. */
async function blocksFor(bookings, tx) {
  const slips = new Map((await Inv.slips(bookings.map((b) => b.id), tx)).map((s) => [s.bookingId, s]));
  return bookings.map((b) => {
    const s = slips.get(b.id);
    if (!s) throw new AppError(409, "NO_DUTY_SLIP", `Booking ${b.bookingNo} has no closed duty slip.`);
    const rows = rowsOf(s);
    const sum = round2(rows.reduce((t, r) => t + r.sign * r.amount, 0));
    return { id: b.id, salesId: s.salesId, bookingNo: b.bookingNo, detail: detailOf(b, s.remarks), rows, dutyTotal: s.totalValue, rowsTotal: sum, matchesDuty: Math.abs(sum - round2(s.totalValue)) < 0.5, taxable: true };
  });
}

// ---- the screen's lists -----------------------------------------------------------------------------------------------------------------
const defaultFrame = () => { const to = today(); return { from: addDays(to, -(C.defaultDays - 1)), to }; };

async function options(req) {
  const [divisions, cities] = await Promise.all([Booking.divisionOptions(scopeFilter(req, "d.company_details_id")), List.cities()]);
  // the city filters offer only the cities saved on the division's addresses
  const divisionCities = divisions.length ? await Inv.divisionCities(divisions.map((d) => d.id)) : [];
  return {
    billingFrom: C.billingFrom.map(({ value, label, code }) => ({ value, label, code })), divisions, cities, divisionCities, ...defaultFrame(), invoiceDate: today(), gstPresets: C.gstPresets.map(({ key, label, taxes }) => ({ key, label, taxes })), homeState: C.homeState,
    limits: { maxRows: C.maxRows, maxBookings: C.maxBookings, maxExtraRows: C.maxExtraRows, maxAmount: C.maxAmount, maxQty: C.maxQty, maxLength: C.maxLength },
  };
}

async function divisionLists(req, divisionId) {
  const division = await Booking.findDivision(divisionId, scopeFilter(req, "d.company_details_id"));
  if (!division) throw new AppError(404, "NOT_FOUND", "Division not found.");
  const [guests, groups, addresses, info] = await Promise.all([Inv.guestsOfDivision(divisionId), Inv.groupsOfDivision(divisionId, scopeFilter(req, "company_details_id")), Inv.addressesOf(divisionId), Inv.customerOf(division.customerId, divisionId)]);
  return { guests, groups, addresses, customer: { name: info.customer, division: info.division, phone: info.customerPhone ?? info.divisionPhone ?? "" } };
}

/** The four required filters (+ the optional ones) read from a query / body; errors come back per field. */
function readFilters(q) {
  const f = {}, e = {};
  const b = billingOf(q.billingFrom);
  if (!b) e.billingFrom = "Choose the billing company."; else f.billingFrom = b.value;
  f.customerId = posInt(q.customerId); if (!f.customerId) e.customerId = "Choose the customer.";
  f.divisionId = posInt(q.divisionId); if (!f.divisionId) e.divisionId = "Choose the division.";
  f.cityId = posInt(q.cityId); if (!f.cityId) e.cityId = "Choose the city.";
  f.groupId = posInt(q.groupId) || 0; f.guestId = posInt(q.guestId) || 0;
  for (const k of ["from", "to"]) { const v = str(q[k]); if (v) { if (isRealDate(v)) f[k] = v; else e[k] = "Enter a valid date."; } }
  if (f.from && f.to && f.to < f.from) e.to = "The to date is before the from date.";
  if (Object.keys(e).length) throw fieldsError(e);
  return f;
}

async function ownDivision(req, f) {
  const d = await Booking.findDivision(f.divisionId, scopeFilter(req, "d.company_details_id"));
  if (!d || Number(d.customerId ?? f.customerId) !== f.customerId) throw fieldsError({ divisionId: "This division does not belong to the chosen customer." });
  return d;
}

/** The invoice an edit works on, as the caller may edit it (live, unpaid, not settled); 404 / 409 otherwise. */
async function editable(req, id, tx, lock = false) {
  const base = await Inv.editBase(id, invScope(req), tx, lock);
  if (base) return base;
  if (!(await Inv.headOf(id, invScope(req), tx))) throw new AppError(404, "NOT_FOUND", "Invoice not found.");
  throw new AppError(409, "NOT_EDITABLE", "Only an unpaid invoice can be edited.");
}

/** GET /search?...[&invoiceId=n] : the duties to choose from. With an invoice being edited the list also has that invoice's own bookings and those billed on other invoices (flagged `onInvoice`). */
async function search(req) {
  const f = readFilters(req.query);
  await ownDivision(req, f);
  const invoiceId = posInt(req.query.invoiceId) || 0;
  if (invoiceId) {
    const base = await editable(req, invoiceId);
    const src = await filtersOf(base);
    if (src.customerId !== f.customerId || src.divisionId !== f.divisionId || src.cityId !== f.cityId) throw fieldsError({ bookings: "The filters do not match this invoice." });
  }
  const rows = await Inv.eligible(bookingScope(req), f, cfgOf, { limit: C.maxRows + 1, invoiceId });
  const capped = rows.length > C.maxRows;
  return { rows: (capped ? rows.slice(0, C.maxRows) : rows).map(({ total_rows, ...r }) => ({ ...r, own: Boolean(invoiceId) && r.onInvoice?.id === invoiceId })), capped, max: C.maxRows };
}

// ---- header -----------------------------------------------------------------------------------------------------------------------------
/** The bookings the user picked, checked against the filters (same customer / division / city / billing company, still unbilled, in scope). */
async function chosen(req, f, rawIds, invoiceId) {
  const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map(posInt).filter(Boolean))];
  if (!ids.length) throw fieldsError({ bookings: "Select at least one booking." });
  if (ids.length > C.maxBookings) throw fieldsError({ bookings: `An invoice can have at most ${C.maxBookings} bookings.` });
  const found = await Inv.eligible(bookingScope(req), f, cfgOf, { ids, invoiceId });
  if (found.length !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings can no longer be invoiced (already billed on another invoice, changed or outside your branch). Search again.");
  const bad = found.find((b) => (!invoiceId && b.billTo !== f.billingFrom) || b.customerId !== f.customerId || b.divisionId !== f.divisionId || b.cityId !== f.cityId);
  if (bad) throw new AppError(409, "NOT_BILLABLE", `Booking ${bad.bookingNo} does not match the chosen billing company, customer, division and city.`);
  return ids.map((id) => found.find((b) => b.id === id));
}

const { taxPlan } = require("../utils/invoiceTax");
const UNREGISTERED = "Un-Registered";
/** B2C bill-to defaults from the chosen bookings: the first guest of the first booking (name, phone) and that booking's reporting address; PAN / GSTIN empty = Un-Registered. */
function guestDefaults(bookings) {
  const b = bookings[0] ?? {};
  const g = (Array.isArray(b.guests) ? b.guests : []).find((x) => str(x?.name)) ?? null;
  return { name: str(g?.name) || str(b.personName), address: str(b.reportingAddress), phone: str(g?.phone) || str(b.personPhone), pan: "", gstin: "" };
}

/** What the user typed for a B2C invoice's "to" block (guest name, reporting address, phone, PAN, GSTIN); "Un-Registered" or nothing in PAN / GSTIN is saved as empty. */
function readGuest(body) {
  const g = body.guest ?? {}, e = {};
  const L = C.maxLength;
  const take = (k, max, label) => { const v = str(g[k]); if (v.length > max) e[`guest.${k}`] = `At most ${max} characters.`; return v; };
  const name = take("name", L.guestName), address = take("address", L.guestAddress), phone = take("phone", L.guestPhone);
  const reg = (k, max) => { const v = take(k, max); return v.toLowerCase() === UNREGISTERED.toLowerCase() ? "" : v; };
  const pan = reg("pan", L.guestPan).toUpperCase(), gstin = reg("gstin", L.guestGstin).toUpperCase();
  if (!name) e["guest.name"] = "Enter the guest name.";
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) e["guest.pan"] = "Enter a valid PAN (like ABCDE1234F) or leave it as Un-Registered.";
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(gstin)) e["guest.gstin"] = "Enter a valid GSTIN or leave it as Un-Registered.";
  if (Object.keys(e).length) throw fieldsError(e);
  return { name, address, phone, pan, gstin };
}
const typeOf = (body, fallback = "B2B") => { const t = str(body.invoiceType).toUpperCase(); if (!t) return fallback; if (t !== "B2B" && t !== "B2C") throw fieldsError({ invoiceType: "Choose B2B or B2C." }); return t; };

async function headerFor(req, f, bookings, tx) {
  await ownDivision(req, f);
  const [info, addresses] = await Promise.all([Inv.customerOf(f.customerId, f.divisionId, tx), Inv.addressesOf(f.divisionId, tx)]);
  const dates = bookings.flatMap((b) => [b.startDate, b.endDate]).sort();
  const bill = C.billingFrom.find((b) => b.value === f.billingFrom);
  const invoiceDate = today();
  const fy = financialYear(invoiceDate);
  const next = (await Inv.lastSequence(f.billingFrom, fy, tx)) + 1;
  const preferred = addresses.find((a) => a.cityId === f.cityId) ?? addresses[0] ?? null;
  return {
    customer: { name: info.customer, division: info.division, phone: info.customerPhone ?? info.divisionPhone ?? "" }, guest: guestDefaults(bookings), invoiceType: "B2B",
    addresses, addressId: preferred?.id ?? 0, billing: { value: bill.value, code: bill.code, label: bill.label },
    invoiceNo: invoiceNumber(bill.code, fy, next, C.numberDigits), invoiceDate, periodFrom: dates[0] ?? "", periodTo: dates[dates.length - 1] ?? "",
  };
}

async function preview(req) {
  const f = readFilters(req.body ?? {});
  const bookings = await chosen(req, f, req.body?.bookingIds);
  const [header, blocks] = await Promise.all([headerFor(req, f, bookings), blocksFor(bookings)]);
  return { header, blocks };
}

// ---- save -------------------------------------------------------------------------------------------------------------------------------
const EXTRA_KINDS = new Set(["custom", "note", "discount", "surcharge", "tax", "credit", "debit", "advance"]);

/** One typed number: a real number between 0 and `max` with at most `decimals` decimals; the error goes to `errors[key]`. */
function number(v, key, errors, { max = C.maxAmount, decimals = 2, required = true } = {}) {
  if (v === "" || v === null || v === undefined) { if (required) errors[key] = "Enter a number."; return 0; }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max || Math.round(n * 10 ** decimals) / 10 ** decimals !== n) { errors[key] = `Enter a number from 0 to ${max} (at most ${decimals} decimals).`; return 0; }
  return n;
}

/** The invoice's own details from a request body (dates, P.O. number, notes); errors come back per field. */
function readMeta(body) {
  const errors = {};
  const invoiceDate = str(body.invoiceDate), dueDate = str(body.dueDate), periodFrom = str(body.periodFrom), periodTo = str(body.periodTo);
  if (!isRealDate(invoiceDate)) errors.invoiceDate = "Enter the invoice date.";
  if (dueDate && !isRealDate(dueDate)) errors.dueDate = "Enter a valid due date."; else if (dueDate && isRealDate(invoiceDate) && dueDate < invoiceDate) errors.dueDate = "The due date is before the invoice date.";
  if ((periodFrom && !isRealDate(periodFrom)) || (periodTo && !isRealDate(periodTo))) errors.period = "Enter valid period dates.";
  else if (periodFrom && periodTo && periodTo < periodFrom) errors.period = "The period ends before it starts.";
  const poNumber = str(body.poNumber), notes = str(body.notes);
  if (poNumber.length > C.maxLength.poNumber) errors.poNumber = `At most ${C.maxLength.poNumber} characters.`;
  if (notes.length > C.maxLength.notes) errors.notes = `At most ${C.maxLength.notes} characters.`;
  if (Object.keys(errors).length) throw fieldsError(errors);
  return { invoiceDate, dueDate, periodFrom, periodTo, poNumber, notes };
}

/** The lines of an invoice from what the user sent (`given` = per booking edits, `extras` = extra rows) and the totals; field errors are thrown. */
/** The extra rows in the order they print: the user's rows, then the automatic taxes, then credit / debit notes and advances (which come after tax). */
function orderExtras(extras, taxes) {
  const last = new Set(["credit", "debit", "advance", "tds"]);
  const mine = extras.filter((x) => x?.kind !== "tax"); // taxes are never typed: they come from the address
  return [...mine.filter((x) => !last.has(x?.kind)), ...taxes.map(([description, percent]) => ({ kind: "tax", description, percent })), ...mine.filter((x) => last.has(x?.kind))];
}

/** `plan` = taxPlan(): without GST applicable nothing is taxable. */
function buildLines(blocks, given, extrasIn, plan) {
  const extras = orderExtras(extrasIn, plan.taxes);
  const lines = [];
  let position = 0;
  const lineErrors = {};
  blocks.forEach((block, bi) => {
    const sr = bi + 1;
    const sent = given.find((g) => posInt(g?.id) === block.id) ?? {};
    const taxable = plan.applicable && sent.taxable !== false;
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
        rate: row.mode === "rateQty" ? rate : null, qty: row.mode === "rateQty" ? qty : null, unit: row.unit, percent: null, amount: row.sign * amount, taxable,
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
    const l = { position: position++, sr: null, kind, line_key: "", booking_details_id: null, description, detail: null, rate: null, qty: null, unit: "", percent: null, amount: 0, taxable: kind === "custom" ? plan.applicable && x.taxable !== false : true };
    if (kind === "custom") { l.rate = number(x.rate, k, lineErrors); l.qty = number(x.qty, k, lineErrors, { max: C.maxQty, decimals: 3 }); l.amount = round2(l.rate * l.qty); }
    else if (kind === "tax") { l.percent = number(x.percent, k, lineErrors, { max: C.maxPercent, decimals: 3 }); l.description = description || "Tax"; }
    else if (kind !== "note") {
      const mode = kind === "discount" || kind === "surcharge" ? (x.mode === "percent" ? "percent" : "amount") : "amount";
      l.mode = mode; l.value = number(x.value, k, lineErrors, mode === "percent" ? { max: C.maxPercent, decimals: 3 } : {});
      if (!description) l.description = { discount: "Discount", surcharge: "Surcharge", credit: "Credit note", debit: "Debit note", advance: "Advance received" }[kind];
    }
    lines.push(l);
  });
  if (Object.keys(lineErrors).length) throw fieldsError(lineErrors);
  const priced = price(lines.map((l) => ({ ...l, amount: l.amount, value: l.value, mode: l.mode, percent: l.percent })));
  if (priced.error) throw fieldsError({ extras: priced.error.message });
  if (priced.totals.invoiceTotal > C.maxAmount * 10) throw fieldsError({ extras: "The invoice value is too large." });
  return { lines: priced.lines, totals: priced.totals };
}

/** The bill-to address a request chose (one of the division's addresses; none when the division has none). */
async function addressChoice(body, divisionId, tx) {
  const addresses = await Inv.addressesOf(divisionId, tx);
  const addressId = posInt(body.addressId) || 0;
  const address = addresses.find((a) => a.id === addressId) ?? null;
  if (addresses.length && !address) throw fieldsError({ addressId: "Choose an address of this division." });
  return address;
}

const extrasOf = (body) => {
  const extras = Array.isArray(body.extras) ? body.extras : [];
  if (extras.length > C.maxExtraRows) throw fieldsError({ extras: `At most ${C.maxExtraRows} extra rows are allowed.` });
  return extras;
};

/** A B2C invoice has no bill-to address; its taxes follow the address of the division (the one asked for, else the one in the booking's city, else the first). */
async function guestTaxAddress(body, divisionId, cityId, tx) {
  const addresses = await Inv.addressesOf(divisionId, tx);
  const wanted = posInt(body.addressId) || 0;
  return addresses.find((a) => a.id === wanted) ?? addresses.find((a) => a.cityId === cityId) ?? addresses[0] ?? null;
}

async function create(req) {
  const body = req.body ?? {};
  const f = readFilters(body);
  const meta = readMeta(body);
  const invoiceType = typeOf(body);
  const guest = invoiceType === "B2C" ? readGuest(body) : null;
  const given = Array.isArray(body.bookings) ? body.bookings : [];
  const bookings = await chosen(req, f, given.map((b) => b?.id));
  const extras = extrasOf(body);

  const result = await withTransaction(async (tx) => {
    // a second look under lock: the same bookings must still be unbilled
    await Inv.lockBookings(bookings.map((b) => b.id), tx);
    const again = await Inv.eligible(bookingScope(req), f, cfgOf, { ids: bookings.map((b) => b.id), tx });
    if (again.length !== bookings.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings were just billed or changed. Search again.");
    const blocks = await blocksFor(bookings, tx);
    const b2c = invoiceType === "B2C";
    const address = b2c ? null : await addressChoice(body, f.divisionId, tx);
    const taxAddress = b2c ? await guestTaxAddress(body, f.divisionId, f.cityId, tx) : address;
    const plan = taxPlan(taxAddress, C);
    const info = await Inv.customerOf(f.customerId, f.divisionId, tx);
    const party = b2c ? { name: guest.name, division: "", address: guest.address, phone: guest.phone, pan: guest.pan, gstin: guest.gstin }
      : { name: info.customer, division: info.division, address: address?.address ?? "", phone: info.customerPhone ?? info.divisionPhone ?? "", pan: address?.pan ?? "", gstin: address?.gstin ?? "" };
    const priced = buildLines(blocks, given, extras, plan);
    const T = priced.totals;

    // number
    const bill = billingOf(f.billingFrom);
    const fy = financialYear(meta.invoiceDate);
    await Inv.lockNumbers(tx);
    const seq = (await Inv.lastSequence(f.billingFrom, fy, tx)) + 1;
    const invoiceNo = invoiceNumber(bill.code, fy, seq, C.numberDigits);

    const branchId = again[0].branchId;
    const invoiceId = await Inv.insertInvoice({
      company_details_id: branchId, billing_from: f.billingFrom, financial_year: fy, invoice_seq: seq, invoice_no: invoiceNo, invoice_date: meta.invoiceDate, due_date: meta.dueDate || null, period_from: meta.periodFrom || null, period_to: meta.periodTo || null,
      po_number: meta.poNumber, notes: meta.notes, company_customer_details_id: f.customerId, company_customer_division_details_id: f.divisionId, city_id: f.cityId, company_customer_division_address_details_id: address?.id ?? 0,
      bill_name: party.name, bill_division: party.division, bill_address: party.address, bill_phone: party.phone, bill_pan: party.pan, bill_gstin: party.gstin, invoice_type: invoiceType, gst_applicable: plan.applicable,
      taxable_total: T.taxable, non_taxable_total: T.nonTaxable, discount_total: T.discount, surcharge_total: T.surcharge, tax_total: T.tax, note_total: T.notes, advance_total: T.advance, round_off: T.roundOff,
      invoice_total: T.invoiceTotal, payable_total: T.payable, create_by: employeeOf(req),
    }, tx);
    for (const l of priced.lines) await Inv.insertLine({ ...l, sales_invoice_id: invoiceId }, tx);
    for (const [i, block] of blocks.entries()) await Inv.insertInvoiceBooking(invoiceId, block.id, block.salesId, i + 1, tx);
    const done = await Inv.markBilled(bookings.map((b) => b.id), invoiceId, D.billedBillType, D.unbilledBillType, tx);
    if (done !== bookings.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings were just billed. Search again.");
    for (const b of bookings) await Booking.insertActivity(b.id, `${C.activity.created}: ${invoiceNo}`, employeeOf(req), tx);
    await Inv.addActivity(invoiceId, C.activity.created, employeeOf(req), tx);
    return { id: invoiceId, invoiceNo, total: T.invoiceTotal, payable: T.payable, bookings: bookings.length };
  });
  return result;
}

// ---- edit the whole invoice -------------------------------------------------------------------------------------------------------------
/** What more duties must match: the customer / division / city of the bookings already on the invoice (the bill-to may be another company). */
const filtersOf = async (base, tx) => {
  const src = (await Inv.bookingSource(base.id, tx)) ?? base;
  return { billingFrom: base.billingFrom, customerId: src.customerId, divisionId: src.divisionId, cityId: src.cityId, groupId: 0, guestId: 0 };
};

/** The header the edit screen starts with: the saved number and date, the division's addresses, the saved address. */
async function editHeader(base, tx) {
  const f = { customerId: base.customerId, divisionId: base.divisionId }; // the BILL TO of the invoice
  const [info, addresses] = await Promise.all([Inv.customerOf(f.customerId, f.divisionId, tx), Inv.addressesOf(f.divisionId, tx)]);
  const bill = billingOf(base.billingFrom);
  return {
    customer: { name: info.customer, division: info.division, phone: info.customerPhone ?? info.divisionPhone ?? "" }, invoiceType: base.invoiceType ?? "B2B",
    guest: base.invoiceType === "B2C" ? { name: base.billName, address: base.billAddress ?? "", phone: base.billPhone ?? "", pan: base.billPan ?? "", gstin: base.billGstin ?? "" } : null,
    addresses, addressId: addresses.some((a) => a.id === base.addressId) ? base.addressId : addresses[0]?.id ?? 0, billing: { value: bill.value, code: bill.code, label: bill.label },
    invoiceNo: base.invoiceNo, invoiceDate: base.invoiceDate, periodFrom: base.periodFrom ?? "", periodTo: base.periodTo ?? "",
  };
}

const text = (n) => (n === null || n === undefined ? "" : String(n));

/** GET /:id/edit : everything the Add screen needs to open this invoice: the fixed filters, the header, the rows (live from the duty slips) and what the user saved on top of them. */
async function editData(req, id) {
  const base = await editable(req, id);
  const ids = await Inv.bookingIdsOf(id);
  const src = await filtersOf(base);
  const bookings = await Inv.eligible(bookingScope(req), src, cfgOf, { ids, invoiceId: id });
  if (bookings.length !== ids.length) throw new AppError(409, "NOT_EDITABLE", "A booking of this invoice is no longer a closed duty (its duty slip was reopened or the booking cancelled), so the invoice cannot be edited. Cancel it instead.");
  const ordered = ids.map((x) => bookings.find((b) => b.id === x));
  const [blocks, saved, header] = await Promise.all([blocksFor(ordered), Inv.savedLines(id), editHeader(base)]);
  header.guest = header.guest ?? guestDefaults(ordered); // switching a B2B invoice to B2C starts from the first guest

  // what the user changed on top of the duty slip, per booking row
  const edits = {}, guestNames = {};
  for (const l of saved) {
    if ((l.kind !== "booking" && l.kind !== "extra") || !l.bookingId) continue;
    const block = blocks.find((b) => b.id === l.bookingId);
    const row = block?.rows.find((r) => r.key === l.key);
    if (!block || !row) continue;
    if (l.kind === "booking" && l.detail?.guests && l.detail.guests !== block.detail.guests) guestNames[block.id] = l.detail.guests;
    const put = (patch) => { edits[block.id] = { ...edits[block.id], [row.key]: patch }; };
    if (row.mode === "rateQty") { if (Number(l.rate) !== row.rate || Number(l.qty) !== row.qty) put({ rate: text(l.rate), qty: text(l.qty) }); }
    else if (Math.abs(Number(l.amount)) !== row.amount) put({ amount: text(Math.abs(l.amount)) });
  }
  // the extra rows
  const extras = saved.filter((l) => l.kind !== "booking" && l.kind !== "extra" && l.kind !== "tax").map((l) => {
    const percentMode = (l.kind === "discount" || l.kind === "surcharge") && l.percent !== null;
    return {
      kind: l.kind, description: l.description ?? "", rate: text(l.rate), qty: text(l.qty), taxable: l.taxable !== false, mode: percentMode ? "percent" : "amount",
      value: l.kind === "tax" || l.kind === "custom" || l.kind === "note" ? "" : percentMode ? text(l.percent) : text(Math.abs(l.amount)), percent: l.kind === "tax" ? text(l.percent) : "",
    };
  });
  const frame = base.periodFrom && base.periodTo ? { from: addDays(base.periodFrom, -15), to: addDays(base.periodTo, 15) } : defaultFrame();
  return {
    invoiceNo: base.invoiceNo, bookingIds: ids,
    filters: { billingFrom: base.billingFrom, customerId: String(src.customerId), divisionId: String(src.divisionId), cityId: String(src.cityId), groupId: "", guestId: "", ...frame },
    billTo: { customerId: base.customerId, divisionId: base.divisionId },
    invoiceType: base.invoiceType ?? "B2B", meta: { addressId: header.addressId, invoiceDate: base.invoiceDate, dueDate: base.dueDate ?? "", periodFrom: base.periodFrom ?? "", periodTo: base.periodTo ?? "", poNumber: base.poNumber },
    notes: base.notes, draft: { header, blocks }, edits, guestNames, extras,
  };
}

/** POST /:id/preview : the rows of the bookings chosen for an invoice being edited (its own and unbilled ones). */
async function previewEdit(req, id) {
  const base = await editable(req, id);
  const f = await filtersOf(base);
  const bookings = await chosen(req, f, req.body?.bookingIds, id);
  const [header, blocks] = await Promise.all([editHeader(base), blocksFor(bookings)]);
  header.guest = header.guest ?? guestDefaults(bookings);
  return { header, blocks };
}

/** POST /:id/update : the invoice is saved again (the same number): bookings may be added or taken off, rows, extras, totals and details are replaced. */
async function update(req, id) {
  const body = req.body ?? {};
  const meta = readMeta(body);
  const given = Array.isArray(body.bookings) ? body.bookings : [];
  const extras = extrasOf(body);
  return withTransaction(async (tx) => {
    const base = await editable(req, id, tx, true);
    const baseType = base.invoiceType ?? "B2B";
    const invoiceType = typeOf(body, baseType);
    const b2c = invoiceType === "B2C";
    const guest = b2c ? readGuest(body) : null;
    const f = await filtersOf(base, tx);
    const billing = billingOf(body.billingFrom) ?? billingOf(base.billingFrom); // the invoice may be issued by the other company; the bookings stay as they are
    if (str(body.billingFrom) && !billingOf(body.billingFrom)) throw fieldsError({ billingFrom: "Choose the billing company." });
    const bookings = await chosen(req, f, given.map((b) => b?.id), id);
    const ids = bookings.map((b) => b.id);
    const before = await Inv.bookingIdsOf(id, tx);
    await Inv.lockBookings([...new Set([...ids, ...before])], tx);
    const again = await Inv.eligible(bookingScope(req), f, cfgOf, { ids, tx, invoiceId: id });
    if (again.length !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings were just billed on another invoice or changed. Open the invoice again.");
    const blocks = await blocksFor(bookings, tx);
    // BILL TO: the company, division and address printed on the invoice; the bookings keep their own customer
    const billCustomerId = posInt(body.billCustomerId) || base.customerId, billDivisionId = posInt(body.billDivisionId) || base.divisionId;
    const billChanged = !b2c && (billCustomerId !== base.customerId || billDivisionId !== base.divisionId || baseType === "B2C");
    let bill = { customerId: base.customerId, divisionId: base.divisionId, name: base.billName, division: base.billDivision, phone: base.billPhone };
    if (billChanged) {
      const d = await Booking.findDivision(billDivisionId, scopeFilter(req, "d.company_details_id"), tx);
      if (!d || !d.active || Number(d.customerId) !== billCustomerId) throw fieldsError({ billTo: "Choose a division of the chosen company." });
      const info = await Inv.customerOf(billCustomerId, billDivisionId, tx);
      bill = { customerId: billCustomerId, divisionId: billDivisionId, name: info.customer, division: info.division, phone: info.customerPhone ?? info.divisionPhone ?? "" };
    }
    if (b2c) bill = { customerId: base.customerId, divisionId: base.divisionId, name: guest.name, division: "", phone: guest.phone };
    const address = b2c ? null : await addressChoice(body, bill.divisionId, tx);
    const plan = taxPlan(b2c ? await guestTaxAddress(body, bill.divisionId, base.cityId, tx) : address, C);
    const priced = buildLines(blocks, given, extras, plan);
    const T = priced.totals;

    const removed = before.filter((x) => !ids.includes(x)), added = ids.filter((x) => !before.includes(x));
    await Inv.releaseBookings(id, removed, D.unbilledBillType, D.billedBillType, tx);
    if (added.length) {
      for (const [i, block] of blocks.entries()) if (added.includes(block.id)) await Inv.insertInvoiceBooking(id, block.id, block.salesId, i + 1, tx);
      const done = await Inv.markBilled(added, id, D.billedBillType, D.unbilledBillType, tx);
      if (done !== added.length) throw new AppError(409, "NOT_BILLABLE", "Some of the added bookings were just billed. Open the invoice again.");
    }
    for (const [i, block] of blocks.entries()) if (!added.includes(block.id)) await Inv.setSerial(id, block.id, i + 1, tx);

    // another billing company = a number of its series (the old number is never reused)
    let invoiceNo = base.invoiceNo;
    if (billing.value !== base.billingFrom) {
      const fy = financialYear(meta.invoiceDate);
      await Inv.lockNumbers(tx);
      const seq = (await Inv.lastSequence(billing.value, fy, tx)) + 1;
      invoiceNo = invoiceNumber(billing.code, fy, seq, C.numberDigits);
      await Inv.renumber(id, { billingFrom: billing.value, financialYear: fy, seq, invoiceNo }, tx);
    }
    const ok = await Inv.rewriteInvoice(id, {
      invoice_date: meta.invoiceDate, due_date: meta.dueDate || null, period_from: meta.periodFrom || null, period_to: meta.periodTo || null, po_number: meta.poNumber, notes: meta.notes,
      company_customer_details_id: bill.customerId, company_customer_division_details_id: bill.divisionId, city_id: billChanged && baseType === "B2B" && address?.cityId ? address.cityId : base.cityId, bill_name: bill.name, bill_division: bill.division, bill_phone: bill.phone,
      company_customer_division_address_details_id: address?.id ?? 0, bill_address: b2c ? guest.address : address?.address ?? "", bill_pan: b2c ? guest.pan : address?.pan ?? "", bill_gstin: b2c ? guest.gstin : address?.gstin ?? "", invoice_type: invoiceType, gst_applicable: plan.applicable,
      taxable_total: T.taxable, non_taxable_total: T.nonTaxable, discount_total: T.discount, surcharge_total: T.surcharge, tax_total: T.tax, note_total: T.notes, advance_total: T.advance, round_off: T.roundOff,
      invoice_total: T.invoiceTotal, payable_total: T.payable,
    }, employeeOf(req), tx);
    if (!ok) throw new AppError(409, "NOT_EDITABLE", "This invoice can no longer be edited.");
    for (const l of priced.lines) await Inv.insertLine({ ...l, sales_invoice_id: id }, tx);

    for (const bid of added) await Booking.insertActivity(bid, `${C.activity.bookingAdded}: ${base.invoiceNo}`, employeeOf(req), tx);
    for (const bid of removed) await Booking.insertActivity(bid, `${C.activity.bookingTaken}: ${base.invoiceNo}`, employeeOf(req), tx);
    const parts = [`${C.activity.edited}: value ${base.total.toFixed(2)} to ${T.invoiceTotal.toFixed(2)}`];
    if (invoiceType !== baseType) parts.push(`invoice type ${baseType} changed to ${invoiceType}`);
    if (billChanged && !b2c) parts.push(`bill to ${base.billName}${base.billDivision ? ` - ${base.billDivision}` : ""} changed to ${bill.name}${bill.division ? ` - ${bill.division}` : ""}`);
    if (invoiceNo !== base.invoiceNo) parts.push(`billing company ${billingOf(base.billingFrom).company.name} to ${billing.company.name}, number ${base.invoiceNo} to ${invoiceNo}`);
    if (added.length) parts.push(`${added.length} booking(s) added`);
    if (removed.length) parts.push(`${removed.length} booking(s) taken off`);
    await Inv.addActivity(id, parts.join(", "), employeeOf(req), tx);
    return { id, invoiceNo, total: T.invoiceTotal, payable: T.payable, bookings: ids.length };
  });
}

/** GET /sales-invoices?stage=unpaid|paid|cancelled|all&...  the invoice list (a page + the totals of the whole filtered list). */
/** The filters of the list screen, checked (shared by the list and its Excel download). */
function listFilters(qy) {
  const stage = ["unpaid", "paid", "cancelled", "all"].includes(qy.stage) ? qy.stage : "unpaid";
  const f = { stage }, e = {};
  // the "All" list may be narrowed to one status
  if (stage === "all" && str(qy.status)) { if (["unpaid", "paid", "cancelled"].includes(str(qy.status))) f.stage = str(qy.status); else e.status = "Choose a valid status."; }
  if (str(qy.billingFrom)) { const b = billingOf(qy.billingFrom); if (b) f.billingFrom = b.value; else e.billingFrom = "Choose the billing company."; }
  f.customerId = posInt(qy.customerId) || 0; f.divisionId = posInt(qy.divisionId) || 0; f.cityId = posInt(qy.cityId) || 0;
  f.invoiceNo = str(qy.invoiceNo).slice(0, 40);
  for (const k of ["from", "to"]) { const v = str(qy[k]); if (v) { if (isRealDate(v)) f[k] = v; else e[k] = "Enter a valid date."; } }
  if (f.from && f.to && f.to < f.from) e.to = "The to date is before the from date.";
  if (Object.keys(e).length) throw fieldsError(e);
  return { f, stage, q: parseListQuery(qy, { sortable: Inv.LIST_SORTABLE, defaultSort: "invoiceDate", defaultDir: "desc", searchable: Inv.LIST_SEARCHABLE }) };
}

async function list(req) {
  const { f, stage, q } = listFilters(req.query ?? {});
  const { rows, total, sums } = await Inv.listPage(scopeFilter(req, "i.company_details_id"), f, q);
  return { ...listResult(rows.map((r) => ({ ...r, billingLabel: billingOf(r.billingFrom)?.label ?? "" })), total, q), sums, stage };
}

/** POST /sales-invoices/:id/cancel : the invoice is cancelled and its bookings go back to "unbilled". */
async function cancel(req, id) {
  const done = await withTransaction(async (tx) => {
    const r = await Inv.cancel(id, scopeFilter(req, "i.company_details_id"), employeeOf(req), D.unbilledBillType, D.billedBillType, tx);
    if (!r) return null;
    for (const bid of r.bookingIds) await Booking.insertActivity(bid, `${C.activity.cancelled}: ${r.invoiceNo}`, employeeOf(req), tx);
    await Inv.addActivity(id, C.activity.cancelled, employeeOf(req), tx);
    return r;
  });
  if (!done) throw new AppError(409, "NOT_CANCELLABLE", "This invoice was not found, is already cancelled, or is paid / settled (a paid invoice cannot be cancelled).");
  return { id, invoiceNo: done.invoiceNo, bookings: done.bookingIds.length };
}

const notFound = () => new AppError(404, "NOT_FOUND", "Invoice not found.");
const invScope = (req) => scopeFilter(req, "i.company_details_id");

/** A saved invoice with the billing company's printed details. */
async function load(req, id) {
  const inv = await Inv.invoiceById(id, invScope(req));
  if (!inv) throw notFound();
  const bill = billingOf(inv.billingFrom);
  return { ...inv, billingLabel: bill?.label ?? "", billingName: bill?.company?.name ?? "", company: bill?.company ?? null };
}

/** GET /sales-invoices/:id : a saved invoice for the view / print dialog (opening it is recorded in its activity). */
async function view(req, id) {
  const inv = await load(req, id);
  await Inv.addActivity(id, C.activity.viewed, employeeOf(req));
  return inv;
}

/** GET /:id/activity : what happened to the invoice. */
async function activity(req, id) {
  const h = await Inv.headOf(id, invScope(req));
  if (!h) throw notFound();
  return { invoiceNo: h.invoiceNo, rows: await Inv.activityOf(id) };
}

/** GET /:id/pdf : the invoice as a PDF file. */
async function pdf(req, id) {
  const inv = await load(req, id);
  const buffer = await invoicePdf(inv);
  await Inv.addActivity(id, C.activity.downloaded, employeeOf(req));
  return { buffer, name: `${inv.invoiceNo}.pdf` };
}

// ---- email ------------------------------------------------------------------------------------------------------------------------------
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

/** GET /:id/email : the words the email starts with and the addresses known for the customer. */
async function emailDefaults(req, id) {
  const inv = await load(req, id);
  if (inv.status !== "1") throw new AppError(409, "NOT_EMAILABLE", "A cancelled invoice cannot be emailed.");
  const known = await Inv.emailsOf(id);
  const company = inv.company?.name || inv.billingName;
  return {
    invoiceNo: inv.invoiceNo, to: known,
    subject: `Invoice ${inv.invoiceNo} from ${company}`,
    message: `Dear ${inv.billName},\n\nPlease find attached invoice ${inv.invoiceNo} dated ${showDate(inv.invoiceDate)} for Rs ${inv.payable.toFixed(2)}.\n\nRegards,\n${company}`,
    limits: C.email,
  };
}

/** POST /:id/email {to: [..], subject, message} : the PDF is sent to the addresses (SIMULATED until an email service is connected: see notify.service.js). */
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
  const attachment = { filename: `${inv.invoiceNo}.pdf`, content: await invoicePdf(inv) };
  let simulated = false;
  for (const addr of to) { const r = await Notify.deliver("email", addr, `${subject}\n\n${message}`, { attachments: [attachment] }); if (!r.ok) throw new AppError(502, "EMAIL_FAILED", `The email to ${addr} could not be sent.`); simulated = simulated || r.simulated; }
  await Inv.addActivity(id, simulated ? `Invoice email recorded, NOT sent (no email service connected yet): ${to.join(", ")}` : `${C.activity.emailed} ${to.join(", ")}`, employeeOf(req));
  return { sent: to.length, simulated };
}

// ---- attachments --------------------------------------------------------------------------------------------------------------------------
/** The invoice a file may be added to / read from (live or cancelled: files of a cancelled invoice can still be read, not added). */
async function ownInvoice(req, id) {
  const h = await Inv.headOf(id, invScope(req));
  if (!h) throw notFound();
  return h;
}

async function attachments(req, id) {
  const h = await ownInvoice(req, id);
  return { invoiceNo: h.invoiceNo, status: h.status, max: C.maxAttachments, rows: await Inv.attachmentsOf(id) };
}

/** POST /:id/attachments (multipart: file + title). */
async function attach(req, id) {
  const f = req.files?.file?.[0];
  const drop = () => stores.file.removeFiles(f?.filename);
  try {
    const h = await ownInvoice(req, id);
    if (h.status !== "1") throw new AppError(409, "NOT_ATTACHABLE", "A file cannot be added to a cancelled invoice.");
    if (!f) throw fieldsError({ file: "Choose a file." });
    if (!(await stores.file.hasValidSignature(f.filename))) throw fieldsError({ file: "This file is not a valid PDF / image." });
    const title = str(req.body?.title).slice(0, C.maxTitle);
    if ((await Inv.countAttachments(id)) >= C.maxAttachments) throw fieldsError({ file: `An invoice can have at most ${C.maxAttachments} attachments.` });
    await withTransaction(async (tx) => {
      await Inv.insertAttachment(id, { title, stored: f.filename, original: String(f.originalname || "").slice(0, 150) }, employeeOf(req), tx);
      await Inv.addActivity(id, `${C.activity.attached} ${title || f.originalname}`, employeeOf(req), tx);
    });
    return { id };
  } catch (err) { await drop(); throw err; }
}

/** The stored file of an attachment: its name on disk and the name to show. */
async function attachmentFile(req, id, attachmentId) {
  const h = await ownInvoice(req, id);
  const a = await Inv.attachmentById(id, attachmentId);
  if (!a) throw new AppError(404, "NOT_FOUND", "Attachment not found.");
  await Inv.addActivity(id, `${C.activity.opened} ${a.title || a.fileName}`, employeeOf(req));
  return { name: a.stored, label: `${h.invoiceNo}-${attachmentId}` };
}

async function detach(req, id, attachmentId) {
  await ownInvoice(req, id);
  await withTransaction(async (tx) => {
    const a = await Inv.attachmentById(id, attachmentId, tx);
    if (!a || !(await Inv.detachAttachment(id, attachmentId, employeeOf(req), tx))) throw new AppError(404, "NOT_FOUND", "Attachment not found.");
    await Inv.addActivity(id, `${C.activity.detached} ${a.title || a.fileName}`, employeeOf(req), tx);
  });
  return { id: attachmentId };
}

// ---- dispatch / track ------------------------------------------------------------------------------------------------------------------
const TODAY = today;
const validDate = isRealDate;
/** What may be recorded next, from the latest event. */
const nextSteps = (events) => {
  const last = events[events.length - 1]?.type;
  if (!last || last === "RETURNED") return ["DISPATCH"];
  if (last === "DELIVERED") return [];
  return ["IN_TRANSIT", "DELIVERED", "RETURNED"];
};

/** GET /:id/track : the dispatch history, the current status and what can be recorded next. */
async function track(req, id) {
  const h = await Inv.headOf(id, invScope(req));
  if (!h) throw notFound();
  const events = await Inv.dispatchEvents(id);
  return { invoiceNo: h.invoiceNo, invoiceDate: h.invoiceDate, live: h.status === "1", status: events[events.length - 1]?.type ?? "NOT_DISPATCHED", events, next: h.status === "1" ? nextSteps(events) : [], modes: C.dispatch.modes };
}

/** POST /:id/dispatch : the invoice has been sent to the customer (first time, or again after it came back). */
async function dispatch(req, id) {
  const L = C.dispatch.maxLength, b = req.body ?? {};
  const e = {};
  const date = str(b.date), mode = str(b.mode), courier = str(b.courier), trackingNo = str(b.trackingNo), person = str(b.person), remarks = str(b.remarks);
  if (!validDate(date)) e.date = "Enter the dispatch date."; else if (date > TODAY()) e.date = "The dispatch date cannot be in the future.";
  if (!C.dispatch.modes.includes(mode)) e.mode = "Choose how it was sent.";
  if (mode === "Courier" || mode === "Speed post") { if (!courier && mode === "Courier") e.courier = "Enter the courier name."; if (!trackingNo) e.trackingNo = "Enter the tracking / docket number."; }
  if (courier.length > L.courier) e.courier = `At most ${L.courier} characters.`;
  if (trackingNo.length > L.tracking) e.trackingNo = `At most ${L.tracking} characters.`;
  if (person.length > L.person) e.person = `At most ${L.person} characters.`;
  if (remarks.length > L.remarks) e.remarks = `At most ${L.remarks} characters.`;
  await withTransaction(async (tx) => {
    const h = await Inv.headOf(id, invScope(req), tx, true);
    if (!h) throw notFound();
    if (h.status !== "1") throw new AppError(409, "INVOICE_CANCELLED", "A cancelled invoice cannot be dispatched.");
    if (!e.date && date < h.invoiceDate) e.date = "The dispatch date cannot be before the invoice date.";
    if (Object.keys(e).length) throw fieldsError(e);
    if (!nextSteps(await Inv.dispatchEvents(id, tx)).includes("DISPATCH")) throw new AppError(409, "ALREADY_DISPATCHED", "This invoice is already dispatched. Use Track to record what happened to it.");
    await Inv.insertDispatchEvent(id, { type: "DISPATCHED", date, mode, courier, trackingNo, person, remarks }, employeeOf(req), tx);
    await Inv.addActivity(id, `${C.activity.dispatched}: ${mode}${courier ? ` ${courier}` : ""}${trackingNo ? `, ${trackingNo}` : ""}`, employeeOf(req), tx);
  });
  return { id };
}

/** POST /:id/track : record In transit / Delivered / Returned. */
async function trackUpdate(req, id) {
  const L = C.dispatch.maxLength, b = req.body ?? {};
  const e = {};
  const type = str(b.status), date = str(b.date), person = str(b.person), remarks = str(b.remarks);
  if (!["IN_TRANSIT", "DELIVERED", "RETURNED"].includes(type)) e.status = "Choose the new status.";
  if (!validDate(date)) e.date = "Enter the date."; else if (date > TODAY()) e.date = "The date cannot be in the future.";
  if (person.length > L.person) e.person = `At most ${L.person} characters.`;
  if (remarks.length > L.remarks) e.remarks = `At most ${L.remarks} characters.`;
  if (type === "DELIVERED" && !person && !e.person) e.person = "Enter who received it.";
  await withTransaction(async (tx) => {
    const h = await Inv.headOf(id, invScope(req), tx, true);
    if (!h) throw notFound();
    if (h.status !== "1") throw new AppError(409, "INVOICE_CANCELLED", "A cancelled invoice cannot be tracked.");
    const events = await Inv.dispatchEvents(id, tx);
    const last = events[events.length - 1];
    if (!e.date && last && date < last.date) e.date = "The date cannot be before the previous update.";
    if (Object.keys(e).length) throw fieldsError(e);
    if (!nextSteps(events).includes(type)) throw new AppError(409, "BAD_STATUS", last ? "That update is not possible after the current status." : "Dispatch the invoice first.");
    await Inv.insertDispatchEvent(id, { type, date, person, remarks }, employeeOf(req), tx);
    await Inv.addActivity(id, `${C.activity.tracked} ${{ IN_TRANSIT: "in transit", DELIVERED: "delivered", RETURNED: "returned" }[type]}`, employeeOf(req), tx);
  });
  return { id };
}

/** GET /sales-invoices/export : the whole filtered list as an Excel file. */
async function exportExcel(req) {
  const { f, q } = listFilters(req.query ?? {});
  return require("./salesInvoiceExport.service").build(req, f, q);
}

module.exports = { exportExcel, track, dispatch, trackUpdate, list, cancel, view, activity, pdf, emailDefaults, email, editData, previewEdit, update, attachments, attach, attachmentFile, detach, options, divisionLists, search, preview, create, rowsOf, readFilters };
