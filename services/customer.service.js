/**
 * Customer master rules. One transaction saves the customer AND keeps the supplier link in step (the supplier's vendor_type /
 * company_customer_details_id), so a customer and its supplier can never point at different things.
 */
const config = require("../config");
const Customer = require("../models/customer.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { resolveWriteBranch } = require("../utils/scope");

const M = config.customer.maxLength;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** Clean + validate. `existing` = Customer.findFull() when editing (unchanged legacy values are not re-checked). */
async function validate(req, { existing }) {
  const b = req.body || {};
  const f = {};
  const same = (key, value) => Boolean(existing) && String(existing[key] ?? "") === value;

  const name = str(b.name);
  if (!name) f.name = "Customer name is required.";
  else if (name.length > M.name) f.name = `Customer name must be at most ${M.name} characters.`;

  const mobile = str(b.mobile);
  if (mobile && !same("mobile", mobile) && !/^\d{10}$/.test(mobile)) f.mobile = "Enter a 10-digit mobile number.";
  const email = str(b.email);
  if (email && !same("email", email) && (email.length > M.email || !EMAIL.test(email))) f.email = "Enter a valid email address.";
  const address = str(b.address);
  if (address.length > M.address) f.address = `Address must be at most ${M.address} characters.`;

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the customer is active.";

  // a customer always belongs to one real branch, fixed when it is created
  let branchId = existing?.branchId;
  if (!existing) {
    try { branchId = await resolveWriteBranch(req, b.branchId, { allowGlobal: false }); } catch (e) { f.branchId = e.message; }
  }

  if (!f.name && branchId && (await Customer.nameTaken(name, branchId, existing?.id ?? 0))) f.name = "A customer with this name already exists in this branch.";

  const isSupplier = tri(b.isSupplier);
  if (isSupplier === undefined) f.isSupplier = "Choose the customer type.";
  let supplierId = 0;
  if (isSupplier) {
    supplierId = Number.parseInt(b.supplierId, 10);
    if (!Number.isInteger(supplierId) || supplierId <= 0) f.supplierId = "Select the supplier.";
    else if (!(existing?.supplierId === supplierId) && branchId && !(await Customer.findSupplier(supplierId, branchId, existing?.id ?? 0))) {
      f.supplierId = "This supplier is not available (unknown, in another branch, or already linked to another customer).";
    }
  }

  if (Object.keys(f).length) throw fieldsError(f);
  return { name, mobile, email, address, active, branchId, isSupplier, supplierId };
}

/** Keep the supplier flags in step with the customer inside the same transaction. */
async function syncSupplier(customerId, before, d, tx) {
  const next = d.isSupplier ? d.supplierId : 0;
  if (before && before !== next) await Customer.linkSupplier(before, 0, tx); // free the supplier that was linked before
  if (next) await Customer.linkSupplier(next, customerId, tx);
}

async function create(req) {
  const data = await validate(req, { existing: null });
  return { id: await withTransaction(async (tx) => {
    const id = await Customer.insert(data, tx);
    await syncSupplier(id, 0, data, tx);
    return id;
  }) };
}

/** `existing` = Customer.findFull() (the caller has already checked scope). */
async function update(req, existing) {
  const data = await validate(req, { existing });
  await withTransaction(async (tx) => {
    if (!(await Customer.update(existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Customer not found.");
    await syncSupplier(existing.id, existing.supplierId ?? 0, data, tx);
  });
}

module.exports = { create, update };
