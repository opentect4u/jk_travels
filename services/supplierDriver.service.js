/** Supplier driver rules: a name and a 10-digit contact number; a supplier cannot list two drivers with the same first number. */
const config = require("../config");
const Driver = require("../models/supplierDriver.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");

const M = config.supplierDriver.maxLength;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** `existing` = the saved driver when editing (unchanged legacy values are not re-checked). */
async function validate(body, { supplier, existing }) {
  const b = body || {};
  const f = {};
  const same = (key, value) => Boolean(existing) && String(existing[key] ?? "") === value;

  const name = str(b.name);
  if (!name) f.name = "Driver name is required.";
  else if (name.length > M.name) f.name = `Driver name must be at most ${M.name} characters.`;

  const mobile = str(b.mobile);
  if (!mobile) f.mobile = "Contact number 1 is required.";
  else if (!same("mobile", mobile) && !/^\d{10}$/.test(mobile)) f.mobile = "Enter a 10-digit mobile number.";
  const mobile2 = str(b.mobile2);
  if (mobile2 && !same("mobile2", mobile2) && !/^\d{10}$/.test(mobile2)) f.mobile2 = "Enter a 10-digit mobile number.";
  if (mobile2 && mobile2 === mobile) f.mobile2 = "Contact number 2 must be different from number 1.";

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the driver is active.";

  if (!f.mobile && !same("mobile", mobile) && (await Driver.mobileTaken(supplier.id, mobile, existing?.id ?? 0))) f.mobile = "This supplier already has a driver with this contact number.";

  if (Object.keys(f).length) throw fieldsError(f);
  return { name, mobile, mobile2, active };
}

async function create(body, supplier) {
  const data = await validate(body, { supplier, existing: null });
  return { id: await withTransaction((tx) => Driver.insert(supplier, data, tx)) };
}

async function update(body, supplier, existing) {
  const data = await validate(body, { supplier, existing });
  await withTransaction(async (tx) => {
    if (!(await Driver.update(supplier.id, existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Driver not found.");
  });
}

module.exports = { create, update };
