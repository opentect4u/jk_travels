const { forbidden } = require("../utils/errors");

/** The operation a request means when the route does not say: reading = view, creating = add, changing = edit. */
const OP_OF_METHOD = { GET: "view", HEAD: "view", POST: "add", PUT: "edit", PATCH: "edit", DELETE: "delete" };

/** Does this signed-in user (req.auth) have "<page>.<op>"? The Superadmin always does. */
const can = (auth, page, op) => auth.user.role === "SUPERADMIN" || auth.permissions.has(`${page}.${op}`);

/**
 * permit("suppliers")           the operation follows the HTTP method (GET view, POST add, PUT edit, DELETE delete)
 * permit("users", "lock")       a named operation (for actions such as lock / reset password)
 * Use AFTER authenticate. A user needs the permission itself: roles only decide a user's starting permissions (md_role_permission).
 */
const permit = (page, op) => (req, res, next) => {
  const wanted = op ?? OP_OF_METHOD[req.method] ?? "edit";
  if (!can(req.auth, page, wanted)) throw forbidden("FORBIDDEN", "You do not have permission to do this.");
  next();
};

module.exports = { permit, can };
