const { f_select, f_insert } = require("./MasterModule");

// Login accounts: public.md_user (one per employee). Ids here are USER ids (md_user.user_id) unless a name says employee.
const LOGIN_TABLES = `public.md_user u
  JOIN public.md_employee_details e ON e.employee_details_id = u.employee_details_id
  JOIN public.md_roles r ON r.role_id = u.role_id`;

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

/** Call after an admin edits a user's role/permissions: live sessions pick it up on their next request. */
const bumpPermissionVersion = (userId, tx) =>
  f_insert("public.md_user", "permission_version = permission_version + 1", "", "user_id = $1", 1, [userId], tx);

/** Change a user's role and bump permission_version so their live session adopts it on the very next request. */
const setRole = async (userId, roleId, tx) => {
  const r = await f_insert("public.md_user", "role_id = $2, permission_version = permission_version + 1, updated_at = now()", "", "user_id = $1", 1, [userId, roleId], tx);
  return r.rowCount > 0;
};

module.exports = { setRole, findForLogin, findForPasswordCheck, findByEmployee, create, updateAccount, registerFailedAttempt, markLoginSuccess, setPasswordHash, upgradePasswordHash, unlock, bumpPermissionVersion };
