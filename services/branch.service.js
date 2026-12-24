/**
 * Branch master rules: validate the form, then save in ONE transaction. Files uploaded for a request that fails are deleted again,
 * and an old attachment is only deleted after the new data has been committed.
 */
const config = require("../config");
const Branch = require("../models/branch.model");
const Geo = require("../models/geo.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { removeFiles, hasValidSignature } = require("../utils/uploads");

const { maxLength: M, codeMinLength, codeMaxLength } = config.branch;

const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const MSME = /^[A-Z0-9][A-Z0-9\-/]{2,29}$/; // Udyam (UDYAM-WB-00-0000000) or an older UAM number
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[0-9+\-()\s]{7,20}$/;

const str = (v) => (typeof v === "string" ? v.trim() : "");

/** Clean + validate the submitted fields. Throws one VALIDATION_ERROR carrying a message per field ({ fields }). */
async function validate(body, { id = 0 } = {}) {
  const f = {};
  const need = (key, label, max) => {
    const v = str(body[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (v.length > max) f[key] = `${label} must be at most ${max} characters.`;
    return v;
  };

  const type = need("type", "Branch type", M.type);
  const name = need("name", "Branch name", M.name);
  const code = need("code", "Branch code", M.code).toUpperCase();
  const mobile = need("mobile", "Mobile number", M.mobile);
  const email = need("email", "Email", M.email);
  const registeredAddress = need("registeredAddress", "Registered address", M.address);
  const workingAddress = need("workingAddress", "Working address", M.address);
  const gstNo = need("gstNo", "GST number", M.gstNo).toUpperCase();
  const panNo = need("panNo", "PAN number", M.panNo).toUpperCase();
  const msmeNo = str(body.msmeNo).toUpperCase().replace(/\s/g, ""); // optional
  if (msmeNo.length > M.msmeNo) f.msmeNo = `MSME number must be at most ${M.msmeNo} characters.`;
  else if (msmeNo && !MSME.test(msmeNo)) f.msmeNo = "Enter a valid MSME (Udyam) registration number, e.g. UDYAM-WB-00-0000000.";

  if (code && !f.code && !new RegExp(`^[A-Z0-9]{${codeMinLength},${codeMaxLength}}$`).test(code)) f.code = `Use ${codeMinLength}-${codeMaxLength} letters or digits.`;
  if (mobile && !f.mobile && !PHONE.test(mobile)) f.mobile = "Enter a valid phone number.";
  if (email && !f.email && !EMAIL.test(email)) f.email = "Enter a valid email address.";
  if (gstNo && !f.gstNo && !GST.test(gstNo)) f.gstNo = "Enter a valid 15-character GST number.";
  if (panNo && !f.panNo && !PAN.test(panNo)) f.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";

  const stateId = Number.parseInt(body.stateId, 10);
  const cityId = Number.parseInt(body.cityId, 10);
  if (!Number.isInteger(stateId) || stateId <= 0) f.stateId = "Select a state.";
  if (!Number.isInteger(cityId) || cityId <= 0) f.cityId = "Select a city.";
  if (!f.stateId && !f.cityId && !(await Geo.cityBelongsToState(cityId, stateId))) f.cityId = "This city is not in the selected state.";

  if (!f.code && (await Branch.codeTaken(code, id))) f.code = "This branch code is already used by another branch.";

  if (Object.keys(f).length) throw badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields: f });
  return { type, name, code, mobile, email, registeredAddress, workingAddress, gstNo, panNo, msmeNo, stateId, cityId };
}

/** The uploaded files of this request: { gst, pan, msme } = generated names (undefined when nothing was uploaded for that one). */
const uploaded = (req) => ({ gst: req.files?.gstAttach?.[0]?.filename, pan: req.files?.panAttach?.[0]?.filename, msme: req.files?.msmeAttach?.[0]?.filename });

/** Reject (and delete) uploaded files whose content does not match their extension. */
async function checkSignatures(files) {
  const fields = {};
  if (files.gst && !(await hasValidSignature(files.gst))) fields.gstAttach = "This file is not a valid PDF/image.";
  if (files.pan && !(await hasValidSignature(files.pan))) fields.panAttach = "This file is not a valid PDF/image.";
  if (files.msme && !(await hasValidSignature(files.msme))) fields.msmeAttach = "This file is not a valid PDF/image.";
  if (Object.keys(fields).length) throw badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });
}

/** pg unique violation on the branch code index -> a friendly field error. */
const asFriendly = (err) =>
  err?.code === "23505" ? badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields: { code: "This branch code is already used by another branch." } }) : err;

/** Create a branch. Files of a failed request are removed. Returns the new id. */
async function create(req) {
  const files = uploaded(req);
  try {
    const data = await validate(req.body);
    await checkSignatures(files);
    return await withTransaction((tx) => Branch.insert(data, { gst: files.gst ?? "", pan: files.pan ?? "", msme: files.msme ?? "" }, tx));
  } catch (err) {
    await removeFiles(files.gst, files.pan, files.msme);
    throw asFriendly(err);
  }
}

/** Update a branch (the caller has already checked the user may see it). `existing` = Branch.findFull() result. */
async function update(req, existing) {
  const files = uploaded(req);
  const removeFlag = (v) => v === "1" || v === "true" || v === true;
  // undefined = keep the stored file, "" = remove it, a name = replace it
  const next = {
    gst: files.gst ?? (removeFlag(req.body.removeGstAttach) ? "" : undefined),
    pan: files.pan ?? (removeFlag(req.body.removePanAttach) ? "" : undefined),
    msme: files.msme ?? (removeFlag(req.body.removeMsmeAttach) ? "" : undefined),
  };
  try {
    const data = await validate(req.body, { id: existing.id });
    await checkSignatures(files);
    const saved = await withTransaction((tx) => Branch.update(existing.id, data, next, tx));
    if (!saved) throw new AppError(404, "NOT_FOUND", "Branch not found.");
  } catch (err) {
    await removeFiles(files.gst, files.pan, files.msme);
    throw asFriendly(err);
  }
  // committed: only now is it safe to delete the files that were replaced / removed
  if (next.gst !== undefined) await removeFiles(existing._gstFile);
  if (next.pan !== undefined) await removeFiles(existing._panFile);
  if (next.msme !== undefined) await removeFiles(existing._msmeFile);
}

module.exports = { create, update };
