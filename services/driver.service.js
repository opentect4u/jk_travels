/**
 * Driver master rules. Saving (the row, and the replacing / removal of files) is ONE transaction; files uploaded for a request that
 * fails are removed again, and a replaced file is only removed after the new data has been committed.
 */
const config = require("../config");
const Driver = require("../models/driver.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { resolveWriteBranch } = require("../utils/scope");
const { stores } = require("../middleware/uploadDriverFiles");

const D = config.driver;
const M = D.maxLength;
const KINDS = Object.keys(D.upload.kinds); // image, dl, aadhar, pan, voterId
/** Files that can be removed again. The photo and the licence are mandatory: they can only be replaced. */
const REMOVABLE = { aadhar: "removeAadhar", pan: "removePan", voterId: "removeVoterId", authLetter: "removeAuthLetter" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONEY = /^\d{1,9}(\.\d{1,2})?$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

const validDate = (v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? d : null;
};

/** Validate every field. `existing` (edit) lets already-saved legacy values stay as they are: a FORMAT is only enforced on a changed value. */
async function validate(req, { existing }) {
  const b = req.body;
  const f = {};
  const same = (key, value) => existing && String(existing[key] ?? "") === value;
  const need = (key, label, max) => {
    const v = str(b[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (v.length > max) f[key] = `${label} must be at most ${max} characters.`;
    return v;
  };

  const name = need("name", "Name", M.name);
  const permanentAddress = need("permanentAddress", "Permanent address", M.address);
  const presentAddress = need("presentAddress", "Present address", M.address);
  const dlNo = need("dlNo", "Driving licence number", M.dlNo).toUpperCase();

  const gender = str(b.gender);
  if (gender !== "M" && gender !== "F") f.gender = "Select the gender.";

  const dob = str(b.dob);
  if (!dob) f.dob = "Date of birth is required.";
  else if (!same("dob", dob)) {
    const d = validDate(dob);
    if (!d) f.dob = "Enter a valid date.";
    else if (d > new Date() || d.getUTCFullYear() < 1920) f.dob = "Enter a real date of birth.";
  }

  const dlExpire = str(b.dlExpire);
  if (!dlExpire) f.dlExpire = "Licence validity date is required.";
  else if (!same("dlExpire", dlExpire) && !validDate(dlExpire)) f.dlExpire = "Enter a valid date.";

  const mobile = need("mobile", "Contact number 1", M.phone);
  if (mobile && !f.mobile && !same("mobile", mobile) && !/^\d{10}$/.test(mobile)) f.mobile = "Enter a 10-digit mobile number.";
  const mobile2 = str(b.mobile2);
  if (mobile2 && !same("mobile2", mobile2) && !/^\d{10}$/.test(mobile2)) f.mobile2 = "Enter a 10-digit mobile number.";
  if (mobile2 && mobile2 === mobile) f.mobile2 = "Contact number 2 must be different from number 1.";
  const email = str(b.email);
  if (email && !same("email", email) && (email.length > M.email || !EMAIL.test(email))) f.email = "Enter a valid email address.";

  const aadharNo = str(b.aadharNo).replace(/\s/g, "");
  if (aadharNo && !same("aadharNo", aadharNo) && !/^\d{12}$/.test(aadharNo)) f.aadharNo = "Aadhar number must be 12 digits.";
  const panNo = str(b.panNo).toUpperCase();
  if (panNo && !same("panNo", panNo) && !/^[A-Z]{5}\d{4}[A-Z]$/.test(panNo)) f.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";
  const voterIdNo = str(b.voterIdNo).toUpperCase();
  if (voterIdNo && !same("voterIdNo", voterIdNo) && !new RegExp(`^[A-Z0-9]{5,${M.voterIdNo}}$`).test(voterIdNo)) f.voterIdNo = "Enter a valid voter ID number.";

  const money = (key, label) => {
    const v = str(b[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (!same(key, v) && !MONEY.test(v)) f[key] = `${label} must be an amount (digits, up to 2 decimals).`;
    return v;
  };
  const salary = money("salary", "Salary / month");
  const overtime = money("overtime", "Overtime / hour");
  const nightAllowance = money("nightAllowance", "Night allowance");
  const overNightAllowance = money("overNightAllowance", "Over night allowance");
  const kmAllowance = str(b.kmAllowance);
  if (!kmAllowance) f.kmAllowance = "KM allowance is required.";
  else if (!same("kmAllowance", kmAllowance) && !/^\d{1,9}$/.test(kmAllowance)) f.kmAllowance = "KM allowance must be a whole number.";

  // car washing charge: optional, blank = 0
  const carWashingCharge = str(b.carWashingCharge) || "0";
  if (!same("carWashingCharge", carWashingCharge) && !MONEY.test(carWashingCharge)) f.carWashingCharge = "Car washing charge must be an amount (digits, up to 2 decimals).";

  // authorised letter: optional as a whole; once any part is given (number, date or a new file) the number and the valid-up-to date are both required
  const authLetterNo = str(b.authLetterNo);
  const authLetterValidUpto = str(b.authLetterValidUpto);
  const keepsSavedLetter = Boolean(existing?._files?.authLetter) && !flag(b.removeAuthLetter);
  const anyAuthPart = Boolean(authLetterNo || authLetterValidUpto || req.files?.authLetter?.[0] || keepsSavedLetter);
  if (authLetterNo.length > M.authLetterNo) f.authLetterNo = `Authorised no. must be at most ${M.authLetterNo} characters.`;
  else if (anyAuthPart && !authLetterNo) f.authLetterNo = "Enter the authorised letter number.";
  if (anyAuthPart && !authLetterValidUpto) f.authLetterValidUpto = "Enter the date the authorised letter is valid up to.";
  else if (authLetterValidUpto && !same("authLetterValidUpto", authLetterValidUpto) && !validDate(authLetterValidUpto)) f.authLetterValidUpto = "Enter a valid date.";

  const time = (key, label) => {
    const v = str(b[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (!same(key, v) && !TIME.test(v)) f[key] = `${label} must be a time (HH:MM).`;
    return v;
  };
  const startTime = time("startTime", "Duty start time");
  const endTime = time("endTime", "Duty end time");

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the driver is active.";

  // the branch: branch mode = the active branch; Global mode (Superadmin) must choose one (a driver always belongs to a real branch)
  let branchId = existing?.branchId;
  if (!(existing && b.branchId === undefined && req.auth.scope.mode === config.scope.GLOBAL)) {
    try { branchId = await resolveWriteBranch(req, b.branchId, { allowGlobal: false }); } catch (e) { f.branchId = e.message; }
  }

  // uniqueness (the legacy form checked these in the browser)
  const dupes = [["mobile", mobile, "This mobile number is already used by another driver."], ["dlNo", dlNo, "This licence number is already used by another driver."],
    ["aadharNo", aadharNo, "This Aadhar number is already used by another driver."], ["panNo", panNo, "This PAN is already used by another driver."], ["voterIdNo", voterIdNo, "This voter ID is already used by another driver."]];
  for (const [key, value, message] of dupes) if (!f[key] && value && (await Driver.valueTaken(key, value, existing?.id ?? 0))) f[key] = message;

  if (Object.keys(f).length) throw fieldsError(f);
  return { name, gender, dob, mobile, mobile2, email, permanentAddress, presentAddress, dlNo, dlExpire, aadharNo, panNo, voterIdNo, salary, overtime, nightAllowance, overNightAllowance, kmAllowance, carWashingCharge, authLetterNo, authLetterValidUpto, startTime, endTime, active, branchId };
}

const uploaded = (req) => Object.fromEntries(KINDS.filter((k) => req.files?.[k]?.[0]).map((k) => [k, req.files[k][0].filename]));
const discard = (files) => Promise.all(Object.entries(files).map(([kind, name]) => stores[kind].removeFiles(name)));

/** Uploaded content must match its extension; the photo and the licence file are required when ADDING a driver. */
async function checkFiles(files, { mandatory }) {
  const f = {};
  for (const [kind, name] of Object.entries(files)) if (!(await stores[kind].hasValidSignature(name))) f[kind] = "This file is not a valid PDF/image.";
  if (mandatory) for (const kind of ["image", "dl"]) if (!files[kind]) f[kind] = `${D.upload.kinds[kind].label} is required.`;
  if (Object.keys(f).length) throw fieldsError(f);
}

/** pg unique violations -> friendly field errors (the checks above run first; this covers a race). */
const asFriendly = (err) => {
  if (err?.code !== "23505") return err;
  if (String(err.constraint).includes("contact1")) return fieldsError({ mobile: "This mobile number is already used by another driver." });
  if (String(err.constraint).includes("dl_no")) return fieldsError({ dlNo: "This licence number is already used by another driver." });
  return err;
};

async function create(req) {
  const files = uploaded(req);
  try {
    const data = await validate(req, { existing: null });
    await checkFiles(files, { mandatory: true });
    return { id: await withTransaction((tx) => Driver.insert(data, files, tx)) };
  } catch (err) {
    await discard(files);
    throw asFriendly(err);
  }
}

/** `existing` = Driver.findFull() (the caller has already checked scope). */
async function update(req, existing) {
  const files = uploaded(req);
  try {
    const data = await validate(req, { existing });
    await checkFiles(files, { mandatory: false });
    // undefined = keep the stored file, "" = remove it, a name = replace it
    const next = {};
    for (const kind of KINDS) next[kind] = files[kind] ?? (REMOVABLE[kind] && flag(req.body[REMOVABLE[kind]]) ? "" : undefined);
    await withTransaction(async (tx) => {
      if (!(await Driver.update(existing.id, data, next, tx))) throw new AppError(404, "NOT_FOUND", "Driver not found.");
    });
    // committed: only now is it safe to remove the files that were replaced / removed
    await Promise.all(KINDS.filter((k) => next[k] !== undefined).map((k) => stores[k].removeFiles(existing._files[k])));
  } catch (err) {
    await discard(files);
    throw asFriendly(err);
  }
}

module.exports = { create, update };
