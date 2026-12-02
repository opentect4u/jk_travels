const config = require("../config");
const UserModel = require("../models/user.model");
const Role = require("../models/role.model");
const Branch = require("../models/branch.model");
const Permission = require("../models/permission.model");
const PermissionService = require("../services/permission.service");
const Auth = require("../services/auth.service");
const { decryptPayload } = require("../utils/passwordTransport");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { clientInfo } = require("../utils/request");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const U = config.userManagement;
const NO_ROLE = "NONE";

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid user id.");
  return id;
};
const isSuperadmin = (req) => req.auth.user.role === config.roles.SUPERADMIN;
/** Anyone but the Superadmin works inside the branch they are in. */
const ownBranch = (req) => (!isSuperadmin(req) && req.auth.scope?.mode === config.scope.BRANCH ? req.auth.scope.branchId : null);

/** The user the request is about, or 404. A user without the Superadmin role only reaches people of their branch and of a LOWER rank. */
async function loadUser(req, { rank = true } = {}) {
  const found = await UserModel.findListed(positiveId(req.params.id));
  const branch = ownBranch(req);
  if (!found || (branch && !found.branches.some((b) => b.id === branch))) throw new AppError(404, "NOT_FOUND", "User not found.");
  if (rank && !isSuperadmin(req) && found.roleLevel !== null && found.roleLevel <= req.auth.user.roleLevel) throw new AppError(403, "FORBIDDEN", "You cannot manage someone of the same or a higher rank.");
  return found;
}
const notSelf = (req, user, what) => {
  if (user.employeeId === req.auth.user.employeeId) throw badRequest("NOT_ALLOWED", `You cannot ${what} your own account here.`);
};

/** GET /users?page&pageSize&sort&dir&search&userType=<role code | NONE>&branchId=&status=locked|unlocked */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: UserModel.SORTABLE, defaultSort: "name", searchable: UserModel.SEARCHABLE, tieBreaker: "u.user_id" });
  const roles = await Role.findAll();
  const userType = req.query.userType === NO_ROLE || roles.some((r) => r.code === req.query.userType) ? req.query.userType : undefined;
  const branchId = Number.parseInt(req.query.branchId, 10);
  const filters = { userType, branchId: ownBranch(req) ?? (Number.isInteger(branchId) && branchId > 0 ? branchId : undefined), status: ["locked", "unlocked"].includes(req.query.status) ? req.query.status : undefined };
  const { rows, total } = await UserModel.listPage(q, filters);
  ok(res, listResult(rows, total, q));
}

/** GET /users/form-options : the choices of the filters (user types, locations) and the password rules. */
async function formOptions(req, res) {
  const { newPasswordMinLength, maxLength } = config.auth.password;
  ok(res, {
    userTypes: [...(await Role.findAll()).map((r) => ({ value: r.code, label: r.name })), { value: NO_ROLE, label: "No role yet" }],
    branches: (await Branch.listAll()).filter((b) => !ownBranch(req) || b.id === ownBranch(req)).map((b) => ({ id: b.id, name: b.name })),
    password: { minLength: newPasswordMinLength, maxLength },
    maxLockNoteLength: U.maxLockNoteLength,
  });
}

/** POST /users/:id/lock  { note? } */
async function lock(req, res) {
  const user = await loadUser(req);
  notSelf(req, user, "lock");
  if (user.locked) throw badRequest("ALREADY_LOCKED", "This account is already locked.");
  const note = String(req.body?.note ?? "").replace(/\s+/g, " ").trim().slice(0, U.maxLockNoteLength);
  await Auth.lockAccount({ id: user.id, username: user.username }, `${req.auth.user.name}${note ? `: ${note}` : ""}`, clientInfo(req));
  ok(res, { locked: true });
}

/** POST /users/:id/unlock */
async function unlock(req, res) {
  const user = await loadUser(req);
  if (!user.locked && user.failedAttempts === 0) throw badRequest("NOT_LOCKED", "This account is not locked.");
  await Auth.unlockAccount({ id: user.id, username: user.username }, req.auth.user.employeeId, clientInfo(req), req.auth.user.name);
  ok(res, { locked: false });
}

/** POST /users/:id/reset-password  { encryptedPassword }  (RSA-encrypted {p, t} like every password sent from the browser). The user is signed out everywhere. */
async function resetPassword(req, res) {
  const user = await loadUser(req);
  notSelf(req, user, "reset the password of");
  const { newPasswordMinLength: min, maxLength: max } = config.auth.password;
  const p = decryptPayload(req.body?.encryptedPassword).p;
  if (typeof p !== "string" || p.length < min || p.length > max) throw badRequest("VALIDATION_ERROR", `Password must be ${min}-${max} characters.`, { fields: { password: `Password must be ${min}-${max} characters.` } });
  await Auth.applyNewPassword(user.id, user.username, p, clientInfo(req), `reset by ${req.auth.user.name}`);
  ok(res, { reset: true });
}

/** GET /users/:id/permissions : the catalog (menu > submenu > page > operations) and what this user has. */
async function getPermissions(req, res) {
  const user = await loadUser(req, { rank: false });
  ok(res, {
    user: { id: user.id, name: user.name, username: user.username, role: user.role, roleName: user.roleName },
    fullAccess: user.role === config.roles.SUPERADMIN,
    catalog: config.permissions.CATALOG, operations: config.permissions.OPERATIONS,
    granted: await Permission.keysOf(user.id),
  });
}

/** PUT /users/:id/permissions  { permissions: ["suppliers.view", "suppliers.edit", ...] } : replaces everything this user may do. */
async function setPermissions(req, res) {
  const user = await loadUser(req, { rank: false });
  if (user.role === config.roles.SUPERADMIN) throw badRequest("NOT_ALLOWED", "A Superadmin always has full access.");
  ok(res, await PermissionService.replace(req, user, req.body?.permissions));
}

module.exports = { list, formOptions, lock, unlock, resetPassword, getPermissions, setPermissions };
