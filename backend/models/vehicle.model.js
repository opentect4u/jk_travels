const { f_select, f_insert } = require("./MasterModule");
const Doc = require("./vehicleDocument.model");
const config = require("../config");

const V = config.vehicle;
const DOCS = V.documents; // [{ key, field, column, label }]
const WARN = Number(V.expiryWarnDays);

const TABLE = `public.md_vehicle_details v
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = v.company_details_id
  LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = v.vehicle_type_id
  LEFT JOIN public.md_fuel_type ft ON ft.fuel_type_id = v.fuel_type_id
  LEFT JOIN public.md_driver_details dr ON dr.driver_details_id = v.driver_details_id
  CROSS JOIN LATERAL (SELECT x.label AS doc_label, x.dt AS doc_date FROM (VALUES ${DOCS.map((d) => `('${d.label}', v.${d.column})`).join(", ")}) x(label, dt) ORDER BY x.dt LIMIT 1) nx`;
const EXPIRED = `(SELECT count(*) FROM (VALUES ${DOCS.map((d) => `(v.${d.column})`).join(", ")}) y(dt) WHERE y.dt < CURRENT_DATE)`;
const EXPIRING = `(SELECT count(*) FROM (VALUES ${DOCS.map((d) => `(v.${d.column})`).join(", ")}) y(dt) WHERE y.dt >= CURRENT_DATE AND y.dt <= CURRENT_DATE + ${WARN})`;
/** The state of the worst document: 'expired', 'expiring' (inside the warning window) or 'valid'. */
const DOC_STATUS = `CASE WHEN nx.doc_date < CURRENT_DATE THEN 'expired' WHEN nx.doc_date <= CURRENT_DATE + ${WARN} THEN 'expiring' ELSE 'valid' END`;

/** Columns the table can be sorted on (UI key -> SQL). */
const SORTABLE = {
  carNo: "upper(v.car_no)", owner: "lower(v.owner_name)", type: "lower(vt.vehicle_type)", driver: "lower(dr.name)", docs: "nx.doc_date",
  status: "v.status", branch: "lower(cb.company_name)", id: "v.vehicle_details_id",
};
const SEARCHABLE = ["v.car_no", "v.owner_name", "v.engine_no", "v.chassis_no", "vt.vehicle_type", "dr.name", "cb.company_name"];

/** One page of vehicles + the total number of matches (one query: COUNT(*) OVER()). `scope` = utils/scope.js scopeFilter() */
async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `v.vehicle_details_id AS id, v.car_no AS "carNo", v.owner_name AS "ownerName", vt.vehicle_type AS "vehicleType", ft.fuel_type AS "fuelType",
     v.kmpl_from AS "kmplFrom", v.kmpl_to AS "kmplTo", NULLIF(v.driver_details_id, 0) AS "driverId", dr.name AS "driverName", (v.status = '1') AS active,
     v.company_details_id AS "branchId", cb.company_name AS "branchName",
     ${DOC_STATUS} AS "docStatus", nx.doc_label AS "docLabel", to_char(nx.doc_date, 'YYYY-MM-DD') AS "docDate", ${EXPIRED}::int AS "expiredDocs", ${EXPIRING}::int AS "expiringDocs",
     (COALESCE(v.image, '') <> '') AS "hasImage", left(md5(COALESCE(v.image, '')), 8) AS "imageV", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Everything the form and the view dialog need. Stored file NAMES are returned under `_files` (never sent to the browser). */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `v.vehicle_details_id AS id, v.owner_name AS "ownerName", v.car_no AS "carNo", v.chassis_no AS "chassisNo", v.engine_no AS "engineNo",
     to_char(v.reg_date, 'YYYY-MM-DD') AS "regDate", v.vehicle_type_id AS "vehicleTypeId", vt.vehicle_type AS "vehicleType", v.fuel_type_id AS "fuelTypeId", ft.fuel_type AS "fuelType",
     v.kmpl_from AS "kmplFrom", v.kmpl_to AS "kmplTo", NULLIF(v.driver_details_id, 0) AS "driverId", dr.name AS "driverName", dr.contact_no1 AS "driverMobile",
     ${DOCS.map((d) => `to_char(v.${d.column}, 'YYYY-MM-DD') AS "${d.field}"`).join(", ")},
     (v.status = '1') AS active, v.company_details_id AS "branchId", cb.company_name AS "branchName", ${DOC_STATUS} AS "docStatus",
     ${Object.entries(V.upload.kinds).map(([kind, k]) => `(COALESCE(v.${k.column}, '') <> '') AS "has${kind[0].toUpperCase()}${kind.slice(1)}"`).join(", ")},
     json_build_object(${Object.entries(V.upload.kinds).map(([kind, k]) => `'${kind}', COALESCE(v.${k.column}, '')`).join(", ")}) AS "_files"`,
    TABLE, `v.vehicle_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is another vehicle already using this registration / chassis / engine number? (case-insensitive; empty never clashes) */
const COLUMN = { carNo: "car_no", chassisNo: "chassis_no", engineNo: "engine_no" };
async function valueTaken(field, value, exceptId = 0, tx) {
  if (!value) return false;
  return (await f_select("1", "public.md_vehicle_details", `upper(btrim(${COLUMN[field]})) = upper(btrim($1)) AND vehicle_details_id <> $2`, "LIMIT 1", [value, exceptId], tx)).rowCount > 0;
}

/** Dropdown data. Branch mode (`branchId` set): only that branch's records + the global vehicle types (0). Global mode: everything. */
const vehicleTypes = async (branchId) =>
  (await f_select(`vehicle_type_id AS id, vehicle_type AS name, company_details_id AS "branchId"`, "public.md_vehicle_type", `status = '1'${branchId ? " AND company_details_id IN ($1, 0)" : ""}`, "ORDER BY lower(vehicle_type)", branchId ? [branchId] : [])).rows;
const drivers = async (branchId) =>
  (await f_select(`driver_details_id AS id, name, contact_no1 AS mobile, company_details_id AS "branchId"`, "public.md_driver_details", `status = '1'${branchId ? " AND company_details_id = $1" : ""}`, "ORDER BY lower(name)", branchId ? [branchId] : [])).rows;
const fuelTypes = async () => (await f_select(`fuel_type_id AS id, fuel_type AS name`, "public.md_fuel_type", "", "ORDER BY sequence")).rows;

/** Does this vehicle type exist (and is it usable by this branch)? / does this driver belong to this branch? / fuel type exists? */
const typeUsable = async (id, branchId) => (await f_select("1", "public.md_vehicle_type", "vehicle_type_id = $1 AND company_details_id IN ($2, 0)", "", [id, branchId])).rowCount > 0;
const driverInBranch = async (id, branchId) => (await f_select("1", "public.md_driver_details", "driver_details_id = $1 AND company_details_id = $2", "", [id, branchId])).rowCount > 0;
const fuelExists = async (id) => (await f_select("1", "public.md_fuel_type", "fuel_type_id = $1", "", [id])).rowCount > 0;

const FILE_KINDS = Object.entries(V.upload.kinds);
const FIELDS = [
  ["company_details_id", (d) => d.branchId], ["owner_name", (d) => d.ownerName], ["car_no", (d) => d.carNo], ["chassis_no", (d) => d.chassisNo], ["engine_no", (d) => d.engineNo],
  ["reg_date", (d) => d.regDate], ["vehicle_type_id", (d) => d.vehicleTypeId], ["fuel_type_id", (d) => d.fuelTypeId], ["kmpl_from", (d) => d.kmplFrom], ["kmpl_to", (d) => d.kmplTo],
  ["driver_details_id", (d) => d.driverId ?? 0], ["status", (d) => (d.active ? "1" : "0")],
];
/** Written only when a vehicle is ADDED (they become its first document entries). Afterwards documents change through vehicleDocument.model, never here. */
const DOC_FIELDS = DOCS.map((doc) => [doc.column, (d) => d[doc.field]]);

/** Returns the new id. `files` = { kind: storedName | "" }. The six documents also become the vehicle's first entries in the document history. */
async function insert(d, files, tx, userId) {
  const cols = [...FIELDS.map(([c]) => c), ...DOC_FIELDS.map(([c]) => c), ...FILE_KINDS.map(([, k]) => k.column)];
  const params = [...FIELDS.map(([, get]) => get(d)), ...DOC_FIELDS.map(([, get]) => get(d)), ...FILE_KINDS.map(([kind]) => files[kind] ?? "")];
  const r = await f_insert(null, null, null, "", 0, params, tx, `INSERT INTO public.md_vehicle_details (${cols.join(", ")}) VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING vehicle_details_id`);
  const id = r.rows[0].vehicle_details_id;
  for (const doc of DOCS) await Doc.insertEntry(id, doc.key, d[doc.field], files[doc.key], userId, tx);
  return id;
}

/** `files`: undefined = keep, a name = replace (per kind). Only the photo changes here; documents have their own history. */
async function update(id, d, files, tx) {
  const sets = FIELDS.map(([c], i) => `${c} = $${i + 1}`);
  const params = FIELDS.map(([, get]) => get(d));
  for (const [kind, k] of FILE_KINDS) if (files[kind] !== undefined) { params.push(files[kind]); sets.push(`${k.column} = $${params.length}`); }
  params.push(id);
  return (await f_insert("public.md_vehicle_details", sets.join(", "), "", `vehicle_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, valueTaken, vehicleTypes, drivers, fuelTypes, typeUsable, driverInBranch, fuelExists, insert, update };
