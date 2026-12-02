const { f_select, f_insert, f_delete } = require("./MasterModule");
const config = require("../config");

// Employee master. NOTE: the legacy `salary` column is deliberately never read or written here (hidden for now).
// Login data (role, login permission, password) is NOT on the employee: it lives in public.md_user.
const TABLE = `public.md_employee_details e JOIN public.md_user u ON u.employee_details_id = e.employee_details_id LEFT JOIN public.md_roles r ON r.role_id = u.role_id`;

const BRANCH_JSON = `COALESCE((SELECT json_agg(json_build_object('id', c.company_details_id, 'name', c.company_name, 'code', c.company_code) ORDER BY c.company_name)
  FROM public.md_employee_branch_details b JOIN public.md_company_details c ON c.company_details_id = b.company_details_id
  WHERE b.employee_details_id = e.employee_details_id), '[]'::json)`;
const BRANCH_TEXT = `(SELECT string_agg(c.company_name || ' ' || c.company_code, ' ') FROM public.md_employee_branch_details b
  JOIN public.md_company_details c ON c.company_details_id = b.company_details_id WHERE b.employee_details_id = e.employee_details_id)`;

/** Columns the table can be sorted on (UI key -> SQL). */
const SORTABLE = {
  name: "lower(e.name)", empCode: "e.emp_code", role: "r.hierarchy_level", mobile: "e.contact_no1",
  status: "e.status", login: "u.login_status", dob: "e.dob", id: "e.employee_details_id",
};
const SEARCHABLE = ["e.name", "e.emp_code", "e.contact_no1", "e.contact_no2", "e.email", "r.role_name", BRANCH_TEXT];

/** One page of employees + total matches (one query: COUNT(*) OVER()). */
async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `e.employee_details_id AS id, e.emp_code AS "empCode", e.name, e.gender, to_char(e.dob, 'YYYY-MM-DD') AS dob,
     e.contact_no1 AS mobile, e.contact_no2 AS mobile2, e.email, r.role_code AS role, r.role_name AS "roleName", r.hierarchy_level AS "roleLevel",
     (e.status = '1') AS active, (u.login_status = '1') AS "loginAllowed",
     (COALESCE(e.image, '') <> '') AS "hasImage", left(md5(COALESCE(e.image, '')), 8) AS "imageV",
     ${BRANCH_JSON} AS branches, COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Everything the form and the view screen need. Stored file NAMES are returned under `_files` (never sent to the browser). */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `e.employee_details_id AS id, e.emp_code AS "empCode", e.name, e.gender, to_char(e.dob, 'YYYY-MM-DD') AS dob,
     e.contact_no1 AS mobile, e.contact_no2 AS mobile2, e.email, u.user_id AS "userId", r.role_id AS "roleId", r.role_code AS role, r.role_name AS "roleName", r.hierarchy_level AS "roleLevel",
     e.permanent_address AS "permanentAddress", e.present_address AS "presentAddress",
     e.aadhar_no AS "aadharNo", e.pan_no AS "panNo", e.voter_id_no AS "voterIdNo",
     (e.status = '1') AS active, (u.login_status = '1') AS "loginAllowed", to_char(e.join_date, 'YYYY-MM-DD') AS "joinDate",
     (COALESCE(e.image, '') <> '') AS "hasImage", (COALESCE(e.aadhar, '') <> '') AS "hasAadhar", (e.pan <> '') AS "hasPan",
     (e.voter_id <> '') AS "hasVoterId", (e.signature <> '') AS "hasSignature",
     ${BRANCH_JSON} AS branches,
     json_build_object('image', COALESCE(e.image, ''), 'aadhar', COALESCE(e.aadhar, ''), 'pan', e.pan, 'voterId', e.voter_id, 'signature', e.signature) AS "_files"`,
    TABLE, `e.employee_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

const mobileTaken = async (mobile, exceptId = 0, tx) =>
  (await f_select("1", "public.md_employee_details", "contact_no1 = $1 AND employee_details_id <> $2", "", [mobile, exceptId], tx)).rowCount > 0;
const codeTaken = async (code, exceptId = 0, tx) =>
  (await f_select("1", "public.md_employee_details", "emp_code = $1 AND employee_details_id <> $2", "", [code, exceptId], tx)).rowCount > 0;

/** The code the next new employee will get: highest + 1 (the first one is codeMin). */
const nextCode = async (tx) =>
  (await f_select("GREATEST(COALESCE(MAX(emp_code), $1 - 1) + 1, $1)::int AS n", "public.md_employee_details", "", "", [config.employee.codeMin], tx)).rows[0].n;

/** Serialise concurrent "create employee" calls for the length of the transaction, so two people can never get the same code. */
const lockCodeAllocation = (tx) => f_select("pg_advisory_xact_lock(hashtext('employee.code'))", "", "", "", [], tx);

const FIELD_COLUMNS = ["name", "gender", "dob", "contact_no1", "contact_no2", "email", "permanent_address", "present_address", "aadhar_no", "pan_no", "voter_id_no", "status"];
const fieldValues = (d) => [d.name, d.gender, d.dob, d.mobile, d.mobile2, d.email, d.permanentAddress, d.presentAddress, d.aadharNo, d.panNo, d.voterIdNo, d.active ? "1" : "0"];

const FILE_KINDS = Object.entries(config.employee.upload.kinds); // [[kind, {column,...}]]

/** Returns the new id. `files` = { kind: storedName | "" }. `homeBranchId` fills the legacy company_details_id column. */
async function insert(d, files, empCode, homeBranchId, tx) {
  // the login (password, role, login permission) is created separately in md_user. salary: hidden, stored as "0".
  const cols = [...FIELD_COLUMNS, "emp_code", "company_details_id", "salary", ...FILE_KINDS.map(([, k]) => k.column)];
  const params = [...fieldValues(d), empCode, homeBranchId, "0", ...FILE_KINDS.map(([kind]) => files[kind] ?? "")];
  const r = await f_insert(null, null, null, "", 0, params, tx,
    `INSERT INTO public.md_employee_details (${cols.join(", ")}, join_date) VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")}, CURRENT_DATE) RETURNING employee_details_id`);
  return r.rows[0].employee_details_id;
}

/** `files`: undefined = keep, "" = remove, a name = replace (per kind). `emp_code` only changes when `empCode` is a number. */
async function update(id, d, files, empCode, tx) {
  const sets = FIELD_COLUMNS.map((c, i) => `${c} = $${i + 1}`);
  const params = fieldValues(d);
  const add = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };
  if (empCode !== undefined) add("emp_code", empCode);
  for (const [kind, k] of FILE_KINDS) if (files[kind] !== undefined) add(k.column, files[kind]);
  params.push(id);
  return (await f_insert("public.md_employee_details", sets.join(", "), "", `employee_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

/** Replace the branches an employee is attached to. */
async function setBranches(id, branchIds, tx) {
  await f_delete("public.md_employee_branch_details", "employee_details_id = $1", [id], tx);
  await f_insert(null, null, null, "", 0, [id, branchIds], tx,
    "INSERT INTO public.md_employee_branch_details (employee_details_id, company_details_id) SELECT $1, unnest($2::int[])");
}

/** The role record for an id (null if unknown). */
const findRole = async (roleId) =>
  (await f_select("role_id AS \"roleId\", role_code AS code, role_name AS name, hierarchy_level AS level", "public.md_roles", "role_id = $1", "", [roleId])).rows[0] || null;

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, mobileTaken, codeTaken, nextCode, lockCodeAllocation, insert, update, setBranches, findRole };
