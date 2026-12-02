/**
 * Employee master rules. Everything that changes data runs as ONE transaction: the employee row, the branch links, the password hash,
 * session revocation and the audit row are saved together or not at all. Files uploaded for a request that fails are removed again,
 * and a replaced file is only removed after the new data has been committed.
 */
const config = require("../config");
const Employee = require("../models/employee.model");
const Branch = require("../models/branch.model");
const Role = require("../models/role.model");
const UserModel = require("../models/user.model");
const SessionModel = require("../models/session.model");
const History = require("../models/loginHistory.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest, forbidden } = require("../utils/errors");
const { hashPassword } = require("../utils/password");
const { decryptPayload } = require("../utils/passwordTransport");
const { clientInfo } = require("../utils/request");
const { stores } = require("../middleware/uploadEmployeeFiles");

const E = config.employee;
const M = E.maxLength;
const KINDS = Object.keys(E.upload.kinds); // image, signature, aadhar, pan, voterId
/** Files an admin may remove again (the signature can only be replaced, never just deleted). */
const REMOVABLE = { image: "removeImage", aadhar: "removeAadhar", pan: "removePan", voterId: "removeVoterId" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
/** "1"/"true" -> true, "0"/"false" -> false, missing or empty -> undefined (so it can be reported as required). */
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

// ---------------------------------------------------------------------------------------------------------------------------------
// who may do what
// ---------------------------------------------------------------------------------------------------------------------------------

/** A Superadmin manages everyone. Anyone else manages themselves and people of a LOWER level (a bigger level number). */
const canManage = (actor, target) => actor.role === config.roles.SUPERADMIN || target.id === actor.employeeId || (target.roleLevel ?? Infinity) > actor.roleLevel; // someone with no role yet ranks below everybody

/** Roles this actor may give to someone: Superadmin any; others only md_employee_permissions below their own level. */
async function assignableRoles(actor) {
  const all = await Role.findAll();
  return actor.role === config.roles.SUPERADMIN ? all : all.filter((r) => r.level > actor.roleLevel);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// input
// ---------------------------------------------------------------------------------------------------------------------------------

/** Which branches the request attaches the employee to. Branch mode: always the active branch (nothing else can be chosen). */
async function resolveBranches(req, { creating }) {
  const scope = req.auth.scope;
  if (scope.mode === config.scope.BRANCH) return { ids: [scope.branchId], editable: false };

  const raw = req.body.branchIds;
  // the form always sends `branchIdsSent=1` together with the (possibly empty) selection; a request that says nothing about branches leaves them as they are
  if (!creating && !flag(req.body.branchIdsSent) && (raw === undefined || raw === "")) return { ids: null, editable: true };
  const ids = [...new Set((Array.isArray(raw) ? raw : [raw]).map((v) => Number.parseInt(v, 10)).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw fieldsError({ branchIds: "Select at least one branch." });
  const known = new Set((await Branch.listAll()).map((b) => b.id));
  if (ids.some((id) => !known.has(id))) throw fieldsError({ branchIds: "Unknown branch selected." });
  return { ids, editable: true };
}

/** Validate every field. `existing` (edit) lets already-saved legacy values stay as they are: a format is only enforced on a CHANGED value. */
async function validate(req, { existing, assignable }) {
  const actor = req.auth.user;
  const b = req.body;
  const f = {};
  const same = (key, value) => existing && String(existing[key] ?? "") === value; // unchanged -> legacy data may break today's rules
  const need = (key, label, max) => {
    const v = str(b[key]);
    if (!v) f[key] = `${label} is required.`;
    else if (v.length > max) f[key] = `${label} must be at most ${max} characters.`;
    return v;
  };

  const name = need("name", "Name", M.name);
  const permanentAddress = need("permanentAddress", "Permanent address", M.address);
  const presentAddress = need("presentAddress", "Present address", M.address);

  const gender = str(b.gender);
  if (gender !== "M" && gender !== "F") f.gender = "Select the gender.";

  const dob = str(b.dob);
  if (!dob) f.dob = "Date of birth is required.";
  else if (!same("dob", dob)) {
    const d = new Date(`${dob}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dob) f.dob = "Enter a valid date.";
    else if (d > new Date() || d.getUTCFullYear() < 1920) f.dob = "Enter a real date of birth.";
  }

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

  const active = tri(b.active);
  const loginAllowed = tri(b.loginAllowed);
  if (active === undefined) f.active = "Choose the active status.";
  if (loginAllowed === undefined) f.loginAllowed = "Choose whether this employee may sign in.";

  // role: only one the actor may hand out (an unchanged role is always fine)
  // A role may be left blank for a new employee (or one who still has none): they sign in to a "no role assigned" dashboard with the menus disabled. A role, once given, cannot be taken away.
  const roleBlank = b.roleId === undefined || b.roleId === null || String(b.roleId).trim() === "";
  const roleId = roleBlank ? null : Number.parseInt(b.roleId, 10);
  let role = null;
  if (roleBlank) { if (existing && existing.roleId != null) f.roleId = "Select a role."; }
  else if (!Number.isInteger(roleId)) f.roleId = "Select a role.";
  else if (existing && roleId === existing.roleId) role = { roleId, code: existing.role };
  else {
    role = assignable.find((r) => r.roleId === roleId) ?? null;
    if (!role) f.roleId = (await Employee.findRole(roleId)) === null ? "Unknown role." : "You cannot give this role.";
  }

  // nobody can lock themselves out or change their own privileges
  if (existing && existing.id === actor.employeeId) {
    if (active !== undefined && active !== existing.active) f.active = "You cannot change this for your own account.";
    if (loginAllowed !== undefined && loginAllowed !== existing.loginAllowed) f.loginAllowed = "You cannot change this for your own account.";
    if (Number.isInteger(roleId) && roleId !== existing.roleId) f.roleId = "You cannot change your own role.";
  }

  // login name = mobile number: must be unique
  if (mobile && !f.mobile && (await Employee.mobileTaken(mobile, existing?.id ?? 0))) f.mobile = "This mobile number is already used by another employee.";

  // employee code: only a Superadmin may change it (a new employee always gets the next one automatically)
  let empCode;
  if (existing && b.empCode !== undefined && String(b.empCode).trim() !== "" && Number.parseInt(b.empCode, 10) !== existing.empCode) {
    const code = Number.parseInt(b.empCode, 10);
    if (!E.codeEditRoles.includes(actor.role)) f.empCode = "Only a Superadmin can change the employee code.";
    else if (!/^\d{3}$/.test(String(b.empCode).trim()) || code < E.codeMin || code > E.codeMax) f.empCode = `The code must be a 3-digit number (${E.codeMin}-${E.codeMax}).`;
    else if (await Employee.codeTaken(code, existing.id)) f.empCode = "This employee code is already used.";
    else empCode = code;
  }

  // password (decrypted here; it arrives RSA-encrypted from the browser exactly like the login password)
  let password = null;
  if (b.encryptedPassword) {
    const p = decryptPayload(b.encryptedPassword).p;
    const { newPasswordMinLength: min, maxLength: max } = config.auth.password;
    if (typeof p !== "string" || p.length < min || p.length > max) f.password = `Password must be ${min}-${max} characters.`;
    else password = p;
  } else if (!existing) f.password = "Set a password for the employee.";

  if (Object.keys(f).length) throw fieldsError(f);
  return {
    name, gender, dob, mobile, mobile2, email, permanentAddress, presentAddress, aadharNo, panNo, voterIdNo, active, loginAllowed,
    roleId, empCode, password,
  };
}

/** The files of this request: { kind: generated name } for the ones that were uploaded. */
const uploaded = (req) => Object.fromEntries(KINDS.filter((k) => req.files?.[k]?.[0]).map((k) => [k, req.files[k][0].filename]));

/** Remove (from disk) every file this request uploaded. */
const discard = (files) => Promise.all(Object.entries(files).map(([kind, name]) => stores[kind].removeFiles(name)));

/** Uploaded content must match its extension. A signature is required when ADDING an employee (like the legacy form); on edit it may stay empty. */
async function checkFiles(files, { requireSignature }) {
  const f = {};
  for (const [kind, name] of Object.entries(files)) if (!(await stores[kind].hasValidSignature(name))) f[kind] = "This file is not a valid PDF/image.";
  if (requireSignature && !files.signature) f.signature = "Signature is required.";
  if (Object.keys(f).length) throw fieldsError(f);
}

/** pg unique violations -> friendly field errors (the checks above run first; this covers a race). */
const asFriendly = (err) => {
  if (err?.code !== "23505") return err;
  if (String(err.constraint).includes("contact1")) return fieldsError({ mobile: "This mobile number is already used by another employee." });
  if (String(err.constraint).includes("emp_code")) return fieldsError({ empCode: "This employee code is already used." });
  return err;
};

// ---------------------------------------------------------------------------------------------------------------------------------
// create / update
// ---------------------------------------------------------------------------------------------------------------------------------

async function create(req) {
  const actor = req.auth.user;
  const files = uploaded(req);
  try {
    const assignable = await assignableRoles(actor);
    const data = await validate(req, { existing: null, assignable });
    await checkFiles(files, { requireSignature: true });
    const { ids: branchIds } = await resolveBranches(req, { creating: true });
    const hash = await hashPassword(data.password); // CPU work done before the transaction opens
    const client = clientInfo(req);

    return await withTransaction(async (tx) => {
      await Employee.lockCodeAllocation(tx);
      const empCode = await Employee.nextCode(tx);
      if (empCode > E.codeMax) throw badRequest("EMP_CODE_EXHAUSTED", `All employee codes up to ${E.codeMax} are used.`);
      const id = await Employee.insert(data, files, empCode, branchIds[0], tx);
      await Employee.setBranches(id, branchIds, tx);
      const userId = await UserModel.create({ employeeId: id, username: data.mobile, passwordHash: hash, roleId: data.roleId, loginAllowed: data.loginAllowed }, tx);
      await History.record({ userId, username: data.mobile, event: config.events.EMPLOYEE_CREATED, reason: `by employee ${actor.employeeId}`, ...client }, tx);
      return { id, empCode };
    });
  } catch (err) {
    await discard(files);
    throw asFriendly(err);
  }
}

/** `existing` = Employee.findFull() (the caller has already checked scope). */
async function update(req, existing) {
  const actor = req.auth.user;
  if (!canManage(actor, existing)) throw forbidden("FORBIDDEN", "You cannot edit an employee with the same or a higher role than yours.");
  const files = uploaded(req);
  try {
    const assignable = await assignableRoles(actor);
    const data = await validate(req, { existing, assignable });
    await checkFiles(files, { requireSignature: false });
    const branches = await resolveBranches(req, { creating: false });
    const client = clientInfo(req);

    // undefined = keep the stored file, "" = remove it, a name = replace it
    const next = {};
    for (const kind of KINDS) next[kind] = files[kind] ?? (REMOVABLE[kind] && flag(req.body[REMOVABLE[kind]]) ? "" : undefined);
    const hash = data.password ? await hashPassword(data.password) : null;

    const roleChanged = data.roleId !== existing.roleId;
    const signOut = (existing.active && !data.active) || (existing.loginAllowed && !data.loginAllowed);

    await withTransaction(async (tx) => {
      if (!(await Employee.update(existing.id, data, next, data.empCode, tx))) throw new AppError(404, "NOT_FOUND", "Employee not found.");
      const branchesChanged = branches.editable && branches.ids !== null;
      if (branchesChanged) await Employee.setBranches(existing.id, branches.ids, tx);

      await UserModel.updateAccount(existing.userId, { username: data.mobile, roleId: data.roleId, loginAllowed: data.loginAllowed }, tx); // login name follows the mobile number
      if (hash) {
        await UserModel.setPasswordHash(existing.userId, hash, tx);
        await SessionModel.revokeAllForUser(existing.userId, config.revokeReasons.PASSWORD_CHANGED, tx);
        await History.record({ userId: existing.userId, username: data.mobile, event: config.events.PASSWORD_CHANGED, reason: `reset by employee ${actor.employeeId}`, ...client }, tx);
      } else if (signOut) {
        await SessionModel.revokeAllForUser(existing.userId, config.revokeReasons.USER_DEACTIVATED, tx);
      }
      if (roleChanged || branchesChanged) await UserModel.bumpPermissionVersion(existing.userId, tx); // their live session adopts the new rights/branches
      await History.record({ userId: existing.userId, username: data.mobile, event: config.events.EMPLOYEE_UPDATED, reason: `by employee ${actor.employeeId}`, ...client }, tx);
    });

    // committed: only now is it safe to remove the files that were replaced / removed
    await Promise.all(KINDS.filter((k) => next[k] !== undefined).map((k) => stores[k].removeFiles(existing._files[k])));
  } catch (err) {
    await discard(files);
    throw asFriendly(err);
  }
}

module.exports = { create, update, canManage, assignableRoles };
