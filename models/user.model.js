const { f_select, f_insert } = require("./MasterModule");

// Login accounts: public.md_user (one per employee). Ids here are USER ids (md_user.user_id) unless a name says employee.
const LOGIN_TABLES = `public.md_user u
  JOIN public.md_employee_details e ON e.employee_details_id = u.employee_details_id
  LEFT JOIN public.md_roles r ON r.role_id = u.role_id`;

/** User + employee + role, looked up by login name. */
const findForLogin = async (username) => {
  const r = await f_select(
    `u.user_id AS id, e.employee_details_id AS employee_id, e.name, e.status, u.login_status,
     r.role_id, r.role_code, r.role_name, r.hierarchy_level,
     u.legacy_password, u.password_hash, u.failed_attempts, u.locked_at, u.permission_version`,
    LOGIN_TABLES, "u.username = $1", "", [username],
  );
  return r.rows[0] || null;
};

const findForPasswordCheck = async (userId) => {
  const r = await f_select("u.user_id AS id, u.username, u.legacy_password, u.password_hash", "public.md_user u", "u.user_id = $1", "", [userId]);
  return r.rows[0] || null;
};

/** The user of an employee (the employee screens know employees, not users). */
const findByEmployee = async (employeeId) => {
  const r = await f_select("user_id AS id, employee_details_id AS employee_id, username", "public.md_user", "employee_details_id = $1", "", [employeeId]);
  return r.rows[0] || null;
};

/** Create the login of an employee. `passwordHash` is already hashed (scrypt). Returns the new user id. */
const create = async ({ employeeId, username, passwordHash, roleId, loginAllowed }, tx) =>
  (await f_insert(null, null, null, "", 0, [employeeId, username, passwordHash, roleId, loginAllowed ? "1" : "0"], tx,
    `INSERT INTO public.md_user (employee_details_id, username, password_hash, password_changed_at, role_id, login_status)
     VALUES ($1, $2, $3, now(), $4, $5) RETURNING user_id`)).rows[0].user_id;

/** Update username / role / login permission (the caller bumps the permission version when the role changed). */
const updateAccount = (userId, { username, roleId, loginAllowed }, tx) =>
  f_insert("public.md_user", "username = $2, role_id = $3, login_status = $4, updated_at = now()", "", "user_id = $1", 1, [userId, username, roleId, loginAllowed ? "1" : "0"], tx);

/** Atomically count one more wrong password; locks the account at the limit. Returns { failedAttempts, locked }. */
const registerFailedAttempt = async (userId, maxAttempts, tx) => {
  const r = await f_insert(null, null, null, "", 0, [userId, maxAttempts], tx,
    `UPDATE public.md_user u
        SET failed_attempts = u.failed_attempts + 1,
            locked_at = CASE WHEN u.locked_at IS NULL AND u.failed_attempts + 1 >= $2 THEN now() ELSE u.locked_at END,
            updated_at = now()
      WHERE u.user_id = $1 RETURNING failed_attempts, locked_at`);
  return { failedAttempts: r.rows[0].failed_attempts, locked: r.rows[0].locked_at !== null };
};

const markLoginSuccess = (userId, tx) =>
  f_insert("public.md_user", "failed_attempts = 0, last_login_at = now()", "", "user_id = $1", 1, [userId], tx);

const setPasswordHash = (userId, hash, tx) =>
  f_insert("public.md_user", "password_hash = $2, legacy_password = '', password_changed_at = now(), updated_at = now()", "", "user_id = $1", 1, [userId, hash], tx);

/** Silent upgrade of a legacy MD5 password to scrypt (not a password change). The MD5 is erased. */
const upgradePasswordHash = (userId, hash, tx) =>
  f_insert("public.md_user", "password_hash = $2, legacy_password = ''", "", "user_id = $1", 1, [userId, hash], tx);

const unlock = (userId, tx) =>
  f_insert("public.md_user", "failed_attempts = 0, locked_at = NULL, updated_at = now()", "", "user_id = $1", 1, [userId], tx);

/** Admin lock: same state as the automatic lock after too many wrong passwords (only an unlock lets the user in again). */
const lock = (userId, tx) =>
  f_insert("public.md_user", "locked_at = COALESCE(locked_at, now()), updated_at = now()", "", "user_id = $1", 1, [userId], tx);

// ---- the User Management list ---------------------------------------------------------------------------------------------------
const BRANCHES = `COALESCE((SELECT json_agg(json_build_object('id', c.company_details_id, 'name', c.company_name) ORDER BY c.company_name)
  FROM public.md_employee_branch_details b JOIN public.md_company_details c ON c.company_details_id = b.company_details_id WHERE b.employee_details_id = e.employee_details_id), '[]'::json)`;
const BRANCH_TEXT = `(SELECT string_agg(c.company_name, ' ') FROM public.md_employee_branch_details b JOIN public.md_company_details c ON c.company_details_id = b.company_details_id WHERE b.employee_details_id = e.employee_details_id)`;
const SORTABLE = { name: "lower(e.name)", username: "u.username", role: "r.hierarchy_level", status: "(u.locked_at IS NOT NULL)", lastLogin: "u.last_login_at", id: "u.user_id" };
const SEARCHABLE = ["e.name", "u.username", "e.emp_code", "e.email", "r.role_name", BRANCH_TEXT];
const LIST_COLUMNS = `u.user_id AS id, e.employee_details_id AS "employeeId", e.name, e.emp_code AS "empCode", u.username, e.email, u.role_id AS "roleId", r.role_code AS role, r.role_name AS "roleName", r.hierarchy_level AS "roleLevel",
  (u.login_status = '1') AS "loginAllowed", (e.status = '1') AS "employeeActive", (u.locked_at IS NOT NULL) AS locked, u.locked_at AS "lockedAt", u.failed_attempts AS "failedAttempts",
  u.last_login_at AS "lastLoginAt", u.password_changed_at AS "passwordChangedAt", ${BRANCHES} AS branches`;
const FROM = "public.md_user u JOIN public.md_employee_details e ON e.employee_details_id = u.employee_details_id LEFT JOIN public.md_roles r ON r.role_id = u.role_id";

/** One page of users. filters: { userType: role code | "NONE" (no role yet), branchId (location), status: "locked" | "unlocked" }. */
async function listPage(q, filters = {}) {
  const search = q.search(1);
  const params = [...search.params];
  let where = search.sql;
  if (filters.userType === "NONE") where += " AND u.role_id IS NULL";
  else if (filters.userType) { params.push(filters.userType); where += ` AND r.role_code = $${params.length}`; }
  if (filters.branchId) { params.push(filters.branchId); where += ` AND EXISTS (SELECT 1 FROM public.md_employee_branch_details b WHERE b.employee_details_id = e.employee_details_id AND b.company_details_id = $${params.length})`; }
  if (filters.status === "locked") where += " AND u.locked_at IS NOT NULL";
  else if (filters.status === "unlocked") where += " AND u.locked_at IS NULL";
  const n = params.length;
  const { rows } = await f_select(`${LIST_COLUMNS}, COUNT(*) OVER()::int AS total_rows`, FROM, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", FROM, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** One user (same columns as the list), or null. */
const findListed = async (userId, tx) => (await f_select(LIST_COLUMNS, FROM, "u.user_id = $1", "", [userId], tx)).rows[0] || null;

/** Call after an admin edits a user's role/permissions: live sessions pick it up on their next request. */
const bumpPermissionVersion = (userId, tx) =>
  f_insert("public.md_user", "permission_version = permission_version + 1", "", "user_id = $1", 1, [userId], tx);

/** Change a user's role and bump permission_version so their live session adopts it on the very next request. */
const setRole = async (userId, roleId, tx) => {
  const r = await f_insert("public.md_user", "role_id = $2, permission_version = permission_version + 1, updated_at = now()", "", "user_id = $1", 1, [userId, roleId], tx);
  return r.rowCount > 0;
};

module.exports = { lock, listPage, findListed, SORTABLE, SEARCHABLE, setRole, findForLogin, findForPasswordCheck, findByEmployee, create, updateAccount, registerFailedAttempt, markLoginSuccess, setPasswordHash, upgradePasswordHash, unlock, bumpPermissionVersion };
