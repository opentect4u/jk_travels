const { f_select, f_insert } = require("./MasterModule");

// A booking person is a row of md_booking_person_details: someone of a customer division who makes bookings.
// The branch is the DIVISION's branch (a few legacy rows carry branch 0, so the person's own company_details_id is not trusted for scope).
const TABLE = `public.md_booking_person_details p
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = p.company_customer_division_details_id
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = d.company_details_id`;

const SORTABLE = {
  name: "lower(btrim(p.name))", contact: "p.contact_no", customer: "lower(btrim(c.company_name))", division: "lower(btrim(d.division_name))",
  status: "p.status", branch: "lower(cb.company_name)", id: "p.booking_person_details_id",
};
const SEARCHABLE = ["p.name", "p.contact_no", "p.email", "c.company_name", "d.division_name", "cb.company_name"];

async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `p.booking_person_details_id AS id, btrim(p.name) AS name, p.contact_no AS mobile, p.email, btrim(c.company_name) AS "customerName", btrim(d.division_name) AS "divisionName",
     (p.status = '1') AS active, d.company_details_id AS "branchId", cb.company_name AS "branchName", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findFull = async (id, scope, tx) =>
  (await f_select(
    `p.booking_person_details_id AS id, btrim(p.name) AS name, p.contact_no AS mobile, p.email, (p.status = '1') AS active,
     d.company_customer_division_details_id AS "divisionId", btrim(d.division_name) AS "divisionName", c.company_customer_details_id AS "customerId", btrim(c.company_name) AS "customerName",
     d.company_details_id AS "branchId", cb.company_name AS "branchName"`,
    TABLE, `p.booking_person_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Active divisions (of active customers) the user may add people to. */
const divisionOptions = async (scope, tx) =>
  (await f_select(
    `d.company_customer_division_details_id AS id, btrim(d.division_name) AS name, btrim(c.company_name) AS "customerName", d.company_details_id AS "branchId", cb.company_name AS "branchName"`,
    `public.md_company_customer_division_details d JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id
     LEFT JOIN public.md_company_details cb ON cb.company_details_id = d.company_details_id`,
    `${scope.sql} AND d.status = '1' AND c.status = '1'`, "ORDER BY lower(btrim(c.company_name)), lower(btrim(d.division_name))", scope.params, tx)).rows;

const findDivision = async (id, scope, tx) =>
  (await f_select(`d.company_customer_division_details_id AS id, d.company_customer_details_id AS "customerId", d.company_details_id AS "branchId", (d.status = '1') AS active`,
    "public.md_company_customer_division_details d", `d.company_customer_division_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is there already a person with this name AND contact number in the division? */
const isDuplicate = async (divisionId, name, mobile, exceptId = 0, tx) =>
  (await f_select("1", "public.md_booking_person_details",
    "company_customer_division_details_id = $1 AND lower(btrim(name)) = lower(btrim($2)) AND contact_no = $3 AND booking_person_details_id <> $4", "LIMIT 1", [divisionId, name, mobile, exceptId], tx)).rowCount > 0;

async function insert(division, p, tx) {
  const r = await f_insert(null, null, null, "", 0, [division.branchId, division.customerId, division.id, p.name, p.mobile, p.email, p.active ? "1" : "0"], tx,
    `INSERT INTO public.md_booking_person_details (company_details_id, company_customer_details_id, company_customer_division_details_id, name, contact_no, email, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING booking_person_details_id`);
  return r.rows[0].booking_person_details_id;
}

/** The division never changes after creation. The person's own branch is set to the division's (this also repairs legacy rows saved with branch 0). */
async function update(id, branchId, p, tx) {
  return (await f_insert("public.md_booking_person_details", "name = $1, contact_no = $2, email = $3, status = $4, company_details_id = $5", "", "booking_person_details_id = $6", 1,
    [p.name, p.mobile, p.email, p.active ? "1" : "0", branchId, id], tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, divisionOptions, findDivision, isDuplicate, insert, update };
