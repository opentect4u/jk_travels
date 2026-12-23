/**
 * Close purchase duty: the trip as the supplier's car really ran (dates, times, km, parking / toll / other billing items, the scanned duty slip) and the purchase value
 * (what is owed to the supplier) worked out from it. A booking on a supplier's car whose duty slip is received (status 5, purchase_bill_type 1) is closed once: it gets a
 * td_booking_purchase row and becomes "unbilled" (purchase_bill_type 2); the closed duty slip can be edited until it is invoiced.
 *   GET  /purchase-duties/:id/close | /edit          the booking and the lists of the form (edit: with the saved values)
 *   POST /purchase-duties/:id/close/price | /edit/price   the bill for what was typed ("Get Price"), nothing is saved
 *   POST /purchase-duties/:id/close | /edit          the same bill is worked out again on the server and saved (multipart: the files + the fields)
 *   GET  /purchase-duties/:id/file/:kind             one attachment
 * The calculation itself is utils/purchaseCalc.js; the rates are the supplier's agreement running on the trip's start date.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const Edit = require("../models/bookingEdit.model");
const Close = require("../models/purchaseDutyClose.model");
const SalesClose = require("../models/salesDutyClose.model");
const BookingService = require("./booking.service");
const { stores } = require("../middleware/uploadPurchaseDutyFiles");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const Bill = require("../utils/dutyBill");
const Rates = require("../utils/dutyRates");
const { calculate, usageDays, usageHours, hoursAndMinutes } = require("../utils/purchaseCalc");

const D = config.purchaseDuties;
const { str, posInt, fieldsError, isRealDate } = BookingService;
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const num = (v) => Number(v ?? 0) || 0;
const hhmm = (text) => String(text ?? "").slice(0, 5);
const label = (list, id) => hhmm(list.find((t) => t.id === id)?.label ?? "") || "—";

/** The booking to close: 404 (unknown / out of scope) or 409 (not at the stage where its duty can be closed). */
async function closable(req, id, edit = false) {
  const b = await Edit.find(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  const x = await Close.extras(id);
  const mine = b.cancel === "0" && b.status === config.upcomingBookings.slipReceivedStatus && x.carType === D.supplierCarType && x.vendorId > 0;
  if (!mine) throw new AppError(409, edit ? "NOT_EDITABLE" : "NOT_CLOSABLE", edit ? "Only the duty slip of a closed, unbilled duty can be edited." : "Only a supplier's booking whose duty slip is received can have its duty closed.");
  if (edit) {
    if (x.purchaseBillType !== D.unbilledBillType || !x.alreadyClosed) throw new AppError(409, "NOT_EDITABLE", "Only the duty slip of a closed, unbilled duty can be edited.");
    return { b, x };
  }
  if (x.purchaseBillType !== D.receivedBillType) throw new AppError(409, "NOT_CLOSABLE", "Only a supplier's booking whose duty slip is received can have its duty closed.");
  if (x.alreadyClosed) throw new AppError(409, "ALREADY_CLOSED", "The duty of this booking is already closed.");
  return { b, x };
}

/** GET: the booking and the lists of the form. */
async function form(req, id, edit = false) {
  const { b, x } = await closable(req, id, edit);
  const saved = edit ? await Close.savedOf(id) : null;
  // First close only: the trip as the SALES close saved it is the starting point (one way: the sales side never reads purchase data, and an edit starts from the purchase's own saved slip).
  const sales = edit ? null : await SalesClose.savedOf(id);
  const L = await Booking.lookups();
  let vehicleTypeId = b.vehicleTypeId, dutyTypeId = b.dutyTypeId;
  if (sales && (await Close.rateFor(x.vendorId, b.startDate, b.cityId, sales.vehicleTypeId, sales.dutyTypeId))) ({ vehicleTypeId, dutyTypeId } = sales); // only when the supplier's agreement has a rate for it
  const found = await Close.rateFor(x.vendorId, b.startDate, b.cityId, vehicleTypeId, dutyTypeId);
  const r = Rates.fillMinimums(found ?? {}, await Booking.dutyType(dutyTypeId)); // no agreement rate: the duty type master's minimum hours / km, everything else 0 and editable
  return {
    booking: {
      id: b.id, bookingNo: b.bookingNo, customer: b.customer, division: b.division, startDate: b.startDate, endDate: b.endDate, reportingTimeId: b.reportingTimeId, dropTimeId: b.dropTimeId, garageStartTimeId: BookingService.garageStartTimeId(L, b),
      reportingAddress: b.reportingAddress, dropAddress: b.dropAddress, vehicleTypeId: b.vehicleTypeId, dutyTypeId: b.dutyTypeId, vehicleType: x.vehicleType, dutyType: x.dutyType, vehicleNo: x.vehicleNo, driverName: x.driverName ?? "",
      guests: b.guests ?? [], otherValue: x.salesValue, supplier: x.supplierName ?? "",
      detail: {
        city: x.cityName ?? "", bookedBy: [b.personName, b.personPhone && `(${b.personPhone})`].filter(Boolean).join(" "), guestList: x.guestList ?? [],
        startTime: `${label(L.reportingTimes, b.reportingTimeId)} (RT) / ${label(L.garageTimes, b.garageBeforeId)} (GT)`, endTime: label(L.dropTimes, b.dropTimeId),
        rates: { minHr: num(r.minHr), minKm: num(r.minKm), basicRate: num(r.basicRate), extraKmRate: num(r.extraKmRate), extraHrRate: num(r.extraHrRate), nextMoveKm: num(r.nextMoveKm), nextMoveHr: num(r.nextMoveHr), nextMove: r.nextMove ? String(r.nextMove) : "" },
        allowances: {
          overTimePerHour: num(r.overTimePerHour), outstation: num(r.outstationAllowance), overnight: num(r.outstationOvernightAllowance), sunday: num(r.sundayAllowance),
          earlyStart: num(r.earlyStartAllowance), earlyStartTime: r.earlyStartTime ?? "", night: num(r.nightAllowance), nightTime: r.nightAllowanceTime ?? "", extraDuty: num(r.extraDutyAllowance), driverDaily: num(r.driverDailyAllowance),
        },
      },
    },
    options: { reportingTimes: L.reportingTimes, dropTimes: L.dropTimes, vehicleTypes: L.vehicleTypes, dutyTypes: L.dutyTypes, billingItems: await SalesClose.billingItems() },
    rates: Rates.shape(saved ? saved.rates : r), rateSource: saved ? "saved" : "master", rateNote: saved || found ? null : NO_RATE_NOTE,
    applicable: await Close.applicableChoices(x.vendorId, b.startDate, b.cityId),
    saved: saved ? { ...saved, rates: undefined, invoiceId: undefined, lastDayWave: "0" } : sales && {
      startDate: sales.startDate, endDate: sales.endDate, startTimeId: sales.startTimeId, endTimeId: sales.endTimeId, garageOutKm: sales.garageOutKm, garageInKm: sales.garageInKm,
      parking: sales.parking, parkingFile: "", toll: sales.toll, tollFile: "", releasingPlace: sales.releasingPlace, remarks: sales.remarks, slipFile: "", vehicleTypeId, dutyTypeId, lastDayWave: "0", addValue: 0, discount: 0,
      items: sales.items.map((i) => ({ id: 0, billingItemId: i.billingItemId, amount: i.amount, file: "", label: i.label })), // amounts only: the sales prices, add / discount and files are not carried over
    },
    // closed = the sales duty was closed (null on edit); fetched = the trip fields were filled from it
    sales: { closed: edit ? null : !!sales, fetched: !!sales },
    limits: { maxKm: D.maxKm, maxAmount: D.maxAmount, maxItems: D.maxBillingItems, maxLength: D.maxLength, maxFileBytes: D.closeUpload.kinds.slip.maxBytes },
  };
}

const money = (raw, key, f, { required = true, max = D.maxAmount } = {}) => {
  const text = str(raw);
  if (text === "") { if (required) f[key] = "Enter the amount (0 if none)."; return 0; }
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > max || Math.round(n * 100) / 100 !== n) { f[key] = `Enter a number from 0 to ${max} (at most 2 decimals).`; return 0; }
  return n;
};

const NO_RATE_NOTE = "This vehicle and duty type has no rate in the supplier's agreement. The minimum hours and km come from the duty type master; enter the basic rate and the extra rates.";

/**
 * The supplier's agreement rates for the chosen vehicle and duty type, or the saved slip's own while it is edited with the same choice ("saved").
 * With no agreement rate the duty type master's minimum hours / km stand in (rest 0, editable): { rates, found }.
 */
async function resolveRates(b, x, vehicleTypeId, dutyTypeId, source) {
  const agreement = await Close.rateFor(x.vendorId, b.startDate, b.cityId, vehicleTypeId, dutyTypeId);
  if (source === "saved") {
    const old = await Close.savedOf(b.id);
    if (old && old.vehicleTypeId === vehicleTypeId && old.dutyTypeId === dutyTypeId) return { rates: { ...(agreement ?? {}), ...old.rates }, found: true };
  }
  return { rates: Rates.fillMinimums(agreement ?? {}, await Booking.dutyType(dutyTypeId)), found: !!agreement };
}

/** The typed values -> a checked input of the calculation (`f` collects the field errors). */
async function readInput(b, x, body, f) {
  const L = await Booking.lookups();
  const startDate = str(body.startDate), endDate = str(body.endDate);
  if (!isRealDate(startDate)) f.startDate = "Choose a valid start date.";
  if (!isRealDate(endDate)) f.endDate = "Choose a valid end date.";
  else if (!f.startDate && endDate < startDate) f.endDate = "The end date cannot be before the start date.";
  const startTime = L.reportingTimes.find((t) => t.id === posInt(body.startTimeId));
  const endTime = L.dropTimes.find((t) => t.id === posInt(body.endTimeId));
  if (!startTime) f.startTimeId = "Select the start time.";
  if (!endTime) f.endTimeId = "Select the end time.";
  const out = money(body.garageOutKm, "garageOutKm", f, { max: D.maxKm }), inn = money(body.garageInKm, "garageInKm", f, { max: D.maxKm });
  if (!f.garageOutKm && !f.garageInKm && !(inn > out)) f.garageInKm = "Garage in km must be more than garage out km.";
  const parking = money(body.parkingAmount, "parkingAmount", f), toll = money(body.tollAmount, "tollAmount", f);
  const vehicleTypeId = posInt(body.vehicleTypeId) || b.vehicleTypeId, dutyTypeId = posInt(body.dutyTypeId) || b.dutyTypeId;
  const vehicle = L.vehicleTypes.find((v) => v.id === vehicleTypeId);
  const duty = L.dutyTypes.find((d) => d.id === dutyTypeId);
  if (!vehicle) f.vehicleTypeId = "Select the vehicle type.";
  if (!duty) f.dutyTypeId = "Select the duty type.";
  else if (![1, 2].includes(duty.categoryId)) f.dutyTypeId = "This duty type cannot be billed here (it is neither Local nor Outstation).";

  // extra billing items
  let items = [];
  try { items = body.items ? JSON.parse(body.items) : []; } catch { f.items = "The billing items could not be read."; }
  if (!Array.isArray(items) || items.length > D.maxBillingItems) { f.items = `At most ${D.maxBillingItems} billing items.`; items = []; }
  const known = new Map((await SalesClose.billingItems()).map((i) => [i.id, i.label]));
  items = items.map((it, n) => {
    const billingItemId = posInt(it?.billingItemId);
    const e = {};
    if (!billingItemId || !known.has(billingItemId)) f[`items.${n}`] = "Select the billing item.";
    const amount = money(it?.amount, `items.${n}`, e, { required: true });
    if (e[`items.${n}`]) f[`items.${n}`] = e[`items.${n}`];
    else if (amount <= 0) f[`items.${n}`] = "Enter an amount above 0.";
    return { billingItemId, label: known.get(billingItemId) ?? "", amount, n };
  });
  if (Object.keys(f).length) return null;

  // the rates: the supplier's agreement running on the trip's start date
  const resolved = (await resolveRates(b, x, vehicleTypeId, dutyTypeId, str(body.rateSource))).rates;
  const typed = Rates.applyOverrides(resolved, body.rates, D.maxAmount); // the user may change the editable rates; the fixed ones stay the agreement's
  if (Object.keys(typed.errors).length) { Object.assign(f, typed.errors); return null; }
  const rates = { ...resolved, ...typed.rates };
  const pattern = resolved.pattern || config.billingPattern.defaultId;

  const sT = hhmm(startTime.label), eT = hhmm(endTime.label);
  const hours = usageHours(startDate, sT, endDate, eT);
  if (!(hours > 0)) { f.endTimeId = "The end must be after the start."; return null; }
  const days = usageDays(startDate, endDate);
  const km = Math.round((inn - out) * 100) / 100;
  const others = items.reduce((s, it) => s + it.amount, 0);
  return {
    startDate, endDate, startTime: sT, endTime: eT, startTimeId: startTime.id, endTimeId: endTime.id, garageOutKm: out, garageInKm: inn, usageKm: km, usageHours: hours, usageDay: days,
    parking, toll, items, others, vehicleTypeId, dutyTypeId, vehicle, duty, rates, pattern,
    calc: calculate({ pattern, category: duty.categoryId, startDate, endDate, startTime: sT, endTime: eT, usageDay: days, usageHours: hours, usageKm: km, rates, parking, toll, others, salesValue: x.salesValue }),
  };
}

/** POST /close/price: the bill of what was typed, nothing saved. */
async function price(req, id, edit = false) {
  const { b, x } = await closable(req, id, edit);
  const body = req.body || {};
  if (str(body.ratesOnly) === "1") return ratesOnly(b, x, body); // "Get price": the supplier's agreement rates for the chosen vehicle / duty type
  const f = {};
  const i = await readInput(b, x, body, f);
  if (!i) throw fieldsError(f);
  return { usageDay: i.usageDay, usageHours: i.usageHours, usageHoursText: hoursAndMinutes(i.usageHours), usageKm: i.usageKm, billingPattern: i.pattern, calc: i.calc, lines: Bill.startLines(i.calc, i.rates), fixed: { parking: i.parking, toll: i.toll, others: i.others }, rates: Rates.shape(i.rates) };
}

async function ratesOnly(b, x, body) {
  const L = await Booking.lookups();
  const vehicleTypeId = posInt(body.vehicleTypeId) || b.vehicleTypeId, dutyTypeId = posInt(body.dutyTypeId) || b.dutyTypeId;
  if (!L.vehicleTypes.some((v) => v.id === vehicleTypeId)) throw fieldsError({ vehicleTypeId: "Select the vehicle type." });
  if (!L.dutyTypes.some((d) => d.id === dutyTypeId)) throw fieldsError({ dutyTypeId: "Select the duty type." });
  const r = await resolveRates(b, x, vehicleTypeId, dutyTypeId, str(body.rateSource));
  return { rates: Rates.shape(r.rates), source: str(body.rateSource) === "saved" ? "saved" : "master", note: r.found ? null : NO_RATE_NOTE };
}

/** POST /close | /edit (multipart): saved with the bill worked out again here. */
async function close(req, id, edit = false) {
  const files = req.files || {};
  try {
    const { b, x } = await closable(req, id, edit);
    const old = edit ? await Close.savedOf(b.id) : null;
    if (edit && (!old || Number(old.invoiceId) > 0)) throw new AppError(409, "NOT_EDITABLE", "This duty slip is already invoiced and cannot be edited.");
    const f = {};
    const body = req.body || {};
    const releasingPlace = str(body.releasingPlace), remarks = str(body.remarks);
    if (!releasingPlace) f.releasingPlace = "Enter the releasing place.";
    else if (releasingPlace.length > D.maxLength.releasingPlace) f.releasingPlace = `At most ${D.maxLength.releasingPlace} characters.`;
    if (remarks.length > D.maxLength.remarks) f.remarks = `At most ${D.maxLength.remarks} characters.`;
    const i = await readInput(b, x, body, f);
    if (!i || Object.keys(f).length) throw fieldsError(f);
    for (const [kind, file] of Object.entries(files)) if (!(await stores[kind].hasValidSignature(file[0].filename))) throw fieldsError({ [kind]: "This file is not a valid PDF / image." });
    const name = (kind) => files[kind]?.[0]?.filename ?? (edit ? ({ parking: old.parkingFile, toll: old.tollFile, slip: old.slipFile })[kind] ?? "" : "");
    // the user corrected the lines of the bill after "Get Price" (add and edit): the counts and rates typed replace the calculated ones
    let ob = null;
    if (str(body.override)) {
      ob = Bill.read(body.override, { parking: i.parking, toll: i.toll, others: i.others }, D.maxAmount);
      if (ob.errors) throw fieldsError(ob.errors);
    }
    const c = ob ? { ...i.calc, ...Bill.asCalc(ob) } : i.calc, r = i.rates, w = Math.round;
    const t = hoursAndMinutes(i.usageHours);

    // edit: an extra billing item keeps its saved attachment unless a new file comes (items = [{ billingItemId, amount, keepId? }])
    let rawItems = [];
    try { rawItems = body.items ? JSON.parse(body.items) : []; } catch { rawItems = []; }
    const keptFile = (n) => (edit ? old.items.find((o) => o.id === posInt(rawItems[n]?.keepId))?.file ?? "" : "");
    const itemFile = (n) => files[`item${n}`]?.[0]?.filename ?? keptFile(n);

    await withTransaction(async (tx) => {
      if (edit) await Close.removePurchase(b.id, tx);
      const purchaseId = await Close.insertPurchase({
        company_details_id: x.branchId, booking_details_id: b.id, start_date: i.startDate, end_date: i.endDate, usage_day: i.usageDay, start_time: i.startTimeId, end_time: i.endTimeId,
        usage_time: String(Math.round(i.usageHours * 100) / 100), usage_hr: t.hr, usage_min: t.min, garage_out_km: i.garageOutKm, garage_in_km: i.garageInKm, usage_km: i.usageKm,
        parking_amount: i.parking, parking_attachment: name("parking"), toll_tax: i.toll, toll_tax_attachment: name("toll"), releasing_place: releasingPlace, remarks, scanned_duty_slip: name("slip"),
        vehicle_type_id: i.vehicleTypeId, duty_type_details_id: i.dutyTypeId,
        over_time_per_hour: w(r.overTimePerHour ?? 0), outstation_allowance: w(r.outstationAllowance ?? 0), outstation_overnight_allowance: w(r.outstationOvernightAllowance ?? 0), sunday_allowance: w(r.sundayAllowance ?? 0),
        early_start_allowance: w(r.earlyStartAllowance ?? 0), early_start_time: r.earlyStartTime || "00:00:00", night_allowance: w(r.nightAllowance ?? 0), night_allowance_time: r.nightAllowanceTime || "00:00:00",
        extra_duty_allowance: w(r.extraDutyAllowance ?? 0), driver_daily_allowance: w(r.driverDailyAllowance ?? 0),
        booking_vehicle_type_id: b.vehicleTypeId, booking_vehicle_type: x.vehicleType ?? "", booking_vehicle_no: x.vehicleNo ?? "", booking_duty_type_details_id: b.dutyTypeId, duty_type: i.duty.label,
        min_hour: w(r.minHr ?? 0), min_km: w(r.minKm ?? 0), basic_rate: w(r.basicRate ?? 0), extra_km: w(r.extraKmRate ?? 0), extra_hour: w(r.extraHrRate ?? 0),
        p_usage_day: c.usageDay, p_basic_rate: w(c.basicRate), p_extra_km: w(c.extraKm), p_per_extra_km_rate: w(c.extraKmRate), p_extra_time: c.extraHrHours, p_per_extra_hr_rate: w(c.extraHrRate), p_over_time: ob?.lines.overTime.n ?? 0, p_over_time_rate: ob ? ob.lines.overTime.rate : w(r.overTimePerHour ?? 0), p_extra_duty_allowance: ob?.lines.extraDuty.rate ?? 0, p_extra_duty_allowance_count: ob?.lines.extraDuty.n ?? 0, add_value: ob?.addValue ?? 0, discount: ob?.discount ?? 0,
        p_outstation_days: c.outstationDays, p_outstation_allowance: w(c.outstationRate), p_outstation_overnight_allowance: w(c.overnightRate),
        p_sunday: c.sundays, p_sunday_allowance: w(c.sundayRate), p_early_start_count: c.earlyCount, p_early_start_allowance: w(c.earlyRate), p_night_allowance: w(c.nightRate), p_night_allowance_count: c.nightCount,
        p_driver_daily_allowance: w(c.driverDailyRate), pv: ob ? ob.subtotal : c.total, total_pv: c.total, total_sales_value: x.salesValue, bill_type_for_edit: c.billTypeForEdit,
      }, tx);
      for (const it of i.items) await Close.insertBillingItem(purchaseId, b.id, x.branchId, { ...it, attachment: itemFile(it.n) }, tx);
      await Close.markClosed(b.id, D.unbilledBillType, c.total, tx);
      await Booking.insertActivity(b.id, edit ? D.activity.edited : D.activity.closed, employeeOf(req), tx);
    });
    if (edit) { // the saved files that this edit replaced or dropped
      const used = new Set([name("parking"), name("toll"), name("slip"), ...i.items.map((it) => itemFile(it.n))]);
      const dropped = [old.parkingFile, old.tollFile, old.slipFile, ...old.items.map((o) => o.file)].filter((fn) => fn && !used.has(fn));
      await Promise.all(dropped.map((fn) => stores.slip.removeFiles(fn).catch(() => {})));
    }
    return { id: b.id, total: c.total };
  } catch (err) {
    await Promise.all(Object.entries(files).map(([kind, file]) => stores[kind].removeFiles(file[0].filename)));
    throw err;
  }
}

/** GET /:id/file/:kind : the stored name of one attachment of the saved duty slip (kind = parking | toll | slip | item-<billing row id>). */
async function fileOf(req, id, kind) {
  const b = await Edit.find(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  const saved = await Close.savedOf(id);
  const m = /^item-(\d+)$/.exec(kind);
  const name = !saved ? "" : m ? saved.items.find((i) => i.id === Number(m[1]))?.file : ({ parking: saved.parkingFile, toll: saved.tollFile, slip: saved.slipFile })[kind];
  if (!name) throw new AppError(404, "NOT_FOUND", "There is no such attachment.");
  return { name, label: `${b.bookingNo}-${kind}` };
}

/** GET /:id/files : every attachment of the saved duty slip, to list them (kind is what GET /:id/file/:kind takes). */
async function filesOf(req, id) {
  const b = await Edit.find(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  const saved = await Close.savedOf(id);
  if (!saved) return [];
  return [
    saved.slipFile && { kind: "slip", label: "Scanned duty slip" },
    saved.parkingFile && { kind: "parking", label: "Parking", amount: saved.parking },
    saved.tollFile && { kind: "toll", label: "Toll tax", amount: saved.toll },
    ...saved.items.filter((i) => i.file).map((i) => ({ kind: `item-${i.id}`, label: i.label || "Billing item", amount: i.amount })),
  ].filter(Boolean);
}

/** GET /:id/slip : the saved duty slip as the printed form shows it (garage out / in, totals, releasing place, toll / parking / others). */
async function slip(req, id) {
  const b = await Edit.find(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  const s = await Close.savedOf(id);
  if (!s) throw new AppError(404, "NOT_FOUND", "The duty of this booking is not closed yet, so there is no filled duty slip.");
  const L = await Booking.lookups();
  const time = (list, tid) => String(list.find((t) => t.id === tid)?.label ?? "").slice(0, 5);
  return {
    startDate: s.startDate, endDate: s.endDate, startTime: time(L.reportingTimes, s.startTimeId), endTime: time(L.dropTimes, s.endTimeId),
    garageOutKm: s.garageOutKm, garageInKm: s.garageInKm, usageKm: s.usageKm, usageDay: s.usageDay, usageHr: s.usageHr, usageMin: s.usageMin,
    releasingPlace: s.releasingPlace, remarks: s.remarks, parking: s.parking, toll: s.toll, others: s.items.reduce((t, i) => t + i.amount, 0),
  };
}

/** POST /:id/remove-unbilled : take the closed (unbilled) duty back to "duty slip received": the saved duty slip, its billing items and attachments are deleted. Not once invoiced. */
async function reopen(req, id) {
  const { b } = await closable(req, id, true);
  const old = await Close.savedOf(b.id);
  if (!old) throw new AppError(409, "NOT_EDITABLE", "There is no closed duty to remove.");
  if (Number(old.invoiceId) > 0) throw new AppError(409, "NOT_EDITABLE", "This duty is already invoiced and cannot be removed from unbilled.");
  await withTransaction(async (tx) => {
    await Close.removePurchase(b.id, tx);
    await Close.markClosed(b.id, D.receivedBillType, 0, tx);
    await Booking.insertActivity(b.id, D.activity.reopened, employeeOf(req), tx);
  });
  const names = [old.parkingFile, old.tollFile, old.slipFile, ...old.items.map((o) => o.file)].filter(Boolean);
  await Promise.all(names.map((fn) => stores.slip.removeFiles(fn).catch(() => {})));
  return { id: b.id };
}

module.exports = {
  slip, reopen,
  filesOf,
  fileOf, form, price, close,
  editForm: (req, id) => form(req, id, true), editPrice: (req, id) => price(req, id, true), edit: (req, id) => close(req, id, true),
};
