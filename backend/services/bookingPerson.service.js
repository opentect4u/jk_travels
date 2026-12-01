/** Booking person rules. People belong to a division (fixed once created); several can be added to one division in a single save. */
const config = require("../config");
const Person = require("../models/bookingPerson.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const C = config.bookingPerson;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });
const PHONE = new RegExp(`^\\d{${C.phoneDigits.min},${C.phoneDigits.max}}$`);

/** Validates one person; `key(name)` builds the error key (plain on edit, "people.2.name" on add). `existing` = saved person when editing. */
function checkPerson(raw, key, f, existing) {
  const same = (field, value) => Boolean(existing) && String(existing[field] ?? "") === value;
  const name = str(raw?.name), mobile = str(raw?.mobile), email = str(raw?.email);
  if (!name) f[key("name")] = "Name is required.";
  else if (name.length > C.maxLength.name) f[key("name")] = `Name must be at most ${C.maxLength.name} characters.`;
  if (!mobile) f[key("mobile")] = "Contact number is required.";
  else if (!same("mobile", mobile) && !PHONE.test(mobile)) f[key("mobile")] = `Enter ${C.phoneDigits.min}-${C.phoneDigits.max} digits (numbers only).`;
  if (email && !same("email", email) && (email.length > C.maxLength.email || !EMAIL.test(email))) f[key("email")] = "Enter a valid email address.";
  return { name, mobile, email };
}

/** POST: { divisionId, people: [{ name, mobile, email }...] }  -> { ids } */
async function create(req) {
  const b = req.body || {};
  const f = {};
  const divisionId = Number.parseInt(b.divisionId, 10);
  let division = null;
  if (!Number.isInteger(divisionId) || divisionId <= 0) f.divisionId = "Select the division.";
  else {
    division = await Person.findDivision(divisionId, scopeFilter(req, "d.company_details_id"));
    if (!division) f.divisionId = "Unknown division.";
    else if (!division.active) f.divisionId = "This division is inactive.";
  }
  const list = Array.isArray(b.people) ? b.people : [];
  if (list.length === 0) f.people = "Add at least one person.";
  else if (list.length > C.maxPeoplePerSave) f.people = `Add at most ${C.maxPeoplePerSave} people at a time.`;
  const people = list.map((raw, i) => ({ ...checkPerson(raw, (n) => `people.${i}.${n}`, f, null), active: true }));

  const seen = new Set();
  for (const [i, p] of people.entries()) {
    const k = `${p.name.toLowerCase()}|${p.mobile}`;
    if (p.name && p.mobile && seen.has(k)) f[`people.${i}.name`] = "This person is listed twice.";
    seen.add(k);
    if (division && p.name && p.mobile && !f[`people.${i}.name`] && !f[`people.${i}.mobile`] && (await Person.isDuplicate(division.id, p.name, p.mobile))) f[`people.${i}.name`] = "This person already exists in the division.";
  }
  if (Object.keys(f).length) throw fieldsError(f);
  return { ids: await withTransaction(async (tx) => { const ids = []; for (const p of people) ids.push(await Person.insert(division, p, tx)); return ids; }) };
}

/** PUT: { name, mobile, email, active } on a person the caller may see (`existing` = Person.findFull()). */
async function update(req, existing) {
  const f = {};
  const p = checkPerson(req.body, (n) => n, f, existing);
  const active = tri(req.body?.active);
  if (active === undefined) f.active = "Choose whether the person is active.";
  const changedIdentity = p.name.toLowerCase() !== existing.name.toLowerCase() || p.mobile !== existing.mobile;
  if (!f.name && !f.mobile && changedIdentity && (await Person.isDuplicate(existing.divisionId, p.name, p.mobile, existing.id))) f.name = "This person already exists in the division.";
  if (Object.keys(f).length) throw fieldsError(f);
  await withTransaction(async (tx) => {
    if (!(await Person.update(existing.id, existing.branchId, { ...p, active }, tx))) throw new AppError(404, "NOT_FOUND", "Booking person not found.");
  });
}

module.exports = { create, update };
