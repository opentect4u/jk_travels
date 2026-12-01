const { f_select, f_insert } = require("./MasterModule");
const config = require("../config");

// A supplier vehicle is a row of md_vendor_car_details: one car of a supplier, with its vehicle type and registration number.
const TABLE = `public.md_vendor_car_details c
  JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = c.vehicle_type_id`;
const COLUMNS = `c.vendor_car_details_id AS id, c.vehicle_type_id AS "vehicleTypeId", vt.vehicle_type AS "vehicleType", c.vehicle_no AS "vehicleNo", (c.status = '1') AS active`;

const SORTABLE = { vehicleNo: "upper(c.vehicle_no)", vehicleType: "lower(vt.vehicle_type)", status: "c.status", id: "c.vendor_car_details_id" };
const SEARCHABLE = ["c.vehicle_no", "vt.vehicle_type"];

/** One page of a supplier's vehicles + the total number of matches (one query: COUNT(*) OVER()). */
async function listPage(supplierId, q) {
  const search = q.search(2);
  const params = [supplierId, ...search.params];
  const where = `c.vendor_details_id = $1 AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(`${COLUMNS}, COUNT(*) OVER()::int AS total_rows`, TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findFull = async (supplierId, id, tx) =>
  (await f_select(COLUMNS, TABLE, "c.vendor_details_id = $1 AND c.vendor_car_details_id = $2", "", [supplierId, id], tx)).rows[0] || null;

/** Active vehicle types (plus `keepId`, the type a saved vehicle already has). */
const vehicleTypes = async (keepId = 0, tx) =>
  (await f_select("vehicle_type_id AS id, vehicle_type AS name", "public.md_vehicle_type", "status = '1' OR vehicle_type_id = $1", "ORDER BY lower(vehicle_type)", [keepId], tx)).rows;

const vehicleTypeActive = async (id, tx) => (await f_select("1", "public.md_vehicle_type", "vehicle_type_id = $1 AND status = '1'", "", [id], tx)).rowCount > 0;

/** Is there already a vehicle of this type in the supplier whose number ends the same way? (the old app's check) */
async function isDuplicate(supplierId, vehicleTypeId, vehicleNo, exceptId = 0, tx) {
  const tail = vehicleNo.slice(-config.supplierVehicle.duplicateSuffix);
  return (await f_select("1", "public.md_vendor_car_details",
    "vendor_details_id = $1 AND vehicle_type_id = $2 AND vendor_car_details_id <> $3 AND right(upper(replace(vehicle_no, ' ', '')), $4) = $5", "LIMIT 1",
    [supplierId, vehicleTypeId, exceptId, tail.length, tail], tx)).rowCount > 0;
}

async function insert(supplier, d, tx) {
  const r = await f_insert(null, null, null, "", 0, [supplier.branchId, supplier.id, d.vehicleTypeId, d.vehicleNo, d.active ? "1" : "0"], tx,
    `INSERT INTO public.md_vendor_car_details (company_details_id, vendor_details_id, vehicle_type_id, vehicle_no, status) VALUES ($1, $2, $3, $4, $5) RETURNING vendor_car_details_id`);
  return r.rows[0].vendor_car_details_id;
}

async function update(supplierId, id, d, tx) {
  return (await f_insert("public.md_vendor_car_details", "vehicle_type_id = $1, vehicle_no = $2, status = $3", "", "vendor_details_id = $4 AND vendor_car_details_id = $5", 1,
    [d.vehicleTypeId, d.vehicleNo, d.active ? "1" : "0", supplierId, id], tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, vehicleTypes, vehicleTypeActive, isDuplicate, insert, update };
