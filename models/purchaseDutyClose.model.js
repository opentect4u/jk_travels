const { f_select, f_insert, f_delete } = require("./MasterModule");

/** Close purchase duty (td_booking_purchase + td_booking_purchase_billing_item). All SQL goes through f_select / f_insert / f_delete. */

/** What the close screen needs beyond the booking itself. */
const extras = async (id, tx) =>
  (await f_select(
    `bd.purchase_bill_type AS "purchaseBillType", bd.booking_car_type AS "carType", COALESCE(bd.total_sales_value, 0)::float AS "salesValue", bd.vendor_details_id AS "vendorId", bd.company_details_id AS "branchId",
     EXISTS (SELECT 1 FROM public.td_booking_purchase p WHERE p.booking_details_id = bd.booking_details_id) AS "alreadyClosed",
     bd.next_move_km AS "nextMoveKm", bd.next_move_hr AS "nextMoveHr", bd.next_move AS "nextMove", (SELECT btrim(ci.city) FROM public.md_city ci WHERE ci.city_id = bd.city_id) AS "cityName",
     (SELECT btrim(sv.vendor_name) FROM public.md_vendor_details sv WHERE sv.vendor_details_id = bd.vendor_details_id) AS "supplierName",
     (SELECT COALESCE(json_agg(json_build_object('name', p.name, 'mobile', COALESCE(p.contact_no, '')) ORDER BY p.booking_passengers_details_id), '[]'::json) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS "guestList",
     COALESCE((SELECT btrim(dd.name) FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = bd.booking_details_id ORDER BY dd.booking_driver_details_id DESC LIMIT 1), '') AS "driverName",
     btrim(vt.vehicle_type) AS "vehicleType", btrim(dt.duty_type_details) AS "dutyType", dt.duty_type_category_id AS "categoryId",
     COALESCE(NULLIF((SELECT dd.vehicle_no FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = bd.booking_details_id ORDER BY dd.booking_driver_details_id DESC LIMIT 1), ''),
       (SELECT vc.vehicle_no FROM public.td_booking_vehicle_allotement va JOIN public.md_vendor_car_details vc ON vc.vendor_car_details_id = va.vendor_car_details_id
         WHERE va.booking_details_id = bd.booking_details_id AND va.vendor_or_own_car = '2' ORDER BY va.booking_vehicle_allotement_id DESC LIMIT 1), '') AS "vehicleNo"`,
    `public.td_booking_details bd LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = bd.vehicle_type_id LEFT JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = bd.duty_type_details_id`,
    "bd.booking_details_id = $1", "", [id], tx)).rows[0] || null;

/** The usage of a page of bookings (the saved duty slip, if any) plus the purchase and sales value of the booking. */
const usageOf = async (ids, tx) =>
  ids.length === 0 ? [] : (await f_select(
    `bd.booking_details_id AS id, bd.purchase_bill_type AS "billType", COALESCE(bd.total_pv, 0)::float AS pv, COALESCE(bd.total_sales_value, 0)::float AS sv,
     s.booking_details_id IS NOT NULL AS saved, COALESCE(s.scanned_duty_slip, '') <> '' AS "hasSlip",
     (COALESCE(s.scanned_duty_slip, '') <> '' OR COALESCE(s.parking_attachment, '') <> '' OR COALESCE(s.toll_tax_attachment, '') <> '' OR EXISTS (SELECT 1 FROM public.td_booking_purchase_billing_item i WHERE i.booking_details_id = bd.booking_details_id AND COALESCE(i.attachment, '') <> '')) AS "hasFiles", COALESCE(s.usage_day, 0)::float AS "usageDay", COALESCE(s.usage_hr, 0)::int AS hr, COALESCE(s.usage_min, 0)::int AS min, COALESCE(s.usage_km, 0)::float AS km,
     CASE WHEN s.start_date::text ~ '^\d{4}-\d{2}-\d{2}' THEN left(s.start_date::text, 10) END AS "slipStartDate", CASE WHEN s.start_time::text ~ '^\d{1,2}:\d{2}' THEN left(s.start_time::text, 5) END AS "slipStartTime",
     CASE WHEN s.end_date::text ~ '^\d{4}-\d{2}-\d{2}' THEN left(s.end_date::text, 10) END AS "slipEndDate", CASE WHEN s.end_time::text ~ '^\d{1,2}:\d{2}' THEN left(s.end_time::text, 5) END AS "slipEndTime"`,
    `public.td_booking_details bd LEFT JOIN LATERAL (SELECT * FROM public.td_booking_purchase x WHERE x.booking_details_id = bd.booking_details_id ORDER BY x.booking_purchase_id DESC LIMIT 1) s ON true`,
    "bd.booking_details_id = ANY($1::int[])", "", [ids], tx)).rows;

/**
 * The supplier's rate for a choice on a date: the agreement of the supplier running on that date -> the rate set of the city (or "all cities" = 0) and vehicle type -> the duty type's row.
 * Null when the supplier has no such rate. Min Hr / Min KM come from the rate row; the duty type master fills them when the row has none.
 */
const rateFor = async (vendorId, date, cityId, vehicleTypeId, dutyTypeId, tx) =>
  (await f_select(
    `rd.billing_patern_id AS pattern, COALESCE(NULLIF(ch.min_hr, 0), dt.min_hr, 0) AS "minHr", COALESCE(NULLIF(ch.min_km, 0), dt.min_km, 0) AS "minKm", COALESCE(ch.basic_rate, 0) AS "basicRate",
     COALESCE(ch.extra_hr_rate, 0) AS "extraHrRate", COALESCE(ch.extra_km_rate, 0) AS "extraKmRate", ch.next_move_km AS "nextMoveKm", ch.next_move_hr AS "nextMoveHr", ch.next_move AS "nextMove",
     rd.over_time_per_hour AS "overTimePerHour", rd.outstation_allowance AS "outstationAllowance", rd.outstation_overnight_allowance AS "outstationOvernightAllowance",
     rd.sunday_allowance AS "sundayAllowance", rd.early_start_allowance AS "earlyStartAllowance", to_char(rd.early_start_time, 'HH24:MI:SS') AS "earlyStartTime",
     rd.night_allowance AS "nightAllowance", to_char(rd.night_allowance_time, 'HH24:MI:SS') AS "nightAllowanceTime", rd.extra_duty_allowance AS "extraDutyAllowance", rd.driver_daily_allowance AS "driverDailyAllowance"`,
    `public.md_vendor_car_rate_agreement a
       JOIN public.md_vendor_car_rate_details rd ON rd.vendor_car_rate_agreement_id = a.vendor_car_rate_agreement_id
       JOIN public.md_vendor_car_rate_chart_details ch ON ch.vendor_car_rate_details_id = rd.vendor_car_rate_details_id
       LEFT JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id`,
    "a.vendor_details_id = $1 AND a.from_date <= $2 AND a.to_date >= $2 AND rd.city_id IN ($3, 0) AND rd.vehicle_type_id = $4 AND ch.duty_type_details_id = $5 AND ch.status = '1'",
    "ORDER BY rd.city_id DESC, a.vendor_car_rate_agreement_id DESC, ch.vendor_car_rate_chart_details_id DESC LIMIT 1", [vendorId, date, cityId, vehicleTypeId, dutyTypeId], tx)).rows[0] || null;

/** Vehicle type + duty type pairs with an APPLICABLE (status 1) rate in the supplier's agreement running on the date, for the city (or "all cities"). */
const applicableChoices = async (vendorId, date, cityId, tx) =>
  (await f_select(`DISTINCT rd.vehicle_type_id AS "vehicleTypeId", ch.duty_type_details_id AS "dutyTypeId"`,
    `public.md_vendor_car_rate_agreement a
       JOIN public.md_vendor_car_rate_details rd ON rd.vendor_car_rate_agreement_id = a.vendor_car_rate_agreement_id
       JOIN public.md_vendor_car_rate_chart_details ch ON ch.vendor_car_rate_details_id = rd.vendor_car_rate_details_id`,
    "a.vendor_details_id = $1 AND a.from_date <= $2 AND a.to_date >= $2 AND rd.city_id IN ($3, 0) AND ch.status = '1'", "", [vendorId, date, cityId], tx)).rows;

/** The columns of td_booking_purchase that a close writes. */
const COLS = [
  "company_details_id", "booking_details_id", "start_date", "end_date", "usage_day", "start_time", "end_time", "usage_time", "usage_hr", "usage_min",
  "garage_out_km", "garage_in_km", "usage_km", "parking_amount", "parking_attachment", "toll_tax", "toll_tax_attachment", "releasing_place", "remarks", "scanned_duty_slip",
  "vehicle_type_id", "duty_type_details_id", "over_time_per_hour", "outstation_allowance", "outstation_overnight_allowance", "sunday_allowance", "early_start_allowance", "early_start_time",
  "night_allowance", "night_allowance_time", "extra_duty_allowance", "driver_daily_allowance", "booking_vehicle_type_id", "booking_vehicle_type", "booking_vehicle_no", "booking_duty_type_details_id", "duty_type",
  "min_hour", "min_km", "basic_rate", "extra_km", "extra_hour", "next_move_km", "next_move_hour", "next_move_id", "next_move",
  "p_usage_day", "p_basic_rate", "p_extra_km", "p_per_extra_km_rate", "p_extra_time", "p_per_extra_hr_rate", "p_over_time", "p_over_time_rate", "p_outstation_days", "p_outstation_allowance",
  "p_outstation_overnight_allowance", "p_sunday", "p_sunday_allowance", "p_early_start_count", "p_early_start_allowance", "p_night_allowance", "p_night_allowance_count",
  "p_extra_duty_allowance", "p_extra_duty_allowance_count", "p_driver_daily_allowance", "pv", "total_pv", "total_sales_value", "bill_type_for_edit",
  "booking_purchase_invoice_id", "add_value", "discount",
];
// every column is NOT NULL: whatever the close does not give is 0 / empty text / midnight
const TEXT = new Set(["parking_attachment", "toll_tax_attachment", "releasing_place", "remarks", "scanned_duty_slip", "booking_vehicle_type", "booking_vehicle_no", "duty_type", "next_move", "usage_time", "bill_type_for_edit"]);
const TIME = new Set(["early_start_time", "night_allowance_time"]);
const blank = (c) => (TEXT.has(c) ? "" : TIME.has(c) ? "00:00:00" : 0);

const insertPurchase = async (row, tx) => {
  const values = COLS.map((c) => row[c] ?? blank(c));
  const marks = COLS.map((_, n) => `$${n + 1}`).join(", ");
  return (await f_insert(null, null, null, "", 0, values, tx, `INSERT INTO public.td_booking_purchase (${COLS.join(", ")}) VALUES (${marks}) RETURNING booking_purchase_id`)).rows[0].booking_purchase_id;
};

const insertBillingItem = (purchaseId, bookingId, branchId, item, tx) =>
  f_insert(null, null, null, "", 0, [branchId, purchaseId, bookingId, item.billingItemId, Math.round(item.amount), item.attachment ?? ""], tx,
    `INSERT INTO public.td_booking_purchase_billing_item (company_details_id, booking_purchase_id, booking_details_id, billing_item_id, amount, attachment) VALUES ($1, $2, $3, $4, $5, $6)`);

/** The duty is closed: the booking is unbilled on the purchase side, with its purchase value. */
const markClosed = (id, billType, total, tx) =>
  f_insert("public.td_booking_details", "purchase_bill_type = $1, total_pv = $2", "", "booking_details_id = $3", 1, [billType, total, id], tx);

/** The saved duty slip of a booking (latest td_booking_purchase row) with its extra billing items; null when there is none. */
const savedOf = async (id, tx) => {
  const row = (await f_select(
    `s.booking_purchase_id AS id, to_char(s.start_date, 'YYYY-MM-DD') AS "startDate", to_char(s.end_date, 'YYYY-MM-DD') AS "endDate", s.start_time AS "startTimeId", s.end_time AS "endTimeId",
     s.garage_out_km::float AS "garageOutKm", s.garage_in_km::float AS "garageInKm", s.parking_amount::float AS parking, s.parking_attachment AS "parkingFile", s.toll_tax::float AS toll, s.toll_tax_attachment AS "tollFile",
     s.releasing_place AS "releasingPlace", s.remarks, s.scanned_duty_slip AS "slipFile", s.vehicle_type_id AS "vehicleTypeId", s.duty_type_details_id AS "dutyTypeId", s.min_hour AS "r_minHr", s.min_km AS "r_minKm", s.basic_rate AS "r_basicRate", s.extra_hour AS "r_extraHrRate", s.extra_km AS "r_extraKmRate", s.outstation_allowance AS "r_outstationAllowance", s.outstation_overnight_allowance AS "r_outstationOvernightAllowance", s.sunday_allowance AS "r_sundayAllowance", s.early_start_allowance AS "r_earlyStartAllowance", to_char(s.early_start_time, 'HH24:MI:SS') AS "r_earlyStartTime", s.night_allowance AS "r_nightAllowance", to_char(s.night_allowance_time, 'HH24:MI:SS') AS "r_nightAllowanceTime", s.driver_daily_allowance AS "r_driverDailyAllowance", s.over_time_per_hour AS "r_overTimePerHour", s.extra_duty_allowance AS "r_extraDutyAllowance", s.usage_day AS "usageDay", s.usage_hr AS "usageHr", s.usage_min AS "usageMin", s.usage_km::float AS "usageKm", s.add_value::float AS "addValue", s.discount::float AS discount, s.booking_purchase_invoice_id AS "invoiceId"`,
    "public.td_booking_purchase s", "s.booking_details_id = $1", "ORDER BY s.booking_purchase_id DESC LIMIT 1", [id], tx)).rows[0];
  if (!row) return null;
  row.rates = {};
  for (const key of Object.keys(row)) if (key.startsWith("r_")) { row.rates[key.slice(2)] = row[key]; delete row[key]; }
  const items = (await f_select("i.booking_purchase_billing_item_id AS id, i.billing_item_id AS \"billingItemId\", i.amount::float AS amount, i.attachment AS file, btrim(b.billing_item) AS label",
    "public.td_booking_purchase_billing_item i LEFT JOIN public.md_billing_item b ON b.billing_item_id = i.billing_item_id", "i.booking_details_id = $1", "ORDER BY i.booking_purchase_billing_item_id", [id], tx)).rows;
  return { ...row, items };
};

/** Drop the saved duty slip (before a corrected one is written in the same transaction). */
const removePurchase = async (id, tx) => {
  await f_delete("public.td_booking_purchase_billing_item", "booking_details_id = $1", [id], tx);
  await f_delete("public.td_booking_purchase", "booking_details_id = $1", [id], tx);
};

module.exports = { extras, usageOf, rateFor, applicableChoices, insertPurchase, insertBillingItem, markClosed, savedOf, removePurchase };
