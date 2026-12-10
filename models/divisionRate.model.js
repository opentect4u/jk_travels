const config = require("../config");
const { f_select, f_insert, f_delete } = require("./MasterModule");

// ---------------------------------------------------------------------------------------------------------------------
// Agreement = md_division_car_rate_agreement. Rate set = md_division_car_rate_details (one per city + vehicle type, with allowances).
// Duty chart = md_division_car_rate_chart_details (one row per duty type of a rate set).
// ---------------------------------------------------------------------------------------------------------------------
const DAY = (col) => `to_char(${col}, 'YYYY-MM-DD')`;
const TABLE = `public.md_division_car_rate_agreement a
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = a.company_customer_division_details_id
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = a.company_customer_details_id
  LEFT JOIN public.md_company_details cb ON cb.company_details_id = a.company_details_id`;
const SETS = "(SELECT COUNT(*) FROM public.md_division_car_rate_details r WHERE r.division_car_rate_agreement_id = a.division_car_rate_agreement_id)";
const CITIES = "(SELECT COUNT(DISTINCT r.city_id) FROM public.md_division_car_rate_details r WHERE r.division_car_rate_agreement_id = a.division_car_rate_agreement_id)";
/** Where the agreement stands today: running, not started yet, or finished. */
const PERIOD = "CASE WHEN a.to_date < CURRENT_DATE THEN 'expired' WHEN a.from_date > CURRENT_DATE THEN 'upcoming' ELSE 'current' END";

const SORTABLE = {
  customer: "lower(btrim(c.company_name))", division: "lower(btrim(d.division_name))", from: "a.from_date", to: "a.to_date", rates: SETS, cities: CITIES,
  period: `(CASE ${PERIOD} WHEN 'current' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END)`, branch: "lower(cb.company_name)", id: "a.division_car_rate_agreement_id",
};
const SEARCHABLE = ["c.company_name", "d.division_name", "cb.company_name"];

async function listPage(q, scope, divisionId) {
  const base = divisionId ? { sql: `${scope.sql} AND a.company_customer_division_details_id = $${scope.params.length + 1}`, params: [...scope.params, divisionId] } : scope; // optional: one division's agreements
  const search = q.search(base.params.length + 1);
  const params = [...base.params, ...search.params];
  const where = `${base.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `a.division_car_rate_agreement_id AS id, btrim(c.company_name) AS "customerName", btrim(d.division_name) AS "divisionName", ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate",
     ${PERIOD} AS period, (COALESCE(a.agreement_copy, '') <> '') AS "hasCopy", ${SETS}::int AS "rateSets", ${CITIES}::int AS cities,
     a.company_details_id AS "branchId", cb.company_name AS "branchName", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0;
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** One agreement (inside the user's scope). The stored copy's file name stays on the server under `_file`. */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `a.division_car_rate_agreement_id AS id, a.company_customer_details_id AS "customerId", btrim(c.company_name) AS "customerName",
     a.company_customer_division_details_id AS "divisionId", btrim(d.division_name) AS "divisionName", ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate",
     ${PERIOD} AS period, (COALESCE(a.agreement_copy, '') <> '') AS "hasCopy", a.agreement_copy AS "_file",
     a.company_details_id AS "branchId", cb.company_name AS "branchName", ${SETS}::int AS "rateSets"`,
    TABLE, `a.division_car_rate_agreement_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Active divisions the user may add an agreement to. */
const divisionOptions = async (scope, tx) =>
  (await f_select(
    `d.company_customer_division_details_id AS id, btrim(d.division_name) AS name, btrim(c.company_name) AS "customerName", d.company_details_id AS "branchId", cb.company_name AS "branchName"`,
    `public.md_company_customer_division_details d JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id
     LEFT JOIN public.md_company_details cb ON cb.company_details_id = d.company_details_id`,
    `${scope.sql} AND d.status = '1' AND c.status = '1'`, "ORDER BY lower(btrim(c.company_name)), lower(btrim(d.division_name))", scope.params, tx)).rows;

/** The division (+ customer and branch) if the user may use it. */
const findDivision = async (id, scope, tx) =>
  (await f_select(`d.company_customer_division_details_id AS id, d.company_customer_details_id AS "customerId", d.company_details_id AS "branchId", (d.status = '1') AS active`,
    "public.md_company_customer_division_details d", `d.company_customer_division_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Another agreement of the same division that overlaps these dates (null = none). Used to keep one running agreement at a time. */
const findOverlap = async (divisionId, from, to, exceptId = 0, tx) =>
  (await f_select(`${DAY("from_date")} AS "fromDate", ${DAY("to_date")} AS "toDate"`, "public.md_division_car_rate_agreement",
    "company_customer_division_details_id = $1 AND division_car_rate_agreement_id <> $2 AND from_date <= $4::date AND to_date >= $3::date", "ORDER BY from_date LIMIT 1", [divisionId, exceptId, from, to], tx)).rows[0] || null;

/** The latest agreement end of a division (to suggest the next start date). */
const lastEnd = async (divisionId, exceptId = 0, tx) =>
  (await f_select(`${DAY("max(to_date)")} AS "toDate"`, "public.md_division_car_rate_agreement", "company_customer_division_details_id = $1 AND division_car_rate_agreement_id <> $2", "", [divisionId, exceptId], tx)).rows[0]?.toDate || null;

async function insertAgreement(d, tx) {
  const r = await f_insert(null, null, null, "", 0, [d.branchId, d.customerId, d.divisionId, d.fromDate, d.toDate, d.copy ?? ""], tx,
    `INSERT INTO public.md_division_car_rate_agreement (company_details_id, company_customer_details_id, company_customer_division_details_id, from_date, to_date, agreement_copy, create_date)
     VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE) RETURNING division_car_rate_agreement_id`);
  return r.rows[0].division_car_rate_agreement_id;
}

/** The division (and so the customer and branch) never changes after creation: the rate sets belong to it. `copy`: undefined = keep, "" = remove, name = replace. */
async function updateAgreement(id, d, tx) {
  const sets = ["from_date = $1", "to_date = $2"];
  const params = [d.fromDate, d.toDate];
  if (d.copy !== undefined) { params.push(d.copy); sets.push(`agreement_copy = $${params.length}`); }
  params.push(id);
  return (await f_insert("public.md_division_car_rate_agreement", sets.join(", "), "", `division_car_rate_agreement_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

// ---- rate sets -------------------------------------------------------------------------------------------------------
const RATE_SORT = { city: "lower(ci.city)", vehicle: "lower(vt.vehicle_type)", billing: "bp.sequence", duties: "(SELECT COUNT(*) FROM public.md_division_car_rate_chart_details ch WHERE ch.division_car_rate_details_id = r.division_car_rate_details_id)" };
const RATE_TABLE = `public.md_division_car_rate_details r
  LEFT JOIN public.md_city ci ON ci.city_id = r.city_id LEFT JOIN public.md_state st ON st.state_id = ci.state_id
  JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id LEFT JOIN public.md_billing_patern bp ON bp.billing_patern_id = r.billing_patern_id`;

/** All rate sets of an agreement (an agreement holds a handful to a few dozen, so no paging). */
const listSets = async (agreementId, tx) =>
  (await f_select(
    `r.division_car_rate_details_id AS id, r.city_id AS "cityId", COALESCE(ci.city, 'All cities') AS city, st.state_name AS state, r.vehicle_type_id AS "vehicleTypeId", vt.vehicle_type AS "vehicleType",
     bp.billing_patern AS "billingPattern", (SELECT COUNT(*) FROM public.md_division_car_rate_chart_details ch WHERE ch.division_car_rate_details_id = r.division_car_rate_details_id)::int AS duties,
     (SELECT min(ch.basic_rate) FROM public.md_division_car_rate_chart_details ch WHERE ch.division_car_rate_details_id = r.division_car_rate_details_id) AS "minRate"`,
    RATE_TABLE, "r.division_car_rate_agreement_id = $1", `ORDER BY ${RATE_SORT.city}, ${RATE_SORT.vehicle}`, [agreementId], tx)).rows;

const TIME = (col) => `to_char(${col}, 'HH24:MI')`;
/** One rate set with its duty chart. */
async function findSet(agreementId, setId, tx) {
  const set = (await f_select(
    `r.division_car_rate_details_id AS id, r.city_id AS "cityId", COALESCE(ci.city, 'All cities') AS city, r.vehicle_type_id AS "vehicleTypeId", vt.vehicle_type AS "vehicleType", r.billing_patern_id AS "billingPatternId",
     r.over_time_per_hour AS "overTime", r.outstation_allowance AS "outstation", r.outstation_overnight_allowance AS "outstationOvernight", r.sunday_allowance AS "sunday",
     r.early_start_allowance AS "earlyStart", ${TIME("r.early_start_time")} AS "earlyStartTime", r.night_allowance AS "night", ${TIME("r.night_allowance_time")} AS "nightTime",
     r.extra_duty_allowance AS "extraDuty", r.driver_daily_allowance AS "driverDaily"`,
    RATE_TABLE, "r.division_car_rate_agreement_id = $1 AND r.division_car_rate_details_id = $2", "", [agreementId, setId], tx)).rows[0];
  if (!set) return null;
  set.duties = (await f_select(
    `ch.division_car_rate_chart_details_id AS id, ch.duty_type_details_id AS "dutyTypeId", ch.min_hr AS "minHr", ch.min_km AS "minKm", ch.basic_rate AS "basicRate",
     ch.extra_km_rate::text AS "extraKmRate", ch.extra_hr_rate AS "extraHrRate", ch.next_move_km AS "nextMoveKm", ch.next_move_hr AS "nextMoveHr", ch.next_move AS "nextMove", (ch.status = '1') AS applicable`,
    "public.md_division_car_rate_chart_details ch JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id",
    "ch.division_car_rate_details_id = $1", "ORDER BY dt.duty_type_details, ch.division_car_rate_chart_details_id", [setId], tx)).rows;
  return set;
}

/** Is there already a rate set for this city + vehicle type in the agreement? */
const setExists = async (agreementId, cityId, vehicleTypeId, exceptId = 0, tx) =>
  (await f_select("1", "public.md_division_car_rate_details", "division_car_rate_agreement_id = $1 AND city_id = $2 AND vehicle_type_id = $3 AND division_car_rate_details_id <> $4", "LIMIT 1", [agreementId, cityId, vehicleTypeId, exceptId], tx)).rowCount > 0;

/** Reference lists for the rate form. Cities / vehicle types / duty types are the active ones (plus anything the set already uses). */
async function setOptions(tx) {
  const [cities, vehicleTypes, dutyTypes, billingPatterns] = await Promise.all([
    f_select("ci.city_id AS id, ci.city AS name, st.state_name AS state", "public.md_city ci LEFT JOIN public.md_state st ON st.state_id = ci.state_id", "ci.status = '1'", "ORDER BY lower(ci.city)", [], tx),
    f_select("vehicle_type_id AS id, vehicle_type AS name", "public.md_vehicle_type", "status = '1'", "ORDER BY lower(vehicle_type)", [], tx),
    f_select("duty_type_details_id AS id, duty_type_details AS name, min_hr AS \"minHr\", min_km AS \"minKm\"", "public.md_duty_type_details", "duty_type_details_id <> 0", "ORDER BY duty_type_details", [], tx),
    f_select("billing_patern_id AS id, billing_patern AS name", "public.md_billing_patern", "", "ORDER BY sequence", [], tx),
  ]);
  return { cities: cities.rows, vehicleTypes: vehicleTypes.rows, dutyTypes: dutyTypes.rows, billingPatterns: billingPatterns.rows, defaultBillingPatternId: config.billingPattern.defaultId };
}

/** Ids that exist, for validating a submitted form. */
const idsThatExist = async (table, column, ids, tx) =>
  new Set((await f_select(column, table, `${column} = ANY($1::int[])`, "", [ids], tx)).rows.map((r) => r[column]));

const SET_COLUMNS = ["city_id", "vehicle_type_id", "over_time_per_hour", "outstation_allowance", "outstation_overnight_allowance", "sunday_allowance", "early_start_allowance", "early_start_time",
  "night_allowance", "night_allowance_time", "extra_duty_allowance", "driver_daily_allowance", "billing_patern_id"];
const setValues = (b) => [b.cityId, b.vehicleTypeId, b.overTime, b.outstation, b.outstationOvernight, b.sunday, b.earlyStart, b.earlyStartTime, b.night, b.nightTime, b.extraDuty, b.driverDaily, b.billingPatternId];

const rowValues = (r) => [r.dutyTypeId, r.minHr, r.minKm, r.basicRate, r.extraKmRate, r.extraHrRate, r.nextMoveKm, r.nextMoveHr, r.nextMove];

/** Writes the duty chart: updates rows that kept their id, adds new ones, removes the ones dropped from the form. */
async function saveDuties(agreement, setId, rows, tx) {
  const keep = rows.filter((r) => r.id).map((r) => r.id);
  await f_delete("public.md_division_car_rate_chart_details", "division_car_rate_details_id = $1 AND NOT (division_car_rate_chart_details_id = ANY($2::int[]))", [setId, keep], tx);
  for (const r of rows) {
    if (r.id) {
      await f_insert("public.md_division_car_rate_chart_details", "duty_type_details_id = $1, min_hr = $2, min_km = $3, basic_rate = $4, extra_km_rate = $5, extra_hr_rate = $6, next_move_km = $7, next_move_hr = $8, next_move = $9", "",
        "division_car_rate_chart_details_id = $10 AND division_car_rate_details_id = $11", 1, [...rowValues(r), r.id, setId], tx);
    } else {
      await f_insert(null, null, null, "", 0, [agreement.branchId, agreement.id, setId, agreement.customerId, agreement.divisionId, ...rowValues(r)], tx,
        `INSERT INTO public.md_division_car_rate_chart_details (company_details_id, division_car_rate_agreement_id, division_car_rate_details_id, company_customer_details_id, company_customer_division_details_id,
           duty_type_details_id, min_hr, min_km, basic_rate, extra_km_rate, extra_hr_rate, next_move_km, next_move_hr, next_move) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`);
    }
  }
}

/** Returns the new rate set id. */
async function insertSet(agreement, b, tx) {
  const r = await f_insert(null, null, null, "", 0, [agreement.branchId, agreement.id, agreement.customerId, agreement.divisionId, ...setValues(b)], tx,
    `INSERT INTO public.md_division_car_rate_details (company_details_id, division_car_rate_agreement_id, company_customer_details_id, company_customer_division_details_id, ${SET_COLUMNS.join(", ")})
     VALUES ($1, $2, $3, $4, ${SET_COLUMNS.map((_, i) => `$${i + 5}`).join(", ")}) RETURNING division_car_rate_details_id`);
  const id = r.rows[0].division_car_rate_details_id;
  await saveDuties(agreement, id, b.duties, tx);
  return id;
}

/** The city and vehicle type never change once the set exists (they identify it). */
async function updateSet(agreement, setId, b, tx) {
  const cols = SET_COLUMNS.slice(2), vals = setValues(b).slice(2);
  const ok = (await f_insert("public.md_division_car_rate_details", cols.map((c, i) => `${c} = $${i + 1}`).join(", "), "",
    `division_car_rate_details_id = $${cols.length + 1} AND division_car_rate_agreement_id = $${cols.length + 2}`, 1, [...vals, setId, agreement.id], tx)).rowCount > 0;
  if (ok) await saveDuties(agreement, setId, b.duties, tx);
  return ok;
}

// ---- rate card (one screen: contract + vehicle group + city -> duty chart, allowances, early start & night) -----------------
/** The division with what the rate card needs. */
const divisionCard = async (id, scope, tx) =>
  (await f_select(`d.company_customer_division_details_id AS id, btrim(d.division_name) AS name, btrim(c.company_name) AS "customerName", (d.status = '1') AS active`,
    "public.md_company_customer_division_details d JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id",
    `d.company_customer_division_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Contract dates of a division, newest first. */
const contractsOf = async (divisionId, tx) =>
  (await f_select(`division_car_rate_agreement_id AS id, ${DAY("from_date")} AS "fromDate", ${DAY("to_date")} AS "toDate",
     CASE WHEN to_date < CURRENT_DATE THEN 'expired' WHEN from_date > CURRENT_DATE THEN 'upcoming' ELSE 'current' END AS period`,
    "public.md_division_car_rate_agreement", "company_customer_division_details_id = $1", "ORDER BY from_date DESC, division_car_rate_agreement_id DESC", [divisionId], tx)).rows;

/** The rate set of a city (0 = all cities) + vehicle type inside a contract, with its saved duty rows; null if nothing is saved yet. */
async function findCard(agreementId, cityId, vehicleTypeId, tx) {
  const hit = (await f_select("division_car_rate_details_id AS id", "public.md_division_car_rate_details",
    "division_car_rate_agreement_id = $1 AND city_id = $2 AND vehicle_type_id = $3", "ORDER BY division_car_rate_details_id LIMIT 1", [agreementId, cityId, vehicleTypeId], tx)).rows[0];
  return hit ? findSet(agreementId, hit.id, tx) : null;
}

const dutyTypeList = async (tx) =>
  (await f_select(`duty_type_details_id AS id, duty_type_details AS name, min_hr AS "minHr", min_km AS "minKm"`, "public.md_duty_type_details", "duty_type_details_id <> 0 AND status = '1'", "ORDER BY duty_type_details_id", [], tx)).rows;

/** Creates or updates the rate set and its duty rows (a row is never removed: a duty that stops applying is switched to Not applicable). Returns the set id. */
async function saveCard(agreement, b, tx) {
  let setId = (await findCard(agreement.id, b.cityId, b.vehicleTypeId, tx))?.id;
  if (setId) {
    const cols = SET_COLUMNS.slice(2), vals = setValues(b).slice(2);
    await f_insert("public.md_division_car_rate_details", cols.map((c, i) => `${c} = $${i + 1}`).join(", "), "", `division_car_rate_details_id = $${cols.length + 1}`, 1, [...vals, setId], tx);
  } else {
    const r = await f_insert(null, null, null, "", 0, [agreement.branchId, agreement.id, agreement.customerId, agreement.divisionId, ...setValues(b)], tx,
      `INSERT INTO public.md_division_car_rate_details (company_details_id, division_car_rate_agreement_id, company_customer_details_id, company_customer_division_details_id, ${SET_COLUMNS.join(", ")})
       VALUES ($1, $2, $3, $4, ${SET_COLUMNS.map((_, i) => `$${i + 5}`).join(", ")}) RETURNING division_car_rate_details_id`);
    setId = r.rows[0].division_car_rate_details_id;
  }
  const saved = new Map((await f_select(`division_car_rate_chart_details_id AS id, duty_type_details_id AS "dutyTypeId"`, "public.md_division_car_rate_chart_details", "division_car_rate_details_id = $1", "ORDER BY division_car_rate_chart_details_id DESC", [setId], tx)).rows.map((r) => [r.dutyTypeId, r.id]));
  for (const d of b.duties) {
    const vals = [d.minHr, d.minKm, d.basicRate, d.extraKmRate, d.extraHrRate, d.applicable ? "1" : "0"];
    const exId = saved.get(d.dutyTypeId);
    if (exId) {
      await f_insert("public.md_division_car_rate_chart_details", "min_hr = $1, min_km = $2, basic_rate = $3, extra_km_rate = $4, extra_hr_rate = $5, status = $6", "", "division_car_rate_chart_details_id = $7", 1, [...vals, exId], tx);
    } else if (d.applicable || vals.slice(2, 5).some((v) => v !== null)) { // the master minimums alone do not make a row
      await f_insert(null, null, null, "", 0, [agreement.branchId, agreement.id, setId, agreement.customerId, agreement.divisionId, d.dutyTypeId, ...vals], tx,
        `INSERT INTO public.md_division_car_rate_chart_details (company_details_id, division_car_rate_agreement_id, division_car_rate_details_id, company_customer_details_id, company_customer_division_details_id,
           duty_type_details_id, min_hr, min_km, basic_rate, extra_km_rate, extra_hr_rate, status, next_move_km, next_move_hr, next_move) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,0,0)`);
    }
  }
  return setId;
}

module.exports = { divisionCard, contractsOf, findCard, dutyTypeList, saveCard, SORTABLE, SEARCHABLE, listPage, findFull, divisionOptions, findDivision, findOverlap, lastEnd, insertAgreement, updateAgreement, listSets, findSet, setExists, setOptions, idsThatExist, insertSet, updateSet };
