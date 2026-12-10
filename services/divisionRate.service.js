/**
 * Division car rate agreement rules. An agreement belongs to a division (fixed once created) and takes its customer and branch; its dates
 * may not overlap another agreement of the same division. Rate sets hold one city + vehicle type each and a duty chart. Every save is ONE
 * transaction; an uploaded copy of a failed request is deleted again, and a replaced copy only after the new data has been committed.
 */
const config = require("../config");
const Rate = require("../models/divisionRate.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const { stores } = require("../middleware/uploadDivisionRateFiles");

const R = config.divisionRate;
const store = stores.agreementCopy;
const str = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

const validDate = (v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A whole number from 0 to `max`, or null. */
const whole = (v, max = R.maxAmount) => {
  const s = str(v);
  return /^\d{1,9}$/.test(s) && Number(s) <= max ? Number(s) : null;
};
const fmtDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

// ---- agreement ---------------------------------------------------------------------------------------------------------
async function validateAgreement(req, { existing }) {
  const b = req.body || {};
  const f = {};

  let divisionId = existing?.divisionId, customerId = existing?.customerId, branchId = existing?.branchId;
  if (!existing) {
    divisionId = Number.parseInt(b.divisionId, 10);
    if (!Number.isInteger(divisionId) || divisionId <= 0) f.divisionId = "Select the division.";
    else {
      const division = await Rate.findDivision(divisionId, scopeFilter(req, "d.company_details_id"));
      if (!division) f.divisionId = "Unknown division.";
      else if (!division.active) f.divisionId = "This division is inactive.";
      else { customerId = division.customerId; branchId = division.branchId; }
    }
  }

  const fromDate = str(b.fromDate), toDate = str(b.toDate);
  if (!fromDate) f.fromDate = "Enter the start date.";
  else if (!validDate(fromDate)) f.fromDate = "Enter a valid date.";
  if (!toDate) f.toDate = "Enter the end date.";
  else if (!validDate(toDate)) f.toDate = "Enter a valid date.";
  if (!f.fromDate && !f.toDate && toDate < fromDate) f.toDate = "The end date cannot be before the start date.";
  if (!f.fromDate && !f.toDate && divisionId) {
    const clash = await Rate.findOverlap(divisionId, fromDate, toDate, existing?.id ?? 0);
    if (clash) f.fromDate = `These dates overlap another agreement of this division (${fmtDate(clash.fromDate)} to ${fmtDate(clash.toDate)}).`;
  }

  if (Object.keys(f).length) throw fieldsError(f);
  return { divisionId, customerId, branchId, fromDate, toDate };
}

const uploadedCopy = (req) => req.files?.agreementCopy?.[0]?.filename;
async function checkCopy(name) {
  if (name && !(await store.hasValidSignature(name))) throw fieldsError({ agreementCopy: "This file is not a valid PDF/image." });
}

async function createAgreement(req) {
  const copy = uploadedCopy(req);
  try {
    const data = await validateAgreement(req, { existing: null });
    await checkCopy(copy);
    return { id: await withTransaction((tx) => Rate.insertAgreement({ ...data, copy }, tx)) };
  } catch (err) {
    await store.removeFiles(copy);
    throw err;
  }
}

/** `existing` = Rate.findFull() (the caller has already checked scope). */
async function updateAgreement(req, existing) {
  const copy = uploadedCopy(req);
  const next = copy ?? (flag(req.body?.removeAgreementCopy) ? "" : undefined); // undefined = keep, "" = remove, a name = replace
  try {
    const data = await validateAgreement(req, { existing });
    await checkCopy(copy);
    await withTransaction(async (tx) => {
      if (!(await Rate.updateAgreement(existing.id, { ...data, copy: next }, tx))) throw new AppError(404, "NOT_FOUND", "Agreement not found.");
    });
  } catch (err) {
    await store.removeFiles(copy);
    throw err;
  }
  if (next !== undefined) await store.removeFiles(existing._file); // committed: the old copy can go
}

// ---- rate sets ---------------------------------------------------------------------------------------------------------
const MONEY_FIELDS = [["overTime", "Overtime / hour"], ["outstation", "Outstation allowance"], ["outstationOvernight", "Outstation overnight allowance"], ["sunday", "Sunday allowance"],
  ["earlyStart", "Early start allowance"], ["night", "Night allowance"], ["extraDuty", "Extra duty allowance"], ["driverDaily", "Driver daily allowance"]];

/** `existing` = the saved set when editing (its city + vehicle type are fixed), `agreement` = Rate.findFull(). */
async function validateSet(body, { agreement, existing }) {
  const b = body || {};
  const f = {};
  const out = {};

  let cityId = existing?.cityId, vehicleTypeId = existing?.vehicleTypeId;
  if (!existing) {
    cityId = Number.parseInt(b.cityId, 10); vehicleTypeId = Number.parseInt(b.vehicleTypeId, 10);
    if (!Number.isInteger(cityId) || cityId <= 0) f.cityId = "Select the city.";
    else if (!(await Rate.idsThatExist("public.md_city", "city_id", [cityId])).has(cityId)) f.cityId = "Unknown city.";
    if (!Number.isInteger(vehicleTypeId) || vehicleTypeId <= 0) f.vehicleTypeId = "Select the vehicle type.";
    else if (!(await Rate.idsThatExist("public.md_vehicle_type", "vehicle_type_id", [vehicleTypeId])).has(vehicleTypeId)) f.vehicleTypeId = "Unknown vehicle type.";
    if (!f.cityId && !f.vehicleTypeId && (await Rate.setExists(agreement.id, cityId, vehicleTypeId))) f.vehicleTypeId = "This agreement already has rates for this city and vehicle type.";
  }

  for (const [key, label] of MONEY_FIELDS) {
    out[key] = whole(b[key]);
    if (out[key] === null) f[key] = str(b[key]) ? `${label} must be a whole number up to ${R.maxAmount.toLocaleString("en-IN")}.` : `${label} is required (enter 0 if none).`;
  }
  for (const [key, label] of [["earlyStartTime", "Early start time"], ["nightTime", "Night allowance time"]]) {
    out[key] = str(b[key]);
    if (!out[key]) f[key] = `${label} is required.`;
    else if (!TIME.test(out[key])) f[key] = `${label} must be a time (HH:MM).`;
  }

  const billingPatternId = Number.parseInt(str(b.billingPatternId) === "" ? config.billingPattern.defaultId : b.billingPatternId, 10); // not sent = the default (Pan India Type)
  if (!Number.isInteger(billingPatternId) || billingPatternId <= 0) f.billingPatternId = "Select the billing pattern.";
  else if (!(await Rate.idsThatExist("public.md_billing_patern", "billing_patern_id", [billingPatternId])).has(billingPatternId)) f.billingPatternId = "Unknown billing pattern.";

  // duty chart
  const rows = Array.isArray(b.duties) ? b.duties : [];
  if (rows.length === 0) f.duties = "Add at least one duty type.";
  const dutyIds = rows.map((r) => Number.parseInt(r?.dutyTypeId, 10)).filter(Number.isInteger);
  const nextIds = rows.map((r) => Number.parseInt(r?.nextMove, 10)).filter((n) => Number.isInteger(n) && n > 0);
  const known = await Rate.idsThatExist("public.md_duty_type_details", "duty_type_details_id", [...new Set([...dutyIds, ...nextIds])]);
  const savedIds = new Set((existing?.duties ?? []).map((d) => d.id));
  const seen = new Set();
  const duties = rows.map((r, i) => {
    const k = (name) => `duties.${i}.${name}`;
    const row = {};
    row.id = r?.id ? Number.parseInt(r.id, 10) : 0;
    if (row.id && !savedIds.has(row.id)) f[k("dutyTypeId")] = "This row does not belong to the rate set."; // a tampered id
    row.dutyTypeId = Number.parseInt(r?.dutyTypeId, 10);
    if (!Number.isInteger(row.dutyTypeId) || row.dutyTypeId <= 0) f[k("dutyTypeId")] = "Select the duty type.";
    else if (!known.has(row.dutyTypeId)) f[k("dutyTypeId")] = "Unknown duty type.";
    else if (seen.has(row.dutyTypeId)) f[k("dutyTypeId")] = "This duty type is already in the chart.";
    seen.add(row.dutyTypeId);
    for (const [key, label] of [["minHr", "Min. hours"], ["minKm", "Min. KM"], ["basicRate", "Basic rate"], ["extraHrRate", "Extra / hour"], ["nextMoveKm", "Next move KM"], ["nextMoveHr", "Next move hours"]]) {
      row[key] = whole(r?.[key]);
      if (row[key] === null) f[k(key)] = `${label} must be a whole number.`;
    }
    const km = str(r?.extraKmRate);
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(km) || Number(km) > R.maxPerKm) f[k("extraKmRate")] = "Extra / KM must be an amount (up to 2 decimals).";
    row.extraKmRate = Number(km);
    row.nextMove = r?.nextMove === undefined || r?.nextMove === null || r?.nextMove === "" ? 0 : Number.parseInt(r.nextMove, 10);
    if (!Number.isInteger(row.nextMove) || row.nextMove < 0 || (row.nextMove > 0 && !known.has(row.nextMove))) f[k("nextMove")] = "Unknown duty type.";
    return row;
  });

  if (Object.keys(f).length) throw fieldsError(f);
  return { cityId, vehicleTypeId, billingPatternId, ...out, duties };
}

async function createSet(body, agreement) {
  const data = await validateSet(body, { agreement, existing: null });
  return { id: await withTransaction((tx) => Rate.insertSet(agreement, data, tx)) };
}

async function updateSet(body, agreement, existing) {
  const data = await validateSet(body, { agreement, existing });
  await withTransaction(async (tx) => {
    if (!(await Rate.updateSet(agreement, existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Rate set not found.");
  });
}

// ---- rate card ---------------------------------------------------------------------------------------------------------
/** A whole number or null when left blank; undefined when filled in wrongly. */
const optionalWhole = (v) => (str(v) === "" ? null : whole(v) ?? undefined);

/**
 * PUT /division-rates/:id/card : saves the rates of ONE vehicle type + city (0 = all cities) inside a contract. Every duty type
 * comes with the request (figures may be blank). Allowances / early start / night are NOT mandatory: a blank amount is saved as 0 and a blank
 * time as the usual 06:00 / 22:00, so a first save works and the values can be filled in later.
 * The billing pattern is chosen on the card (it belongs to this vehicle group + city set).
 */
async function validateCard(body) {
  const b = body || {};
  const f = {};
  const out = {};

  const cityId = Number.parseInt(b.cityId, 10), vehicleTypeId = Number.parseInt(b.vehicleTypeId, 10);
  if (!Number.isInteger(cityId) || cityId < 0) f.cityId = "Select the city.";
  else if (cityId > 0 && !(await Rate.idsThatExist("public.md_city", "city_id", [cityId])).has(cityId)) f.cityId = "Unknown city.";
  if (!Number.isInteger(vehicleTypeId) || vehicleTypeId <= 0) f.vehicleTypeId = "Select the vehicle group.";
  else if (!(await Rate.idsThatExist("public.md_vehicle_type", "vehicle_type_id", [vehicleTypeId])).has(vehicleTypeId)) f.vehicleTypeId = "Unknown vehicle group.";

  for (const [key, label] of MONEY_FIELDS) {
    out[key] = str(b[key]) === "" ? 0 : whole(b[key]);
    if (out[key] === null) f[key] = `${label} must be a whole number up to ${R.maxAmount.toLocaleString("en-IN")}.`;
  }
  for (const [key, label, fallback] of [["earlyStartTime", "Early start time", "06:00"], ["nightTime", "Night allowance time", "22:00"]]) {
    out[key] = str(b[key]) || fallback;
    if (!TIME.test(out[key])) f[key] = `${label} must be a time (HH:MM).`;
  }

  const billingPatternId = Number.parseInt(str(b.billingPatternId) === "" ? config.billingPattern.defaultId : b.billingPatternId, 10); // not sent = the default (Pan India Type)
  if (!Number.isInteger(billingPatternId) || billingPatternId <= 0) f.billingPatternId = "Select the billing pattern.";
  else if (!(await Rate.idsThatExist("public.md_billing_patern", "billing_patern_id", [billingPatternId])).has(billingPatternId)) f.billingPatternId = "Unknown billing pattern.";

  const rows = Array.isArray(b.duties) ? b.duties : [];
  const master = await Rate.dutyTypeList(); // Min. hours / Min. KM always come from the duty type master
  const types = master.map((d) => d.id);
  const seen = new Set();
  const duties = rows.map((r, i) => {
    const k = (name) => `duties.${i}.${name}`;
    const row = { dutyTypeId: Number.parseInt(r?.dutyTypeId, 10) };
    if (!types.includes(row.dutyTypeId) || seen.has(row.dutyTypeId)) f[k("dutyTypeId")] = "Unknown duty type.";
    seen.add(row.dutyTypeId);
    for (const [key, label] of [["minHr", "Min. hours"], ["minKm", "Min. KM"], ["basicRate", "Basic rate"], ["extraHrRate", "Extra / hour"]]) {
      row[key] = optionalWhole(r?.[key]);
      if (row[key] === undefined) f[k(key)] = `${label} must be a whole number.`;
    }
    const km = str(r?.extraKmRate);
    if (km === "") row.extraKmRate = null;
    else if (!/^\d{1,5}(\.\d{1,2})?$/.test(km) || Number(km) > R.maxPerKm) f[k("extraKmRate")] = "Extra / KM must be an amount (up to 2 decimals).";
    else row.extraKmRate = Number(km);
    const m = master.find((d) => d.id === row.dutyTypeId);
    row.minHr = m?.minHr ?? null; // whatever was sent, the duty type master decides
    row.minKm = m?.minKm ?? null;
    row.applicable = flag(r?.applicable);
    return row;
  });
  if (!duties.length) f.duties = "No duty types were sent.";

  if (Object.keys(f).length) throw fieldsError(f);
  return { cityId, vehicleTypeId, billingPatternId, ...out, duties };
}

async function saveCard(body, agreement) {
  const data = await validateCard(body);
  return { id: await withTransaction((tx) => Rate.saveCard(agreement, data, tx)) };
}

module.exports = { createAgreement, updateAgreement, createSet, updateSet, saveCard };
