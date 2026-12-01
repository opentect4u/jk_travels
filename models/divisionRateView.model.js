const { f_select } = require("./MasterModule");

// Read-only "Car Rate Details View Agreement Wise": every agreement of one division with its rate sets (city + vehicle type) and duty charts.
const DAY = (col) => `to_char(${col}, 'YYYY-MM-DD')`;
const TIME = (col) => `to_char(${col}, 'HH24:MI')`;
const PERIOD = "CASE WHEN a.to_date < CURRENT_DATE THEN 'expired' WHEN a.from_date > CURRENT_DATE THEN 'upcoming' ELSE 'current' END";

/** The agreements of a division, newest first. */
const agreements = async (divisionId, tx) =>
  (await f_select(
    `a.division_car_rate_agreement_id AS id, ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate", ${PERIOD} AS period, (COALESCE(a.agreement_copy, '') <> '') AS "hasCopy",
     (SELECT COUNT(*) FROM public.md_division_car_rate_details r WHERE r.division_car_rate_agreement_id = a.division_car_rate_agreement_id)::int AS "rateSets"`,
    "public.md_division_car_rate_agreement a", "a.company_customer_division_details_id = $1", "ORDER BY a.from_date DESC, a.division_car_rate_agreement_id DESC", [divisionId], tx)).rows;

/** One agreement of that division (null if it belongs to another division). */
const findAgreement = async (divisionId, agreementId, tx) => (await agreements(divisionId, tx)).find((a) => a.id === agreementId) || null;

/** Every rate set of an agreement with its duty chart (two queries, whatever the number of sets). */
async function sets(agreementId, tx) {
  const rows = (await f_select(
    `r.division_car_rate_details_id AS id, r.city_id AS "cityId", COALESCE(ci.city, 'All cities') AS city, st.state_name AS state, r.vehicle_type_id AS "vehicleTypeId", vt.vehicle_type AS "vehicleType",
     bp.billing_patern AS "billingPattern", r.over_time_per_hour AS "overTime", r.outstation_allowance AS outstation, r.outstation_overnight_allowance AS "outstationOvernight",
     r.sunday_allowance AS sunday, r.early_start_allowance AS "earlyStart", ${TIME("r.early_start_time")} AS "earlyStartTime", r.night_allowance AS night,
     ${TIME("r.night_allowance_time")} AS "nightTime", r.extra_duty_allowance AS "extraDuty", r.driver_daily_allowance AS "driverDaily"`,
    `public.md_division_car_rate_details r LEFT JOIN public.md_city ci ON ci.city_id = r.city_id LEFT JOIN public.md_state st ON st.state_id = ci.state_id
     JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id LEFT JOIN public.md_billing_patern bp ON bp.billing_patern_id = r.billing_patern_id`,
    "r.division_car_rate_agreement_id = $1", "ORDER BY lower(ci.city), lower(vt.vehicle_type)", [agreementId], tx)).rows;
  const duties = (await f_select(
    `ch.division_car_rate_details_id AS "setId", dt.duty_type_details AS "dutyType", ch.min_hr AS "minHr", ch.min_km AS "minKm", ch.basic_rate AS "basicRate",
     ch.extra_km_rate::text AS "extraKmRate", ch.extra_hr_rate AS "extraHrRate", ch.next_move_km AS "nextMoveKm", ch.next_move_hr AS "nextMoveHr", COALESCE(nm.duty_type_details, '') AS "nextMove"`,
    `public.md_division_car_rate_chart_details ch JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id
     LEFT JOIN public.md_duty_type_details nm ON nm.duty_type_details_id = ch.next_move AND ch.next_move > 0
     JOIN public.md_division_car_rate_details r ON r.division_car_rate_details_id = ch.division_car_rate_details_id`,
    "r.division_car_rate_agreement_id = $1 AND ch.status = '1'", "ORDER BY dt.duty_type_details, ch.division_car_rate_chart_details_id", [agreementId], tx)).rows;
  const bySet = new Map(rows.map((r) => [r.id, { ...r, duties: [] }]));
  for (const { setId, ...d } of duties) bySet.get(setId)?.duties.push(d);
  return [...bySet.values()];
}

module.exports = { agreements, findAgreement, sets };
