const { f_select, f_insert, f_delete } = require("./MasterModule");

/**
 * Upcoming bookings: read side + the small writes of the row actions. All SQL goes through f_select / f_insert / f_delete.
 * `scope` = scopeFilter(req, "bd.company_details_id"): { sql, params } where the params come first, so our own placeholders continue after them.
 */

/** Tables of one booking row (everything a list row and the view dialog show). */
const FROM = `public.td_booking_details bd
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = bd.company_customer_details_id
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = bd.company_customer_division_details_id
  LEFT JOIN public.md_company_details br ON br.company_details_id = bd.company_details_id
  LEFT JOIN public.md_city ci ON ci.city_id = bd.city_id
  LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = bd.vehicle_type_id
  LEFT JOIN public.md_duty_type_details dty ON dty.duty_type_details_id = bd.duty_type_details_id
  LEFT JOIN public.md_vendor_details v ON v.vendor_details_id = bd.vendor_details_id AND bd.vendor_details_id > 0
  LEFT JOIN public.td_booking_group_details g ON g.booking_group_details_id = bd.booking_group_details_id AND bd.booking_group_details_id > 0
  LEFT JOIN public.md_reporting_time rt ON rt.reporting_time_id = bd.reporting_time_id
  LEFT JOIN public.md_esimate_drop_time dr ON dr.esimate_drop_time_id = bd.esimate_drop_time_id
  LEFT JOIN public.md_garage_before_time gb ON gb.garage_before_time_id = bd.garage_before_time_id`;

/** The moment the car has to leave the garage: start date + reporting time - "start from garage before" (local clock, no time zone). */
const DISPATCH_AT = `(bd.start_date + rt.reporting_time::time - make_interval(mins => COALESCE(NULLIF(gb.minute, '')::int, 0)))`;

const GUESTS_SQL = `(SELECT COALESCE(json_agg(json_build_object('id', p.booking_passengers_details_id, 'masterId', p.booking_passengers_master_details_id, 'name', p.name, 'phone', p.contact_no, 'email', p.email, 'externalId', p.guest_id)
    ORDER BY p.booking_passengers_details_id), '[]'::json) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id)`;
const LABELS_SQL = `(SELECT COALESCE(json_agg(json_build_object('id', l.labels_details_id, 'name', btrim(l.labels_details), 'color', COALESCE(lc.color_code, '')) ORDER BY lower(btrim(l.labels_details))), '[]'::json)
    FROM public.td_booking_labels_details bl JOIN public.md_labels_details l ON l.labels_details_id = bl.labels_details_id LEFT JOIN public.md_labels_color lc ON lc.labels_color_id = l.labels_color_id
    WHERE bl.booking_details_id = bd.booking_details_id)`;
const GUEST_NAMES = `(SELECT string_agg(p.name, ' ') FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id)`;
/** The driver / car now on the booking: the newest driver row, and only while the booking is Allotted (a cleared allotment may leave old rows behind). */
const ALLOT = (col) => `(CASE WHEN bd.status = '3' THEN (SELECT dd.${col} FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = bd.booking_details_id ORDER BY dd.booking_driver_details_id DESC LIMIT 1) END)`;

/** $tz and $soon are placeholders (already numbered by the caller). */
const alertSql = (tz, soon) => `CASE WHEN bd.status NOT IN ('2', '3') OR rt.reporting_time IS NULL THEN 'none'
    WHEN (now() AT TIME ZONE $${tz}) >= ${DISPATCH_AT} THEN 'late'
    WHEN (now() AT TIME ZONE $${tz}) >= ${DISPATCH_AT} - make_interval(mins => $${soon}) THEN 'soon' ELSE 'none' END`;

const ROW_COLS = `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.booking_type AS "bookingType", bd.status,
  to_char(bd.start_date, 'YYYY-MM-DD') AS "startDate", to_char(bd.end_date, 'YYYY-MM-DD') AS "endDate", rt.reporting_time AS "reportingTime", dr.esimate_drop_time AS "dropTime",
  to_char(${DISPATCH_AT}, 'YYYY-MM-DD HH24:MI') AS "dispatchAt",
  btrim(c.company_name) AS customer, btrim(d.division_name) AS division, br.company_name AS branch,
  bd.name AS "personName", bd.contact_no AS "personPhone",
  btrim(ci.city) AS city, btrim(vt.vehicle_type) AS "vehicleType", btrim(dty.duty_type_details) AS duty, btrim(v.vendor_name) AS supplier, btrim(g.group_name) AS "groupName",
  (SELECT p.name FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id ORDER BY p.booking_passengers_details_id LIMIT 1) AS "guestName",
  (SELECT count(*)::int FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS "guestCount",
  ${ALLOT("vehicle_no")} AS "carNo", ${ALLOT("name")} AS "driverName", ${ALLOT("contact_no1")} AS "driverPhone",
  ${LABELS_SQL} AS labels`;

const SEARCHABLE = ["bd.booking_no", "c.company_name", "d.division_name", "bd.name", "bd.contact_no", "ci.city", "vt.vehicle_type", "v.vendor_name", "g.group_name", GUEST_NAMES, ALLOT("vehicle_no"), ALLOT("name")];
const SORTABLE = { date: "bd.start_date", bookingNo: "bd.booking_no", customer: "lower(btrim(c.company_name))", city: "lower(btrim(ci.city))", status: "bd.status" };
/** Within a day the earliest reporting time first; then newest booking. */
const TIE_BREAKER = "rt.reporting_time ASC, bd.booking_details_id DESC";

/**
 * One page of upcoming bookings. `f` = already validated filters; `q` = parseListQuery result; `soon` / `tz` come from config.
 * Returns { rows, total }.
 */
const list = async (scope, f, q, { soon, tz }, tx) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `bd.status = ANY(${add(f.statuses)}::text[])`, `COALESCE(bd.cancel, '0') = '0'`, `bd.start_date BETWEEN ${add(f.from)}::date AND ${add(f.to)}::date`];
  if (f.customerId) where.push(`bd.company_customer_details_id = ${add(f.customerId)}`);
  if (f.divisionId) where.push(`bd.company_customer_division_details_id = ${add(f.divisionId)}`);
  if (f.supplierId) where.push(`bd.vendor_details_id = ${add(f.supplierId)}`);
  if (f.groupId) where.push(`bd.booking_group_details_id = ${add(f.groupId)}`);
  if (f.cityId) where.push(`bd.city_id = ${add(f.cityId)}`);
  if (f.vehicleTypeId) where.push(`bd.vehicle_type_id = ${add(f.vehicleTypeId)}`);
  const s = q.search(params.length + 1);
  params.push(...s.params);
  where.push(s.sql);
  const tzP = add(tz), soonP = add(soon), limit = add(q.pageSize), offset = add(q.offset);
  const r = await f_select(`${ROW_COLS}, ${alertSql(tzP.slice(1), soonP.slice(1))} AS alert, COUNT(*) OVER() AS total`, FROM, where.join(" AND "), `${q.orderBy}, ${TIE_BREAKER} LIMIT ${limit} OFFSET ${offset}`, params, tx);
  return { rows: r.rows.map(({ total, ...row }) => row), total: r.rows.length ? Number(r.rows[0].total) : 0 };
};

/** One booking the caller may see: everything the view dialog shows. */
const findOne = async (id, scope, { soon, tz }, tx) => {
  const params = [...scope.params, id, tz, soon];
  const n = scope.params.length;
  const r = await f_select(
    `${ROW_COLS}, ${alertSql(n + 2, n + 3)} AS alert,
     bd.company_details_id AS "branchId", bd.company_customer_details_id AS "customerId", bd.company_customer_division_details_id AS "divisionId", bd.booking_person_details_id AS "personId", bd.booking_id AS "personExternalId", bd.email AS "personEmail",
     bd.city_id AS "cityId", bd.vehicle_type_id AS "vehicleTypeId", bd.duty_type_details_id AS "dutyTypeId", bd.reporting_time_id AS "reportingTimeId", bd.esimate_drop_time_id AS "dropTimeId", bd.garage_before_time_id AS "garageBeforeId", bd.dispatch_center_id AS "dispatchCityId",
     btrim(gb.garage_before_time) AS "garageBefore", (SELECT btrim(dc.city) FROM public.md_city dc WHERE dc.city_id = bd.dispatch_center_id) AS "dispatchCity",
     bd.reporting_address AS "reportingAddress", bd.drop_address AS "dropAddress", bd.short_reporting_address AS "shortReportingAddress", bd.flight_train_number AS "flightTrainNumber", bd.bill_to AS "billTo",
     bd.min_hour AS "minHr", bd.min_km AS "minKm", bd.basic_price AS "basicRate", bd.per_extra_hr_rate AS "extraHrRate", bd.per_extra_km_rate AS "extraKmRate",
     bd.remarks, bd.operator_notes AS "operatorNotes", bd.cancellation_reason AS "cancellationReason", to_char(bd.create_at, 'YYYY-MM-DD HH24:MI') AS "createdAt",
     (SELECT e.name FROM public.md_employee_details e WHERE e.employee_details_id = bd.create_by) AS "createdBy",
     ${GUESTS_SQL} AS guests,
     (SELECT COALESCE(json_agg(json_build_object('text', a.booking_activity, 'by', e.name, 'at', to_char(a.activity_date_time, 'YYYY-MM-DD HH24:MI')) ORDER BY a.booking_activity_id DESC), '[]'::json)
        FROM public.td_booking_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id WHERE a.booking_details_id = bd.booking_details_id) AS activity,
     (SELECT count(*)::int FROM public.td_booking_attachment at WHERE at.booking_details_id = bd.booking_details_id) AS "documentCount"`,
    FROM, `${scope.sql} AND bd.booking_details_id = $${n + 1}`, "", params, tx);
  return r.rows[0] || null;
};

/** The bits of a booking the writes need (null when unknown / out of scope). */
const findForWrite = async (id, scope, tx) =>
  (await f_select(`bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.status, COALESCE(bd.cancel, '0') AS cancel, bd.company_customer_division_details_id AS "divisionId"`,
    "public.td_booking_details bd", `${scope.sql} AND bd.booking_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

// ---- dropdowns of the filter bar -------------------------------------------------------------------------------------------------
const suppliers = async (scope, tx) =>
  (await f_select(`vendor_details_id AS id, btrim(vendor_name) AS label`, "public.md_vendor_details", `${scope.sql} AND status = '1'`, "ORDER BY lower(btrim(vendor_name))", scope.params, tx)).rows;
const groups = async (scope, tx) =>
  (await f_select(`booking_group_details_id AS id, btrim(group_name) AS label, company_customer_division_details_id AS "divisionId"`, "public.td_booking_group_details", `${scope.sql} AND status = '1'`, "ORDER BY lower(btrim(group_name))", scope.params, tx)).rows;
const cities = async (tx) => (await f_select("city_id AS id, btrim(city) AS label", "public.md_city", "status = '1'", "ORDER BY lower(btrim(city))", [], tx)).rows;
const vehicleTypes = async (tx) => (await f_select("vehicle_type_id AS id, btrim(vehicle_type) AS label", "public.md_vehicle_type", "status = '1'", "ORDER BY lower(btrim(vehicle_type))", [], tx)).rows;
const labels = async (tx) =>
  (await f_select(`l.labels_details_id AS id, btrim(l.labels_details) AS label, COALESCE(lc.color_code, '') AS color`, "public.md_labels_details l LEFT JOIN public.md_labels_color lc ON lc.labels_color_id = l.labels_color_id", "l.status = '1'", "ORDER BY lower(btrim(l.labels_details))", [], tx)).rows;

// ---- writes ----------------------------------------------------------------------------------------------------------------------
const deleteLabels = (id, tx) => f_delete("public.td_booking_labels_details", "booking_details_id = $1", [id], tx);
const setRemarks = (id, remarks, notes, tx) => f_insert("public.td_booking_details", "remarks = $1, operator_notes = $2", "", "booking_details_id = $3", 1, [remarks, notes, id], tx);
const cancel = (id, reason, employeeId, status, tx) =>
  f_insert("public.td_booking_details", "status = $1, cancellation_reason = $2, cancellation_by = $3, cancellation_date = to_char(now(), 'YYYY-MM-DD HH24:MI:SS'), sms_send_to_booked_by = '0', sms_send_to_guest = '0', sms_send_to_own_driver = '0', sms_send_to_supplier_driver = '0', sms_send_to_supplier = '0'",
    "", "booking_details_id = $4", 1, [status, reason, employeeId, id], tx);
const guestsOf = async (id, tx) =>
  (await f_select(`booking_passengers_details_id AS id, booking_passengers_master_details_id AS "masterId", name, contact_no AS phone, email, guest_id AS "externalId"`, "public.td_booking_passengers_details", "booking_details_id = $1", "ORDER BY booking_passengers_details_id", [id], tx)).rows;
const deleteGuest = (bookingId, guestRowId, tx) => f_delete("public.td_booking_passengers_details", "booking_details_id = $1 AND booking_passengers_details_id = $2", [bookingId, guestRowId], tx);
/** What a clone needs of a booking, in the shape the new-booking service takes (null when unknown / out of scope). */
const forClone = async (id, scope, tx) => {
  const b = await findOne(id, scope, { soon: 0, tz: "UTC" }, tx);
  return b;
};

module.exports = { list, findOne, findForWrite, suppliers, groups, cities, vehicleTypes, labels, deleteLabels, setRemarks, cancel, guestsOf, deleteGuest, forClone, SORTABLE, SEARCHABLE };
