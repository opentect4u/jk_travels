/**
 * Edit Booking: the trip details and the rates of a Booked / Allotted booking. The customer, division, booking person, guests, labels and the status keep their own actions.
 * Needs "upcoming-bookings.edit". Every change writes a line to the booking's activity history.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const Edit = require("../models/bookingEdit.model");
const List = require("../models/bookingList.model");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const B = config.booking;
const { str, posInt, fieldsError, isRealDate, daysBetween, priceFor } = BookingService;
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const money = (n) => String(Number(n));

const RATES = [["minHr", "Min Hr"], ["minKm", "Min KM"], ["basicRate", "Basic rate"], ["extraHrRate", "Extra Hr rate"], ["extraKmRate", "Extra KM rate"]];
const ALLOWANCES = [["overTimePerHour", "Overtime per hour"], ["outstationAllowance", "Outstation allowance"], ["outstationOvernightAllowance", "Outstation overnight allowance"], ["sundayAllowance", "Sunday allowance"],
  ["earlyStartAllowance", "Early start allowance"], ["nightAllowance", "Night allowance"], ["extraDutyAllowance", "Extra duty allowance"], ["driverDailyAllowance", "Driver daily allowance"]];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The booking, or 404 (unknown / out of scope) / 409 (cancelled, dispatched or finished: only Booked and Allotted bookings can be edited). */
async function editable(req, id) {
  const b = await Edit.find(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  if (b.cancel !== "0" || !["2", "3", "5"].includes(b.status)) throw new AppError(409, "NOT_EDITABLE", "Only a Booked, Allotted or duty-slip-received booking can be edited.");
  return b;
}

/** GET: the saved booking + the lists of the form. */
async function get(req, id) {
  const b = await editable(req, id);
  const L = await Booking.lookups();
  const num = (v) => Number(v ?? 0) || 0;
  const guestRows = await List.guestsOf(b.id);
  return {
    booking: {
      ...b, guests: b.guests ?? [], labelIds: b.labelIds ?? [],
      person: { name: b.personName ?? "", phone: b.personPhone ?? "", email: b.personEmail ?? "", externalId: b.personExternalId ?? "" },
      guestRows: guestRows.map((g) => ({ rowId: g.id, id: Number(g.masterId) || 0, name: g.name ?? "", phone: g.phone ?? "", email: g.email ?? "", externalId: g.externalId ?? "" })),
      minHr: num(b.minHr), minKm: num(b.minKm), basicRate: num(b.basicRate), extraHrRate: num(b.extraHrRate), extraKmRate: num(b.extraKmRate),
    },
    options: { labels: L.labels, bookingTypes: B.bookingTypes, maxGuests: B.maxGuests, phoneDigits: B.phoneDigits, onePerDayCategoryIds: B.onePerDayCategoryIds, reportingTimes: L.reportingTimes, dropTimes: L.dropTimes, garageTimes: L.garageTimes, cities: L.cities, vehicleTypes: L.vehicleTypes, dutyTypes: L.dutyTypes, billTo: B.billTo,
      rateInput: B.rateInput, maxDays: B.maxDays, maxLength: B.maxLength },
  };
}

/** GET price: the division's agreement rate for a choice (found: false + zeros when there is none). */
async function price(req, id) {
  const b = await editable(req, id);
  const q = req.query || {};
  const date = str(q.date);
  if (!isRealDate(date)) throw fieldsError({ startDate: "Choose a valid start date." });
  const p = await priceFor(b.divisionId, date, posInt(q.cityId), posInt(q.vehicleTypeId), posInt(q.dutyTypeId));
  if (!p) {
    const duty = await Booking.dutyType(posInt(q.dutyTypeId));
    return { found: false, minHr: Number(duty?.minHr ?? 0), minKm: Number(duty?.minKm ?? 0), basicRate: 0, extraHrRate: 0, extraKmRate: 0 };
  }
  return { found: true, minHr: Number(p.minHr), minKm: Number(p.minKm), basicRate: Number(p.basicRate), extraHrRate: Number(p.extraHrRate), extraKmRate: Number(p.extraKmRate) };
}

/** A number from 0 to rateInput.max with at most `decimals` decimals (whole numbers when decimals = 0), or null. */
function amount(raw, decimals) {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > B.rateInput.max || Math.round(n * 10 ** decimals) / 10 ** decimals !== n) return null;
  return n;
}

/** PUT body: { startDate, endDate, reportingTimeId, dropTimeId, garageBeforeId, cityId, vehicleTypeId, dutyTypeId, billTo, reportingAddress, dropAddress, flightTrainNumber, remarks, operatorNotes, rates:{...}, allowances:{...} } */
async function update(req, id) {
  const old = await editable(req, id);
  const b = req.body || {};
  const f = {};
  const L = await Booking.lookups();
  const has = (list, x) => list.some((i) => i.id === x);

  const startDate = str(b.startDate), endDate = str(b.endDate);
  if (!isRealDate(startDate)) f.startDate = "Choose the start date.";
  if (!isRealDate(endDate)) f.endDate = "Choose the end date.";
  else if (isRealDate(startDate)) {
    const span = daysBetween(startDate, endDate) + 1;
    if (span < 1) f.endDate = "The end date cannot be before the start date.";
    else if (span > B.maxDays) f.endDate = `The end date can be at most ${B.maxDays - 1} days after the start date.`;
  }
  const reportingTimeId = posInt(b.reportingTimeId), dropTimeId = posInt(b.dropTimeId), garageBeforeId = posInt(b.garageBeforeId);
  if (!has(L.reportingTimes, reportingTimeId)) f.reportingTimeId = "Select the reporting time.";
  if (!has(L.dropTimes, dropTimeId)) f.dropTimeId = "Select the estimated drop time.";
  if (!has(L.garageTimes, garageBeforeId)) f.garageBeforeId = "Select when to start from the garage.";
  // a master value kept as it is stays valid even when it was made inactive since
  const cityId = posInt(b.cityId), vehicleTypeId = posInt(b.vehicleTypeId), dutyTypeId = posInt(b.dutyTypeId);
  if (!has(L.cities, cityId) && cityId !== Number(old.cityId)) f.cityId = "Select the city.";
  if (!has(L.vehicleTypes, vehicleTypeId) && vehicleTypeId !== Number(old.vehicleTypeId)) f.vehicleTypeId = "Select the vehicle type.";
  if (!has(L.dutyTypes, dutyTypeId) && dutyTypeId !== Number(old.dutyTypeId)) f.dutyTypeId = "Select the duty type.";
  const billTo = str(b.billTo);
  if (!B.billTo.some((x) => x.value === billTo)) f.billTo = "Select who to bill.";

  const text = (key, max, label) => { const v = str(b[key]); if (v.length > max) f[key] = `${label} must be at most ${max} characters.`; return v; };
  const reportingAddress = text("reportingAddress", B.maxLength.address, "Reporting address");
  const dropAddress = text("dropAddress", B.maxLength.address, "Drop address");
  const flightTrainNumber = text("flightTrainNumber", B.maxLength.flightTrain, "Flight / train number");
  const remarks = text("remarks", B.maxLength.remarks, "Customer remarks");
  const operatorNotes = text("operatorNotes", B.maxLength.remarks, "JK Travels remarks");

  const v = { startDate, endDate, reportingTimeId, dropTimeId, garageBeforeId, cityId, vehicleTypeId, dutyTypeId, billTo, reportingAddress, dropAddress, flightTrainNumber, remarks, operatorNotes };
  // Min Hr / Min KM are the duty type master's values (read-only on the screen); a duty type made inactive since keeps what the booking already has
  const dutyMaster = await Booking.dutyType(dutyTypeId);
  for (const [k, label] of RATES) {
    if (k === "minHr" || k === "minKm") { v[k] = dutyMaster ? money(dutyMaster[k]) : money(old[k]); continue; }
    const n = amount(b.rates?.[k], B.rateInput.decimals);
    if (n === null) f[`rates.${k}`] = `Enter ${label} as a number from 0 to ${B.rateInput.max} (at most ${B.rateInput.decimals} decimals).`; else v[k] = money(n);
  }
  for (const [k, label] of ALLOWANCES) {
    const n = amount(b.allowances?.[k], 0);
    if (n === null) f[`allowances.${k}`] = `Enter ${label} as a whole number from 0 to ${B.rateInput.max}.`; else v[k] = n;
  }
  for (const k of ["earlyStartTime", "nightAllowanceTime"]) {
    const t = str(b.allowances?.[k]);
    if (!TIME.test(t)) f[`allowances.${k}`] = "Enter the time as HH:MM."; else v[k] = `${t}:00`;
  }

  // ---- optional parts (the full Edit Booking page sends them; an older caller may leave them out = unchanged) -----------------------------
  // booking type: Confirmed <-> Unconfirmed; only a Booked booking can become Unconfirmed (an allotted one has a vehicle already)
  let bookingType = null;
  if (b.bookingType !== undefined) {
    bookingType = str(b.bookingType);
    if (!B.bookingTypes.some((x) => x.value === bookingType)) f.bookingType = "Select the booking type.";
    else if (bookingType === "2" && bookingType !== old.bookingType && old.status !== "2") f.bookingType = "An allotted booking cannot be made unconfirmed. Clear the allotment first.";
    else if (bookingType === old.bookingType) bookingType = null;
  }
  let labelIds = null;
  if (b.labelIds !== undefined) {
    labelIds = [...new Set((Array.isArray(b.labelIds) ? b.labelIds : []).map(posInt).filter(Boolean))];
    const before = (old.labelIds ?? []).map(Number);
    if (labelIds.some((x) => !has(L.labels, x) && !before.includes(x))) f.labelIds = "One of the labels is not available.";
  }
  // guests: rows that carry the id of a guest line of this booking are kept / changed, rows without one are added, lines that are no longer sent are removed
  let guestPlan = null;
  if (b.guests !== undefined) {
    const division = await Booking.findDivision(old.divisionId, scopeFilter(req, "d.company_details_id"));
    if (!division) throw new AppError(404, "NOT_FOUND", "Booking not found.");
    const current = await List.guestsOf(old.id);
    const raw = Array.isArray(b.guests) ? b.guests : [];
    if (raw.length === 0) f.guests = "Add at least one guest.";
    else if (raw.length > B.maxGuests) f.guests = `Add at most ${B.maxGuests} guests.`;
    const wanted = raw.slice(0, B.maxGuests);
    const sameAsLine = (g) => { const row = current.find((c) => c.id === posInt(g?.rowId)); return row && row.name === str(g?.name) && (row.phone || "") === str(g?.phone) && (row.email || "") === str(g?.email) && (row.externalId || "") === str(g?.externalId) ? row : null; };
    // a line sent back exactly as saved is not format-checked again (old data is dirty); anything else is checked against the guest master it was picked from
    const saved = await Promise.all(wanted.map(async (g) => { const row = sameAsLine(g); return row ? { id: Number(row.masterId) || 0, name: row.name, phone: row.phone || "", email: row.email || "" } : posInt(g?.id) ? Booking.guestById(division, posInt(g.id)) : null; }));
    const guests = wanted.map((g, i) => ({ ...BookingService.checkContact(g, `guests.${i}`, f, { nameMax: B.maxLength.guestName, phoneRequired: false, saved: saved[i] }), rowId: posInt(g?.rowId) }));
    const seen = new Set(), usedRows = new Set();
    guests.forEach((g, i) => {
      const k = `${g.name.toLowerCase()}|${g.phone}`;
      if (g.name && seen.has(k) && !f[`guests.${i}.name`]) f[`guests.${i}.name`] = "This guest is listed twice."; else seen.add(k);
      if (g.rowId && (!current.some((c) => c.id === g.rowId) || usedRows.has(g.rowId))) g.rowId = 0; // not a line of this booking: it is added as a new one
      if (g.rowId) usedRows.add(g.rowId);
    });
    guestPlan = { division, current, guests, saved };
  }
  if (Object.keys(f).length) throw fieldsError(f);

  const employeeId = req.auth.user.employeeId ?? 0;
  await withTransaction(async (tx) => {
    await Edit.update(old.id, v, tx);
    const rateChanged = RATES.some(([k]) => money(old[k]) !== v[k]) || ALLOWANCES.some(([k]) => Number(old[k]) !== v[k]);
    await Booking.insertActivity(old.id, rateChanged ? "Booking edited (rates changed)" : "Booking edited", employeeId, tx);
    if (bookingType) {
      await List.setBookingType(old.id, bookingType, tx);
      await Booking.insertActivity(old.id, bookingType === "1" ? "Booking confirmed" : "Booking unconfirmed", employeeId, tx);
    }
    if (labelIds) {
      const before = (old.labelIds ?? []).map(Number).sort((a, c) => a - c).join(","), after = [...labelIds].sort((a, c) => a - c).join(",");
      if (before !== after) {
        await List.deleteLabels(old.id, tx);
        for (const labelId of labelIds) await Booking.insertLabel(old.id, labelId, tx);
        await Booking.insertActivity(old.id, "Labels changed", employeeId, tx);
      }
    }
    if (guestPlan) {
      const { division, current, guests, saved } = guestPlan;
      const keep = new Set(guests.map((g) => g.rowId).filter(Boolean));
      for (const c of current) if (!keep.has(c.id)) { await List.deleteGuest(old.id, c.id, tx); await Booking.insertActivity(old.id, `Guest removed: ${c.name}`.slice(0, 250), employeeId, tx); }
      for (const [i, g] of guests.entries()) {
        const row = g.rowId ? current.find((c) => c.id === g.rowId) : null;
        if (row && row.name === g.name && (row.phone || "") === g.phone && (row.email || "") === g.email && (row.externalId || "") === g.externalId) continue; // unchanged: left exactly as it is
        const masterId = await BookingService.guestMasterId(division, g, saved[i], v.reportingAddress, v.dropAddress, tx);
        if (row) await Edit.updateGuestRow(old.id, row.id, masterId, g, tx); else await Booking.insertPassenger(old.id, masterId, g, tx);
        await Booking.insertActivity(old.id, `${row ? "Guest changed" : "Guest added"}: ${g.name}`.slice(0, 250), employeeId, tx);
      }
    }
  });
  return { id: old.id, bookingNo: old.bookingNo };
}

module.exports = { get, price, update };
