/** Division master rules. A division belongs to a customer (fixed once created) and takes that customer's branch. */
const config = require("../config");
const Division = require("../models/division.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const M = config.division.maxLength;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** Clean + validate. `existing` = Division.findFull() when editing (unchanged legacy values are not re-checked). */
async function validate(req, { existing }) {
  const b = req.body || {};
  const f = {};
  const same = (key, value) => Boolean(existing) && String(existing[key] ?? "") === value;

  const name = str(b.name);
  if (!name) f.name = "Division name is required.";
  else if (name.length > M.name) f.name = `Division name must be at most ${M.name} characters.`;

  const contactPerson = str(b.contactPerson);
  if (contactPerson.length > M.contactPerson) f.contactPerson = `Contact person must be at most ${M.contactPerson} characters.`;
  const mobile = str(b.mobile);
  if (mobile && !same("mobile", mobile) && !/^\d{10}$/.test(mobile)) f.mobile = "Enter a 10-digit mobile number.";
  const email = str(b.email);
  if (email && !same("email", email) && (email.length > M.email || !EMAIL.test(email))) f.email = "Enter a valid email address.";

  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether the division is active.";

  const billingPatternId = Number.parseInt(b.billingPatternId, 10);
  if (!Number.isInteger(billingPatternId) || !(await Division.billingPatternOptions()).some((p) => p.id === billingPatternId)) f.billingPatternId = "Select the billing pattern.";

  // the customer: chosen when adding (it must be inside the user's scope), fixed afterwards
  let customerId = existing?.customerId, branchId = existing?.branchId;
  if (!existing) {
    customerId = Number.parseInt(b.customerId, 10);
    if (!Number.isInteger(customerId) || customerId <= 0) f.customerId = "Select the customer.";
    else {
      const customer = await Division.findCustomer(customerId, scopeFilter(req, "c.company_details_id"));
      if (!customer) f.customerId = "Unknown customer.";
      else if (!customer.active) f.customerId = "This customer is inactive.";
      else branchId = customer.branchId;
    }
  }

  // unchanged legacy names stay editable (the old data holds one pair of duplicates); a new or changed name must be unique per customer
  if (!f.name && customerId && !(existing && existing.name.toLowerCase() === name.toLowerCase()) && (await Division.nameTaken(name, customerId, existing?.id ?? 0))) {
    f.name = "This customer already has a division with this name.";
  }

  if (Object.keys(f).length) throw fieldsError(f);
  const notify = Object.fromEntries(Object.keys(Division.NOTIFY).map((k) => [k, flag(b[k])]));
  return { name, customerId, branchId, contactPerson, mobile, email, active, billingPatternId, ...notify };
}

async function create(req) {
  const data = await validate(req, { existing: null });
  return { id: await withTransaction((tx) => Division.insert(data, tx)) };
}

/** `existing` = Division.findFull() (the caller has already checked scope). */
async function update(req, existing) {
  const data = await validate(req, { existing });
  await withTransaction(async (tx) => {
    if (!(await Division.update(existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Division not found.");
  });
}

module.exports = { create, update };
