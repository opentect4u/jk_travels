const { f_select, f_insert } = require("./MasterModule");

// public.td_audit_trail: the audit trail + system log. Rows are only ever added or soft deleted (a database trigger refuses anything else).
const COLUMNS = ["action_type", "level", "user_id", "employee_id", "user_name", "role_name", "scope_branch_id", "narration", "module", "page_path", "http_method", "api_path",
  "status_code", "error_code", "error_detail", "ip_address", "user_agent", "created_by"];

/** `r` has the camelCase keys of COLUMNS' meaning (see audit.service.js). */
const insert = (r, tx) =>
  f_insert(null, null, null, "", 0,
    [r.actionType, r.level, r.userId, r.employeeId, r.userName, r.roleName, r.scopeBranchId, r.narration, r.module, r.pagePath, r.httpMethod, r.apiPath, r.statusCode, r.errorCode, r.errorDetail, r.ip, r.userAgent, r.createdBy], tx,
    `INSERT INTO public.td_audit_trail (${COLUMNS.join(", ")}) VALUES (${COLUMNS.map((_, i) => `$${i + 1}`).join(", ")})`);

/** The name to show for a user id (null if unknown). */
const userName = async (userId) =>
  (await f_select("e.name AS name", "public.md_user u JOIN public.md_employee_details e ON e.employee_details_id = u.employee_details_id", "u.user_id = $1", "", [userId])).rows[0]?.name ?? null;

const SORTABLE = { time: "a.created_at", user: "lower(a.user_name)", action: "a.action_type", level: "a.level", ip: "a.ip_address", id: "a.audit_trail_id" };
const SEARCHABLE = ["a.narration", "a.user_name", "a.ip_address", "a.module", "a.error_code", "a.api_path", "a.page_path"];
const LIST_COLUMNS = `a.audit_trail_id AS id, a.action_type AS "actionType", a.level, a.user_id AS "userId", a.user_name AS "userName", a.role_name AS "roleName", a.narration, a.module,
  a.page_path AS "pagePath", a.http_method AS "httpMethod", a.api_path AS "apiPath", a.status_code AS "statusCode", a.error_code AS "errorCode", a.error_detail AS "errorDetail",
  a.ip_address AS ip, a.created_at AS "createdAt", a.created_by AS "createdBy", (a.is_deleted = '1') AS deleted, a.deleted_at AS "deletedAt", a.deleted_by AS "deletedBy"`;

/** One page of the trail. filters: { actionType, level, from, to (YYYY-MM-DD), userId, includeDeleted }. */
async function listPage(q, filters = {}) {
  const search = q.search(1);
  const params = [...search.params];
  let where = search.sql;
  const add = (sql, value) => { params.push(value); where += ` AND ${sql.replace("?", `$${params.length}`)}`; };
  if (!filters.includeDeleted) where += " AND a.is_deleted = '0'";
  if (filters.actionType) add("a.action_type = ?", filters.actionType);
  if (filters.level) add("a.level = ?", filters.level);
  if (filters.userId) add("a.user_id = ?", filters.userId);
  if (filters.from) add("a.created_at >= ?::date", filters.from);
  if (filters.to) add("a.created_at < (?::date + 1)", filters.to);
  const n = params.length;
  const { rows } = await f_select(`${LIST_COLUMNS}, COUNT(*) OVER()::int AS total_rows`, "public.td_audit_trail a", where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", "public.td_audit_trail a", where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findById = async (id, tx) => (await f_select(LIST_COLUMNS, "public.td_audit_trail a", "a.audit_trail_id = $1", "", [id], tx)).rows[0] || null;

/**
 * SOFT delete: the row stays, flagged deleted with who / when, and the narration gets a line saying so. Returns false if it does not exist or is already deleted.
 * (The database trigger allows nothing else to change.)
 */
async function softDelete(id, { userId, userName: by, reason }, tx) {
  const line = ` | Deleted by ${by} at ${new Date().toISOString()}. Reason: ${reason}`;
  return (await f_insert("public.td_audit_trail", "is_deleted = '1', deleted_at = now(), deleted_by = $1, deleted_by_id = $2, narration = narration || $3", "", "audit_trail_id = $4 AND is_deleted = '0'", 1, [by, userId, line, id], tx)).rowCount > 0;
}

module.exports = { insert, userName, listPage, findById, softDelete, SORTABLE, SEARCHABLE };
