const { f_select } = require("./MasterModule");

// Everything saved under one supplier contract, for the printable rate chart: every rate set (city + vehicle type) with its allowances and
// the duty types that are Applicable.
const TIME = (col) => `to_char(${col}, 'HH24:MI')`;

async function sets(agreementId, tx) {
  const rows = (await f_select(
    `r.vendor_car_rate_details_id AS id, COALESCE(ci.city, 'All cities') AS city, st.state_name AS state, vt.vehicle_type AS "vehicleType", bp.billing_patern AS "billingPattern",
     r.over_time_per_hour AS "overTime", r.outstation_allowance AS outstation, r.outstation_overnight_allowance AS "outstationOvernight",
     r.sunday_allowance AS sunday, r.early_start_allowance AS "earlyStart", ${TIME("r.early_start_time")} AS "earlyStartTime", r.night_allowance AS night,
     ${TIME("r.night_allowance_time")} AS "nightTime", r.extra_duty_allowance AS "extraDuty", r.driver_daily_allowance AS "driverDaily"`,
    `public.md_vendor_car_rate_details r LEFT JOIN public.md_city ci ON ci.city_id = r.city_id LEFT JOIN public.md_state st ON st.state_id = ci.state_id
     JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id LEFT JOIN public.md_billing_patern bp ON bp.billing_patern_id = r.billing_patern_id`,
    "r.vendor_car_rate_agreement_id = $1", "ORDER BY lower(ci.city), lower(vt.vehicle_type)", [agreementId], tx)).rows;
  const duties = (await f_select(
    `ch.vendor_car_rate_details_id AS "setId", dt.duty_type_details AS "dutyType", ch.min_hr AS "minHr", ch.min_km AS "minKm", ch.basic_rate AS "basicRate",
     ch.extra_km_rate::text AS "extraKmRate", ch.extra_hr_rate AS "extraHrRate"`,
    `public.md_vendor_car_rate_chart_details ch JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id
     JOIN public.md_vendor_car_rate_details r ON r.vendor_car_rate_details_id = ch.vendor_car_rate_details_id`,
    "r.vendor_car_rate_agreement_id = $1 AND ch.status = '1'", "ORDER BY dt.duty_type_details, ch.vendor_car_rate_chart_details_id", [agreementId], tx)).rows;
  const bySet = new Map(rows.map((r) => [r.id, { ...r, duties: [] }]));
  for (const { setId, ...d } of duties) bySet.get(setId)?.duties.push(d);
  return [...bySet.values()];
}

module.exports = { sets };
