/**
 * Upcoming bookings: the list (Booked + Allotted bookings in a date frame, with the dispatch colour code) and the row actions.
 * Every action re-checks that the booking is in the caller's scope (404 otherwise) and writes a line to the booking's activity history.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const List = require("../models/bookingList.model");
const BookingService = require("./booking.service");
const Notify = require("./notify.service");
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
/** "1,2,3" -> [1, 2, 3] (positive whole numbers only, each once, at most U.maxFilterValues). */
const idList = (raw) => [...new Set(str(raw).split(",").map(posInt).filter(Boolean))].slice(0, U.maxFilterValues);
/** Typed values joined by `sep` -> trimmed, non-empty, each once, cut to U.maxGuestFilterLength. */
const textList = (raw, sep) => [...new Set(str(raw).split(sep).map((x) => x.trim().slice(0, U.maxGuestFilterLength)).filter(Boolean))].slice(0, U.maxFilterValues);

/** The dates a tab opens with (config tab.range): from = today or the first day of (month + fromMonths), to = the last day of (month + toMonths). */
function tabFrame(tab, now = today()) {
  const [y, m] = now.split("-").map(Number);
  const iso = (d) => d.toISOString().slice(0, 10);
  const { fromMonths, toMonths } = tab.range;
  return { from: fromMonths === null ? now : iso(new Date(Date.UTC(y, m - 1 + fromMonths, 1))), to: iso(new Date(Date.UTC(y, m - 1 + toMonths + 1, 0))) };
}

/** The date frame and filters of a list request. Anything wrong is a 400 with the field name. */
function filtersOf(query) {
  const f = {};
  const tab = U.tabs.find((t) => t.value === (str(query.tab) || U.tabs[0].value));
  const dflt = tab ? tabFrame(tab) : { from: today(), to: today() };
  const from = str(query.from) || dflt.from;
  if (!isRealDate(from)) f.from = "Choose a valid from date.";
  const to = str(query.to) || (f.from ? "" : dflt.to);
  if (!isRealDate(to)) f.to = "Choose a valid to date.";
  if (!f.from && !f.to) {
    if (to < from) f.to = "The to date cannot be before the from date.";
    else if (daysBetween(from, to) + 1 > U.maxRangeDays) f.to = `Choose at most ${U.maxRangeDays} days.`;
  }
  if (!tab) f.tab = "Choose one of the tabs.";
  if (Object.keys(f).length) throw fieldsError(f);
  return {
    from, to, statuses: tab.statuses,
    customerIds: idList(query.customerIds), divisionIds: idList(query.divisionIds), supplierIds: idList(query.supplierIds),
    groupIds: idList(query.groupIds), cityIds: idList(query.cityIds), vehicleTypeIds: idList(query.vehicleTypeIds),
    guestNames: textList(query.guestNames, "\n"), guestPhones: textList(query.guestPhones, ",").map((p) => p.replace(/\D/g, "")).filter(Boolean),
  };
}

/** The Excel / PDF download of exactly what the list shows (same tab, dates, filters, search and sort; all pages). */
async function download(req) {
  return require("./bookingExport.service").build(req, filtersOf(req.query));
}

const list = (req) => listWith(req, req.query);

/** The list for another screen that shows a different set of bookings: `fixed` overrides the tab (statuses ...), `sort` is its default order. */
async function listWith(req, query, fixed = {}, sort = { sort: "garage", dir: "asc" }) {
  const f = { ...filtersOf(query), ...fixed };
  const q = parseListQuery(query, { sortable: List.SORTABLE, defaultSort: sort.sort, defaultDir: sort.dir, searchable: List.SEARCHABLE });
  const { rows, total } = await List.list(bookingScope(req), f, q, clock);
  return { ...listResult(rows, total, q), from: f.from, to: f.to };
}

/** GET /guest-names?customerId=n[&divisionId=n] : the guests of one customer, for the Guest filter. */
async function guestNames(req) {
  const customerId = posInt(req.query.customerId);
  if (!customerId) return [];
  return List.guestNamesOf(scopeFilter(req, "company_details_id"), customerId, posInt(req.query.divisionId) || 0);
}

/** Dropdown data of the filter bar and the dialogs, plus the colour-code settings the screen explains in its legend. */
async function formOptions(req) {
  const [divisions, suppliers, groups, cities, vehicleTypes, labels] = await Promise.all([
    Booking.divisionOptions(scopeFilter(req, "d.company_details_id")), List.suppliers(scopeFilter(req, "company_details_id")), List.groups(scopeFilter(req, "company_details_id")),
    List.cities(), List.vehicleTypes(), List.labels(),
  ]);
  const from = today();
  return {
    divisions, suppliers, groups, cities, vehicleTypes, labels, statuses: U.statuses, tabs: U.tabs.map(({ value, label }) => ({ value, label })),
    from, to: addDays(from, U.defaultDays - 1), frames: Object.fromEntries(U.tabs.map((t) => [t.value, tabFrame(t, from)])), maxRangeDays: U.maxRangeDays, soonMinutes: U.soonMinutes, refreshSeconds: U.refreshSeconds,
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
  if (!(U.statuses.some((s) => s.value === b.status) || b.status === U.slipReceivedStatus) || b.cancel !== "0") throw new AppError(409, "BOOKING_CLOSED", "This booking is cancelled or already dispatched, so it can no longer be changed.");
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

/** Dispatch an Allotted booking (the car has left): status Dispatched. The vehicle and the driver must be on the booking. */
async function dispatch(req, id) {
  const b = await writable(req, id);
  if (b.cancel !== "0" || b.status === U.cancelledStatus) throw new AppError(409, "BOOKING_CLOSED", "This booking is cancelled, so it cannot be dispatched.");
  if (b.status === U.dispatchedStatus) throw new AppError(409, "ALREADY_DISPATCHED", "This booking is already dispatched.");
  if (b.status !== "3") throw new AppError(409, "NOT_ALLOTTED", "Allot the booking before dispatching it.");
  if (!(await List.allotmentComplete(b.id))) throw new AppError(409, "ALLOTMENT_INCOMPLETE", "Add the vehicle and the driver before dispatching.");
  const gate = await List.dispatchGate(b.id);
  if (!gate.open) throw new AppError(409, "TOO_EARLY", `Not allowed yet: a booking can be dispatched only ${U.dispatchBeforeMinutes} minutes before its garage-out time. This one can be dispatched from ${gate.opensAt}.`);
  await withTransaction(async (tx) => {
    await List.setStatus(b.id, U.dispatchedStatus, tx);
    await Booking.insertActivity(b.id, U.activity.dispatched, employeeOf(req), tx);
  });
  return { id: b.id };
}

/** Cancel a dispatch: a Dispatched booking goes back to Allotted (vehicle and driver stay on it). */
async function undispatch(req, id) {
  const b = await writable(req, id);
  if (b.cancel !== "0" || b.status !== U.dispatchedStatus) throw new AppError(409, "NOT_DISPATCHED", "Only a Dispatched booking can have its dispatch cancelled.");
  await withTransaction(async (tx) => {
    await List.setStatus(b.id, "3", tx);
    await Booking.insertActivity(b.id, U.activity.dispatchCancelled, employeeOf(req), tx);
  });
  return { id: b.id };
}

/** The signed duty slip of a Dispatched booking is back: the booking leaves this list and appears in Sales - Duties > Duty Slip Received. */
async function slipReceived(req, id) {
  const b = await writable(req, id);
  if (b.cancel !== "0" || b.status !== U.dispatchedStatus) throw new AppError(409, "NOT_DISPATCHED", "Only a Dispatched booking can be marked as duty slip received.");
  await withTransaction(async (tx) => {
    await List.markSlipReceived(b.id, U.slipReceivedStatus, tx);
    await Booking.insertActivity(b.id, U.activity.slipReceived, employeeOf(req), tx);
  });
  return { id: b.id };
}

/** Unconfirm (confirmed = false) or confirm again. Only a Booked booking (not yet allotted) can be unconfirmed; confirming works while the booking is open. */
async function setConfirmed(req, id, confirmed) {
  const b = await writable(req, id);
  openOnly(b);
  if (confirmed && b.bookingType === "1") throw new AppError(409, "ALREADY_CONFIRMED", "This booking is already confirmed.");
  if (!confirmed && b.bookingType === "2") throw new AppError(409, "ALREADY_UNCONFIRMED", "This booking is already unconfirmed.");
  if (!confirmed && b.status !== "2") throw new AppError(409, "BOOKING_ALLOTTED", "An allotted booking cannot be unconfirmed. Clear the allotment first.");
  await withTransaction(async (tx) => {
    await List.setBookingType(b.id, confirmed ? "1" : "2", tx);
    await Booking.insertActivity(b.id, confirmed ? U.activity.confirmed : U.activity.unconfirmed, employeeOf(req), tx);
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

/** Saved guests of this booking's customer + division matching what is typed (the same list the New Booking screen suggests). */
async function guestSuggestions(req, id, q) {
  const b = await visible(req, id);
  const division = await Booking.findDivision(b.divisionId, scopeFilter(req, "d.company_details_id"));
  if (!division) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  return { rows: await Booking.searchGuests(division, String(q ?? "").trim().slice(0, 100), B.suggestLimit.guest) };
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

// ---- booking confirmation (SMS / WhatsApp / email; the sending itself is simulated for now, see notify.service) ----------------------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = new RegExp(`^\\d{${B.phoneDigits.min},${B.phoneDigits.max}}$`);
const dmy = (iso) => (iso ? iso.split("-").reverse().join("-") : "");
/** The confirmation text, as the client wrote it. */
function confirmationText(b) {
  const guests = b.guests.map((g) => (g.phone ? `${g.name} (${g.phone})` : g.name)).join(", ");
  return [
    "Booking confirmed", `Booking no: ${b.bookingNo}`, "",
    `Guest name: ${guests}`, `City: ${b.city ?? ""}`, `Vehicle type: ${b.vehicleType ?? ""}`,
    `Reporting date: ${dmy(b.startDate)}`, `Reporting time: ${b.reportingTime ?? ""}`, `Reporting address: ${b.reportingAddress ?? ""}`, `Flight/Train no: ${b.flightTrainNumber ?? ""}`, "",
    ...U.confirmationFooter,
  ].join("\n");
}
/** The people who can be sent the confirmation, and the channels the customer division allows for each kind of person. */
async function confirmationOptions(req, id, kind = "confirmation") {
  const b = kind === "vehicle" ? await vehicleReady(req, id) : await visible(req, id);
  const channels = await List.notifyFlags(b.divisionId);
  return {
    bookingNo: b.bookingNo, bookingType: b.bookingType, message: kind === "vehicle" ? vehicleText(b) : confirmationText(b), channels,
    bookedBy: { name: b.personName, phone: b.personPhone || "", email: b.personEmail || "" },
    guests: b.guests.map((g) => ({ id: g.id, name: g.name, phone: g.phone || "", email: g.email || "" })),
    maxLength: B.maxLength,
  };
}
/** The "Vehicle and driver details" text for the customer and the guests. */
function vehicleText(b) {
  const guests = b.guests.map((g) => (g.phone ? `${g.name} (${g.phone})` : g.name)).join(", ");
  return [
    "Vehicle and driver details.", `Booking no: ${b.bookingNo}`, "",
    `Guest name: ${guests}`, `Driver name: ${b.driverName ?? ""}`, `Mobile no: ${b.driverPhone ?? ""}`, `Vehicle no: ${b.carNo ?? ""}${b.vehicleType ? ` (${b.vehicleType})` : ""}`,
    `Reporting date: ${dmy(b.startDate)}`, `Reporting time: ${b.reportingTime ?? ""}`, `Reporting address: ${b.reportingAddress ?? ""}`, `Remarks: ${b.remarks ?? ""}`, "",
    ...U.vehicleFooter,
  ].join("\n");
}
/** What the customer was told: the vehicle, the driver and the rate. A later send with another fingerprint is an update. */
const vehicleFingerprint = (b) => [b.carNo, b.driverName, b.driverPhone, b.supplier, b.minHr, b.minKm, b.basicRate, b.extraHrRate, b.extraKmRate].map((x) => String(x ?? "").trim()).join("|");
/** The vehicle and driver details can go out once both are on an Allotted or Dispatched booking. */
async function vehicleReady(req, id) {
  const b = await allottedBooking(req, id);
  if (!b.carNo || !b.driverName) throw new AppError(409, "ALLOTMENT_INCOMPLETE", "Add the vehicle and the driver before sending their details.");
  return b;
}

/** What the user ticked for one person: { sms, whatsapp, email } booleans, or undefined when the request says nothing (the customer's settings then decide). */
function wantOf(body, ref) {
  const v = body.via && typeof body.via === "object" ? body.via[ref] : null;
  return v && typeof v === "object" ? { sms: v.sms === true, whatsapp: v.whatsapp === true, email: v.email === true } : undefined;
}

/**
 * The extra ("custom") people of a request; problems are added to `errors` keyed `others.<i>.<field>`.
 * New shape { name?, sms, whatsapp, email }: each channel goes to exactly what was typed for it (a custom person needs at least one).
 * Old shape { name, phone, email }: the customer's settings decide the channels.
 */
function parseOthers(body, errors) {
  return (Array.isArray(body.others) ? body.others : []).slice(0, U.maxOtherRecipients).map((o, i) => {
    if (o && ("sms" in o || "whatsapp" in o)) {
      const name = str(o.name) || "Custom", sms = str(o.sms).replace(/\D/g, ""), whatsapp = str(o.whatsapp).replace(/\D/g, ""), email = str(o.email);
      if (name.length > B.maxLength.guestName) errors[`others.${i}.name`] = "The name is too long.";
      if (!sms && !whatsapp && !email) errors[`others.${i}.sms`] = "Enter a mobile number or an email address.";
      if (sms && !PHONE.test(sms)) errors[`others.${i}.sms`] = `Enter ${B.phoneDigits.min}-${B.phoneDigits.max} digits (numbers only).`;
      if (whatsapp && !PHONE.test(whatsapp)) errors[`others.${i}.whatsapp`] = `Enter ${B.phoneDigits.min}-${B.phoneDigits.max} digits (numbers only).`;
      if (email && (email.length > B.maxLength.email || !EMAIL.test(email))) errors[`others.${i}.email`] = "Enter a valid email address.";
      return { kind: "other", name, phone: sms, whatsapp, email, want: { sms: Boolean(sms), whatsapp: Boolean(whatsapp), email: Boolean(email) } };
    }
    const name = str(o?.name), phone = str(o?.phone).replace(/\D/g, ""), email = str(o?.email);
    if (!name) errors[`others.${i}.name`] = "Enter the name.";
    else if (name.length > B.maxLength.guestName) errors[`others.${i}.name`] = "The name is too long.";
    if (!phone && !email) errors[`others.${i}.phone`] = "Enter a mobile number or an email address.";
    if (phone && !PHONE.test(phone)) errors[`others.${i}.phone`] = `Enter ${B.phoneDigits.min}-${B.phoneDigits.max} digits (numbers only).`;
    if (email && (email.length > B.maxLength.email || !EMAIL.test(email))) errors[`others.${i}.email`] = "Enter a valid email address.";
    return { kind: "other", name, phone, email };
  });
}
/**
 * Sends `message` to each person: by the channels the user ticked (`r.want`) when the request has them, otherwise by the channels `allowedFor(person)` allows;
 * either way only where the person has a number / address. Nothing deliverable = 409.
 */
async function deliverTo(people, message, allowedFor) {
  const results = [];
  for (const r of people) {
    const allowed = r.want ?? allowedFor(r);
    const via = { sms: allowed.sms && r.phone, whatsapp: allowed.whatsapp && (r.whatsapp || r.phone), email: allowed.email && r.email };
    const sent = [];
    for (const channel of Notify.CHANNELS) {
      if (!via[channel]) continue;
      const out = await Notify.deliver(channel, via[channel], message);
      if (out.ok) sent.push(channel);
    }
    results.push({ kind: r.kind, name: r.name, sent, skipped: sent.length === 0 });
  }
  if (!results.some((r) => !r.skipped)) throw new AppError(409, "NO_CHANNEL", "None of the chosen people can be sent the message: no channel is ticked for them, or the mobile number / email address is missing.");
  return results;
}
const sentLine = (prefix, results) => `${prefix} ${results.filter((r) => !r.skipped).map((r) => `${r.name} (${r.sent.join(", ")})`).join("; ")}`.slice(0, 250);

/** Sends the confirmation to the chosen people by the channels their kind allows (and that they have a number / address for). */
async function sendConfirmation(req, id, kind = "confirmation") {
  const vehicle = kind === "vehicle";
  const b = vehicle ? await vehicleReady(req, id) : await visible(req, id);
  if (!vehicle) openOnly(await writable(req, id));
  if (b.bookingType === "2") throw new AppError(409, "UNCONFIRMED", "Confirm the booking before sending the booking confirmation.");
  const flags = await List.notifyFlags(b.divisionId);
  const body = req.body || {};
  const errors = {};
  const chosen = [];
  if (body.bookedBy) chosen.push({ kind: "bookedBy", name: b.personName, phone: b.personPhone || "", email: b.personEmail || "", want: wantOf(body, "bookedBy") });
  const guestIds = new Set((Array.isArray(body.guestIds) ? body.guestIds : []).map(posInt).filter(Boolean));
  for (const g of b.guests) if (guestIds.has(g.id)) chosen.push({ kind: "guest", name: g.name, phone: g.phone || "", email: g.email || "", want: wantOf(body, `guest:${g.id}`) });
  chosen.push(...parseOthers(body, errors));
  if (Object.keys(errors).length) throw fieldsError(errors);
  if (!chosen.length) throw fieldsError({ recipients: `Choose at least one person to send the ${vehicle ? "details" : "confirmation"} to.` });

  const results = await deliverTo(chosen, vehicle ? vehicleText(b) : confirmationText(b), (r) => flags[r.kind]);
  const delivered = results.filter((r) => !r.skipped);
  await withTransaction(async (tx) => {
    const to = { bookedBy: delivered.some((r) => r.kind === "bookedBy"), guest: delivered.some((r) => r.kind === "guest") };
    if (vehicle) await List.markVehicleDetailsSent(b.id, { ...to, fingerprint: vehicleFingerprint(b) }, tx); // its own ticks, apart from the confirmation's
    else await List.markNotified(b.id, to, tx);
    await Booking.insertActivity(b.id, sentLine(vehicle ? U.activity.vehicleSent : U.activity.confirmationSent, results), employeeOf(req), tx);
  });
  return { id: b.id, simulated: true, results };
}

// ---- guest details for the supplier and the driver ---------------------------------------------------------------------------------
/** The "Guest details" text: what the supplier / driver needs to pick the guest up. */
function detailsText(b) {
  const guests = b.guests.map((g) => (g.phone ? `${g.name} (${g.phone})` : g.name)).join(", ");
  return [
    "Guest details", `Booking no: ${b.bookingNo}`, "",
    `Guest name: ${guests}`, `Vehicle type: ${b.vehicleType ?? ""}`, `City: ${b.city ?? ""}`,
    `Reporting date: ${dmy(b.startDate)}`, `Reporting time: ${b.reportingTime ?? ""}`, `Reporting address: ${b.reportingAddress ?? ""}`,
    `Flight/Train no: ${b.flightTrainNumber || "NA"}`, `Drop address: ${b.dropAddress ?? ""}`, `Remarks: ${b.remarks ?? ""}`, "",
    ...U.detailsFooter,
  ].join("\n");
}
/** Details can go out while the booking is Allotted or Dispatched. */
async function allottedBooking(req, id) {
  const b = await visible(req, id);
  const w = await writable(req, id);
  if (w.cancel !== "0" || (w.status !== "3" && w.status !== U.dispatchedStatus)) throw new AppError(409, "NOT_ALLOTTED", "Guest details can be sent to the supplier and driver once the booking is Allotted or Dispatched.");
  return b;
}
/** The supplier and the driver of the allotment, and the channels the customer's "other person" settings allow. */
async function detailsOptions(req, id) {
  const b = await allottedBooking(req, id);
  const [flags, who] = await Promise.all([List.notifyFlags(b.divisionId), List.allotmentContacts(b.id)]);
  return {
    bookingNo: b.bookingNo, message: detailsText(b), ownCar: b.supplier === null, channels: { other: flags.other },
    supplier: who.supplier ? { name: who.supplier.name, phone: who.supplier.phone || "", email: who.supplier.email || "" } : null,
    driver: who.driver ? { name: who.driver.name, phone: who.driver.phone || "", email: who.driver.email || "" } : null,
    maxLength: B.maxLength,
  };
}
async function sendDetails(req, id) {
  const b = await allottedBooking(req, id);
  const flags = await List.notifyFlags(b.divisionId);
  const who = await List.allotmentContacts(b.id);
  const body = req.body || {};
  const errors = {};
  const chosen = [];
  if (body.supplier && who.supplier && b.supplier !== null) chosen.push({ kind: "supplier", name: who.supplier.name, phone: who.supplier.phone || "", email: who.supplier.email || "", want: wantOf(body, "supplier") });
  if (body.driver && who.driver) chosen.push({ kind: "driver", name: who.driver.name, phone: who.driver.phone || "", email: who.driver.email || "", want: wantOf(body, "driver") });
  if (b.supplier !== null) chosen.push(...parseOthers(body, errors)); // an own-vehicle booking goes to its driver only
  if (Object.keys(errors).length) throw fieldsError(errors);
  if (!chosen.length) throw fieldsError({ recipients: "Choose at least one person to send the guest details to." });

  const results = await deliverTo(chosen, detailsText(b), () => flags.other);
  const delivered = results.filter((r) => !r.skipped);
  await withTransaction(async (tx) => {
    await List.markDetailsSent(b.id, { supplier: delivered.some((r) => r.kind === "supplier"), driver: delivered.some((r) => r.kind === "driver"), ownCar: b.supplier === null }, tx);
    await Booking.insertActivity(b.id, sentLine(U.activity.detailsSent, results), employeeOf(req), tx);
  });
  return { id: b.id, simulated: true, results };
}

// ---- printing (the browser prints; the server only records it) ------------------------------------------------------------------------
async function printed(req, id, kind) {
  const b = await writable(req, id);
  await withTransaction((tx) => Booking.insertActivity(b.id, U.activity[kind], employeeOf(req), tx));
  return { id: b.id };
}

module.exports = { guestNames, scopeOf: bookingScope, listWith, download, list, formOptions, view, setLabels, setRemarks, cancel, dispatch, undispatch, slipReceived, setConfirmed, addGuest, guestSuggestions, removeGuest, clone, printed, confirmationOptions, sendConfirmation, detailsOptions, sendDetails };
