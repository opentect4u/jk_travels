/** Division guest / billing guest edit rules. Saving is ONE transaction. Format checks only apply to CHANGED values (legacy data holds odd numbers). */
const config = require("../config");
const Guest = require("../models/divisionGuest.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");

const G = config.divisionGuest;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

async function validate(kind, divisionId, body, existing) {
  const b = body || {};
  const f = {};
  const same = (key, value) => String(existing[key] ?? "") === value;

  const name = str(b.name);
  if (!name) f.name = "Name is required.";
  else if (name.length > G.maxLength.name) f.name = `Name must be at most ${G.maxLength.name} characters.`;

  const phone = (key, label) => {
    const v = str(b[key]).replace(/\s/g, "");
    if (v && !same(key, v) && !new RegExp(`^\\d{${G.phoneLength.min},${G.phoneLength.max}}$`).test(v)) f[key] = `${label} must be ${G.phoneLength.min}-${G.phoneLength.max} digits.`;
    return v;
  };
  const contact = phone("contact", "Contact no.");
  const contact2 = phone("contact2", "Contact no. 2");

  const email = str(b.email);
  if (email && !same("email", email) && (email.length > G.maxLength.email || !EMAIL.test(email))) f.email = "Enter a valid email address.";

  const out = { name, contact, contact2, email };
  if (Guest.KINDS[kind].addresses) {
    for (const [key, label] of [["reportingAddress", "Last reporting address"], ["dropAddress", "Last drop address"]]) {
      out[key] = str(b[key]);
      if (out[key].length > G.maxLength.address) f[key] = `${label} must be at most ${G.maxLength.address} characters.`;
    }
  }
  const active = tri(b.active);
  if (active === undefined) f.active = "Choose whether this person is active.";
  out.active = active;

  if (!f.name && !f.contact && contact && (name !== existing.name || contact !== existing.contact) && (await Guest.duplicate(kind, divisionId, name, contact, existing.id))) f.contact = "Someone with this name and contact no. is already in this division.";
  if (Object.keys(f).length) throw fieldsError(f);
  return out;
}

/** `existing` = Guest.findOne(). */
async function update(kind, divisionId, existing, body) {
  const data = await validate(kind, divisionId, body, existing);
  await withTransaction(async (tx) => {
    if (!(await Guest.update(kind, divisionId, existing.id, data, tx))) throw new AppError(404, "NOT_FOUND", "Not found.");
  });
}

module.exports = { update };
