/**
 * Per-user permissions: what the Superadmin may give and how a change is stored. A permission key is "<page>.<operation>" from config/permissions.js.
 * Rules: unknown keys are refused; any operation on a page also needs "view" of it (added automatically); the Superadmin has everything and cannot be edited.
 */
const config = require("../config");
const Permission = require("../models/permission.model");
const UserModel = require("../models/user.model");
const Audit = require("./audit.service");
const { withTransaction } = require("../models/MasterModule");
const { badRequest } = require("../utils/errors");

const { KEYS, PAGES } = config.permissions;
const label = new Map(PAGES.flatMap((p) => p.ops.map((op) => [`${p.key}.${op}`, `${p.label}: ${config.permissions.OPERATIONS[op]}`])));

/** The list the editor sent -> the sorted, de-duplicated keys to store ("view" added wherever another operation is given). */
function normalize(input) {
  if (!Array.isArray(input)) throw badRequest("VALIDATION_ERROR", "Send the permissions as a list.");
  const wanted = new Set();
  for (const raw of input) {
    const key = typeof raw === "string" ? raw.trim() : "";
    if (!KEYS.has(key)) throw badRequest("VALIDATION_ERROR", `Unknown permission: ${String(raw).slice(0, 60)}.`);
    wanted.add(key);
    wanted.add(`${key.split(".")[0]}.view`);
  }
  return [...wanted].sort();
}

/** Save the new set for `user` (a row of UserModel.findListed) and tell the Superadmin's trail what changed. */
async function replace(req, user, input) {
  const keys = normalize(input);
  const before = await Permission.keysOf(user.id);
  await withTransaction(async (tx) => {
    await Permission.replaceAll(user.id, keys, req.auth.user.id, tx);
    await UserModel.bumpPermissionVersion(user.id, tx); // their open session adopts the new rights on its next request
  });
  const added = keys.filter((k) => !before.includes(k)), removed = before.filter((k) => !keys.includes(k));
  const list = (ks) => ks.map((k) => label.get(k) ?? k).join("; ");
  Audit.write({
    actionType: config.audit.actions.UPDATE, userId: req.auth.user.id, employeeId: req.auth.user.employeeId, userName: req.auth.user.name, roleName: req.auth.user.roleName, module: "users",
    narration: `${req.auth.user.name} changed the permissions of ${user.name} (${user.username})${added.length ? `. Granted: ${list(added)}` : ""}${removed.length ? `. Removed: ${list(removed)}` : ""}${!added.length && !removed.length ? ". No change" : ""}`,
    httpMethod: req.method, apiPath: req.originalUrl.split("?")[0], statusCode: 200, ip: req.ip, userAgent: req.get("user-agent"), createdBy: req.auth.user.name,
  });
  return { granted: keys, added: added.length, removed: removed.length };
}

module.exports = { normalize, replace };
