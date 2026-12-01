const { f_select, f_insert } = require("./MasterModule");

// A supplier is a row of md_vendor_details. "Supplier with Customer" (vendor_type '1') links it to one md_company_customer_details row (both sides are kept in step).
const TABLE = `public.md_vendor_details v
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = v.company_details_id
  LEFT JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = v.company_customer_details_id AND v.vendor_type = '1'
  LEFT JOIN public.md_bank_account_type bt ON bt.bank_account_type_id = v.bank_account_type_id`;
const count = (table) => `(SELECT COUNT(*) FROM public.${table} x WHERE x.vendor_details_id = v.vendor_details_id)`;
const ADDRESSES = count("md_vendor_address_details"), VEHICLES = count("md_vendor_car_details"), DRIVERS = count("md_vendor_driver_details"), AGREEMENTS = count("md_vendor_car_rate_agreement");

const SORTABLE = {
  name: "lower(btrim(v.vendor_name))", owner: "lower(btrim(v.owner_name))", contact: "v.contact_no1", type: "v.vendor_type", addresses: ADDRESSES, vehicles: VEHICLES, drivers: DRIVERS, agreements: AGREEMENTS,
  status: "v.status", branch: "lower(cb.company_name)", id: "v.vendor_details_id",
};
const SEARCHABLE = ["v.vendor_name", "v.owner_name", "v.contact_no1", "v.contact_no2", "v.email", "cu.company_name", "cb.company_name", "v.account_no", "v.bank_name"];

async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `v.vendor_details_id AS id, btrim(v.vendor_name) AS name, btrim(v.owner_name) AS owner, v.contact_no1 AS mobile, v.contact_no2 AS mobile2, v.email, (v.vendor_type = '1') AS "isCustomer",
     btrim(cu.company_name) AS "customerName", ${ADDRESSES}::int AS addresses, ${VEHICLES}::int AS vehicles, ${DRIVERS}::int AS drivers, ${AGREEMENTS}::int AS agreements,
     (v.status = '1') AS active, v.company_details_id AS "branchId", cb.company_name AS "branchName", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findFull = async (id, scope, tx) =>
  (await f_select(
    `v.vendor_details_id AS id, btrim(v.vendor_name) AS name, btrim(v.owner_name) AS owner, v.contact_no1 AS mobile, v.contact_no2 AS mobile2, v.email, (v.vendor_type = '1') AS "isCustomer",
     CASE WHEN v.vendor_type = '1' AND v.company_customer_details_id > 0 THEN v.company_customer_details_id END AS "customerId", (v.status = '1') AS active,
     v.company_details_id AS "branchId", cb.company_name AS "branchName",
     v.bank_name AS "bankName", v.branch_name AS "bankBranch", v.branch_code AS "branchCode", CASE WHEN v.bank_account_type_id > 0 THEN v.bank_account_type_id END AS "accountTypeId",
     v.account_holder_name AS "holderName", v.account_no AS "accountNo", v.ifsc_code AS "ifscCode", v.bank_address AS "bankAddress", v.billing_patern_id AS "billingPatternId",
     ${ADDRESSES}::int AS addresses, ${VEHICLES}::int AS vehicles, ${DRIVERS}::int AS drivers, ${AGREEMENTS}::int AS agreements`,
    TABLE, `v.vendor_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is the name already used by another supplier of this branch? (case-insensitive, ignoring outer spaces) */
const nameTaken = async (name, branchId, exceptId = 0, tx) =>
  (await f_select("1", "public.md_vendor_details", "lower(btrim(vendor_name)) = lower(btrim($1)) AND company_details_id = $2 AND vendor_details_id <> $3", "LIMIT 1", [name, branchId, exceptId], tx)).rowCount > 0;

/** Customers of a branch that can be linked to this supplier: not linked to a supplier yet, or already linked to THIS one. */
const customerOptions = async (branchId, supplierId = 0, tx) =>
  (await f_select("c.company_customer_details_id AS id, btrim(c.company_name) AS name, (c.status = '1') AS active", "public.md_company_customer_details c",
    "c.company_details_id = $1 AND (c.vendor_details_id = 0 OR c.vendor_details_id = $2)", "ORDER BY lower(btrim(c.company_name))", [branchId, supplierId], tx)).rows;

const findCustomer = async (customerId, branchId, supplierId = 0, tx) =>
  (await f_select("c.company_customer_details_id AS id", "public.md_company_customer_details c",
    "c.company_customer_details_id = $1 AND c.company_details_id = $2 AND (c.vendor_details_id = 0 OR c.vendor_details_id = $3)", "", [customerId, branchId, supplierId], tx)).rows[0] || null;

/** Points a customer at a supplier (supplierId > 0) or frees it (0). Keeps the legacy customer_type flag in step: '1' = also a supplier. */
const linkCustomer = (customerId, supplierId, tx) =>
  f_insert("public.md_company_customer_details", "customer_type = $1, vendor_details_id = $2", "", "company_customer_details_id = $3", 1, [supplierId > 0 ? "1" : "2", supplierId, customerId], tx);

const accountTypes = async (tx) => (await f_select("bank_account_type_id AS id, bank_account_type AS name", "public.md_bank_account_type", "", "ORDER BY sequence", [], tx)).rows;

const COLUMNS = ["vendor_name", "owner_name", "contact_no1", "contact_no2", "email", "vendor_type", "company_customer_details_id", "status",
  "bank_name", "branch_name", "branch_code", "bank_account_type_id", "account_holder_name", "account_no", "ifsc_code", "bank_address", "billing_patern_id"];
const values = (d) => [d.name, d.owner, d.mobile, d.mobile2, d.email, d.isCustomer ? "1" : "2", d.isCustomer ? d.customerId : 0, d.active ? "1" : "0",
  d.bankName, d.bankBranch, d.branchCode, d.accountTypeId || 0, d.holderName, d.accountNo, d.ifscCode, d.bankAddress, d.billingPatternId];

async function insert(d, tx) {
  const cols = ["company_details_id", ...COLUMNS];
  const params = [d.branchId, ...values(d)];
  const r = await f_insert(null, null, null, "", 0, params, tx,
    `INSERT INTO public.md_vendor_details (${cols.join(", ")}) VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING vendor_details_id`);
  return r.rows[0].vendor_details_id;
}

/** The branch never changes after a supplier is created (its vehicles, drivers and agreements belong to it). */
async function update(id, d, tx) {
  const params = [...values(d), id];
  return (await f_insert("public.md_vendor_details", COLUMNS.map((c, i) => `${c} = $${i + 1}`).join(", "), "", `vendor_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

const billingPatternOptions = async () =>
  (await f_select("billing_patern_id AS id, billing_patern AS name", "public.md_billing_patern", "", "ORDER BY sequence", [])).rows;

module.exports = { billingPatternOptions, SORTABLE, SEARCHABLE, listPage, findFull, nameTaken, customerOptions, findCustomer, linkCustomer, accountTypes, insert, update };
