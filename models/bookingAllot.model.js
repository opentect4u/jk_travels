const { f_select, f_insert, f_delete } = require("./MasterModule");

/**
 * Allotment of a booking: what the Allot dialog lists and the writes behind it. All SQL goes through f_select / f_insert / f_delete.
 * `scope` = scopeFilter(req, "bd.company_details_id"): { sql, params }, the params come first.
 */

/** The booking with what an allotment copies from it (null when unknown / out of scope). */
const RATE_SQL = `(CASE WHEN bd.basic_price::text ~ '^[[:space:]]*[0-9]+([.][0-9]+)?[[:space:]]*$' THEN bd.basic_price::text::numeric > 0 ELSE false END)`;
const source = async (id, scope, tx) =>
  (await f_select(
    `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.status, COALESCE(bd.cancel, '0') AS cancel, bd.booking_type AS "bookingType", bd.company_details_id AS "branchId",
     bd.city_id AS "cityId", bd.vehicle_type_id AS "vehicleTypeId", to_char(bd.start_date, 'YYYY-MM-DD') AS "startDate", to_char(bd.end_date, 'YYYY-MM-DD') AS "endDate",
     bd.reporting_time_id AS "reportingTimeId", bd.esimate_drop_time_id AS "dropTimeId", bd.booking_car_type AS "carType", bd.vendor_details_id AS "vendorId",
     `+RATE_SQL+` AS "hasRate"`,
    "public.td_booking_details bd", `${scope.sql} AND bd.booking_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

/** The branch's active own vehicles, the requested type first. `busyWith` = the number of another live booking that holds the car on overlapping dates. */
const ownVehicles = async (b, tx) =>
  (await f_select(
    `v.vehicle_details_id AS id, btrim(v.car_no) AS "carNo", v.vehicle_type_id AS "typeId", btrim(vt.vehicle_type) AS type,
     CASE WHEN v.driver_details_id > 0 THEN v.driver_details_id END AS "driverId", d.name AS "driverName", d.contact_no1 AS "driverPhone",
     (SELECT b2.booking_no FROM public.td_booking_vehicle_allotement al
         JOIN public.td_booking_details b2 ON b2.booking_details_id = al.booking_details_id
        WHERE al.vendor_or_own_car = '1' AND al.vehicle_details_id = v.vehicle_details_id AND al.status = '1' AND al.booking_details_id <> $1
          AND b2.status IN ('3', '4') AND COALESCE(b2.cancel, '0') = '0' AND al.start_date <= $4::date AND al.end_date >= $3::date
        ORDER BY b2.status DESC, al.start_date LIMIT 1) AS "busyWith",
     (SELECT b2.status FROM public.td_booking_vehicle_allotement al
         JOIN public.td_booking_details b2 ON b2.booking_details_id = al.booking_details_id
        WHERE al.vendor_or_own_car = '1' AND al.vehicle_details_id = v.vehicle_details_id AND al.status = '1' AND al.booking_details_id <> $1
          AND b2.status IN ('3', '4') AND COALESCE(b2.cancel, '0') = '0' AND al.start_date <= $4::date AND al.end_date >= $3::date
        ORDER BY b2.status DESC, al.start_date LIMIT 1) AS "busyStatus",
     EXISTS (SELECT 1 FROM public.td_booking_vehicle_allotement al WHERE al.booking_details_id = $1 AND al.vendor_or_own_car = '1' AND al.vehicle_details_id = v.vehicle_details_id AND al.status = '1') AS "onThis"`,
    `public.md_vehicle_details v LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = v.vehicle_type_id
       LEFT JOIN public.md_driver_details d ON d.driver_details_id = v.driver_details_id AND v.driver_details_id > 0`,
    "v.company_details_id = $2 AND v.status = '1'", "ORDER BY (v.vehicle_type_id = $5) DESC, lower(btrim(v.car_no))", [b.id, b.branchId, b.startDate, b.endDate, b.vehicleTypeId], tx)).rows;

/** The branch's active own drivers with where each stands: `vehicles` = cars the driver is the regular driver of, `busyWith` = another live booking holding the driver on overlapping dates. */
const ownDrivers = async (b, tx) =>
  (await f_select(
    `d.driver_details_id AS id, btrim(d.name) AS name, d.contact_no1 AS phone,
     (SELECT string_agg(btrim(v.car_no), ', ' ORDER BY btrim(v.car_no)) FROM public.md_vehicle_details v WHERE v.driver_details_id = d.driver_details_id AND v.status = '1') AS vehicles,
     (SELECT b2.booking_no FROM public.td_booking_driver_details dd
         JOIN public.td_booking_details b2 ON b2.booking_details_id = dd.booking_details_id
        WHERE dd.vendor_or_own_car = '1' AND dd.driver_details_id = d.driver_details_id AND dd.booking_details_id <> $2
          AND b2.status IN ('3', '4') AND COALESCE(b2.cancel, '0') = '0' AND dd.start_date <= $4::date AND dd.end_date >= $3::date
        ORDER BY b2.status DESC, dd.start_date LIMIT 1) AS "busyWith",
     (SELECT b2.status FROM public.td_booking_driver_details dd
         JOIN public.td_booking_details b2 ON b2.booking_details_id = dd.booking_details_id
        WHERE dd.vendor_or_own_car = '1' AND dd.driver_details_id = d.driver_details_id AND dd.booking_details_id <> $2
          AND b2.status IN ('3', '4') AND COALESCE(b2.cancel, '0') = '0' AND dd.start_date <= $4::date AND dd.end_date >= $3::date
        ORDER BY b2.status DESC, dd.start_date LIMIT 1) AS "busyStatus",
     EXISTS (SELECT 1 FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = $2 AND dd.vendor_or_own_car = '1' AND dd.driver_details_id = d.driver_details_id) AS "onThis"`,
    "public.md_driver_details d", "d.company_details_id = $1 AND d.status = '1'", "ORDER BY lower(btrim(d.name))", [b.branchId, b.id, b.startDate, b.endDate], tx)).rows;

const ownVehicle = async (id, branchId, tx) =>
  (await f_select(`vehicle_details_id AS id, btrim(car_no) AS "carNo", vehicle_type_id AS "typeId", driver_details_id AS "driverId"`, "public.md_vehicle_details", "vehicle_details_id = $1 AND company_details_id = $2 AND status = '1'", "", [id, branchId], tx)).rows[0] || null;
const ownDriver = async (id, branchId, tx) =>
  (await f_select(`driver_details_id AS id, btrim(name) AS name, contact_no1 AS phone, contact_no2 AS phone2`, "public.md_driver_details", "driver_details_id = $1 AND company_details_id = $2 AND status = '1'", "", [id, branchId], tx)).rows[0] || null;

/** Active suppliers of the branch; the ones with an active address in the booking's city come first. */
const suppliers = async (branchId, cityId, tx) =>
  (await f_select(
    `s.vendor_details_id AS id, btrim(s.vendor_name) AS name, btrim(s.owner_name) AS owner, s.contact_no1 AS phone,
     EXISTS (SELECT 1 FROM public.md_vendor_address_details a WHERE a.vendor_details_id = s.vendor_details_id AND a.status = '1' AND a.city_id = $2) AS "inCity",
     COALESCE((SELECT array_agg(DISTINCT a.city_id) FROM public.md_vendor_address_details a WHERE a.vendor_details_id = s.vendor_details_id AND a.status = '1'), '{}') AS "cityIds",
     (SELECT string_agg(DISTINCT btrim(c.city), ', ') FROM public.md_vendor_address_details a JOIN public.md_city c ON c.city_id = a.city_id WHERE a.vendor_details_id = s.vendor_details_id AND a.status = '1') AS cities`,
    "public.md_vendor_details s", "s.company_details_id = $1 AND s.status = '1'", `ORDER BY "inCity" DESC, lower(btrim(s.vendor_name))`, [branchId, cityId], tx)).rows;

const supplier = async (id, branchId, tx) =>
  (await f_select(`vendor_details_id AS id, btrim(vendor_name) AS name, company_details_id AS "branchId"`, "public.md_vendor_details", "vendor_details_id = $1 AND company_details_id = $2 AND status = '1'", "", [id, branchId], tx)).rows[0] || null;

const supplierVehicles = async (supplierId, requestedTypeId, tx) =>
  (await f_select(`c.vendor_car_details_id AS id, c.vehicle_type_id AS "typeId", btrim(vt.vehicle_type) AS type, btrim(c.vehicle_no) AS "vehicleNo"`,
    "public.md_vendor_car_details c LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = c.vehicle_type_id", "c.vendor_details_id = $1 AND c.status = '1'",
    "ORDER BY (c.vehicle_type_id = $2) DESC, lower(btrim(vt.vehicle_type)), lower(btrim(c.vehicle_no))", [supplierId, requestedTypeId], tx)).rows;
const supplierDrivers = async (supplierId, tx) =>
  (await f_select(`vendor_driver_details_id AS id, btrim(driver_name) AS name, contact_no1 AS phone, contact_no2 AS phone2`, "public.md_vendor_driver_details", "vendor_details_id = $1 AND status = '1'", "ORDER BY lower(btrim(driver_name))", [supplierId], tx)).rows;
const supplierVehicle = async (id, supplierId, tx) =>
  (await f_select(`c.vendor_car_details_id AS id, c.vehicle_type_id AS "typeId", btrim(c.vehicle_no) AS "vehicleNo"`, "public.md_vendor_car_details c", "c.vendor_car_details_id = $1 AND c.vendor_details_id = $2 AND c.status = '1'", "", [id, supplierId], tx)).rows[0] || null;
const supplierDriver = async (id, supplierId, tx) =>
  (await f_select(`vendor_driver_details_id AS id, btrim(driver_name) AS name, contact_no1 AS phone, contact_no2 AS phone2`, "public.md_vendor_driver_details", "vendor_driver_details_id = $1 AND vendor_details_id = $2 AND status = '1'", "", [id, supplierId], tx)).rows[0] || null;
// ---- writes (inside the caller's transaction) ----------------------------------------------------------------------------------------
/** Marks the booking Allotted and drops any old allotment rows (a fresh allotment replaces them). `carType` 1 = own car, 2 = supplier car. */
const markAllotted = async (b, { carType, allotTypeId, vendorId }, tx) => {
  await f_insert("public.td_booking_details", "status = '3', booking_car_type = $1, allot_vehicle_type_id = $2, vendor_details_id = $3", "", "booking_details_id = $4", 1, [String(carType), allotTypeId, vendorId, b.id], tx);
  await f_delete("public.td_booking_driver_details", "booking_details_id = $1", [b.id], tx);
  await f_delete("public.td_booking_vehicle_allotement", "booking_details_id = $1", [b.id], tx);
};
/** The supplier vehicle / driver now on the booking (0 = none). */
const currentSupplierParts = async (bookingId, tx) => {
  const v = (await f_select("vendor_car_details_id AS id", "public.td_booking_vehicle_allotement", "booking_details_id = $1 AND vendor_or_own_car = '2'", "ORDER BY booking_vehicle_allotement_id DESC LIMIT 1", [bookingId], tx)).rows[0];
  const d = (await f_select("vendor_driver_details_id AS id", "public.td_booking_driver_details", "booking_details_id = $1 AND vendor_or_own_car = '2'", "ORDER BY booking_driver_details_id DESC LIMIT 1", [bookingId], tx)).rows[0];
  return { vendorCarId: v?.id ?? 0, vendorDriverId: d?.id ?? 0 };
};

/** Back to Booked: no car, no supplier, no driver, and no notification counts as sent. */
const clearAllotment = async (b, tx) => {
  await f_insert("public.td_booking_details",
    "status = '2', booking_car_type = '0', allot_vehicle_type_id = 0, vendor_details_id = 0, sms_send_to_booked_by = '0', sms_send_to_guest = '0', sms_send_to_own_driver = '0', sms_send_to_supplier_driver = '0', sms_send_to_supplier = '0', vd_booked_by_hash = NULL, vd_booked_by_updated = false, vd_guest_hash = NULL, vd_guest_updated = false",
    "", "booking_details_id = $1", 1, [b.id], tx);
  await f_delete("public.td_booking_driver_details", "booking_details_id = $1", [b.id], tx);
  await f_delete("public.td_booking_vehicle_allotement", "booking_details_id = $1", [b.id], tx);
};
const insertVehicleRow = (b, { own, vehicleId, vendorCarId }, tx) =>
  f_insert(null, null, null, "", 0, [b.branchId, own ? "1" : "2", b.id, vehicleId, vendorCarId, b.startDate, b.reportingTimeId, b.endDate, b.dropTimeId], tx,
    `INSERT INTO public.td_booking_vehicle_allotement (company_details_id, vendor_or_own_car, booking_details_id, vehicle_details_id, vendor_car_details_id, start_date, reporting_time_id, end_date, esimate_drop_time_id, allotement_date, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_DATE, '1')`);
const insertDriverRow = (b, { own, driverId, vendorDriverId, vehicleNo, name, phone, phone2 }, tx) =>
  f_insert(null, null, null, "", 0, [b.branchId, own ? "1" : "2", b.id, driverId, vendorDriverId, vehicleNo, name, phone, phone2 || "", b.startDate, b.reportingTimeId, b.endDate, b.dropTimeId], tx,
    `INSERT INTO public.td_booking_driver_details (company_details_id, vendor_or_own_car, booking_details_id, driver_details_id, vendor_driver_details_id, vehicle_no, name, contact_no1, contact_no2, start_date, reporting_time_id, end_date, esimate_drop_time_id, allote_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_DATE)`);
const setVehicleDriver = (vehicleId, driverId, tx) => f_insert("public.md_vehicle_details", "driver_details_id = $1", "", "vehicle_details_id = $2", 1, [driverId, vehicleId], tx);

module.exports = { source, ownVehicles, ownDrivers, ownVehicle, ownDriver, suppliers, supplier, supplierVehicles, supplierDrivers, supplierVehicle, supplierDriver, markAllotted, currentSupplierParts, clearAllotment, insertVehicleRow, insertDriverRow, setVehicleDriver };
