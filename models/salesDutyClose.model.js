const { f_select, f_insert, f_delete } = require("./MasterModule");

/** Close sales duty (td_booking_sales + td_booking_sales_billing_item). All SQL goes through f_select / f_insert. */

/** What the close screen needs beyond the booking itself. */
const extras = async (id, tx) =>
  (await f_select(
    `bd.sales_bill_type AS "salesBillType", COALESCE(bd.total_pv, 0)::float AS "purchaseValue", bd.vendor_details_id AS "vendorId", bd.company_details_id AS "branchId",
     EXISTS (SELECT 1 FROM public.td_booking_sales s WHERE s.booking_details_id = bd.booking_details_id) AS "alreadyClosed",
     (SELECT btrim(sv.vendor_name) FROM public.md_vendor_details sv WHERE sv.vendor_details_id = bd.vendor_details_id) AS "supplierName",
     bd.next_move_km AS "nextMoveKm", bd.next_move_hr AS "nextMoveHr", bd.next_move AS "nextMove", (SELECT btrim(ci.city) FROM public.md_city ci WHERE ci.city_id = bd.city_id) AS "cityName",
     (SELECT COALESCE(json_agg(json_build_object('name', p.name, 'mobile', COALESCE(p.contact_no, '')) ORDER BY p.booking_passengers_details_id), '[]'::json) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS "guestList",
     COALESCE((SELECT btrim(dd.name) FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = bd.booking_details_id ORDER BY dd.booking_driver_details_id DESC LIMIT 1), '') AS "driverName",
     btrim(vt.vehicle_type) AS "vehicleType", btrim(dt.duty_type_details) AS "dutyType", dt.duty_type_category_id AS "categoryId",
     COALESCE(NULLIF((SELECT dd.vehicle_no FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = bd.booking_details_id ORDER BY dd.booking_driver_details_id DESC LIMIT 1), ''),
       (SELECT vc.vehicle_no FROM public.td_booking_vehicle_allotement va JOIN public.md_vendor_car_details vc ON vc.vendor_car_details_id = va.vendor_car_details_id
         WHERE va.booking_details_id = bd.booking_details_id AND va.vendor_or_own_car = '2' ORDER BY va.booking_vehicle_allotement_id DESC LIMIT 1), '') AS "vehicleNo"`,
    `public.td_booking_details bd LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = bd.vehicle_type_id LEFT JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = bd.duty_type_details_id`,
    "bd.booking_details_id = $1", "", [id], tx)).rows[0] || null;

/** The usage of a page of bookings (the saved duty slip, if any): usage_day / hr / min / km of td_booking_sales plus the purchase and sales value of the booking. */
const usageOf = async (ids, tx) =>
  ids.length === 0 ? [] : (await f_select(
    `bd.booking_details_id AS id, bd.sales_bill_type AS "billType", COALESCE(bd.total_pv, 0)::float AS pv, COALESCE(bd.total_sales_value, 0)::float AS sv,
     s.booking_details_id IS NOT NULL AS saved, COALESCE(s.scanned_duty_slip, '') <> '' AS "hasSlip",
     (COALESCE(s.scanned_duty_slip, '') <> '' OR COALESCE(s.parking_attachment, '') <> '' OR COALESCE(s.toll_tax_attachment, '') <> '' OR EXISTS (SELECT 1 FROM public.td_booking_sales_billing_item i WHERE i.booking_details_id = bd.booking_details_id AND COALESCE(i.attachment, '') <> '')) AS "hasFiles", COALESCE(s.usage_day, 0)::float AS "usageDay", COALESCE(s.usage_hr, 0)::int AS hr, COALESCE(s.usage_min, 0)::int AS min, COALESCE(s.usage_km, 0)::float AS km,
     (SELECT i.invoice_no FROM public.td_sales_invoice_booking ib JOIN public.td_sales_invoice i ON i.sales_invoice_id = ib.sales_invoice_id WHERE ib.booking_details_id = bd.booking_details_id AND ib.active AND i.status = '1' ORDER BY i.sales_invoice_id DESC LIMIT 1) AS "invoiceNo",
     (SELECT ib.sales_invoice_id FROM public.td_sales_invoice_booking ib JOIN public.td_sales_invoice i ON i.sales_invoice_id = ib.sales_invoice_id WHERE ib.booking_details_id = bd.booking_details_id AND ib.active AND i.status = '1' ORDER BY i.sales_invoice_id DESC LIMIT 1) AS "invoiceId"`,
    `public.td_booking_details bd LEFT JOIN LATERAL (SELECT * FROM public.td_booking_sales x WHERE x.booking_details_id = bd.booking_details_id ORDER BY x.booking_sales_id DESC LIMIT 1) s ON true`,
    "bd.booking_details_id = ANY($1::int[])", "", [ids], tx)).rows;

/** The billing pattern (1 Pan India, 2 Kolkata) of the rate set of an agreement, for the city and vehicle type; null when there is none. */
const billingPattern = async (agreementId, cityId, vehicleTypeId, tx) =>
  (await f_select("billing_patern_id AS id", "public.md_division_car_rate_details",
    "division_car_rate_agreement_id = $1 AND city_id IN ($2, 0) AND vehicle_type_id = $3", "ORDER BY city_id DESC, division_car_rate_details_id DESC LIMIT 1", [agreementId, cityId, vehicleTypeId], tx)).rows[0]?.id ?? null;

const billingItems = async (tx) =>
  (await f_select("billing_item_id AS id, btrim(billing_item) AS label", "public.md_billing_item", "status = '1'", "ORDER BY lower(btrim(billing_item))", [], tx)).rows;

/** The columns of td_booking_sales that a close writes. */
const COLS = [
  "company_details_id", "booking_details_id", "start_date", "end_date", "usage_day", "start_time", "end_time", "usage_time", "usage_hr", "usage_min",
  "garage_out_km", "garage_in_km", "usage_km", "parking_amount", "parking_attachment", "toll_tax", "toll_tax_attachment", "releasing_place", "remarks", "scanned_duty_slip",
  "vehicle_type_id", "duty_type_details_id", "over_time_per_hour", "outstation_allowance", "outstation_overnight_allowance", "sunday_allowance", "early_start_allowance", "early_start_time",
  "night_allowance", "night_allowance_time", "extra_duty_allowance", "driver_daily_allowance", "booking_vehicle_type_id", "booking_vehicle_type", "booking_vehicle_no", "booking_duty_type_details_id", "duty_type",
  "min_hour", "min_km", "basic_rate", "extra_km", "extra_hour", "next_move_km", "next_move_hour", "next_move_id", "next_move",
  "s_usage_day", "s_basic_rate", "s_extra_km", "s_per_extra_km_rate", "s_extra_time", "s_per_extra_hr_rate", "s_over_time", "s_over_time_rate", "s_outstation_days", "s_outstation_allowance",
  "s_outstation_overnight_allowance", "s_sunday", "s_sunday_allowance", "s_early_start_count", "s_early_start_allowance", "s_night_allowance", "s_night_allowance_count",
  "s_extra_duty_allowance", "s_extra_duty_allowance_count", "s_driver_daily_allowance", "sales_value", "total_sales_value", "total_pv", "bill_type_for_edit", "last_day_wave",
  "booking_sales_invoice_id", "add_value", "discount",
];
// every column is NOT NULL without a default: whatever the close does not give is 0 / empty text / midnight
const TEXT = new Set(["parking_attachment", "toll_tax_attachment", "releasing_place", "remarks", "scanned_duty_slip", "booking_vehicle_type", "booking_vehicle_no", "duty_type", "next_move", "usage_time", "bill_type_for_edit", "last_day_wave"]);
const TIME = new Set(["early_start_time", "night_allowance_time"]);
const blank = (c) => (TEXT.has(c) ? "" : TIME.has(c) ? "00:00:00" : 0);

const insertSales = async (row, tx) => {
  const values = COLS.map((c) => row[c] ?? blank(c));
  const marks = COLS.map((_, n) => `$${n + 1}`).join(", ");
  return (await f_insert(null, null, null, "", 0, values, tx, `INSERT INTO public.td_booking_sales (${COLS.join(", ")}) VALUES (${marks}) RETURNING booking_sales_id`)).rows[0].booking_sales_id;
};

const insertBillingItem = (salesId, bookingId, branchId, item, tx) =>
  f_insert(null, null, null, "", 0, [branchId, salesId, bookingId, item.billingItemId, Math.round(item.amount), item.attachment ?? ""], tx,
    `INSERT INTO public.td_booking_sales_billing_item (company_details_id, booking_sales_id, booking_details_id, billing_item_id, amount, attachment) VALUES ($1, $2, $3, $4, $5, $6)`);

/** The duty is closed: the booking is unbilled, with its sales value. */
const markClosed = (id, billType, total, tx) =>
  f_insert("public.td_booking_details", "sales_bill_type = $1, total_sales_value = $2", "", "booking_details_id = $3", 1, [billType, total, id], tx);

/** The saved duty slip of a booking (latest td_booking_sales row) with its extra billing items; null when there is none. */
const savedOf = async (id, tx) => {
  const row = (await f_select(
    `s.booking_sales_id AS id, to_char(s.start_date, 'YYYY-MM-DD') AS "startDate", to_char(s.end_date, 'YYYY-MM-DD') AS "endDate", s.start_time AS "startTimeId", s.end_time AS "endTimeId",
     s.garage_out_km::float AS "garageOutKm", s.garage_in_km::float AS "garageInKm", s.parking_amount::float AS parking, s.parking_attachment AS "parkingFile", s.toll_tax::float AS toll, s.toll_tax_attachment AS "tollFile",
     s.releasing_place AS "releasingPlace", s.remarks, s.scanned_duty_slip AS "slipFile", s.vehicle_type_id AS "vehicleTypeId", s.duty_type_details_id AS "dutyTypeId", s.min_hour AS "r_minHr", s.min_km AS "r_minKm", s.basic_rate AS "r_basicRate", s.extra_hour AS "r_extraHrRate", s.extra_km AS "r_extraKmRate", s.outstation_allowance AS "r_outstationAllowance", s.outstation_overnight_allowance AS "r_outstationOvernightAllowance", s.sunday_allowance AS "r_sundayAllowance", s.early_start_allowance AS "r_earlyStartAllowance", to_char(s.early_start_time, 'HH24:MI:SS') AS "r_earlyStartTime", s.night_allowance AS "r_nightAllowance", to_char(s.night_allowance_time, 'HH24:MI:SS') AS "r_nightAllowanceTime", s.driver_daily_allowance AS "r_driverDailyAllowance", s.over_time_per_hour AS "r_overTimePerHour", s.extra_duty_allowance AS "r_extraDutyAllowance", s.usage_day AS "usageDay", s.usage_hr AS "usageHr", s.usage_min AS "usageMin", s.usage_km::float AS "usageKm", s.add_value::float AS "addValue", s.discount::float AS discount, s.last_day_wave AS "lastDayWave", s.booking_sales_invoice_id AS "invoiceId"`,
    "public.td_booking_sales s", "s.booking_details_id = $1", "ORDER BY s.booking_sales_id DESC LIMIT 1", [id], tx)).rows[0];
  if (!row) return null;
  row.rates = {};
  for (const key of Object.keys(row)) if (key.startsWith("r_")) { row.rates[key.slice(2)] = row[key]; delete row[key]; }
  const items = (await f_select("i.booking_sales_billing_item_id AS id, i.billing_item_id AS \"billingItemId\", i.amount::float AS amount, i.attachment AS file, btrim(b.billing_item) AS label",
    "public.td_booking_sales_billing_item i LEFT JOIN public.md_billing_item b ON b.billing_item_id = i.billing_item_id", "i.booking_details_id = $1", "ORDER BY i.booking_sales_billing_item_id", [id], tx)).rows;
  return { ...row, items };
};

/** Drop the saved duty slip (before a corrected one is written in the same transaction). */
const removeSales = async (id, tx) => {
  await f_delete("public.td_booking_sales_billing_item", "booking_details_id = $1", [id], tx);
  await f_delete("public.td_booking_sales", "booking_details_id = $1", [id], tx);
};

module.exports = { savedOf, removeSales, usageOf, extras, billingPattern, billingItems, insertSales, insertBillingItem, markClosed };
