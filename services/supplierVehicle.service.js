/** Supplier vehicle rules: a vehicle type and a registration number; a supplier cannot list the same car twice. */
const config = require("../config");
const Vehicle = require("../models/supplierVehicle.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");

const { min: MIN, max: MAX } = config.supplierVehicle.numberLength;
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** `existing` = the saved vehicle when editing (an unchanged legacy number is not re-checked). */
async function validate(body, { supplier, existing }) {
  const b = body || {};
  const f = {};

  const vehicleTypeId = Number.parseInt(b.vehicleTypeId, 10);
  if (!Number.isInteger(vehicleTypeId) || vehicleTypeId <= 0) f.vehicleTypeId = "Select the vehicle type.";
  else if (!(existing && existing.vehicleTypeId === vehicleTypeId) && !(await Vehicle.vehicleTypeActive(vehicleTypeId))) f.vehicleTypeId = "Unknown or inactive vehicle type.";

  const vehicleNo = (typeof b.vehicleNo === "string" ? b.vehicleNo : "").toUpperCase().replace(/\s+/g, "");
  if (!vehicleNo) f.vehicleNo = "Vehicle number is required.";
  else if (!(existing && existing.vehicleNo === vehicleNo)) {
    if (vehicleNo.length < MIN || vehicleNo.length > MAX) f.vehicleNo = `Vehicle number must be ${MIN}-${MAX} characters.`;
    else if (!/^[A-Z0-9-]+$/.test(vehicleNo)) f.vehicleNo = "Use letters and digits only.";
  }

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the vehicle is active.";

  const changed = !existing || existing.vehicleTypeId !== vehicleTypeId || existing.vehicleNo.toUpperCase().replace(/\s+/g, "") !== vehicleNo;
  if (!f.vehicleTypeId && !f.vehicleNo && changed && (await Vehicle.isDuplicate(supplier.id, vehicleTypeId, vehicleNo, existing?.id ?? 0))) {
    f.vehicleNo = `This supplier already has a vehicle of this type ending in ${vehicleNo.slice(-config.supplierVehicle.duplicateSuffix)}.`;
  }

  if (Object.keys(f).length) throw fieldsError(f);
  return { vehicleTypeId, vehicleNo, active };
}

async function create(body, supplier) {
  const data = await validate(body, { supplier, existing: null });
  return { id: await withTransaction((tx) => Vehicle.insert(supplier, data, tx)) };
}

async function update(body, supplier, existing) {
  const data = await validate(body, { supplier, existing });
  await withTransaction(async (tx) => {
    if (!(await Vehicle.update(supplier.id, existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");
  });
}

module.exports = { create, update };
