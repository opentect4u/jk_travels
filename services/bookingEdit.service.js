/**
 * Edit Booking: the trip details and the rates of a Booked / Allotted booking. The customer, division, booking person, guests, labels and the status keep their own actions.
 * Needs "upcoming-bookings.edit". Every change writes a line to the booking's activity history.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const Edit = require("../models/bookingEdit.model");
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
  return {
    booking: {
      ...b, guests: b.guests ?? [],
      minHr: num(b.minHr), minKm: num(b.minKm), basicRate: num(b.basicRate), extraHrRate: num(b.extraHrRate), extraKmRate: num(b.extraKmRate),
    },
    options: { reportingTimes: L.reportingTimes, dropTimes: L.dropTimes, garageTimes: L.garageTimes, cities: L.cities, vehicleTypes: L.vehicleTypes, dutyTypes: L.dutyTypes, billTo: B.billTo,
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
  if (Object.keys(f).length) throw fieldsError(f);

  const employeeId = req.auth.user.employeeId ?? 0;
  await withTransaction(async (tx) => {
    await Edit.update(old.id, v, tx);
    const rateChanged = RATES.some(([k]) => money(old[k]) !== v[k]) || ALLOWANCES.some(([k]) => Number(old[k]) !== v[k]);
    await Booking.insertActivity(old.id, rateChanged ? "Booking edited (rates changed)" : "Booking edited", employeeId, tx);
  });
  return { id: old.id, bookingNo: old.bookingNo };
}

module.exports = { get, price, update };
