/** Generic validation + save for the simple masters (see masters/definitions.js). One transaction per save. */
const Master = require("../models/master.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest, forbidden } = require("../utils/errors");
const { resolveWriteBranch } = require("../utils/scope");
const config = require("../config");

const str = (v) => (typeof v === "string" ? v.trim() : "");
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : v === true || v === "1" || v === "true");
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** Clean and validate the body against the definition. Throws one VALIDATION_ERROR with a message per field. */
async function validate(def, body) {
  const f = {};
  const values = {};
  for (const field of def.fields) {
    const label = field.label;
    let v = body[field.key];
    if (field.type === "select") {
      const id = Number.parseInt(v, 10);
      if (!Number.isInteger(id) || id <= 0) { if (field.required) f[field.key] = `Select ${label.toLowerCase()}.`; values[field.key] = null; continue; }
      if (!(await Master.lookupExists(field, id))) { f[field.key] = `Unknown ${label.toLowerCase()}.`; continue; }
      values[field.key] = id;
      continue;
    }
    if (field.type === "color") {
      const hex = str(v);
      if (!hex) { if (field.required) f[field.key] = `Choose the ${label.toLowerCase()}.`; values[field.key] = ""; continue; }
      if (!/^#[0-9a-fA-F]{6}$/.test(hex)) f[field.key] = `${label} must be a colour code like #FF8800.`;
      values[field.key] = hex.toUpperCase();
      continue;
    }
    v = str(v);
    if (field.upper) v = v.toUpperCase();
    if (!v) { if (field.required) f[field.key] = `${label} is required.`; values[field.key] = ""; continue; }
    if (field.type === "digits") {
      const lo = field.min ?? field.length, hi = field.max ?? field.length; // exactly `length` digits, or between `min` and `max`
      if (!new RegExp(`^\\d{${lo},${hi}}$`).test(v)) f[field.key] = lo === hi ? `${label} must be exactly ${lo} digits.` : `${label} must be ${lo}-${hi} digits.`;
    } else if (field.type === "percent") {
      if (!/^\d{1,3}(\.\d{1,2})?$/.test(v) || Number(v) > 100) f[field.key] = `${label} must be a number from 0 to 100 (up to 2 decimals).`;
    } else {
      if (v.length > (field.max ?? 100)) f[field.key] = `${label} must be at most ${field.max ?? 100} characters.`;
      else if (field.pattern && !new RegExp(field.pattern).test(v)) f[field.key] = field.patternMessage ?? `${label} is not valid.`;
    }
    values[field.key] = v;
  }
  if (def.statusColumn) {
    const a = tri(body.active);
    if (a === undefined) f.active = "Choose whether it is active.";
    values.active = a ?? true;
  }
  if (Object.keys(f).length) throw fieldsError(f);
  return values;
}

/** Which branch value the record is stored with (0 = global). Branch mode: always the active branch. */
async function branchFor(def, req, existing) {
  if (!def.branchColumn) return null;
  if (existing && req.body.branchId === undefined && req.auth.scope.mode === config.scope.GLOBAL) return existing.branchId; // not sent on edit = unchanged
  return resolveWriteBranch(req, req.body.branchId, { allowGlobal: true });
}

/** A record of another scope may not be edited: in branch mode only the active branch's own records (never the global ones). */
const canEditRecord = (req, rec) => !("branchId" in rec) || req.auth.scope.mode === config.scope.GLOBAL || rec.branchId === req.auth.scope.branchId;

async function ensureUnique(def, values, branchId, exceptId, tx) {
  const f = {};
  for (const rule of def.unique ?? []) {
    if (rule.fields.some((k) => f[k] || values[k] === "" || values[k] === null)) continue;
    if (await Master.uniqueTaken(def, rule, values, branchId, exceptId, tx)) f[rule.fields[rule.fields.length - 1]] = rule.message;
  }
  if (Object.keys(f).length) throw fieldsError(f);
}

/** A colour field arrives as a hex code; the table stores the id of its palette row. */
async function colorsToIds(def, values, tx) {
  for (const f of def.fields) if (f.type === "color") values[f.key] = await Master.colorId(f, values[f.key], tx);
}

async function create(def, req) {
  const values = await validate(def, req.body);
  const branchId = await branchFor(def, req, null);
  return withTransaction(async (tx) => {
    await ensureUnique(def, values, branchId, 0, tx);
    await colorsToIds(def, values, tx);
    return { id: await Master.insert(def, values, branchId, tx) };
  });
}

async function update(def, req, existing) {
  if (!canEditRecord(req, existing)) throw forbidden("FORBIDDEN", "This is a global record. Switch to Global mode to change it.");
  const values = await validate(def, req.body);
  const branchId = await branchFor(def, req, existing);
  await withTransaction(async (tx) => {
    await ensureUnique(def, values, branchId, existing.id, tx);
    await colorsToIds(def, values, tx);
    if (!(await Master.update(def, existing.id, values, branchId, tx))) throw new AppError(404, "NOT_FOUND", `${def.label} not found.`);
  });
}

module.exports = { create, update, canEditRecord };
