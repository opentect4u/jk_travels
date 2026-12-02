const { f_select, f_insert, f_delete } = require("./MasterModule");

// public.md_user_permission: one row per permission a user has ("<page>.<operation>"). The Superadmin has no rows (everything is allowed).

/** The permission keys of a user. */
const keysOf = async (userId, tx) => (await f_select("permission_key", "public.md_user_permission", "user_id = $1", "ORDER BY permission_key", [userId], tx)).rows.map((r) => r.permission_key);

/** Replace ALL permissions of a user with `keys` (already validated), recording who granted them. */
async function replaceAll(userId, keys, grantedBy, tx) {
  await f_delete("public.md_user_permission", "user_id = $1", [userId], tx);
  for (const key of keys) {
    await f_insert(null, null, null, "", 0, [userId, key, grantedBy], tx, "INSERT INTO public.md_user_permission (user_id, permission_key, granted_by) VALUES ($1, $2, $3)");
  }
}

module.exports = { keysOf, replaceAll };
