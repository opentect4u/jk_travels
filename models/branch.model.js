const { f_select, f_insert } = require("./MasterModule");

// A branch is a row of the legacy md_company_details table.
const COLUMNS = "c.company_details_id AS id, c.company_name AS name, c.company_code AS code, c.company_type AS type";
const TABLE = "public.md_company_details c";
const ORDER = "ORDER BY c.sequence, c.company_name";

/** Every branch (what a global user may choose from). */
const listAll = async (tx) => (await f_select(COLUMNS, TABLE, "", ORDER, [], tx)).rows;

/**
 * Branches one employee is assigned to (md_employee_branch_details). Only an employee with NO assignment rows falls back to their
 * own home company, so removing an assignment really removes access.
 */
const listForUser = async (userId, tx) =>
  (await f_select(COLUMNS, TABLE,
    `c.company_details_id IN (SELECT company_details_id FROM public.md_employee_branch_details WHERE employee_details_id = $1)
     OR (NOT EXISTS (SELECT 1 FROM public.md_employee_branch_details WHERE employee_details_id = $1)
         AND c.company_details_id = (SELECT company_details_id FROM public.md_employee_details WHERE employee_details_id = $1))`,
    ORDER, [userId], tx)).rows;

const findById = async (id, tx) => (await f_select(COLUMNS, TABLE, "c.company_details_id = $1", "", [id], tx)).rows[0] || null;

// ---------------------------------------------------------------------------------------------------------------------
// Branch master (admin screens). `scope` = utils/scope.js scopeFilter() so a branch-mode user only ever sees their branch.
// ---------------------------------------------------------------------------------------------------------------------
const FULL_TABLE = `public.md_company_details c
  LEFT JOIN public.md_state s ON s.state_id = c.state_id
  LEFT JOIN public.md_city ci ON ci.city_id = c.city_id`;

/** Columns the table can be sorted on (UI key -> SQL). */
const SORTABLE = {
  name: "lower(c.company_name)", code: "upper(c.company_code)", type: "lower(c.company_type)", mobile: "c.contact_no",
  city: "lower(ci.city)", state: "lower(s.state_name)", gstNo: "c.gst_no", panNo: "c.pan_no", id: "c.company_details_id",
};
const SEARCHABLE = ["c.company_name", "c.company_code", "c.company_type", "c.contact_no", "c.email", "ci.city", "s.state_name", "c.gst_no", "c.pan_no", "c.working_address"];

/** One page of branches + the total number of matches (one query: COUNT(*) OVER()). */
async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `c.company_details_id AS id, c.company_name AS name, c.company_code AS code, c.company_type AS type, c.contact_no AS mobile, c.email,
     c.working_address AS "workingAddress", ci.city AS city, s.state_name AS state, c.gst_no AS "gstNo", c.pan_no AS "panNo",
     (c.gst_attach <> '') AS "hasGstAttach", (c.pan_attach <> '') AS "hasPanAttach", COUNT(*) OVER()::int AS total_rows`,
    FULL_TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", FULL_TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Everything the edit form needs. Attachment file NAMES stay on the server (only "has file" flags are returned). */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `c.company_details_id AS id, c.company_type AS type, c.company_name AS name, c.company_code AS code, c.state_id AS "stateId", c.city_id AS "cityId",
     c.contact_no AS mobile, c.email, c.registered_address AS "registeredAddress", c.working_address AS "workingAddress",
     c.gst_no AS "gstNo", c.pan_no AS "panNo", (c.gst_attach <> '') AS "hasGstAttach", (c.pan_attach <> '') AS "hasPanAttach",
     c.msme_no AS "msmeNo", (c.msme_attach <> '') AS "hasMsmeAttach",
     c.gst_attach AS "_gstFile", c.pan_attach AS "_panFile", c.msme_attach AS "_msmeFile"`,
    FULL_TABLE, `c.company_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

const codeTaken = async (code, exceptId = 0, tx) =>
  (await f_select("1", "public.md_company_details", "upper(company_code) = upper($1) AND company_details_id <> $2", "", [code, exceptId], tx)).rowCount > 0;

const FIELD_COLUMNS = ["company_type", "company_name", "company_code", "state_id", "city_id", "contact_no", "email", "registered_address", "working_address", "gst_no", "pan_no", "msme_no"];
const fieldValues = (b) => [b.type, b.name, b.code, b.stateId, b.cityId, b.mobile, b.email, b.registeredAddress, b.workingAddress, b.gstNo, b.panNo, b.msmeNo];

/** Returns the new id. `files` = { gst, pan, msme } stored file names ("" = none). */
async function insert(b, files, tx) {
  const cols = [...FIELD_COLUMNS, "gst_attach", "pan_attach", "msme_attach", "sequence"];
  const r = await f_insert("public.md_company_details", `(${cols.join(", ")})`, `(${cols.map((_, i) => `$${i + 1}`).join(", ")})`, "", 0,
    [...fieldValues(b), files.gst, files.pan, files.msme, 0], tx,
    `INSERT INTO public.md_company_details (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING company_details_id`);
  return r.rows[0].company_details_id;
}

/** `files` = { gst, pan, msme }: undefined = keep the stored file, "" = remove it, a name = replace it. */
async function update(id, b, files, tx) {
  const sets = FIELD_COLUMNS.map((c, i) => `${c} = $${i + 1}`);
  const params = fieldValues(b);
  for (const [col, v] of [["gst_attach", files.gst], ["pan_attach", files.pan], ["msme_attach", files.msme]]) {
    if (v === undefined) continue;
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  }
  params.push(id);
  return (await f_insert("public.md_company_details", sets.join(", "), "", `company_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { listAll, listForUser, findById, SORTABLE, SEARCHABLE, listPage, findFull, codeTaken, insert, update };
