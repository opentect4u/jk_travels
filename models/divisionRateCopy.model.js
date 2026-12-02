const { f_select, f_insert, f_delete } = require("./MasterModule");

// "Copy rates from another customer / division": the vehicle groups + cities (rate sets), their duty charts, allowances and early-start / night
// data of one contract are copied into another contract. Contract dates, the signed copy and the documents are NOT copied.
const DAY = (col) => `to_char(${col}, 'YYYY-MM-DD')`;
const PERIOD = "CASE WHEN a.to_date < CURRENT_DATE THEN 'expired' WHEN a.from_date > CURRENT_DATE THEN 'upcoming' ELSE 'current' END";
const FROM = `public.md_division_car_rate_agreement a
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = a.company_customer_division_details_id
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = a.company_customer_details_id`;
const SETS = "(SELECT COUNT(*) FROM public.md_division_car_rate_details r WHERE r.division_car_rate_agreement_id = a.division_car_rate_agreement_id)::int";

/** Contracts that hold rates and that the user may copy from (their branch scope), except `exceptId` (the contract being filled). Newest first per division. */
const sources = async (scope, exceptId, tx) =>
  (await f_select(
    `a.division_car_rate_agreement_id AS id, ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate", ${PERIOD} AS period, ${SETS} AS "rateSets",
     d.company_customer_division_details_id AS "divisionId", btrim(d.division_name) AS "divisionName", btrim(c.company_name) AS "customerName",
     COALESCE(NULLIF(btrim(d.contact_person_contact_no), ''), NULLIF(btrim(c.contact_no), ''), '') AS phone`,
    FROM, `${scope.sql} AND a.division_car_rate_agreement_id <> $${scope.params.length + 1} AND EXISTS (SELECT 1 FROM public.md_division_car_rate_details r WHERE r.division_car_rate_agreement_id = a.division_car_rate_agreement_id)`,
    "ORDER BY lower(btrim(c.company_name)), lower(btrim(d.division_name)), a.from_date DESC", [...scope.params, exceptId], tx)).rows;

/** One source contract (inside the user's scope) with the names to show, or null. */
const findSource = async (id, scope, tx) =>
  (await f_select(
    `a.division_car_rate_agreement_id AS id, ${DAY("a.from_date")} AS "fromDate", ${DAY("a.to_date")} AS "toDate", btrim(d.division_name) AS "divisionName", btrim(c.company_name) AS "customerName"`,
    FROM, `a.division_car_rate_agreement_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/**
 * Copies every rate set of `sourceId` into `target` (an agreement). A set whose city + vehicle type already exists in the target is replaced
 * (same row, new figures, duty chart rewritten); the others are added. Sets of the target that the source does not have are left alone.
 * The billing pattern is the target division's. Min. hours / KM follow the duty type master (as when saving the rate card).
 */
async function copyInto(target, billingPatternId, sourceId, tx) {
  const src = (await f_select(`r.division_car_rate_details_id AS id, r.city_id AS "cityId", r.vehicle_type_id AS "vehicleTypeId", COALESCE(ci.city, 'All cities') AS city, vt.vehicle_type AS "vehicleType"`,
    `public.md_division_car_rate_details r LEFT JOIN public.md_city ci ON ci.city_id = r.city_id JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = r.vehicle_type_id`,
    "r.division_car_rate_agreement_id = $1", "ORDER BY r.division_car_rate_details_id", [sourceId], tx)).rows;
  let added = 0, replaced = 0;
  for (const s of src) {
    const hit = (await f_select("division_car_rate_details_id AS id", "public.md_division_car_rate_details", "division_car_rate_agreement_id = $1 AND city_id = $2 AND vehicle_type_id = $3",
      "ORDER BY division_car_rate_details_id LIMIT 1", [target.id, s.cityId, s.vehicleTypeId], tx)).rows[0];
    let setId;
    if (hit) {
      setId = hit.id;
      await f_insert(null, null, null, "", 1, [billingPatternId, setId, s.id], tx,
        `UPDATE public.md_division_car_rate_details t SET over_time_per_hour = r.over_time_per_hour, outstation_allowance = r.outstation_allowance, outstation_overnight_allowance = r.outstation_overnight_allowance,
           sunday_allowance = r.sunday_allowance, early_start_allowance = r.early_start_allowance, early_start_time = r.early_start_time, night_allowance = r.night_allowance,
           night_allowance_time = r.night_allowance_time, extra_duty_allowance = r.extra_duty_allowance, driver_daily_allowance = r.driver_daily_allowance, billing_patern_id = $1
         FROM public.md_division_car_rate_details r WHERE t.division_car_rate_details_id = $2 AND r.division_car_rate_details_id = $3`);
      await f_delete("public.md_division_car_rate_chart_details", "division_car_rate_details_id = $1", [setId], tx);
      replaced += 1;
    } else {
      setId = (await f_insert(null, null, null, "", 0, [target.branchId, target.id, target.customerId, target.divisionId, billingPatternId, s.id], tx,
        `INSERT INTO public.md_division_car_rate_details (company_details_id, division_car_rate_agreement_id, company_customer_details_id, company_customer_division_details_id, city_id, vehicle_type_id,
           over_time_per_hour, outstation_allowance, outstation_overnight_allowance, sunday_allowance, early_start_allowance, early_start_time, night_allowance, night_allowance_time,
           extra_duty_allowance, driver_daily_allowance, billing_patern_id)
         SELECT $1, $2, $3, $4, r.city_id, r.vehicle_type_id, r.over_time_per_hour, r.outstation_allowance, r.outstation_overnight_allowance, r.sunday_allowance, r.early_start_allowance, r.early_start_time,
           r.night_allowance, r.night_allowance_time, r.extra_duty_allowance, r.driver_daily_allowance, $5
         FROM public.md_division_car_rate_details r WHERE r.division_car_rate_details_id = $6 RETURNING division_car_rate_details_id`)).rows[0].division_car_rate_details_id;
      added += 1;
    }
    await f_insert(null, null, null, "", 0, [target.branchId, target.id, setId, target.customerId, target.divisionId, s.id], tx,
      `INSERT INTO public.md_division_car_rate_chart_details (company_details_id, division_car_rate_agreement_id, division_car_rate_details_id, company_customer_details_id, company_customer_division_details_id,
         duty_type_details_id, min_hr, min_km, basic_rate, extra_km_rate, extra_hr_rate, next_move_km, next_move_hr, next_move, status)
       SELECT $1, $2, $3, $4, $5, ch.duty_type_details_id, COALESCE(dt.min_hr, ch.min_hr), COALESCE(dt.min_km, ch.min_km), ch.basic_rate, ch.extra_km_rate, ch.extra_hr_rate, ch.next_move_km, ch.next_move_hr, ch.next_move, ch.status
       FROM public.md_division_car_rate_chart_details ch JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id
       WHERE ch.division_car_rate_details_id = $6`);
  }
  return { sets: src.length, added, replaced, vehicleGroups: [...new Set(src.map((s) => s.vehicleType))], cities: [...new Set(src.map((s) => s.city))] };
}

module.exports = { sources, findSource, copyInto };
