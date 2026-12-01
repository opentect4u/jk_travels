const { f_select, f_insert } = require("./MasterModule");

/**
 * The two people lists of a division, one definition each:
 *   guests         md_booking_passengers_master_details   people travelling (with their last reporting / drop address)
 *   billingGuests  md_booking_billing_guest_master_details people billed
 * Both are keyed by the division; the branch comes from the division (the caller has already checked scope).
 */
const KINDS = {
  guests: { table: "public.md_booking_passengers_master_details", idColumn: "booking_passengers_master_details_id", addresses: true },
  billingGuests: { table: "public.md_booking_billing_guest_master_details", idColumn: "booking_billing_guest_master_details_id", addresses: false },
};

const columns = (k) => `g.${k.idColumn} AS id, btrim(g.name) AS name, g.contact_no AS contact, g.contact_no2 AS contact2, g.email, (g.status = '1') AS active${
  k.addresses ? `, g.reporting_address AS "reportingAddress", g.drop_address AS "dropAddress"` : ""}`;

const sortable = (k) => ({ name: "lower(btrim(g.name))", contact: "g.contact_no", email: "lower(g.email)", status: "g.status", id: `g.${k.idColumn}` });
const searchable = (k) => ["g.name", "g.contact_no", "g.contact_no2", "g.email", ...(k.addresses ? ["g.reporting_address", "g.drop_address"] : [])];

/** One page of a division's people + the total number of matches (one query: COUNT(*) OVER()). */
async function listPage(kind, divisionId, q) {
  const k = KINDS[kind];
  const search = q.search(2);
  const params = [divisionId, ...search.params];
  const where = `g.company_customer_division_details_id = $1 AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(`${columns(k)}, COUNT(*) OVER()::int AS total_rows`, `${k.table} g`, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", `${k.table} g`, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findOne = async (kind, divisionId, id, tx) => {
  const k = KINDS[kind];
  return (await f_select(columns(k), `${k.table} g`, `g.company_customer_division_details_id = $1 AND g.${k.idColumn} = $2`, "", [divisionId, id], tx)).rows[0] || null;
};

/** Same name + same contact already in this division? (case-insensitive) */
const duplicate = async (kind, divisionId, name, contact, exceptId = 0, tx) => {
  const k = KINDS[kind];
  return (await f_select("1", k.table, `company_customer_division_details_id = $1 AND lower(btrim(name)) = lower(btrim($2)) AND btrim(contact_no) = btrim($3) AND ${k.idColumn} <> $4`, "LIMIT 1", [divisionId, name, contact, exceptId], tx)).rowCount > 0;
};

async function update(kind, divisionId, id, d, tx) {
  const k = KINDS[kind];
  const sets = ["name = $1", "contact_no = $2", "contact_no2 = $3", "email = $4", "status = $5"];
  const params = [d.name, d.contact, d.contact2, d.email, d.active ? "1" : "0"];
  if (k.addresses) { params.push(d.reportingAddress, d.dropAddress); sets.push(`reporting_address = $${params.length - 1}`, `drop_address = $${params.length}`); }
  params.push(divisionId, id);
  return (await f_insert(k.table, sets.join(", "), "", `company_customer_division_details_id = $${params.length - 1} AND ${k.idColumn} = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { KINDS, sortable, searchable, listPage, findOne, duplicate, update };
