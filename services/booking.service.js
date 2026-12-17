/**
 * New booking rules. ONE save creates the booking(s), their guests, labels and first activity line, and keeps the people masters up to date,
 * all in one transaction. The server decides everything that matters (branch, rates, booking number): the client only sends what the user chose.
 *
 *  - Booking person / guests: a name picked from the suggestions arrives with its id; its phone / email are saved back to the master when changed.
 *    A name that was typed (no id) is a NEW entry: an existing master row with the same name + phone is reused, otherwise one is created.
 *  - A Local-type duty with a date range becomes one booking per day (same data, own booking number; only the FIRST day keeps the reporting / drop address, the others are left blank to be filled in later); other duties one booking from start to end date (config.booking.onePerDayCategoryIds).
 *  - Rates are taken from the division's agreement running on each booking date and stored on the booking.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const Person = require("../models/bookingPerson.model");
const { withTransaction } = require("../models/MasterModule");
const { badRequest } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const C = config.booking;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = new RegExp(`^\\d{${C.phoneDigits.min},${C.phoneDigits.max}}$`);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const posInt = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

// ---- dates (plain "YYYY-MM-DD" strings; arithmetic in UTC so the server's time zone cannot shift a day) ----------------------------
const toUtc = (s) => new Date(`${s}T00:00:00Z`);
const fmt = (d) => d.toISOString().slice(0, 10);
const isRealDate = (s) => DATE.test(s) && fmt(toUtc(s)) === s;
const addDays = (s, n) => fmt(new Date(toUtc(s).getTime() + n * 86_400_000));
const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
const today = () => { const n = new Date(); return fmt(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))); };
const addMonths = (s, m) => { const d = toUtc(s); d.setUTCMonth(d.getUTCMonth() + m); return fmt(d); };

/** Financial year code of a day: April 2026 - March 2027 -> "2627". */
function financialYear(s) {
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}
/** JK + branch code + month (2 digits) + financial year (4 digits, e.g. 2627) + 6-digit running number of the branch and year (000001, 000002, ...). Month and year are those of the day the booking is made. */
const bookingNumber = (branchCode, day, n) => `JK${branchCode.replace(/[^A-Za-z0-9]/g, "")}${day.slice(5, 7)}${financialYear(day)}${String(n).padStart(6, "0")}`;

// ---- price lookup (also used by the Get Price button) ----------------------------------------------------------------------------------
const money = (n) => String(Number(n)); // "12.50" -> "12.5", 450 -> "450"

/** The booking-ready price of a choice on a date, or null when the division has no running agreement / no applicable rate for it. */
async function priceFor(divisionId, date, cityId, vehicleTypeId, dutyTypeId, tx) {
  const agreement = await Booking.agreementOn(divisionId, date, tx);
  if (!agreement) return null;
  const r = await Booking.rateFor(agreement.id, cityId, vehicleTypeId, dutyTypeId, tx);
  if (!r) return null;
  // Min Hr / Min KM always come from the duty type master, never from the rate card
  const duty = await Booking.dutyType(dutyTypeId, tx);
  return { agreement, ...r, ...(duty ? { minHr: duty.minHr, minKm: duty.minKm } : {}) };
}

/** City > vehicle type > duty type options of the agreement running on a date. */
async function rateOptions(divisionId, date) {
  const agreement = await Booking.agreementOn(divisionId, date);
  if (!agreement) return { agreement: null, cities: [] };
  const cities = [];
  for (const r of await Booking.rateTreeRows(agreement.id)) {
    let c = cities.find((x) => x.id === r.cityId);
    if (!c) cities.push((c = { id: r.cityId, name: r.city, vehicles: [] }));
    let v = c.vehicles.find((x) => x.id === r.vehicleTypeId);
    if (!v) c.vehicles.push((v = { id: r.vehicleTypeId, name: r.vehicle, duties: [] }));
    if (!v.duties.some((d) => d.id === r.dutyTypeId)) v.duties.push({ id: r.dutyTypeId, name: r.duty, categoryId: r.categoryId });
  }
  return { agreement, cities };
}

const RATE_KEYS = ["minHr", "minKm", "basicRate", "extraHrRate", "extraKmRate"];
/** The five typed rates of the request: { minHr, ... } as numbers, or null (and an error on `price`) when missing / invalid. */
function checkRates(raw, f) {
  const out = {};
  for (const k of RATE_KEYS) {
    const v = raw?.[k];
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (!Number.isFinite(n) || n < 0 || n > C.rateInput.max || Math.round(n * 10 ** C.rateInput.decimals) / 10 ** C.rateInput.decimals !== n) { f.price = `Enter the ${k === "minHr" ? "Min Hr" : k === "minKm" ? "Min KM" : k === "basicRate" ? "Basic rate" : k === "extraHrRate" ? "Extra Hr" : "Extra KM"} as a number from 0 to ${C.rateInput.max} (at most ${C.rateInput.decimals} decimals).`; return null; }
    out[k] = n;
  }
  return out;
}

/** The price a booking of one day is saved with: the agreement's rate (`fetched`, may be null) with the user's changes on top. `first` = the rate of the start date the user saw. */
function finalPrice(fetched, first, typed) {
  if (!fetched) return { ...typed, nextMoveKm: 0, nextMoveHr: 0, nextMove: 0, overTimePerHour: 0, outstationAllowance: 0, outstationOvernightAllowance: 0, sundayAllowance: 0, earlyStartAllowance: 0, earlyStartTime: C.noRateDefaults.earlyStartTime, nightAllowance: 0, nightAllowanceTime: C.noRateDefaults.nightAllowanceTime, extraDutyAllowance: 0, driverDailyAllowance: 0, fromMaster: false };
  // a value the user did not change follows that day's own agreement rate (a range over a new agreement keeps working)
  const pick = (k) => (first && typed[k] === Number(first[k]) ? fetched[k] : typed[k]);
  return { ...fetched, basicRate: pick("basicRate"), extraHrRate: pick("extraHrRate"), extraKmRate: pick("extraKmRate"), fromMaster: true };
}

// ---- validation --------------------------------------------------------------------------------------------------------------------------
/** A contact (booking person or guest) from the request. `saved` = the master row the id points to (its unchanged phone / email are not re-checked: old data is dirty). */
function checkContact(raw, key, f, { nameMax, phoneRequired, saved }) {
  const name = str(raw?.name), phone = str(raw?.phone), email = str(raw?.email), externalId = str(raw?.externalId);
  const same = (field, value) => Boolean(saved) && String(saved[field] ?? "") === value;
  if (!name) f[`${key}.name`] = "Enter the name.";
  else if (name.length > nameMax) f[`${key}.name`] = `Name must be at most ${nameMax} characters.`;
  if (!phone) { if (phoneRequired) f[`${key}.phone`] = "Enter the phone number."; }
  else if (!same("phone", phone) && !PHONE.test(phone)) f[`${key}.phone`] = `Enter ${C.phoneDigits.min}-${C.phoneDigits.max} digits (numbers only).`;
  if (email && !same("email", email) && (email.length > C.maxLength.email || !EMAIL.test(email))) f[`${key}.email`] = "Enter a valid email address.";
  if (externalId.length > C.maxLength.externalId) f[`${key}.externalId`] = `ID must be at most ${C.maxLength.externalId} characters.`;
  return { name, phone, email, externalId, id: posInt(raw?.id) };
}

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The booking person master row: a picked one (same name as its saved row) is updated when its phone / email changed; a typed one is found (same name + phone) or added. */
async function personMasterId(division, person, saved, tx) {
  let personId = saved && sameName(saved.name, person.name) ? saved.id : 0;
  if (personId) {
    if (saved.phone !== person.phone || saved.email !== person.email) await Booking.updatePersonContact(personId, person.phone, person.email, tx);
    return personId;
  }
  const existing = await Booking.personByNamePhone(division.id, person.name, person.phone, tx);
  if (existing) {
    if (existing.email !== person.email && person.email) await Booking.updatePersonContact(existing.id, person.phone, person.email, tx);
    return existing.id;
  }
  return Person.insert({ id: division.id, customerId: division.customerId, branchId: division.branchId }, { name: person.name, mobile: person.phone, email: person.email, active: true }, tx);
}

/**
 * The guest master row for a guest of a booking: a picked one (same name as its saved row) is updated when its phone / email changed; a typed one reuses the
 * row with the same name + phone, or becomes a new row. Returns the master id. Call inside a transaction.
 */
async function guestMasterId(division, g, saved, reportingAddress, dropAddress, tx) {
  let masterId = saved && sameName(saved.name, g.name) ? saved.id : 0;
  if (masterId) {
    if (saved.phone !== g.phone || saved.email !== g.email) await Booking.updateGuestContact(masterId, g.phone, g.email, tx);
    return masterId;
  }
  const existing = await Booking.guestByNamePhone(division, g.name, g.phone, tx);
  if (existing) {
    if (existing.email !== g.email && g.email) await Booking.updateGuestContact(existing.id, g.phone, g.email, tx);
    return existing.id;
  }
  return Booking.insertGuest(division, g, reportingAddress, dropAddress, tx);
}

/**
 * POST body: { divisionId, customerId?, person:{id?,name,phone,email,externalId}, guests:[{id?,name,phone,email,externalId}], startDate, endDate, reportingTimeId, dropTimeId,
 *   garageBeforeId, cityId, vehicleTypeId, dutyTypeId, reportingAddress, dropAddress, shortReportingAddress, flightTrainNumber, dispatchCityId, billTo, bookingType,
 *   labelIds:[], remarks, operatorNotes }
 * `opts.groupId` tags the bookings with a booking group (the caller has checked it); `opts.dryRun` validates everything and returns what WOULD be created, writing nothing.
 * Errors are keyed by the same names ("person.phone", "guests.1.name", "startDate", ...).
 */
async function create(req, { groupId = 0, dryRun = false, allowMissingRate = false } = {}) {
  const b = req.body || {};
  const f = {};
  const scope = scopeFilter(req, "d.company_details_id");

  // division (and so customer + branch)
  const divisionId = posInt(b.divisionId);
  let division = null;
  if (!divisionId) f.divisionId = "Select the division.";
  else {
    division = await Booking.findDivision(divisionId, scope);
    if (!division) f.divisionId = "Unknown division.";
    else if (!division.active) f.divisionId = "This division or its customer is inactive.";
    else if (!division.branchId) f.divisionId = "This division has no branch, so it cannot take bookings.";
    else if (b.customerId && posInt(b.customerId) !== division.customerId) f.customerId = "This division does not belong to the selected customer.";
  }

  // contacts
  const savedPerson = division && posInt(b.person?.id) ? await Booking.personById(division.id, posInt(b.person.id)) : null;
  const person = checkContact(b.person, "person", f, { nameMax: C.maxLength.personName, phoneRequired: true, saved: savedPerson });
  const rawGuests = Array.isArray(b.guests) ? b.guests : [];
  if (rawGuests.length === 0) f.guests = "Add at least one guest.";
  else if (rawGuests.length > C.maxGuests) f.guests = `Add at most ${C.maxGuests} guests.`;
  const savedGuests = await Promise.all(rawGuests.slice(0, C.maxGuests).map((g) => (division && posInt(g?.id) ? Booking.guestById(division, posInt(g.id)) : null)));
  const guests = rawGuests.slice(0, C.maxGuests).map((g, i) => checkContact(g, `guests.${i}`, f, { nameMax: C.maxLength.guestName, phoneRequired: false, saved: savedGuests[i] }));
  const seen = new Set();
  guests.forEach((g, i) => {
    const k = `${g.name.toLowerCase()}|${g.phone}`;
    if (g.name && seen.has(k) && !f[`guests.${i}.name`]) f[`guests.${i}.name`] = "This guest is listed twice.";
    seen.add(k);
  });

  // dates
  const startDate = str(b.startDate), endDate = str(b.endDate);
  let span = 0;
  if (!isRealDate(startDate)) f.startDate = "Choose the start date.";
  else if (startDate < addMonths(today(), -C.startDateWindow.pastMonths) || startDate > addMonths(today(), C.startDateWindow.futureMonths)) f.startDate = `The start date must be within ${C.startDateWindow.pastMonths} months back and ${C.startDateWindow.futureMonths} months ahead.`;
  if (!isRealDate(endDate)) f.endDate = "Choose the end date.";
  else if (isRealDate(startDate)) {
    span = daysBetween(startDate, endDate) + 1;
    if (span < 1) f.endDate = "The end date cannot be before the start date.";
    else if (span > C.maxDays) f.endDate = `The end date can be at most ${C.maxDays - 1} days after the start date.`;
  }

  // lookups
  const L = await Booking.lookups();
  const has = (list, id) => list.some((x) => x.id === id);
  const reportingTimeId = posInt(b.reportingTimeId), dropTimeId = posInt(b.dropTimeId), garageBeforeId = posInt(b.garageBeforeId), dispatchCityId = posInt(b.dispatchCityId);
  if (!has(L.reportingTimes, reportingTimeId)) f.reportingTimeId = "Select the reporting time.";
  if (!has(L.dropTimes, dropTimeId)) f.dropTimeId = "Select the estimated drop time.";
  if (!has(L.garageTimes, garageBeforeId)) f.garageBeforeId = "Select when to start from the garage.";
  if (!has(L.cities, dispatchCityId)) f.dispatchCityId = "Select the dispatch city.";
  const billTo = str(b.billTo), bookingType = str(b.bookingType);
  if (!C.billTo.some((x) => x.value === billTo)) f.billTo = "Select who to bill.";
  if (!C.bookingTypes.some((x) => x.value === bookingType)) f.bookingType = "Select the booking type.";
  const labelIds = [...new Set((Array.isArray(b.labelIds) ? b.labelIds : []).map(posInt).filter(Boolean))];
  if (labelIds.some((id) => !has(L.labels, id))) f.labelIds = "One of the labels is not available.";

  // text fields
  const text = (key, max, label) => { const v = str(b[key]); if (v.length > max) f[key] = `${label} must be at most ${max} characters.`; return v; };
  const reportingAddress = text("reportingAddress", C.maxLength.address, "Reporting address");
  const dropAddress = text("dropAddress", C.maxLength.address, "Drop address");
  const shortReportingAddress = text("shortReportingAddress", C.maxLength.shortAddress, "Short reporting address");
  const flightTrainNumber = text("flightTrainNumber", C.maxLength.flightTrain, "Flight / train number");
  const remarks = text("remarks", C.maxLength.remarks, "Customer remarks");
  const operatorNotes = text("operatorNotes", C.maxLength.remarks, "JK Travels remarks");

  // city / vehicle / duty: any active master value (a rate is looked up for it below, it is not required)
  const cityId = posInt(b.cityId), vehicleTypeId = posInt(b.vehicleTypeId), dutyTypeId = posInt(b.dutyTypeId);
  if (!has(L.cities, cityId)) f.cityId = "Select the city.";
  if (!has(L.vehicleTypes, vehicleTypeId)) f.vehicleTypeId = "Select the vehicle type.";
  const duty = dutyTypeId ? await Booking.dutyType(dutyTypeId) : null;
  if (!duty) f.dutyTypeId = "Select the duty type.";

  let days = [];
  if (division && duty && !f.startDate && !f.endDate) {
    days = C.onePerDayCategoryIds.includes(duty.categoryId) ? Array.from({ length: span }, (_, i) => addDays(startDate, i)).map((d) => ({ start: d, end: d })) : [{ start: startDate, end: endDate }];
  }
  const prices = [], warnings = [];
  if (days.length && !f.cityId && !f.vehicleTypeId) {
    // `rates` absent (the clone action): every day must have an agreement rate, which is used as it is
    const typed = b.rates === undefined ? null : checkRates(b.rates, f);
    if (typed || b.rates === undefined) {
      const fetched = [];
      for (const d of days) fetched.push(await priceFor(division.id, d.start, cityId, vehicleTypeId, dutyTypeId));
      const missing = typed ? -1 : fetched.findIndex((p) => !p);
      const noRate = (i) => `No rate is set for this city, vehicle type and duty type on ${days[i].start.split("-").reverse().join("-")}. The booking is saved with zero rates; edit them on the Edit Booking page.`;
      if (missing >= 0 && allowMissingRate) {
        // group upload: a missing rate is only a warning, the booking is saved with zero rates for the user to fill in later
        const zero = Object.fromEntries(RATE_KEYS.map((k) => [k, 0]));
        fetched.forEach((p, i) => { if (!p) warnings.push(noRate(i)); prices.push(p ?? finalPrice(null, null, zero)); });
      } else if (missing >= 0) f.dutyTypeId = `No rate is set for this city, vehicle type and duty type on ${days[missing].start.split("-").reverse().join("-")}. Check the division's rate agreement.`;
      else for (const p of fetched) prices.push(typed ? finalPrice(p, fetched[0], typed) : p);
    }
  }

  // Min Hr / Min KM are not typed or taken from the rate card: they are the duty type master's values
  for (const p of prices) { p.minHr = duty.minHr; p.minKm = duty.minKm; }

  if (Object.keys(f).length) throw fieldsError(f);
  if (dryRun) {
    const p0 = prices[0];
    return { dryRun: true, warnings, bookings: days.map((d) => ({ startDate: d.start, endDate: d.end })), price: { minHr: Number(p0.minHr), minKm: Number(p0.minKm), basicRate: Number(p0.basicRate), extraHrRate: Number(p0.extraHrRate), extraKmRate: Number(p0.extraKmRate) } };
  }

  const employeeId = req.auth.user.employeeId ?? 0;
  const created = await withTransaction(async (tx) => {
    // --- the booking person: a picked one is updated, a typed one is found (same name + phone) or added
    const personId = await personMasterId(division, person, savedPerson, tx);

    // --- the guests, the same way
    const guestIds = [];
    for (const [i, g] of guests.entries()) guestIds.push(await guestMasterId(division, g, savedGuests[i], reportingAddress, dropAddress, tx));

    // --- one booking per day (or one for the whole range)
    const fy = financialYear(today());
    const madeOn = today();
    let seq = await Booking.lastSequence(division.branchId, division.branchCode, fy, tx);
    const bookings = [];
    for (const [i, d] of days.entries()) {
      const p = prices[i];
      seq += 1;
      const bookingNo = bookingNumber(division.branchCode, madeOn, seq);
      const id = await Booking.insertBooking({
        company_details_id: division.branchId, company_customer_details_id: division.customerId, company_customer_division_details_id: division.id,
        booking_person_details_id: personId, name: person.name, contact_no: person.phone, email: person.email, booking_id: person.externalId,
        city_id: cityId, vehicle_type_id: vehicleTypeId, allot_vehicle_type_id: 0, vendor_details_id: 0, duty_type_details_id: dutyTypeId,
        start_date: d.start, end_date: d.end, reporting_time_id: reportingTimeId, esimate_drop_time_id: dropTimeId, garage_before_time_id: garageBeforeId,
        // the days after the first keep no addresses: the user fills them in later
        reporting_address: i === 0 ? reportingAddress : "", drop_address: i === 0 ? dropAddress : "", short_reporting_address: i === 0 ? shortReportingAddress : "",  flight_train_number: flightTrainNumber,
        dispatch_center_id: dispatchCityId, bill_to: billTo,
        min_hour: money(p.minHr), min_km: money(p.minKm), basic_price: money(p.basicRate), per_extra_km_rate: money(p.extraKmRate), per_extra_hr_rate: money(p.extraHrRate),
        next_move_km: money(p.nextMoveKm), next_move_hr: money(p.nextMoveHr), next_move: p.nextMove,
        booking_type: bookingType, remarks, operator_notes: operatorNotes, status: C.newStatus, create_by: employeeId, financial_year: fy, booking_no: bookingNo,
        cancellation_reason: "", cancellation_by: 0, cancellation_date: "", restore_by: 0, restore_date: "",
        over_time_per_hour: p.overTimePerHour, outstation_allowance: p.outstationAllowance, outstation_overnight_allowance: p.outstationOvernightAllowance, sunday_allowance: p.sundayAllowance,
        early_start_allowance: p.earlyStartAllowance, early_start_time: p.earlyStartTime, night_allowance: p.nightAllowance, night_allowance_time: p.nightAllowanceTime,
        extra_duty_allowance: p.extraDutyAllowance, driver_daily_allowance: p.driverDailyAllowance,
        total_pv: 0, booking_group_details_id: groupId, total_sales_value: 0,
      }, tx);
      for (const [gi, g] of guests.entries()) await Booking.insertPassenger(id, guestIds[gi], g, tx);
      for (const labelId of labelIds) await Booking.insertLabel(id, labelId, tx);
      await Booking.insertActivity(id, C.activityNew, employeeId, tx);
      bookings.push({ id, bookingNo, startDate: d.start, endDate: d.end });
    }
    return bookings;
  });

  const p = prices[0];
  return { bookings: created, price: { minHr: Number(p.minHr), minKm: Number(p.minKm), basicRate: Number(p.basicRate), extraHrRate: Number(p.extraHrRate), extraKmRate: Number(p.extraKmRate) } };
}

/**
 * POST /bookings/duplicate-check { divisionId, startDate, endDate, cityId, dutyTypeId, guests:[{name, phone}] }
 * Is there already a (not cancelled) booking of the same customer + division, city, dates and a guest with the same name + phone? The screen then asks the user whether to go on.
 * A Local-type duty over several days is saved one booking per day, so each of those days is compared with its own booking.
 */
async function duplicates(req) {
  const b = req.body || {};
  const division = await Booking.findDivision(posInt(b.divisionId), scopeFilter(req, "d.company_details_id"));
  const startDate = str(b.startDate), endDate = str(b.endDate), cityId = posInt(b.cityId);
  const guests = (Array.isArray(b.guests) ? b.guests : []).slice(0, C.maxGuests).map((g) => ({ name: str(g?.name), phone: str(g?.phone) })).filter((g) => g.name && g.phone);
  if (!division || !cityId || !guests.length || !isRealDate(startDate) || !isRealDate(endDate) || endDate < startDate || daysBetween(startDate, endDate) + 1 > C.maxDays) return { duplicates: [] };
  const duty = posInt(b.dutyTypeId) ? await Booking.dutyType(posInt(b.dutyTypeId)) : null;
  const span = daysBetween(startDate, endDate) + 1;
  const days = duty && C.onePerDayCategoryIds.includes(duty.categoryId) ? Array.from({ length: span }, (_, i) => addDays(startDate, i)).map((d) => ({ start: d, end: d })) : [{ start: startDate, end: endDate }];
  return { duplicates: await Booking.duplicateBookings(division.id, cityId, days, guests) };
}

/**
 * The garage-out time of a booking as an entry of the reporting-time list: the reporting time minus the "garage before" minutes (the time the Duty slip received view
 * shows as garage time). The closest entry of the list when the exact minute is not in it; null when the booking has no reporting time.
 */
function garageStartTimeId(L, b) {
  const mins = (t) => { const [h, m] = String(t ?? "").slice(0, 5).split(":").map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
  const rt = mins(L.reportingTimes.find((t) => t.id === b.reportingTimeId)?.label);
  if (rt === null) return null;
  const before = L.garageTimes.find((t) => t.id === b.garageBeforeId)?.minutes ?? 0;
  const target = (((rt - before) % 1440) + 1440) % 1440;
  const dist = (t) => { const m = mins(t.label); return m === null ? Infinity : Math.min(Math.abs(m - target), 1440 - Math.abs(m - target)); };
  return L.reportingTimes.reduce((best, t) => (dist(t) < dist(best) ? t : best), L.reportingTimes[0])?.id ?? null;
}

module.exports = { garageStartTimeId, create, duplicates, personMasterId, priceFor, rateOptions, isRealDate, checkContact, guestMasterId, fieldsError, sameName, posInt, str, addDays, daysBetween, today };
