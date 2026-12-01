/**
 * Vehicle master rules. Saving the row (and the replacing / removal of files) is ONE transaction; files uploaded for a request that fails are
 * removed again, and a replaced file is only removed after the new data has been committed.
 */
const config = require("../config");
const Vehicle = require("../models/vehicle.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { resolveWriteBranch } = require("../utils/scope");
const { stores } = require("../middleware/uploadVehicleFiles");

const V = config.vehicle;
const M = V.maxLength;
const KINDS = Object.keys(V.upload.kinds); // image, rc, roadTax, pollution, cf, insurance, permit

const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });
const validDate = (v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? d : null;
};
const positiveInt = (v) => { const n = Number.parseInt(v, 10); return Number.isInteger(n) && n > 0 ? n : null; };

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

  const ownerName = need("ownerName", "Owner name", M.owner);
  const carNo = need("carNo", "Registration number", M.carNo).toUpperCase().replace(/\s/g, "");
  const chassisNo = need("chassisNo", "Chassis number", M.chassis).toUpperCase();
  const engineNo = need("engineNo", "Engine number", M.engine).toUpperCase();
  if (carNo && !f.carNo && !same("carNo", carNo) && !/^[A-Z0-9]{4,15}$/.test(carNo)) f.carNo = "Use letters and digits only (4-15 characters), e.g. WB06AB1234.";

  const date = (key, label, { notFuture = false } = {}) => {
    const v = str(b[key]);
    if (!v) { f[key] = `${label} is required.`; return v; }
    if (same(key, v)) return v;
    const d = validDate(v);
    if (!d) f[key] = "Enter a valid date.";
    else if (notFuture && d > new Date()) f[key] = `${label} cannot be in the future.`;
    return v;
  };
  const regDate = date("regDate", "Registration date", { notFuture: true });
  // the documents are entered when ADDING a vehicle (they become the first entries of its document history); afterwards they are managed in the history
  const docs = {};
  if (!existing) for (const doc of V.documents) docs[doc.field] = date(doc.field, `${doc.label} valid-up-to date`);

  const kmpl = (key, label) => {
    const v = str(b[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (!same(key, v) && !DECIMAL.test(v)) f[key] = `${label} must be a number (up to 2 decimals).`;
    return v;
  };
  const kmplFrom = kmpl("kmplFrom", "KMPL from");
  const kmplTo = kmpl("kmplTo", "KMPL to");
  if (!f.kmplFrom && !f.kmplTo && Number(kmplFrom) > Number(kmplTo) && !(same("kmplFrom", kmplFrom) && same("kmplTo", kmplTo))) f.kmplTo = "KMPL to must not be smaller than KMPL from.";

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the vehicle is active.";

  // the branch: branch mode = the active branch; Global mode (Superadmin) must choose one (a vehicle always belongs to a real branch)
  let branchId = existing?.branchId;
  if (!(existing && b.branchId === undefined && req.auth.scope.mode === config.scope.GLOBAL)) {
    try { branchId = await resolveWriteBranch(req, b.branchId, { allowGlobal: false }); } catch (e) { f.branchId = e.message; }
  }
  const branchMoved = Boolean(existing) && branchId !== existing.branchId;

  // vehicle type / fuel type / driver must exist (and fit the branch)
  const vehicleTypeId = positiveInt(b.vehicleTypeId);
  if (!vehicleTypeId) f.vehicleTypeId = "Select the vehicle type.";
  else if ((!existing || vehicleTypeId !== existing.vehicleTypeId || branchMoved) && branchId && !(await Vehicle.typeUsable(vehicleTypeId, branchId))) f.vehicleTypeId = "This vehicle type is not available for the selected branch.";
  const fuelTypeId = positiveInt(b.fuelTypeId);
  if (!fuelTypeId) f.fuelTypeId = "Select the fuel type.";
  else if ((!existing || fuelTypeId !== existing.fuelTypeId) && !(await Vehicle.fuelExists(fuelTypeId))) f.fuelTypeId = "Unknown fuel type.";
  const driverId = str(b.driverId) === "" ? null : positiveInt(b.driverId);
  if (str(b.driverId) !== "" && !driverId) f.driverId = "Unknown driver.";
  else if (driverId && (!existing || driverId !== existing.driverId || branchMoved) && branchId && !(await Vehicle.driverInBranch(driverId, branchId))) f.driverId = "This driver does not belong to the selected branch.";

  // uniqueness (the legacy form only checked the registration number, in the browser)
  if (!f.carNo && (await Vehicle.valueTaken("carNo", carNo, existing?.id ?? 0))) f.carNo = "This registration number is already used by another vehicle.";
  for (const [key, value, label] of [["chassisNo", chassisNo, "chassis"], ["engineNo", engineNo, "engine"]]) {
    if (!f[key] && value && !same(key, value) && (await Vehicle.valueTaken(key, value, existing?.id ?? 0))) f[key] = `This ${label} number is already used by another vehicle.`;
  }

  if (Object.keys(f).length) throw fieldsError(f);
  return { ownerName, carNo, chassisNo, engineNo, regDate, vehicleTypeId, fuelTypeId, kmplFrom, kmplTo, driverId, ...docs, active, branchId };
}

const uploaded = (req) => Object.fromEntries(KINDS.filter((k) => req.files?.[k]?.[0]).map((k) => [k, req.files[k][0].filename]));
const discard = (files) => Promise.all(Object.entries(files).map(([kind, name]) => stores[kind].removeFiles(name)));

/** Uploaded content must match its extension; the photo is required when ADDING a vehicle. */
async function checkFiles(files, { mandatory }) {
  const f = {};
  for (const [kind, name] of Object.entries(files)) if (!(await stores[kind].hasValidSignature(name))) f[kind] = "This file is not a valid PDF/image.";
  if (mandatory && !files.image) f.image = `${V.upload.kinds.image.label} is required.`;
  if (Object.keys(f).length) throw fieldsError(f);
}

/** pg unique violation on the registration number (covers a race after the check above). */
const asFriendly = (err) => (err?.code === "23505" ? fieldsError({ carNo: "This registration number is already used by another vehicle." }) : err);

async function create(req) {
  const files = uploaded(req);
  try {
    const data = await validate(req, { existing: null });
    await checkFiles(files, { mandatory: true });
    return { id: await withTransaction((tx) => Vehicle.insert(data, files, tx, req.auth.user.id)) };
  } catch (err) {
    await discard(files);
    throw asFriendly(err);
  }
}

/** `existing` = Vehicle.findFull() (the caller has already checked scope). */
async function update(req, existing) {
  const { image, ...strays } = uploaded(req); // only the photo can change here: document copies go through the document history (POST /vehicles/:id/documents)
  const files = image ? { image } : {};
  try {
    await discard(strays);
    const data = await validate(req, { existing });
    await checkFiles(files, { mandatory: false });
    await withTransaction(async (tx) => {
      if (!(await Vehicle.update(existing.id, data, files, tx))) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");
    });
    // committed: only now is it safe to remove the replaced photo
    if (image) await stores.image.removeFiles(existing._files.image);
  } catch (err) {
    await discard(files);
    throw asFriendly(err);
  }
}

module.exports = { create, update };
