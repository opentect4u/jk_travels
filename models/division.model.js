const { f_select, f_insert } = require("./MasterModule");

// A division is a row of md_company_customer_division_details: a unit of a customer with its own contact person, addresses, guests and rates.
const TABLE = `public.md_company_customer_division_details d
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = d.company_details_id`;
const ADDRESSES = "(SELECT COUNT(*) FROM public.md_company_customer_division_address_details a WHERE a.company_customer_division_details_id = d.company_customer_division_details_id)";
const COUNT_OF = (table) => `(SELECT COUNT(*) FROM public.${table} x WHERE x.company_customer_division_details_id = d.company_customer_division_details_id)::int`;
const GUESTS = COUNT_OF("md_booking_passengers_master_details"), BILLING_GUESTS = COUNT_OF("md_booking_billing_guest_master_details"), AGREEMENTS = COUNT_OF("md_division_car_rate_agreement");

/**
 * The nine notification switches: body key -> column. The screen shows the groups as Contact person / Division head (guest*),
 * Booking person (booking*) and Guest (other*), in that order; the column names are the legacy ones.
 */
const NOTIFY = {
  guestSms: "guest_notification_sms", guestEmail: "guest_notification_email", guestWhatsapp: "guest_notification_whatsapp",
  bookingSms: "booking_person_notification_sms", bookingEmail: "booking_person_notification_email", bookingWhatsapp: "booking_person_notification_whatsapp",
  otherSms: "other_person_notification_sms", otherEmail: "other_person_notification_email", otherWhatsapp: "other_person_notification_whatsapp",
};
const notifySelect = Object.entries(NOTIFY).map(([k, col]) => `(d.${col} = '1') AS "${k}"`).join(", ");

/** Columns the table can be sorted on (UI key -> SQL). */
const SORTABLE = {
  name: "lower(btrim(d.division_name))", customer: "lower(btrim(c.company_name))", contact: "lower(d.contact_person_name)", addresses: ADDRESSES,
  status: "d.status", branch: "lower(cb.company_name)", id: "d.company_customer_division_details_id",
};
const SEARCHABLE = ["d.division_name", "c.company_name", "d.contact_person_name", "d.contact_person_contact_no", "d.contact_person_email", "cb.company_name"];

/** One page of divisions + the total number of matches (one query: COUNT(*) OVER()). `scope` = utils/scope.js scopeFilter() */
async function listPage(q, scope, customerId) {
  const base = customerId ? { sql: `${scope.sql} AND d.company_customer_details_id = $${scope.params.length + 1}`, params: [...scope.params, customerId] } : scope; // optional: only this customer's divisions
  const search = q.search(base.params.length + 1);
  const params = [...base.params, ...search.params];
  const where = `${base.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `d.company_customer_division_details_id AS id, btrim(d.division_name) AS name, btrim(c.company_name) AS "customerName", d.contact_person_name AS "contactPerson",
     d.contact_person_contact_no AS mobile, d.contact_person_email AS email, ${ADDRESSES}::int AS addresses, ${GUESTS} AS guests, ${BILLING_GUESTS} AS "billingGuests", ${AGREEMENTS} AS agreements, ${notifySelect}, (d.status = '1') AS active,
     d.company_details_id AS "branchId", cb.company_name AS "branchName", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Everything the form needs. */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `d.company_customer_division_details_id AS id, btrim(d.division_name) AS name, d.company_customer_details_id AS "customerId", btrim(c.company_name) AS "customerName",
     d.contact_person_name AS "contactPerson", d.contact_person_contact_no AS mobile, d.contact_person_email AS email, ${notifySelect}, (d.status = '1') AS active, d.billing_patern_id AS "billingPatternId",
     d.company_details_id AS "branchId", cb.company_name AS "branchName", ${ADDRESSES}::int AS addresses`,
    TABLE, `d.company_customer_division_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Customers a division can be added to (inside the user's scope). Inactive ones are only listed when `keepId` is that customer. */
const billingPatternOptions = async () =>
  (await f_select("billing_patern_id AS id, billing_patern AS name", "public.md_billing_patern", "", "ORDER BY sequence", [])).rows;

const customerOptions = async (scope, keepId = 0, tx) =>
  (await f_select("c.company_customer_details_id AS id, btrim(c.company_name) AS name, c.company_details_id AS \"branchId\", cb.company_name AS \"branchName\", (c.status = '1') AS active",
    "public.md_company_customer_details c LEFT JOIN public.md_company_details cb ON cb.company_details_id = c.company_details_id",
    `${scope.sql} AND (c.status = '1' OR c.company_customer_details_id = $${scope.params.length + 1})`, "ORDER BY lower(btrim(c.company_name))", [...scope.params, keepId], tx)).rows;

/** The customer (id, branch) if the user may use it. */
const findCustomer = async (id, scope, tx) =>
  (await f_select("c.company_customer_details_id AS id, c.company_details_id AS \"branchId\", (c.status = '1') AS active", "public.md_company_customer_details c",
    `c.company_customer_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is the name already used by another division of the same customer? (case-insensitive, ignoring outer spaces) */
const nameTaken = async (name, customerId, exceptId = 0, tx) =>
  (await f_select("1", "public.md_company_customer_division_details",
    "lower(btrim(division_name)) = lower(btrim($1)) AND company_customer_details_id = $2 AND company_customer_division_details_id <> $3", "LIMIT 1", [name, customerId, exceptId], tx)).rowCount > 0;

const NOTIFY_COLUMNS = Object.values(NOTIFY);
const flags = (d) => Object.keys(NOTIFY).map((k) => (d[k] ? "1" : "0"));

/** Returns the new id. The division takes the customer's branch. */
async function insert(d, tx) {
  const cols = ["company_details_id", "company_customer_details_id", "division_name", "contact_person_name", "contact_person_contact_no", "contact_person_email", "status", "billing_patern_id", ...NOTIFY_COLUMNS];
  const params = [d.branchId, d.customerId, d.name, d.contactPerson, d.mobile, d.email, d.active ? "1" : "0", d.billingPatternId, ...flags(d)];
  const r = await f_insert(null, null, null, "", 0, params, tx,
    `INSERT INTO public.md_company_customer_division_details (${cols.join(", ")}) VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING company_customer_division_details_id`);
  return r.rows[0].company_customer_division_details_id;
}

/** The customer (and so the branch) never changes after creation: its addresses, guests and rates hang off it. */
async function update(id, d, tx) {
  const cols = ["division_name", "contact_person_name", "contact_person_contact_no", "contact_person_email", "status", "billing_patern_id", ...NOTIFY_COLUMNS];
  const params = [d.name, d.contactPerson, d.mobile, d.email, d.active ? "1" : "0", d.billingPatternId, ...flags(d), id];
  return (await f_insert("public.md_company_customer_division_details", cols.map((c, i) => `${c} = $${i + 1}`).join(", "), "",
    `company_customer_division_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, NOTIFY, listPage, findFull, customerOptions, billingPatternOptions, findCustomer, nameTaken, insert, update };
