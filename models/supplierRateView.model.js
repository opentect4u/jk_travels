const { f_select } = require("./MasterModule");

// Read-only look-ups behind the "Supplier Vehicle Rate Details" page: supplier -> agreement -> city -> vehicle type -> the rate card.
const DAY = (col) => `to_char(${col}, 'YYYY-MM-DD')`;
const PERIOD = "CASE WHEN a.to_date < CURRENT_DATE THEN 'expired' WHEN a.from_date > CURRENT_DATE THEN 'upcoming' ELSE 'current' END";
const TIME = (col) => `to_char(${col}, 'HH24:MI')`;

/** Suppliers (inside the user's scope) that have at least one rate set. `scope` = scopeFilter(req, "v.company_details_id"). */
const suppliers = async (scope) =>
  (await f_select(
    `v.vendor_details_id AS id, btrim(v.vendor_name) AS name, btrim(v.owner_name) AS owner, cb.company_name AS "branchName"`,
    "public.md_vendor_details v LEFT JOIN public.md_company_details cb ON cb.company_details_id = v.company_details_id",
    `${scope.sql} AND EXISTS (SELECT 1 FROM public.md_vendor_car_rate_details r WHERE r.vendor_details_id = v.vendor_details_id)`, "ORDER BY lower(btrim(v.vendor_name))", scope.params)).rows;

/** A supplier's agreements that have rates, newest first. */
const agreements = async (supplierId) =>
  (await f_select(`a.vendor_car_rate_agreement_id AS id, ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate", ${PERIOD} AS period`,
    "public.md_vendor_car_rate_agreement a",
    "a.vendor_details_id = $1 AND EXISTS (SELECT 1 FROM public.md_vendor_car_rate_details r WHERE r.vendor_car_rate_agreement_id = a.vendor_car_rate_agreement_id)", "ORDER BY a.from_date DESC", [supplierId])).rows;

/** Cities that have rates in an agreement. */
const cities = async (agreementId) =>
  (await f_select("DISTINCT r.city_id AS id, COALESCE(ci.city, 'All cities') AS name, st.state_name AS state",
    "public.md_vendor_car_rate_details r LEFT JOIN public.md_city ci ON ci.city_id = r.city_id LEFT JOIN public.md_state st ON st.state_id = ci.state_id",
    "r.vendor_car_rate_agreement_id = $1", "ORDER BY name", [agreementId])).rows; // city 0 = the rate for all cities

/** Vehicle types that have rates in an agreement for one city. */
const vehicleTypes = async (agreementId, cityId) =>
  (await f_select("DISTINCT vt.vehicle_type_id AS id, vt.vehicle_type AS name",
    "public.md_vendor_car_rate_details r JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id",
    "r.vendor_car_rate_agreement_id = $1 AND r.city_id = $2", "ORDER BY vt.vehicle_type", [agreementId, cityId])).rows;

const supplierContact = async (supplierId) =>
  (await f_select(`btrim(vendor_name) AS name, btrim(owner_name) AS owner, contact_no1 AS mobile, contact_no2 AS mobile2, email`, "public.md_vendor_details", "vendor_details_id = $1", "", [supplierId])).rows[0] || null;

/** The rate card of one city + vehicle type in an agreement: allowances, duty chart (with names) and fuel rates. */
async function card(agreementId, cityId, vehicleTypeId) {
  const set = (await f_select(
    `r.vendor_car_rate_details_id AS id, COALESCE(ci.city, 'All cities') AS city, st.state_name AS state, vt.vehicle_type AS "vehicleType", bp.billing_patern AS "billingPattern",
     r.over_time_per_hour AS "overTime", r.outstation_allowance AS outstation, r.outstation_overnight_allowance AS "outstationOvernight", r.sunday_allowance AS sunday,
     r.early_start_allowance AS "earlyStart", ${TIME("r.early_start_time")} AS "earlyStartTime", r.night_allowance AS night, ${TIME("r.night_allowance_time")} AS "nightTime",
     r.extra_duty_allowance AS "extraDuty", r.driver_daily_allowance AS "driverDaily"`,
    `public.md_vendor_car_rate_details r LEFT JOIN public.md_city ci ON ci.city_id = r.city_id LEFT JOIN public.md_state st ON st.state_id = ci.state_id
     JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id LEFT JOIN public.md_billing_patern bp ON bp.billing_patern_id = r.billing_patern_id`,
    "r.vendor_car_rate_agreement_id = $1 AND r.city_id = $2 AND r.vehicle_type_id = $3", "", [agreementId, cityId, vehicleTypeId])).rows[0];
  if (!set) return null;
  set.duties = (await f_select(
    `dt.duty_type_details AS "dutyType", ch.min_hr AS "minHr", ch.min_km AS "minKm", ch.basic_rate AS "basicRate", ch.extra_km_rate::text AS "extraKmRate", ch.extra_hr_rate AS "extraHrRate",
     ch.next_move_km AS "nextMoveKm", ch.next_move_hr AS "nextMoveHr", COALESCE(nm.duty_type_details, '') AS "nextMove"`,
    `public.md_vendor_car_rate_chart_details ch JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id
     LEFT JOIN public.md_duty_type_details nm ON nm.duty_type_details_id = ch.next_move AND ch.next_move > 0`,
    "ch.vendor_car_rate_details_id = $1 AND ch.status = '1'", "ORDER BY dt.duty_type_details", [set.id])).rows;
  // every fuel type is listed; a type without a saved rate shows 0 (as the old page did)
  set.fuel = (await f_select(
    `ft.fuel_type AS "fuelType", COALESCE(f.fuel_rate, '0') AS "fuelRate", COALESCE(f.vehicle_average, '0') AS average`,
    "public.md_fuel_type ft LEFT JOIN public.md_vendor_car_fuel_rate_details f ON f.fuel_type_id = ft.fuel_type_id AND f.vendor_car_rate_details_id = $1",
    "", "ORDER BY ft.sequence", [set.id])).rows;
  return set;
}

// ---- the flat list of every supplier rate set ------------------------------------------------------------------------------------
const SET_TABLE = `public.md_vendor_car_rate_details r
  JOIN public.md_vendor_car_rate_agreement a ON a.vendor_car_rate_agreement_id = r.vendor_car_rate_agreement_id
  JOIN public.md_vendor_details v ON v.vendor_details_id = r.vendor_details_id
  LEFT JOIN public.md_city ci ON ci.city_id = r.city_id LEFT JOIN public.md_state st ON st.state_id = ci.state_id
  JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id
  LEFT JOIN public.md_billing_patern bp ON bp.billing_patern_id = r.billing_patern_id
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = v.company_details_id`;
const DUTIES = "(SELECT COUNT(*) FROM public.md_vendor_car_rate_chart_details ch WHERE ch.vendor_car_rate_details_id = r.vendor_car_rate_details_id)";
const MIN_RATE = "(SELECT min(ch.basic_rate) FROM public.md_vendor_car_rate_chart_details ch WHERE ch.vendor_car_rate_details_id = r.vendor_car_rate_details_id)";

const SET_SORTABLE = {
  supplier: "lower(btrim(v.vendor_name))", vehicle: "lower(vt.vehicle_type)", city: "lower(ci.city)", from: "a.from_date", to: "a.to_date", duties: DUTIES, minRate: MIN_RATE,
  overTime: "r.over_time_per_hour", night: "r.night_allowance", branch: "lower(cb.company_name)", id: "r.vendor_car_rate_details_id",
};
const SET_SEARCHABLE = ["v.vendor_name", "v.owner_name", "v.contact_no1", "v.contact_no2", "ci.city", "st.state_name", "vt.vehicle_type", "bp.billing_patern", "cb.company_name"];

/**
 * One page of rate sets of ALL agreements, newest contract first. `filters` = { vehicleTypeId, period }; both optional.
 * `scope` = scopeFilter(req, "v.company_details_id").
 */
async function listSets(q, scope, filters = {}) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  let where = `${scope.sql} AND ${search.sql}`;
  if (filters.vehicleTypeId) { params.push(filters.vehicleTypeId); where += ` AND r.vehicle_type_id = $${params.length}`; }
  if (filters.supplierId) { params.push(filters.supplierId); where += ` AND r.vendor_details_id = $${params.length}`; }
  if (filters.period) { params.push(filters.period); where += ` AND (${PERIOD}) = $${params.length}`; }
  const n = params.length;
  const { rows } = await f_select(
    `r.vendor_car_rate_details_id AS id, a.vendor_car_rate_agreement_id AS "agreementId", r.vendor_details_id AS "supplierId", btrim(v.vendor_name) AS "supplierName", btrim(v.owner_name) AS owner,
     v.contact_no1 AS mobile, v.contact_no2 AS mobile2, r.city_id AS "cityId", COALESCE(ci.city, 'All cities') AS city, st.state_name AS state, r.vehicle_type_id AS "vehicleTypeId", vt.vehicle_type AS "vehicleType",
     ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate", ${PERIOD} AS period, bp.billing_patern AS "billingPattern", ${DUTIES}::int AS duties, ${MIN_RATE} AS "minRate",
     r.over_time_per_hour AS "overTime", r.night_allowance AS night, r.outstation_overnight_allowance AS "outstationOvernight", r.driver_daily_allowance AS "driverDaily",
     cb.company_name AS "branchName", COUNT(*) OVER()::int AS total_rows`,
    SET_TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", SET_TABLE, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Vehicle types that have at least one rate set (for the list's filter). */
const usedVehicleTypes = async () =>
  (await f_select("DISTINCT vt.vehicle_type_id AS id, vt.vehicle_type AS name", "public.md_vendor_car_rate_details r JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id", "", "ORDER BY vt.vehicle_type")).rows;

module.exports = { suppliers, agreements, cities, vehicleTypes, supplierContact, card, SET_SORTABLE, SET_SEARCHABLE, listSets, usedVehicleTypes };
