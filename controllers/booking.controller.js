const config = require("../config");
const Booking = require("../models/booking.model");
const Doc = require("../models/bookingDocument.model");
const BookingService = require("../services/booking.service");
const DocService = require("../services/bookingDocument.service");
const docStores = require("../middleware/uploadBookingDocuments").stores;
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const C = config.booking;
/** Bookings of a division are saved in the division's branch, so scope follows the division. */
const divisionScope = (req) => scopeFilter(req, "d.company_details_id");

const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what}.`);
  return id;
};
const textQuery = (raw, max = 100) => (typeof raw === "string" ? raw.trim().slice(0, max) : "");

async function visibleDivision(req) {
  const division = await Booking.findDivision(positiveId(req.query.divisionId, "division"), divisionScope(req));
  if (!division) throw new AppError(404, "NOT_FOUND", "Division not found.");
  return division;
}

const ymd = (d) => d.toISOString().slice(0, 10);
function startDateWindow() {
  const n = new Date();
  const lo = new Date(Date.UTC(n.getFullYear(), n.getMonth() - C.startDateWindow.pastMonths, n.getDate()));
  const hi = new Date(Date.UTC(n.getFullYear(), n.getMonth() + C.startDateWindow.futureMonths, n.getDate()));
  return { min: ymd(lo), max: ymd(hi), today: ymd(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))) };
}

/** GET /bookings/form-options : divisions (customers are made from them), the fixed lists and the limits of the form. */
async function formOptions(req, res) {
  const [divisions, lookups] = await Promise.all([Booking.divisionOptions(divisionScope(req)), Booking.lookups()]);
  ok(res, {
    divisions, showBranch: req.auth.scope.mode === config.scope.GLOBAL,
    reportingTimes: lookups.reportingTimes, dropTimes: lookups.dropTimes, garageTimes: lookups.garageTimes, cities: lookups.cities, labels: lookups.labels,
    /** City, vehicle type and duty type: every active master value, whatever the customer / division (the rate, if any, is looked up with Get Price). */
    vehicleTypes: lookups.vehicleTypes, dutyTypes: lookups.dutyTypes, rateInput: C.rateInput,
    defaultDropTimeId: lookups.dropTimes.find((t) => t.label === C.defaultDropTime)?.id ?? null,
    billTo: C.billTo, bookingTypes: C.bookingTypes,
    startDate: startDateWindow(), maxDays: C.maxDays, maxGuests: C.maxGuests, onePerDayCategoryIds: C.onePerDayCategoryIds,
    phoneDigits: C.phoneDigits, maxLength: C.maxLength,
    documents: { max: C.maxDocumentsPerBooking, extensions: C.documentUpload.groups.document, maxBytes: C.documentUpload.kinds.document.maxBytes },
  });
}

/** GET /bookings/rate-options?divisionId&date : the cities / vehicle types / duty types the division has a rate for on that date. */
async function rateOptions(req, res) {
  const division = await visibleDivision(req);
  const date = textQuery(req.query.date, 10);
  if (!BookingService.isRealDate(date)) throw badRequest("VALIDATION_ERROR", "Choose a valid date.");
  ok(res, await BookingService.rateOptions(division.id, date));
}

/**
 * GET /bookings/price?divisionId&date&cityId&vehicleTypeId&dutyTypeId : the Get Price button.
 * Always 200: `found: false` (all values 0) when the division has no agreement / rate for the choice, so the screen lets the user type the rates.
 */
async function price(req, res) {
  const division = await visibleDivision(req);
  const date = textQuery(req.query.date, 10);
  if (!BookingService.isRealDate(date)) throw badRequest("VALIDATION_ERROR", "Choose the start date first.");
  const dutyTypeId = positiveId(req.query.dutyTypeId, "duty type");
  const p = await BookingService.priceFor(division.id, date, positiveId(req.query.cityId, "city"), positiveId(req.query.vehicleTypeId, "vehicle type"), dutyTypeId);
  if (!p) {
    // no rate: the rates are 0 to be typed, but Min Hr / Min KM still come from the duty type master
    const duty = await Booking.dutyType(dutyTypeId);
    return ok(res, { found: false, agreement: null, minHr: Number(duty?.minHr ?? 0), minKm: Number(duty?.minKm ?? 0), basicRate: 0, extraHrRate: 0, extraKmRate: 0 });
  }
  ok(res, {
    found: true, agreement: p.agreement, minHr: Number(p.minHr), minKm: Number(p.minKm), basicRate: Number(p.basicRate), extraHrRate: Number(p.extraHrRate), extraKmRate: Number(p.extraKmRate),
  });
}

/** GET /bookings/people?divisionId&q : booking persons of the division matching what is typed (all of them when nothing is typed). */
async function people(req, res) {
  const division = await visibleDivision(req);
  ok(res, { rows: await Booking.searchPeople(division.id, textQuery(req.query.q), C.suggestLimit.person) });
}

/** GET /bookings/guests?divisionId&q : guests of the customer + division matching what is typed. */
async function guests(req, res) {
  const division = await visibleDivision(req);
  ok(res, { rows: await Booking.searchGuests(division, textQuery(req.query.q), C.suggestLimit.guest) });
}

/** GET /bookings/guest-addresses?divisionId&guestIds=1,2 : the reporting / drop addresses these (saved) guests were booked with before. */
async function guestAddresses(req, res) {
  const division = await visibleDivision(req);
  const ids = [...new Set(String(req.query.guestIds ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, C.maxGuests);
  if (!ids.length) return ok(res, { reporting: [], drop: [] });
  const [reporting, drop] = await Promise.all(["reporting_address", "drop_address"].map((col) => Booking.guestAddresses(division, ids, col, C.suggestLimit.address)));
  ok(res, { reporting, drop });
}

/** GET /bookings/phone-check?kind=person|guest&divisionId&phone&exceptId : does anybody already have this number? */
async function phoneCheck(req, res) {
  const division = await visibleDivision(req);
  const kind = req.query.kind === "guest" ? "guest" : req.query.kind === "person" ? "person" : null;
  if (!kind) throw badRequest("VALIDATION_ERROR", "Invalid kind.");
  const phone = textQuery(req.query.phone, 20);
  if (!/^\d{1,20}$/.test(phone)) return ok(res, { exists: false, matches: [] });
  const exceptId = Number.isInteger(Number(req.query.exceptId)) && Number(req.query.exceptId) > 0 ? Number(req.query.exceptId) : 0;
  const matches = await Booking.phoneUsers(kind, division, phone, exceptId);
  ok(res, { exists: matches.length > 0, matches });
}

/** POST /bookings/duplicate-check : an earlier booking with the same customer, division, guest (name + phone), dates and city? */
const duplicateCheck = async (req, res) => ok(res, await BookingService.duplicates(req));

/** POST /bookings */
const create = async (req, res) => ok(res, req.body?.groupId ? await require("../services/groupBooking.service").createInGroup(req) : await BookingService.create(req), 201);

// ---- documents -------------------------------------------------------------------------------------------------------------------------
async function loadBooking(req, rawId = req.params.id) {
  const found = await Booking.findForDocuments(positiveId(rawId, "booking"), scopeFilter(req, "b.company_details_id"), req.auth.user.employeeId, C.attachWindowMinutes);
  if (!found) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  return found;
}

/** GET /bookings/:id/documents */
async function documents(req, res) {
  const booking = await loadBooking(req);
  ok(res, { documents: await Doc.listFor(booking.id), max: C.maxDocumentsPerBooking });
}

/**
 * POST /bookings/:id/documents (multipart, field "document"; optional text field "alsoBookingIds" = "12,13": the same file is attached to those bookings too,
 * for a Local duty that was saved as one booking per day). Every booking must be visible to the caller and still open for attaching.
 */
async function addDocument(req, res) {
  const first = await loadBooking(req).catch(async (err) => { await docStores.document.removeFiles(req.files?.document?.[0]?.filename); throw err; });
  const raw = Array.isArray(req.body?.alsoBookingIds) ? req.body.alsoBookingIds.join(",") : String(req.body?.alsoBookingIds ?? "");
  const extra = [...new Set(raw.split(",").map((x) => x.trim()).filter(Boolean))].filter((x) => Number(x) !== first.id);
  try {
    if (extra.length >= C.maxDays) throw badRequest("VALIDATION_ERROR", "Too many bookings.");
    const others = [];
    for (const id of extra) others.push(await loadBooking(req, id));
    ok(res, await DocService.add(req, [first, ...others]), 201);
  } catch (err) {
    await docStores.document.removeFiles(req.files?.document?.[0]?.filename); // no row was saved (DocService removes it itself too, harmlessly)
    throw err;
  }
}

/** GET /bookings/:id/documents/:docId/file */
async function documentFile(req, res) {
  const booking = await loadBooking(req);
  const doc = await Doc.find(booking.id, positiveId(req.params.docId, "document"));
  if (!doc) throw new AppError(404, "NOT_FOUND", "Document not found.");
  const store = docStores.document;
  res.set({
    "Content-Type": store.contentTypeOf(doc.fileName),
    "Content-Disposition": `inline; filename="booking-${booking.bookingNo}-document-${doc.id}${doc.fileName.slice(doc.fileName.lastIndexOf("."))}"`,
    "X-Content-Type-Options": "nosniff",
  });
  res.sendFile(store.fullPath(doc.fileName), (err) => { if (err && !res.headersSent) res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }); });
}

module.exports = { formOptions, rateOptions, price, people, guests, guestAddresses, phoneCheck, duplicateCheck, create, documents, addDocument, documentFile };
