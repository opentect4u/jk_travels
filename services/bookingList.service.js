/**
 * Upcoming bookings: the list (Booked + Allotted bookings in a date frame, with the dispatch colour code) and the row actions.
 * Every action re-checks that the booking is in the caller's scope (404 otherwise) and writes a line to the booking's activity history.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const List = require("../models/bookingList.model");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");

const U = config.upcomingBookings;
const B = config.booking;
const { str, posInt, fieldsError, isRealDate, addDays, daysBetween, today } = BookingService;
const clock = { soon: U.soonMinutes, tz: U.timezone };
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;

// ---- the list ----------------------------------------------------------------------------------------------------------------------
/** The date frame and filters of a list request. Anything wrong is a 400 with the field name. */
function filtersOf(query) {
  const f = {};
  const from = str(query.from) || today();
  if (!isRealDate(from)) f.from = "Choose a valid from date.";
  const to = str(query.to) || (f.from ? "" : addDays(from, U.defaultDays - 1));
  if (!isRealDate(to)) f.to = "Choose a valid to date.";
  if (!f.from && !f.to) {
    if (to < from) f.to = "The to date cannot be before the from date.";
    else if (daysBetween(from, to) + 1 > U.maxRangeDays) f.to = `Choose at most ${U.maxRangeDays} days.`;
  }
  const status = str(query.status);
  if (status && !U.statuses.some((s) => s.value === status)) f.status = "Choose Booked or Allotted.";
  if (Object.keys(f).length) throw fieldsError(f);
  return {
    from, to, statuses: status ? [status] : U.statuses.map((s) => s.value),
    customerId: posInt(query.customerId), divisionId: posInt(query.divisionId), supplierId: posInt(query.supplierId),
    groupId: posInt(query.groupId), cityId: posInt(query.cityId), vehicleTypeId: posInt(query.vehicleTypeId),
  };
}

async function list(req) {
  const f = filtersOf(req.query);
  const q = parseListQuery(req.query, { sortable: List.SORTABLE, defaultSort: "date", defaultDir: "desc", searchable: List.SEARCHABLE });
  const { rows, total } = await List.list(bookingScope(req), f, q, clock);
  return { ...listResult(rows, total, q), from: f.from, to: f.to };
}

/** Dropdown data of the filter bar and the dialogs, plus the colour-code settings the screen explains in its legend. */
async function formOptions(req) {
  const [divisions, suppliers, groups, cities, vehicleTypes, labels] = await Promise.all([
    Booking.divisionOptions(scopeFilter(req, "d.company_details_id")), List.suppliers(scopeFilter(req, "company_details_id")), List.groups(scopeFilter(req, "company_details_id")),
    List.cities(), List.vehicleTypes(), List.labels(),
  ]);
  const from = today();
  return {
    divisions, suppliers, groups, cities, vehicleTypes, labels, statuses: U.statuses,
    from, to: addDays(from, U.defaultDays - 1), maxRangeDays: U.maxRangeDays, soonMinutes: U.soonMinutes, refreshSeconds: U.refreshSeconds,
    maxGuests: B.maxGuests, phoneDigits: B.phoneDigits, maxLength: { ...B.maxLength, ...U.maxLength }, startDate: { today: from },
    showBranch: req.auth.scope.mode === config.scope.GLOBAL,
  };
}

// ---- one booking -------------------------------------------------------------------------------------------------------------------
async function visible(req, id) {
  const b = await List.findOne(id, bookingScope(req), clock);
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  return b;
}
async function writable(req, id) {
  const b = await List.findForWrite(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  return b;
}
const openOnly = (b) => {
  if (!U.statuses.some((s) => s.value === b.status) || b.cancel !== "0") throw new AppError(409, "BOOKING_CLOSED", "This booking is cancelled or already dispatched, so it can no longer be changed.");
};

const view = (req, id) => visible(req, id);

async function setLabels(req, id) {
  const b = await writable(req, id);
  openOnly(b);
  const known = new Set((await Booking.lookups()).labels.map((l) => l.id));
  const ids = [...new Set((Array.isArray(req.body?.labelIds) ? req.body.labelIds : []).map(posInt).filter(Boolean))];
  if (ids.some((x) => !known.has(x))) throw fieldsError({ labelIds: "One of the labels is not available." });
  await withTransaction(async (tx) => {
    await List.deleteLabels(b.id, tx);
    for (const labelId of ids) await Booking.insertLabel(b.id, labelId, tx);
    await Booking.insertActivity(b.id, U.activity.labels, employeeOf(req), tx);
  });
  return { id: b.id };
}

async function setRemarks(req, id) {
  const b = await writable(req, id);
  openOnly(b);
  const f = {};
  const text = (key, label) => { const v = str(req.body?.[key]); if (v.length > B.maxLength.remarks) f[key] = `${label} must be at most ${B.maxLength.remarks} characters.`; return v; };
  const remarks = text("remarks", "Customer remarks"), operatorNotes = text("operatorNotes", "JK Travels remarks");
  if (Object.keys(f).length) throw fieldsError(f);
  await withTransaction(async (tx) => {
    await List.setRemarks(b.id, remarks, operatorNotes, tx);
    await Booking.insertActivity(b.id, U.activity.remarks, employeeOf(req), tx);
  });
  return { id: b.id };
}

async function cancel(req, id) {
  const b = await writable(req, id);
  openOnly(b);
  const reason = str(req.body?.reason);
  if (!reason) throw fieldsError({ reason: "Enter the reason for cancelling." });
  if (reason.length > U.maxLength.cancelReason) throw fieldsError({ reason: `The reason must be at most ${U.maxLength.cancelReason} characters.` });
  await withTransaction(async (tx) => {
    await List.cancel(b.id, reason, employeeOf(req), U.cancelledStatus, tx);
    await Booking.insertActivity(b.id, `${U.activity.cancelled}: ${reason}`.slice(0, 250), employeeOf(req), tx);
  });
  return { id: b.id };
}

// ---- guests of the booking ---------------------------------------------------------------------------------------------------------
async function addGuest(req, id) {
  const b = await writable(req, id);
  openOnly(b);
  const division = await Booking.findDivision(b.divisionId, scopeFilter(req, "d.company_details_id"));
  if (!division) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  const existing = await List.guestsOf(b.id);
  if (existing.length >= B.maxGuests) throw fieldsError({ name: `A booking can have at most ${B.maxGuests} guests.` });
  const f = {};
  const saved = posInt(req.body?.id) ? await Booking.guestById(division, posInt(req.body.id)) : null;
  const g = BookingService.checkContact(req.body, "g", f, { nameMax: B.maxLength.guestName, phoneRequired: false, saved });
  if (!f["g.name"] && existing.some((x) => BookingService.sameName(x.name, g.name) && (x.phone || "") === g.phone)) f["g.name"] = "This guest is already on the booking.";
  if (Object.keys(f).length) throw fieldsError(Object.fromEntries(Object.entries(f).map(([k, v]) => [k.replace(/^g\./, ""), v])));
  const last = (await List.findOne(b.id, bookingScope(req), clock));
  await withTransaction(async (tx) => {
    const masterId = await BookingService.guestMasterId(division, g, saved, last.reportingAddress, last.dropAddress, tx);
    await Booking.insertPassenger(b.id, masterId, g, tx);
    await Booking.insertActivity(b.id, `${U.activity.guestAdded}: ${g.name}`.slice(0, 250), employeeOf(req), tx);
  });
  return { id: b.id };
}

async function removeGuest(req, id, guestRowId) {
  const b = await writable(req, id);
  openOnly(b);
  const guests = await List.guestsOf(b.id);
  const g = guests.find((x) => x.id === guestRowId);
  if (!g) throw new AppError(404, "NOT_FOUND", "Guest not found on this booking.");
  if (guests.length <= 1) throw badRequest("LAST_GUEST", "A booking needs at least one guest. Add another guest first.");
  await withTransaction(async (tx) => {
    await List.deleteGuest(b.id, g.id, tx);
    await Booking.insertActivity(b.id, `${U.activity.guestRemoved}: ${g.name}`.slice(0, 250), employeeOf(req), tx);
  });
  return { id: b.id };
}

// ---- clone ---------------------------------------------------------------------------------------------------------------------------
/** A copy of the booking for new dates, saved by the New Booking rules (rates of the new date, new number, guests, labels). Body: { startDate, endDate }. */
async function clone(req, id) {
  const src = await visible(req, id);
  const body = {
    divisionId: src.divisionId, customerId: src.customerId,
    person: { id: src.personId, name: src.personName, phone: src.personPhone, email: src.personEmail || "", externalId: src.personExternalId || "" },
    guests: src.guests.map((g) => ({ id: g.masterId, name: g.name, phone: g.phone || "", email: g.email || "", externalId: g.externalId || "" })),
    startDate: str(req.body?.startDate), endDate: str(req.body?.endDate) || str(req.body?.startDate),
    reportingTimeId: src.reportingTimeId, dropTimeId: src.dropTimeId, garageBeforeId: src.garageBeforeId, cityId: src.cityId, vehicleTypeId: src.vehicleTypeId, dutyTypeId: src.dutyTypeId,
    reportingAddress: src.reportingAddress, dropAddress: src.dropAddress, shortReportingAddress: src.shortReportingAddress, flightTrainNumber: src.flightTrainNumber,
    dispatchCityId: src.dispatchCityId, billTo: src.billTo, bookingType: src.bookingType, labelIds: src.labels.map((l) => l.id), remarks: src.remarks, operatorNotes: src.operatorNotes,
  };
  const shim = Object.create(req); // same session / scope, the copied body
  shim.body = body;
  const made = await BookingService.create(shim);
  await withTransaction(async (tx) => {
    for (const nb of made.bookings) await Booking.insertActivity(nb.id, `${U.activity.clonedFrom} ${src.bookingNo}`, employeeOf(req), tx);
    await Booking.insertActivity(src.id, `${U.activity.clonedTo} ${made.bookings.map((x) => x.bookingNo).join(", ")}`.slice(0, 250), employeeOf(req), tx);
  });
  return { bookings: made.bookings };
}

// ---- printing (the browser prints; the server only records it) ------------------------------------------------------------------------
async function printed(req, id, kind) {
  const b = await writable(req, id);
  await withTransaction((tx) => Booking.insertActivity(b.id, U.activity[kind], employeeOf(req), tx));
  return { id: b.id };
}

module.exports = { list, formOptions, view, setLabels, setRemarks, cancel, addGuest, removeGuest, clone, printed };
