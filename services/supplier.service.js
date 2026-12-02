/**
 * Supplier master rules. One transaction saves the supplier AND keeps the customer link in step (the customer's customer_type /
 * vendor_details_id), so a supplier and its customer can never point at different things. Bank details are optional.
 */
const config = require("../config");
const Supplier = require("../models/supplier.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { resolveWriteBranch } = require("../utils/scope");
const Address = require("../models/supplierAddress.model");
const AddressService = require("./supplierAddress.service");

const M = config.supplier.maxLength;
const ACC = config.supplier.accountNoDigits;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** Clean + validate. `existing` = Supplier.findFull() when editing (unchanged legacy values are not re-checked). */
async function validate(req, { existing }) {
  const b = req.body || {};
  const f = {};
  const same = (key, value) => Boolean(existing) && String(existing[key] ?? "") === value;
  const need = (key, label, max) => {
    const v = str(b[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (v.length > max) f[key] = `${label} must be at most ${max} characters.`;
    return v;
  };

  const name = need("name", "Supplier name", M.name);
  const owner = need("owner", "Owner name", M.owner);
  const mobile = need("mobile", "Contact number 1", 10);
  if (mobile && !f.mobile && !same("mobile", mobile) && !/^\d{10}$/.test(mobile)) f.mobile = "Enter a 10-digit mobile number.";
  const mobile2 = str(b.mobile2);
  if (mobile2 && !same("mobile2", mobile2) && !/^\d{10}$/.test(mobile2)) f.mobile2 = "Enter a 10-digit mobile number.";
  if (mobile2 && mobile2 === mobile) f.mobile2 = "Contact number 2 must be different from number 1.";
  const email = str(b.email);
  if (email && !same("email", email) && (email.length > M.email || !EMAIL.test(email))) f.email = "Enter a valid email address.";

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the supplier is active.";

  // a supplier always belongs to one real branch, fixed when it is created
  let branchId = existing?.branchId;
  if (!existing) {
    try { branchId = await resolveWriteBranch(req, b.branchId, { allowGlobal: false }); } catch (e) { f.branchId = e.message; }
  }
  if (!f.name && branchId && !(existing && existing.name.toLowerCase() === name.toLowerCase()) && (await Supplier.nameTaken(name, branchId, existing?.id ?? 0))) {
    f.name = "A supplier with this name already exists in this branch.";
  }

  const isCustomer = tri(b.isCustomer);
  if (isCustomer === undefined) f.isCustomer = "Choose the supplier type.";
  let customerId = 0;
  if (isCustomer) {
    customerId = Number.parseInt(b.customerId, 10);
    if (!Number.isInteger(customerId) || customerId <= 0) f.customerId = "Select the customer.";
    else if (!(existing?.customerId === customerId) && branchId && !(await Supplier.findCustomer(customerId, branchId, existing?.id ?? 0))) {
      f.customerId = "This customer is not available (unknown, in another branch, or already linked to another supplier).";
    }
  }

  const billingPatternId = Number.parseInt(b.billingPatternId, 10);
  if (!Number.isInteger(billingPatternId) || !(await Supplier.billingPatternOptions()).some((p) => p.id === billingPatternId)) f.billingPatternId = "Select the billing pattern.";

  // bank details: all optional, but what is entered must be well formed
  const bankName = str(b.bankName), bankBranch = str(b.bankBranch), holderName = str(b.holderName), bankAddress = str(b.bankAddress);
  for (const [key, label, v, max] of [["bankName", "Bank name", bankName, M.bankText], ["bankBranch", "Bank branch", bankBranch, M.bankText], ["holderName", "Account holder name", holderName, M.bankText], ["bankAddress", "Bank address", bankAddress, M.address]]) {
    if (v.length > max) f[key] = `${label} must be at most ${max} characters.`;
  }
  const branchCode = str(b.branchCode).toUpperCase();
  if (branchCode.length > M.branchCode) f.branchCode = `Branch code must be at most ${M.branchCode} characters.`;
  const accountNo = str(b.accountNo).replace(/\s/g, "");
  if (accountNo && !same("accountNo", accountNo) && !new RegExp(`^\\d{${ACC.min},${ACC.max}}$`).test(accountNo)) f.accountNo = `Account number must be ${ACC.min}-${ACC.max} digits.`;
  const ifscCode = str(b.ifscCode).toUpperCase();
  if (ifscCode && !same("ifscCode", ifscCode) && !IFSC.test(ifscCode)) f.ifscCode = "IFSC must be 11 characters: 4 letters, a 0, then 6 letters or digits (e.g. HDFC0002675).";
  let accountTypeId = 0;
  if (str(b.accountTypeId)) {
    accountTypeId = Number.parseInt(b.accountTypeId, 10);
    if (!Number.isInteger(accountTypeId) || !(await Supplier.accountTypes()).some((t) => t.id === accountTypeId)) f.accountTypeId = "Unknown account type.";
  }

  if (Object.keys(f).length) throw fieldsError(f);
  return { name, owner, mobile, mobile2, email, active, branchId, isCustomer, customerId, billingPatternId, bankName, bankBranch, branchCode, accountTypeId, holderName, accountNo, ifscCode, bankAddress };
}

/** Keep the customer flags in step with the supplier inside the same transaction. */
async function syncCustomer(supplierId, before, d, tx) {
  const next = d.isCustomer ? d.customerId : 0;
  if (before && before !== next) await Supplier.linkCustomer(before, 0, tx); // free the customer that was linked before
  if (next) await Supplier.linkCustomer(next, supplierId, tx);
}

/** The supplier's and its address's errors are reported together. Returns the cleaned supplier data + the prepared address. */
async function validateAll(req, existing, existingAddress) {
  let data = null, fields = {};
  try { data = await validate(req, { existing }); } catch (err) { if (!err.extra?.fields) throw err; fields = { ...err.extra.fields }; }
  const address = await AddressService.prepare(req, existingAddress, existing?.id ?? 0);
  Object.assign(fields, address.fields);
  if (Object.keys(fields).length) throw fieldsError(fields);
  return { data, address };
}

/** The whole save (supplier, customer link and its one address) is ONE transaction; an uploaded certificate of a failed request is deleted again. */
async function create(req) {
  const uploaded = AddressService.uploadsOf(req);
  try {
    const { data, address } = await validateAll(req, null, null);
    let drop = [], dropPan = [];
    const id = await withTransaction(async (tx) => {
      const id = await Supplier.insert(data, tx);
      await syncCustomer(id, 0, data, tx);
      ({ drop, dropPan } = await AddressService.apply(id, address, null, tx));
      return id;
    });
    await AddressService.cleanup(drop, dropPan);
    return { id };
  } catch (err) {
    await AddressService.cleanup([uploaded[0]], [uploaded[1]]);
    throw err;
  }
}

/** `existing` = Supplier.findFull() (the caller has already checked scope). */
async function update(req, existing) {
  const uploaded = AddressService.uploadsOf(req);
  try {
    const existingAddress = await Address.findOne(existing.id);
    const { data, address } = await validateAll(req, existing, existingAddress);
    let drop = [], dropPan = [];
    await withTransaction(async (tx) => {
      if (!(await Supplier.update(existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
      await syncCustomer(existing.id, existing.customerId ?? 0, data, tx);
      ({ drop, dropPan } = await AddressService.apply(existing.id, address, existingAddress, tx));
    });
    await AddressService.cleanup(drop, dropPan); // committed: files that are no longer needed can go
  } catch (err) {
    await AddressService.cleanup([uploaded[0]], [uploaded[1]]);
    throw err;
  }
}

module.exports = { create, update };
