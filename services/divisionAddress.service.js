/**
 * Division address rules. One address per division and city. The GST number / certificate only count while "GST applicable" is Yes.
 * Saving is ONE transaction; an uploaded certificate of a failed request is deleted again, and a replaced one only after the new data is committed.
 */
const config = require("../config");
const Address = require("../models/divisionAddress.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadDivisionAddressFiles");

const A = config.divisionAddress;
const store = stores.gstAttach;
const panStore = stores.panAttach;
const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** `existing` = the saved address when editing (its state and city are fixed; unchanged legacy values are not re-checked). */
async function validate(body, { divisionId, existing }) {
  const b = body || {};
  const f = {};
  const same = (key, value) => Boolean(existing) && String(existing[key] ?? "").toUpperCase() === value.toUpperCase(); // the service upper-cases GST / PAN, legacy rows may hold lower case

  let stateId = existing?.stateId, cityId = existing?.cityId;
  if (!existing) {
    stateId = Number.parseInt(b.stateId, 10); cityId = Number.parseInt(b.cityId, 10);
    if (!Number.isInteger(stateId) || stateId <= 0) f.stateId = "Select the state.";
    else if (!(await Address.stateExists(stateId))) f.stateId = "Unknown state.";
    if (!Number.isInteger(cityId) || cityId <= 0) f.cityId = "Select the city.";
    else if (!f.stateId && !(await Address.cityInState(cityId, stateId))) f.cityId = "This city is not in the selected state.";
    if (!f.stateId && !f.cityId && (await Address.cityTaken(divisionId, cityId))) f.cityId = "This division already has an address in this city.";
  }

  const billingAddress = str(b.billingAddress);
  if (!billingAddress) f.billingAddress = "Billing address is required.";
  else if (billingAddress.length > A.maxLength.address) f.billingAddress = `Billing address must be at most ${A.maxLength.address} characters.`;

  const gstApplicable = tri(b.gstApplicable);
  if (gstApplicable === undefined) f.gstApplicable = "Choose whether GST applies.";
  let gstNo = "";
  if (gstApplicable) {
    gstNo = str(b.gstNo).toUpperCase();
    if (!gstNo) f.gstNo = "Enter the GST number.";
    else if (!same("gstNo", gstNo) && !GST.test(gstNo)) f.gstNo = "Enter a valid 15-character GST number.";
    else if (!same("gstNo", gstNo)) {
      // one GST number belongs to ONE address (legacy duplicates stay editable: only a new / changed number is checked)
      const owner = await Address.gstOwner(gstNo, existing?.id ?? 0);
      if (owner) f.gstNo = `This GST number is already used by the address in ${owner.city} of division "${owner.division}" (customer "${owner.customer}").`;
    }
  }

  const panNo = str(b.panNo).toUpperCase();
  if (panNo && !same("panNo", panNo) && !PAN.test(panNo)) f.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the address is active.";

  if (Object.keys(f).length) throw fieldsError(f);
  return { stateId, cityId, billingAddress, gstApplicable, gstNo, panNo, active };
}

const uploaded = (req) => req.files?.gstAttach?.[0]?.filename;
const uploadedPan = (req) => req.files?.panAttach?.[0]?.filename;
async function checkFile(name, field = "gstAttach", st = store) {
  if (name && !(await st.hasValidSignature(name))) throw fieldsError({ [field]: "This file is not a valid PDF/image." });
}
/** Delete the files of a request that did not get saved. */
const dropUploads = (...names) => Promise.all([store.removeFiles(names[0]), panStore.removeFiles(names[1])]);

async function create(req, division) {
  const file = uploaded(req), pan = uploadedPan(req);
  try {
    const data = await validate(req.body, { divisionId: division.id, existing: null });
    await checkFile(file);
    await checkFile(pan, "panAttach", panStore);
    return { id: await withTransaction((tx) => Address.insert(division, data, data.gstApplicable ? (file ?? "") : "", pan ?? "", tx)) };
  } catch (err) {
    await dropUploads(file, pan);
    throw err;
  }
}

/** `existing` = Address.findFull(). */
async function update(req, division, existing) {
  const file = uploaded(req), pan = uploadedPan(req);
  const next = file ?? (flag(req.body?.removeGstAttach) ? "" : undefined); // undefined = keep, "" = remove, a name = replace
  const nextPan = pan ?? (flag(req.body?.removePanAttach) ? "" : undefined);
  try {
    const data = await validate(req.body, { divisionId: division.id, existing });
    await checkFile(file);
    await checkFile(pan, "panAttach", panStore);
    const applied = data.gstApplicable ? next : undefined; // a certificate only changes while GST applies
    await withTransaction(async (tx) => {
      if (!(await Address.update(division.id, existing.id, data, applied, nextPan, tx))) throw new AppError(404, "NOT_FOUND", "Address not found.");
    });
    if (applied !== undefined) await store.removeFiles(existing._file); // committed: the old files can go
    if (nextPan !== undefined) await panStore.removeFiles(existing._panFile);
    if (file && applied === undefined) await store.removeFiles(file); // GST is off: the upload was not used
  } catch (err) {
    await dropUploads(file, pan);
    throw err;
  }
}

module.exports = { create, update };
