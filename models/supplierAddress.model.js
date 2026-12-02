const { f_select, f_insert } = require("./MasterModule");

// A supplier has ONE address: a row of md_vendor_address_details (billing address with GST / PAN / TDS details). Older data may hold several rows for
// one supplier; the screens work with the first (active ones first, then the oldest) and leave the others untouched.
const TABLE = `public.md_vendor_address_details a
  JOIN public.md_state s ON s.state_id = a.state_id
  JOIN public.md_city ci ON ci.city_id = a.city_id`;

const COLUMNS = `a.vendor_address_details_id AS id, a.state_id AS "stateId", s.state_name AS state, a.city_id AS "cityId", ci.city AS city, a.billing_address AS "billingAddress",
  (a.gst_applicable = '1') AS "gstApplicable", a.gst_no AS "gstNo", a.gst_per AS "gstPer", (COALESCE(a.gst_attach, '') <> '') AS "hasGstAttach", a.pan_no AS "panNo", (COALESCE(a.pan_attach, '') <> '') AS "hasPanAttach",
  (a.tds = '1') AS tds, a.tds_per AS "tdsPer"`;

/** The supplier's address (null when none); the stored file name stays on the server under `_file`. */
const findOne = async (supplierId, tx) =>
  (await f_select(`${COLUMNS}, a.gst_attach AS "_file", a.pan_attach AS "_panFile"`, TABLE, "a.vendor_details_id = $1", "ORDER BY (a.status = '1') DESC, a.vendor_address_details_id LIMIT 1", [supplierId], tx)).rows[0] || null;

/** The supplier (any) whose address already uses this GST number, or null. Case-insensitive; `exceptSupplierId` = the supplier being saved. */
const gstOwner = async (gstNo, exceptSupplierId = 0, tx) =>
  (await f_select("btrim(v.vendor_name) AS supplier, ci.city AS city",
    "public.md_vendor_address_details a JOIN public.md_vendor_details v ON v.vendor_details_id = a.vendor_details_id JOIN public.md_city ci ON ci.city_id = a.city_id",
    "a.gst_applicable = '1' AND upper(btrim(a.gst_no)) = $1 AND a.vendor_details_id <> $2", "ORDER BY a.vendor_address_details_id LIMIT 1", [gstNo, exceptSupplierId], tx)).rows[0] || null;

const stateExists = async (id, tx) => (await f_select("1", "public.md_state", "state_id = $1 AND status = '1'", "", [id], tx)).rowCount > 0;
const cityInState = async (cityId, stateId, tx) => (await f_select("1", "public.md_city", "city_id = $1 AND state_id = $2 AND status = '1'", "", [cityId, stateId], tx)).rowCount > 0;

/** States, and the cities of each (for the cascading dropdowns). */
const places = async (tx) => ({
  states: (await f_select("state_id AS id, state_name AS name", "public.md_state", "status = '1'", "ORDER BY state_name", [], tx)).rows,
  cities: (await f_select("city_id AS id, state_id AS \"stateId\", city AS name", "public.md_city", "status = '1'", "ORDER BY city", [], tx)).rows,
});

/** `file` / `panFile`: the stored names ("" = none). */
async function insert(supplierId, d, file, panFile, tx) {
  const r = await f_insert(null, null, null, "", 0,
    [supplierId, d.stateId, d.cityId, d.gstNo, d.gstPer, d.billingAddress, d.gstApplicable ? "1" : "2", file, d.panNo, d.tds ? "1" : "2", d.tdsPer, "1", panFile], tx,
    `INSERT INTO public.md_vendor_address_details (vendor_details_id, state_id, city_id, gst_no, gst_per, billing_address, gst_applicable, gst_attach, pan_no, tds, tds_per, status, pan_attach)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING vendor_address_details_id`);
  return r.rows[0].vendor_address_details_id;
}

/**
 * While GST is switched off the stored GST number, % and file are left untouched (switching it back on shows them again).
 * `file`: undefined = keep, "" = remove, a name = replace.
 */
async function update(supplierId, id, d, file, panFile, tx) {
  const sets = ["state_id = $1", "city_id = $2", "billing_address = $3", "gst_applicable = $4", "pan_no = $5", "tds = $6", "tds_per = $7"];
  const params = [d.stateId, d.cityId, d.billingAddress, d.gstApplicable ? "1" : "2", d.panNo, d.tds ? "1" : "2", d.tdsPer];
  if (d.gstApplicable) {
    params.push(d.gstNo, d.gstPer); sets.push(`gst_no = $${params.length - 1}`, `gst_per = $${params.length}`);
    if (file !== undefined) { params.push(file); sets.push(`gst_attach = $${params.length}`); }
  }
  if (panFile !== undefined) { params.push(panFile); sets.push(`pan_attach = $${params.length}`); }
  params.push(supplierId, id);
  return (await f_insert("public.md_vendor_address_details", sets.join(", "), "", `vendor_details_id = $${params.length - 1} AND vendor_address_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { gstOwner, findOne, stateExists, cityInState, places, insert, update };
