const { f_select, f_insert } = require("./MasterModule");

// An address is a row of md_company_customer_division_address_details: one billing address (GST / PAN) of a division in one city.
const TABLE = `public.md_company_customer_division_address_details a
  JOIN public.md_state s ON s.state_id = a.state_id
  JOIN public.md_city ci ON ci.city_id = a.city_id`;

const LIST_COLUMNS = `a.company_customer_division_address_details_id AS id, a.state_id AS "stateId", s.state_name AS state, a.city_id AS "cityId", ci.city AS city,
  a.billing_address AS "billingAddress", (a.gst_applicable = '1') AS "gstApplicable", a.gst_no AS "gstNo", (COALESCE(a.gst_attach, '') <> '') AS "hasGstAttach",
  a.pan_no AS "panNo", (COALESCE(a.pan_attach, '') <> '') AS "hasPanAttach", (a.status = '1') AS active`;

const sortable = { city: "lower(ci.city)", state: "lower(s.state_name)", gst: "a.gst_no", pan: "a.pan_no", status: "a.status", id: "a.company_customer_division_address_details_id" };
const searchable = ["ci.city", "s.state_name", "a.billing_address", "a.gst_no", "a.pan_no"];

/** One page of a division's addresses + the total number of matches (one query: COUNT(*) OVER()). */
async function listPage(divisionId, q) {
  const search = q.search(2);
  const params = [divisionId, ...search.params];
  const where = `a.company_customer_division_details_id = $1 AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(`${LIST_COLUMNS}, COUNT(*) OVER()::int AS total_rows`, TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** One address of that division; the stored file name stays on the server under `_file`. */
const findFull = async (divisionId, id, tx) =>
  (await f_select(`${LIST_COLUMNS}, a.gst_attach AS "_file", a.pan_attach AS "_panFile"`, TABLE, "a.company_customer_division_details_id = $1 AND a.company_customer_division_address_details_id = $2", "", [divisionId, id], tx)).rows[0] || null;

const stateExists = async (id, tx) => (await f_select("1", "public.md_state", "state_id = $1 AND status = '1'", "", [id], tx)).rowCount > 0;
const cityInState = async (cityId, stateId, tx) => (await f_select("1", "public.md_city", "city_id = $1 AND state_id = $2 AND status = '1'", "", [cityId, stateId], tx)).rowCount > 0;

/** The address (of any division) that already uses this GST number, with where it belongs, or null. Case-insensitive; `exceptId` = the address being edited. */
const gstOwner = async (gstNo, exceptId = 0, tx) =>
  (await f_select(`ci.city AS city, btrim(d.division_name) AS division, btrim(c.company_name) AS customer`,
    `public.md_company_customer_division_address_details a
       JOIN public.md_city ci ON ci.city_id = a.city_id
       JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = a.company_customer_division_details_id
       JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id`,
    "a.gst_applicable = '1' AND upper(btrim(a.gst_no)) = $1 AND a.company_customer_division_address_details_id <> $2", "ORDER BY a.company_customer_division_address_details_id LIMIT 1", [gstNo, exceptId], tx)).rows[0] || null;

/** Does the division already have an address in this city? */
const cityTaken = async (divisionId, cityId, exceptId = 0, tx) =>
  (await f_select("1", "public.md_company_customer_division_address_details", "company_customer_division_details_id = $1 AND city_id = $2 AND company_customer_division_address_details_id <> $3", "LIMIT 1", [divisionId, cityId, exceptId], tx)).rowCount > 0;

/** States, and the cities of each (for the cascading dropdowns). */
const places = async (tx) => ({
  states: (await f_select("state_id AS id, state_name AS name", "public.md_state", "status = '1'", "ORDER BY state_name", [], tx)).rows,
  cities: (await f_select("city_id AS id, state_id AS \"stateId\", city AS name", "public.md_city", "status = '1'", "ORDER BY city", [], tx)).rows,
});

/** `division` = Division.findFull() (its branch and customer are copied onto the address). `file`: the stored name ("" = none). */
async function insert(division, d, file, panFile, tx) {
  const r = await f_insert(null, null, null, "", 0,
    [division.branchId, division.customerId, division.id, d.stateId, d.cityId, d.gstNo, d.billingAddress, d.gstApplicable ? "1" : "2", file, d.panNo, d.active ? "1" : "0", panFile], tx,
    `INSERT INTO public.md_company_customer_division_address_details (company_details_id, company_customer_details_id, company_customer_division_details_id, state_id, city_id,
       gst_no, billing_address, gst_applicable, gst_attach, pan_no, status, pan_attach)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING company_customer_division_address_details_id`);
  return r.rows[0].company_customer_division_address_details_id;
}

/**
 * The state and city never change after creation (they identify the address). While GST is switched off the stored GST number and file are left
 * untouched (switching it back on shows them again). `file`: undefined = keep, "" = remove, a name = replace.
 */
async function update(divisionId, id, d, file, panFile, tx) {
  const sets = ["billing_address = $1", "gst_applicable = $2", "pan_no = $3", "status = $4"];
  const params = [d.billingAddress, d.gstApplicable ? "1" : "2", d.panNo, d.active ? "1" : "0"];
  if (d.gstApplicable) {
    params.push(d.gstNo); sets.push(`gst_no = $${params.length}`);
    if (file !== undefined) { params.push(file); sets.push(`gst_attach = $${params.length}`); }
  }
  if (panFile !== undefined) { params.push(panFile); sets.push(`pan_attach = $${params.length}`); }
  params.push(divisionId, id);
  return (await f_insert("public.md_company_customer_division_address_details", sets.join(", "), "",
    `company_customer_division_details_id = $${params.length - 1} AND company_customer_division_address_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { gstOwner, sortable, searchable, listPage, findFull, stateExists, cityInState, cityTaken, places, insert, update };
