const { f_select, f_insert } = require("./MasterModule");

// A supplier driver is a row of md_vendor_driver_details: a driver a supplier provides (name and phone numbers).
const TABLE = "public.md_vendor_driver_details d";
const COLUMNS = `d.vendor_driver_details_id AS id, btrim(d.driver_name) AS name, d.contact_no1 AS mobile, d.contact_no2 AS mobile2, (d.status = '1') AS active`;

const SORTABLE = { name: "lower(btrim(d.driver_name))", mobile: "d.contact_no1", status: "d.status", id: "d.vendor_driver_details_id" };
const SEARCHABLE = ["d.driver_name", "d.contact_no1", "d.contact_no2"];

/** One page of a supplier's drivers + the total number of matches (one query: COUNT(*) OVER()). */
async function listPage(supplierId, q) {
  const search = q.search(2);
  const params = [supplierId, ...search.params];
  const where = `d.vendor_details_id = $1 AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(`${COLUMNS}, COUNT(*) OVER()::int AS total_rows`, TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findFull = async (supplierId, id, tx) =>
  (await f_select(COLUMNS, TABLE, "d.vendor_details_id = $1 AND d.vendor_driver_details_id = $2", "", [supplierId, id], tx)).rows[0] || null;

/** Does the supplier already have a driver with this first contact number? (the old app's check) */
const mobileTaken = async (supplierId, mobile, exceptId = 0, tx) =>
  (await f_select("1", "public.md_vendor_driver_details", "vendor_details_id = $1 AND contact_no1 = $2 AND vendor_driver_details_id <> $3", "LIMIT 1", [supplierId, mobile, exceptId], tx)).rowCount > 0;

async function insert(supplier, d, tx) {
  const r = await f_insert(null, null, null, "", 0, [supplier.branchId, supplier.id, d.name, d.mobile, d.mobile2, d.active ? "1" : "0"], tx,
    `INSERT INTO public.md_vendor_driver_details (company_details_id, vendor_details_id, driver_name, contact_no1, contact_no2, status) VALUES ($1, $2, $3, $4, $5, $6) RETURNING vendor_driver_details_id`);
  return r.rows[0].vendor_driver_details_id;
}

async function update(supplierId, id, d, tx) {
  return (await f_insert("public.md_vendor_driver_details", "driver_name = $1, contact_no1 = $2, contact_no2 = $3, status = $4", "", "vendor_details_id = $5 AND vendor_driver_details_id = $6", 1,
    [d.name, d.mobile, d.mobile2, d.active ? "1" : "0", supplierId, id], tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, mobileTaken, insert, update };
