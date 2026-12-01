const { f_select, f_insert } = require("./MasterModule");

// A customer is a row of md_company_customer_details. "Customer with Supplier" (customer_type '1') links it to one md_vendor_details row.
const TABLE = `public.md_company_customer_details c
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = c.company_details_id
  LEFT JOIN public.md_vendor_details v ON v.vendor_details_id = c.vendor_details_id AND c.customer_type = '1'`;
const DIVISIONS = "(SELECT COUNT(*) FROM public.md_company_customer_division_details dv WHERE dv.company_customer_details_id = c.company_customer_details_id)";

/** Columns the table can be sorted on (UI key -> SQL). */
const SORTABLE = {
  name: "lower(btrim(c.company_name))", contact: "c.contact_no", type: "c.customer_type", divisions: DIVISIONS, status: "c.status",
  branch: "lower(cb.company_name)", id: "c.company_customer_details_id",
};
const SEARCHABLE = ["c.company_name", "c.contact_no", "c.email", "c.address", "v.vendor_name", "v.owner_name", "cb.company_name"];

/** One page of customers + the total number of matches (one query: COUNT(*) OVER()). `scope` = utils/scope.js scopeFilter() */
async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `c.company_customer_details_id AS id, btrim(c.company_name) AS name, c.contact_no AS mobile, c.email, c.address, (c.customer_type = '1') AS "isSupplier",
     v.vendor_name AS "supplierName", ${DIVISIONS}::int AS divisions, (c.status = '1') AS active,
     c.company_details_id AS "branchId", cb.company_name AS "branchName", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Everything the form needs. */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `c.company_customer_details_id AS id, btrim(c.company_name) AS name, c.contact_no AS mobile, c.email, c.address, (c.customer_type = '1') AS "isSupplier",
     CASE WHEN c.customer_type = '1' AND c.vendor_details_id > 0 THEN c.vendor_details_id END AS "supplierId", (c.status = '1') AS active,
     c.company_details_id AS "branchId", cb.company_name AS "branchName", ${DIVISIONS}::int AS divisions`,
    TABLE, `c.company_customer_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is the name already used by another customer of this branch? (case-insensitive, ignoring outer spaces) */
const nameTaken = async (name, branchId, exceptId = 0, tx) =>
  (await f_select("1", "public.md_company_customer_details",
    "lower(btrim(company_name)) = lower(btrim($1)) AND company_details_id = $2 AND company_customer_details_id <> $3", "LIMIT 1", [name, branchId, exceptId], tx)).rowCount > 0;

/**
 * Suppliers of a branch that can be linked to this customer: not yet linked to a customer, or already linked to THIS one.
 * Linked ones are listed with `taken: true` only when `customerId` matches, so the current choice always stays selectable.
 */
const supplierOptions = async (branchId, customerId = 0, tx) =>
  (await f_select("v.vendor_details_id AS id, v.vendor_name AS name, v.owner_name AS owner, (v.status = '1') AS active",
    "public.md_vendor_details v",
    "v.company_details_id = $1 AND (v.company_customer_details_id = 0 OR v.company_customer_details_id = $2)", "ORDER BY lower(v.vendor_name)", [branchId, customerId], tx)).rows;

/** The supplier, if it exists in the branch and is free (or already this customer's). */
const findSupplier = async (vendorId, branchId, customerId = 0, tx) =>
  (await f_select("v.vendor_details_id AS id", "public.md_vendor_details v",
    "v.vendor_details_id = $1 AND v.company_details_id = $2 AND (v.company_customer_details_id = 0 OR v.company_customer_details_id = $3)", "", [vendorId, branchId, customerId], tx)).rows[0] || null;

/** Points a supplier at a customer (customerId > 0) or frees it (0). Keeps the legacy vendor_type flag in step: '1' = also a customer. */
const linkSupplier = (vendorId, customerId, tx) =>
  f_insert("public.md_vendor_details", "vendor_type = $1, company_customer_details_id = $2", "", "vendor_details_id = $3", 1, [customerId > 0 ? "1" : "2", customerId, vendorId], tx);

/** Returns the new id. */
async function insert(d, tx) {
  const r = await f_insert(null, null, null, "", 0,
    [d.branchId, d.name, d.mobile, d.email, d.address, d.isSupplier ? "1" : "2", d.isSupplier ? d.supplierId : 0, d.active ? "1" : "0"], tx,
    `INSERT INTO public.md_company_customer_details (company_details_id, company_name, contact_no, email, address, customer_type, vendor_details_id, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING company_customer_details_id`);
  return r.rows[0].company_customer_details_id;
}

/** The branch never changes after a customer is created (its divisions, rates and bookings belong to it). */
async function update(id, d, tx) {
  return (await f_insert("public.md_company_customer_details", "company_name = $1, contact_no = $2, email = $3, address = $4, customer_type = $5, vendor_details_id = $6, status = $7", "",
    "company_customer_details_id = $8", 1, [d.name, d.mobile, d.email, d.address, d.isSupplier ? "1" : "2", d.isSupplier ? d.supplierId : 0, d.active ? "1" : "0", id], tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, nameTaken, supplierOptions, findSupplier, linkSupplier, insert, update };
