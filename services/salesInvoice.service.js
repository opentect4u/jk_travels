/**
 * Operations > Sales - Invoice > Add Sales Invoice.
 *   GET  /sales-invoices/options              billing companies, customers / divisions, cities, the date frame
 *   GET  /sales-invoices/division/:id         guests and groups of one division (the optional filters)
 *   GET  /sales-invoices/search?...           the closed, unbilled duties that match the filters
 *   POST /sales-invoices/preview              the invoice as it would begin (header + the rows of each chosen booking), nothing saved
 *   POST /sales-invoices                      the invoice is checked again and saved; its bookings become "billed"
 * The rows of a booking are read live from its closed duty slip (utils below), so a corrected duty slip shows here at once. Rate, quantity and amount of a row may be edited on the
 * invoice; the server accepts only rows the duty slip has, works every amount out again and adds the totals itself (utils/invoiceCalc.js).
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const List = require("../models/bookingList.model");
const Inv = require("../models/salesInvoice.model");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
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
function detailOf(b) {
  const guests = (b.guests ?? []).map((g) => [g.name, g.externalId ? `(ID : ${g.externalId})` : ""].filter(Boolean).join(" ")).filter(Boolean);
  // the invoice shows the FIRST guest; the user may pick another guest of the booking or type a name (guestOptions = all guests of the booking)
  const usage = `${b.usageHr || 0} Hours ${b.usageMin || 0} Min / ${Math.round((b.usageKm || 0) * 100) / 100} KMs`;
  return {
    bookingNo: b.bookingNo, guests: guests[0] ?? "—", guestOptions: guests,
    date: b.startDate === b.endDate ? showDate(b.startDate) : `${showDate(b.startDate)} to ${showDate(b.endDate)}`,
    vehicleNo: b.vehicleNo ?? "", vehicleType: b.billingVehicleType ?? b.usedVehicleType ?? "", dutyType: b.dutyType ?? "", city: b.city ?? "", usage,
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
    return { id: b.id, salesId: s.salesId, bookingNo: b.bookingNo, detail: detailOf(b), rows, dutyTotal: s.totalValue, rowsTotal: sum, matchesDuty: Math.abs(sum - round2(s.totalValue)) < 0.5, taxable: true };
  });
}

// ---- the screen's lists -----------------------------------------------------------------------------------------------------------------
const defaultFrame = () => { const to = today(); return { from: addDays(to, -(C.defaultDays - 1)), to }; };

async function options(req) {
  const [divisions, cities] = await Promise.all([Booking.divisionOptions(scopeFilter(req, "d.company_details_id")), List.cities()]);
  return {
    billingFrom: C.billingFrom.map(({ value, label, code }) => ({ value, label, code })), divisions, cities, ...defaultFrame(), invoiceDate: today(), gstPresets: C.gstPresets.map(({ key, label, taxes }) => ({ key, label, taxes })),
    limits: { maxRows: C.maxRows, maxBookings: C.maxBookings, maxExtraRows: C.maxExtraRows, maxAmount: C.maxAmount, maxQty: C.maxQty, maxLength: C.maxLength },
  };
}

async function divisionLists(req, divisionId) {
  const division = await Booking.findDivision(divisionId, scopeFilter(req, "d.company_details_id"));
  if (!division) throw new AppError(404, "NOT_FOUND", "Division not found.");
  const [guests, groups] = await Promise.all([Inv.guestsOfDivision(divisionId), Inv.groupsOfDivision(divisionId, scopeFilter(req, "company_details_id"))]);
  return { guests, groups };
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

async function search(req) {
  const f = readFilters(req.query);
  await ownDivision(req, f);
  const rows = await Inv.eligible(bookingScope(req), f, cfgOf, { limit: C.maxRows + 1 });
  const capped = rows.length > C.maxRows;
  return { rows: (capped ? rows.slice(0, C.maxRows) : rows).map(({ total_rows, ...r }) => r), capped, max: C.maxRows };
}

// ---- header -----------------------------------------------------------------------------------------------------------------------------
/** The bookings the user picked, checked against the filters (same customer / division / city / billing company, still unbilled, in scope). */
async function chosen(req, f, rawIds) {
  const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map(posInt).filter(Boolean))];
  if (!ids.length) throw fieldsError({ bookings: "Select at least one booking." });
  if (ids.length > C.maxBookings) throw fieldsError({ bookings: `An invoice can have at most ${C.maxBookings} bookings.` });
  const found = await Inv.eligible(bookingScope(req), f, cfgOf, { ids });
  if (found.length !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings can no longer be invoiced (already billed, changed or outside your branch). Search again.");
  const bad = found.find((b) => b.billTo !== f.billingFrom || b.customerId !== f.customerId || b.divisionId !== f.divisionId || b.cityId !== f.cityId);
  if (bad) throw new AppError(409, "NOT_BILLABLE", `Booking ${bad.bookingNo} does not match the chosen billing company, customer, division and city.`);
  return ids.map((id) => found.find((b) => b.id === id));
}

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
    customer: { name: info.customer, division: info.division, phone: info.customerPhone ?? info.divisionPhone ?? "" },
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

async function create(req) {
  const body = req.body ?? {};
  const f = readFilters(body);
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

  const given = Array.isArray(body.bookings) ? body.bookings : [];
  const bookings = await chosen(req, f, given.map((b) => b?.id));
  const extras = Array.isArray(body.extras) ? body.extras : [];
  if (extras.length > C.maxExtraRows) throw fieldsError({ extras: `At most ${C.maxExtraRows} extra rows are allowed.` });

  const result = await withTransaction(async (tx) => {
    // a second look under lock: the same bookings must still be unbilled
    await Inv.lockBookings(bookings.map((b) => b.id), tx);
    const again = await Inv.eligible(bookingScope(req), f, cfgOf, { ids: bookings.map((b) => b.id), tx });
    if (again.length !== bookings.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings were just billed or changed. Search again.");
    const blocks = await blocksFor(bookings, tx);

    // addresses
    const addresses = await Inv.addressesOf(f.divisionId, tx);
    const addressId = posInt(body.addressId) || 0;
    const address = addresses.find((a) => a.id === addressId) ?? null;
    if (addresses.length && !address) throw fieldsError({ addressId: "Choose an address of this division." });
    const info = await Inv.customerOf(f.customerId, f.divisionId, tx);

    // lines
    const lines = [];
    let position = 0;
    const lineErrors = {};
    blocks.forEach((block, bi) => {
      const sr = bi + 1;
      const sent = given.find((g) => posInt(g?.id) === block.id) ?? {};
      const taxable = sent.taxable !== false;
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
      const l = { position: position++, sr: null, kind, line_key: "", booking_details_id: null, description, detail: null, rate: null, qty: null, unit: "", percent: null, amount: 0, taxable: kind === "custom" ? x.taxable !== false : true };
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
    const T = priced.totals;
    if (T.invoiceTotal > C.maxAmount * 10) throw fieldsError({ extras: "The invoice value is too large." });

    // number
    const bill = billingOf(f.billingFrom);
    const fy = financialYear(invoiceDate);
    await Inv.lockNumbers(tx);
    const seq = (await Inv.lastSequence(f.billingFrom, fy, tx)) + 1;
    const invoiceNo = invoiceNumber(bill.code, fy, seq, C.numberDigits);

    const branchId = again[0].branchId;
    const invoiceId = await Inv.insertInvoice({
      company_details_id: branchId, billing_from: f.billingFrom, financial_year: fy, invoice_seq: seq, invoice_no: invoiceNo, invoice_date: invoiceDate, due_date: dueDate || null, period_from: periodFrom || null, period_to: periodTo || null,
      po_number: poNumber, notes, company_customer_details_id: f.customerId, company_customer_division_details_id: f.divisionId, city_id: f.cityId, company_customer_division_address_details_id: address?.id ?? 0,
      bill_name: info.customer, bill_division: info.division, bill_address: address?.address ?? "", bill_phone: info.customerPhone ?? info.divisionPhone ?? "", bill_pan: address?.pan ?? "", bill_gstin: address?.gstin ?? "",
      taxable_total: T.taxable, non_taxable_total: T.nonTaxable, discount_total: T.discount, surcharge_total: T.surcharge, tax_total: T.tax, note_total: T.notes, advance_total: T.advance, round_off: T.roundOff,
      invoice_total: T.invoiceTotal, payable_total: T.payable, create_by: employeeOf(req),
    }, tx);
    for (const l of priced.lines) await Inv.insertLine({ ...l, sales_invoice_id: invoiceId }, tx);
    for (const [i, block] of blocks.entries()) await Inv.insertInvoiceBooking(invoiceId, block.id, block.salesId, i + 1, tx);
    const done = await Inv.markBilled(bookings.map((b) => b.id), invoiceId, D.billedBillType, D.unbilledBillType, tx);
    if (done !== bookings.length) throw new AppError(409, "NOT_BILLABLE", "Some of the selected bookings were just billed. Search again.");
    for (const b of bookings) await Booking.insertActivity(b.id, `${C.activity.created}: ${invoiceNo}`, employeeOf(req), tx);
    return { id: invoiceId, invoiceNo, total: T.invoiceTotal, payable: T.payable, bookings: bookings.length };
  });
  return result;
}

module.exports = { options, divisionLists, search, preview, create, rowsOf, readFilters };
