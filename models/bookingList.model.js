const config = require("../config");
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

const TZ_LITERAL = config.upcomingBookings.timezone.replace(/[^A-Za-z0-9_\/+-]/g, "");
const DISPATCH_BEFORE = Number(config.upcomingBookings.dispatchBeforeMinutes);
/** The earliest moment the booking may be dispatched (garage-out time - dispatchBeforeMinutes), and whether that moment has come (true when the booking has no reporting time to measure from). */
const DISPATCH_OPENS_AT = `(${DISPATCH_AT} - make_interval(mins => ${DISPATCH_BEFORE}))`;
const DISPATCH_OPEN = `COALESCE((now() AT TIME ZONE '${TZ_LITERAL}') >= ${DISPATCH_OPENS_AT}, true)`;

const GUESTS_SQL = `(SELECT COALESCE(json_agg(json_build_object('id', p.booking_passengers_details_id, 'masterId', p.booking_passengers_master_details_id, 'name', p.name, 'phone', p.contact_no, 'email', p.email, 'externalId', p.guest_id)
    ORDER BY p.booking_passengers_details_id), '[]'::json) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id)`;
const LABELS_SQL = `(SELECT COALESCE(json_agg(json_build_object('id', l.labels_details_id, 'name', btrim(l.labels_details), 'color', COALESCE(lc.color_code, '')) ORDER BY lower(btrim(l.labels_details))), '[]'::json)
    FROM public.td_booking_labels_details bl JOIN public.md_labels_details l ON l.labels_details_id = bl.labels_details_id LEFT JOIN public.md_labels_color lc ON lc.labels_color_id = l.labels_color_id
    WHERE bl.booking_details_id = bd.booking_details_id)`;
const GUEST_NAMES = `(SELECT string_agg(p.name, ' ') FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id)`;
/** The driver / car now on the booking: the newest driver row, and only once the booking is Allotted or beyond (a cleared allotment may leave old rows behind). */
const ALLOT = (col) => `(CASE WHEN bd.status IN ('3','4','5','6','7') THEN (SELECT dd.${col} FROM public.td_booking_driver_details dd WHERE dd.booking_details_id = bd.booking_details_id ORDER BY dd.booking_driver_details_id DESC LIMIT 1) END)`;

/** The vehicle number of an Allotted booking: the driver row carries it; a supplier vehicle chosen without a driver is read from the allotment row instead. */
const CAR_NO = `COALESCE(NULLIF(${ALLOT("vehicle_no")}, ''), (CASE WHEN bd.status IN ('3','4','5','6','7') THEN (SELECT vc.vehicle_no FROM public.td_booking_vehicle_allotement va JOIN public.md_vendor_car_details vc ON vc.vendor_car_details_id = va.vendor_car_details_id
    WHERE va.booking_details_id = bd.booking_details_id AND va.vendor_or_own_car = '2' ORDER BY va.booking_vehicle_allotement_id DESC LIMIT 1) END))`;
/** Is there a vehicle / driver row on an Allotted booking? (A supplier can be allotted before either is known.) */
/** A booking has its rate once the basic rate is above zero (group uploads without an agreement rate are saved with zeros). */
const HAS_RATE = `(CASE WHEN bd.basic_price::text ~ '^[[:space:]]*[0-9]+([.][0-9]+)?[[:space:]]*$' THEN bd.basic_price::text::numeric > 0 ELSE false END)`;
/** What was sent: the confirmation (booked by / guest), the vehicle and driver details (+ "updated" = sent again after a change), the guest details to the supplier / the driver. */
const SENT_COLS = `(bd.sms_send_to_booked_by = '1') AS "sentConfirmBookedBy", (bd.sms_send_to_guest = '1') AS "sentConfirmGuest",
  (bd.vd_booked_by_hash IS NOT NULL) AS "sentDetailsBookedBy", bd.vd_booked_by_updated AS "detailsUpdatedBookedBy", (bd.vd_guest_hash IS NOT NULL) AS "sentDetailsGuest", bd.vd_guest_updated AS "detailsUpdatedGuest",
  (bd.sms_send_to_supplier = '1') AS "sentSupplier", (bd.sms_send_to_own_driver = '1' OR bd.sms_send_to_supplier_driver = '1') AS "sentDriver"`;
const HAS_PART = (table) => `(bd.status = '3' AND EXISTS (SELECT 1 FROM public.${table} x WHERE x.booking_details_id = bd.booking_details_id))`;

/** $tz and $soon are placeholders (already numbered by the caller). */
const alertSql = (tz, soon) => `CASE WHEN bd.status NOT IN ('2', '3') OR rt.reporting_time IS NULL THEN 'none'
    WHEN (now() AT TIME ZONE $${tz}) >= ${DISPATCH_AT} THEN 'late'
    WHEN (now() AT TIME ZONE $${tz}) >= ${DISPATCH_AT} - make_interval(mins => $${soon}) THEN 'soon' ELSE 'none' END`;

const ROW_COLS = `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.booking_type AS "bookingType", bd.status,
  to_char(bd.start_date, 'YYYY-MM-DD') AS "startDate", to_char(bd.end_date, 'YYYY-MM-DD') AS "endDate", rt.reporting_time AS "reportingTime", dr.esimate_drop_time AS "dropTime",
  to_char(${DISPATCH_AT}, 'YYYY-MM-DD HH24:MI') AS "dispatchAt", ${DISPATCH_OPEN} AS "dispatchOpen", to_char(${DISPATCH_OPENS_AT}, 'DD-MM-YYYY HH24:MI') AS "dispatchOpensAt",
  btrim(c.company_name) AS customer, btrim(d.division_name) AS division, br.company_name AS branch,
  bd.name AS "personName", bd.contact_no AS "personPhone", NULLIF(btrim(bd.email), '') AS "personEmail",
  NULLIF(btrim(v.owner_name), '') AS "supplierOwner", NULLIF(btrim(v.contact_no1), '') AS "supplierPhone",
  (SELECT btrim(avt.vehicle_type) FROM public.md_vehicle_type avt WHERE avt.vehicle_type_id = bd.allot_vehicle_type_id AND bd.allot_vehicle_type_id > 0) AS "allotVehicleType",
  btrim(ci.city) AS city, btrim(vt.vehicle_type) AS "vehicleType", btrim(dty.duty_type_details) AS duty, btrim(v.vendor_name) AS supplier, btrim(g.group_name) AS "groupName", NULLIF(btrim(g.event_name), '') AS "eventName", to_char(g.event_from_date, 'YYYY-MM-DD') AS "eventFrom", to_char(g.event_to_date, 'YYYY-MM-DD') AS "eventTo", NULLIF(g.person_name, '') AS "groupPerson", NULLIF(g.person_phone, '') AS "groupPersonPhone",
  (SELECT p.name FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id ORDER BY p.booking_passengers_details_id LIMIT 1) AS "guestName",
  (SELECT count(*)::int FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS "guestCount",
  ${CAR_NO} AS "carNo", ${HAS_RATE} AS "hasRate", ${SENT_COLS}, ${HAS_PART("td_booking_vehicle_allotement")} AS "hasVehicle", ${HAS_PART("td_booking_driver_details")} AS "hasDriver", ${ALLOT("name")} AS "driverName", ${ALLOT("contact_no1")} AS "driverPhone",
  bd.bill_to AS "billTo", bd.reporting_address AS "reportingAddress", bd.drop_address AS "dropAddress", bd.flight_train_number AS "flightTrainNumber",
  bd.remarks, bd.operator_notes AS "operatorNotes", bd.booking_id AS "personExternalId", btrim(gb.garage_before_time) AS "garageBefore",
  ${GUESTS_SQL} AS guests, ${LABELS_SQL} AS labels`;

const SEARCHABLE = ["bd.booking_no", "c.company_name", "d.division_name", "bd.name", "bd.contact_no", "ci.city", "vt.vehicle_type", "v.vendor_name", "g.group_name", "g.event_name", GUEST_NAMES, ALLOT("vehicle_no"), ALLOT("name")];
/** Default order of every booking list: the garage-out time itself, ascending (earliest first; a booking without a reporting time has no garage-out time and comes last). */
const GARAGE_OUT = DISPATCH_AT;
const SORTABLE = { garage: GARAGE_OUT, date: "bd.start_date", bookingNo: "bd.booking_no", customer: "lower(btrim(c.company_name))", city: "lower(btrim(ci.city))", status: "bd.status" };
/** Within a day the earliest reporting time first; then newest booking. */
const TIE_BREAKER = "rt.reporting_time ASC, bd.booking_details_id DESC";

/**
 * One page of upcoming bookings. `f` = already validated filters; `q` = parseListQuery result; `soon` / `tz` come from config.
 * Returns { rows, total }.
 */
/** The extra columns of a download (rates, who made the booking and when); the list itself does not carry them. */
const EXPORT_COLS = `bd.min_hour AS "minHr", bd.min_km AS "minKm", bd.basic_price AS "basicRate", bd.per_extra_hr_rate AS "extraHrRate", bd.per_extra_km_rate AS "extraKmRate",
  to_char(bd.create_at, 'YYYY-MM-DD HH24:MI') AS "createdAt", (SELECT e.name FROM public.md_employee_details e WHERE e.employee_details_id = bd.create_by) AS "createdBy",
  (SELECT btrim(dc.city) FROM public.md_city dc WHERE dc.city_id = bd.dispatch_center_id) AS "dispatchCity"`;

/** `opts.download = n`: ONE page of at most n rows (no offset) with the extra download columns, for the Excel / PDF download of the filtered list. */
const list = async (scope, f, q, { soon, tz }, tx, opts = {}) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `bd.start_date BETWEEN ${add(f.from)}::date AND ${add(f.to)}::date`];
  // f.statuses null = the "All" tab (every status); the Cancelled tab asks for status 8 itself, so only the other tabs hide cancel-flagged rows
  if (f.statuses) where.push(`bd.status = ANY(${add(f.statuses)}::text[])`);
  // only the Cancelled tab shows cancelled bookings; "All" (statuses null) shows every other status
  if (!f.statuses) where.push(`bd.status <> '8'`);
  if (!f.statuses || !f.statuses.includes("8")) where.push(`COALESCE(bd.cancel, '0') = '0'`);
  if (f.purchaseBillType) where.push(`bd.purchase_bill_type = ANY(${add([].concat(f.purchaseBillType))}::text[])`);
  if (f.carType) where.push(`bd.booking_car_type = ${add(f.carType)} AND bd.vendor_details_id > 0`); // a supplier's car: the supplier is known
  if (f.salesBillType) where.push(`bd.sales_bill_type = ANY(${add([].concat(f.salesBillType))}::text[])`);
  // every filter takes several values (any of them matches); the filters together all have to match
  const anyOf = (column, ids) => { if (ids.length) where.push(`${column} = ANY(${add(ids)}::int[])`); };
  anyOf("bd.company_customer_details_id", f.customerIds);
  anyOf("bd.company_customer_division_details_id", f.divisionIds);
  anyOf("bd.vendor_details_id", f.supplierIds);
  anyOf("bd.booking_group_details_id", f.groupIds);
  anyOf("bd.city_id", f.cityIds);
  anyOf("bd.vehicle_type_id", f.vehicleTypeIds);
  // guest name / number: some guest of the booking contains any of the typed names / digits (strpos, so % and _ are plain text)
  for (const [values, column, lower] of [[f.guestNames, "p.name", true], [f.guestPhones, "p.contact_no", false]]) {
    if (!values.length) continue;
    const tests = values.map((v) => (lower ? `strpos(lower(${column}), lower(${add(v)})) > 0` : `strpos(${column}, ${add(v)}) > 0`));
    where.push(`EXISTS (SELECT 1 FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id AND (${tests.join(" OR ")}))`);
  }
  const s = q.search(params.length + 1);
  params.push(...s.params);
  where.push(s.sql);
  const tzP = add(tz), soonP = add(soon), limit = add(opts.download ?? q.pageSize), offset = add(opts.download ? 0 : q.offset);
  const r = await f_select(`${ROW_COLS}, ${opts.download ? `${EXPORT_COLS}, ` : ""}${alertSql(tzP.slice(1), soonP.slice(1))} AS alert, COUNT(*) OVER() AS total`, FROM, where.join(" AND "), `${q.orderBy}, ${TIE_BREAKER} LIMIT ${limit} OFFSET ${offset}`, params, tx);
  return { rows: r.rows.map(({ total, ...row }) => row), total: r.rows.length ? Number(r.rows[0].total) : 0 };
};

/** One booking the caller may see: everything the view dialog shows. */
const findOne = async (id, scope, { soon, tz }, tx) => {
  const params = [...scope.params, id, tz, soon];
  const n = scope.params.length;
  const r = await f_select(
    `${ROW_COLS}, ${alertSql(n + 2, n + 3)} AS alert,
     bd.company_details_id AS "branchId", bd.company_customer_details_id AS "customerId", bd.company_customer_division_details_id AS "divisionId", bd.booking_person_details_id AS "personId",
     bd.city_id AS "cityId", bd.vehicle_type_id AS "vehicleTypeId", bd.duty_type_details_id AS "dutyTypeId", bd.reporting_time_id AS "reportingTimeId", bd.esimate_drop_time_id AS "dropTimeId", bd.garage_before_time_id AS "garageBeforeId", bd.dispatch_center_id AS "dispatchCityId",
     (SELECT btrim(dc.city) FROM public.md_city dc WHERE dc.city_id = bd.dispatch_center_id) AS "dispatchCity",
     bd.short_reporting_address AS "shortReportingAddress",
     bd.min_hour AS "minHr", bd.min_km AS "minKm", bd.basic_price AS "basicRate", bd.per_extra_hr_rate AS "extraHrRate", bd.per_extra_km_rate AS "extraKmRate",
     bd.cancellation_reason AS "cancellationReason", to_char(bd.create_at, 'YYYY-MM-DD HH24:MI') AS "createdAt",
     (SELECT e.name FROM public.md_employee_details e WHERE e.employee_details_id = bd.create_by) AS "createdBy",
     (SELECT COALESCE(json_agg(json_build_object('text', a.booking_activity, 'by', e.name, 'at', to_char(a.activity_date_time, 'YYYY-MM-DD HH24:MI')) ORDER BY a.booking_activity_id DESC), '[]'::json)
        FROM public.td_booking_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id WHERE a.booking_details_id = bd.booking_details_id) AS activity,
     (SELECT count(*)::int FROM public.td_booking_attachment at WHERE at.booking_details_id = bd.booking_details_id) AS "documentCount"`,
    FROM, `${scope.sql} AND bd.booking_details_id = $${n + 1}`, "", params, tx);
  return r.rows[0] || null;
};

/** The bits of a booking the writes need (null when unknown / out of scope). */
const findForWrite = async (id, scope, tx) =>
  (await f_select(`bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.status, COALESCE(bd.cancel, '0') AS cancel, bd.booking_type AS "bookingType", bd.company_customer_division_details_id AS "divisionId", bd.sales_bill_type AS "salesBillType"`,
    "public.td_booking_details bd", `${scope.sql} AND bd.booking_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Has the dispatch window of a booking opened? { open, opensAt ("DD-MM-YYYY HH:MM") }. */
const dispatchGate = async (id, tx) =>
  (await f_select(`${DISPATCH_OPEN} AS open, to_char(${DISPATCH_OPENS_AT}, 'DD-MM-YYYY HH24:MI') AS "opensAt"`,
    `public.td_booking_details bd LEFT JOIN public.md_reporting_time rt ON rt.reporting_time_id = bd.reporting_time_id LEFT JOIN public.md_garage_before_time gb ON gb.garage_before_time_id = bd.garage_before_time_id`,
    "bd.booking_details_id = $1", "", [id], tx)).rows[0];

// ---- dropdowns of the filter bar -------------------------------------------------------------------------------------------------
const suppliers = async (scope, tx) =>
  (await f_select(`vendor_details_id AS id, btrim(vendor_name) AS label`, "public.md_vendor_details", `${scope.sql} AND status = '1'`, "ORDER BY lower(btrim(vendor_name))", scope.params, tx)).rows;
const groups = async (scope, tx) =>
  (await f_select(`booking_group_details_id AS id, btrim(group_name) AS label, company_customer_division_details_id AS "divisionId"`, "public.td_booking_group_details", `${scope.sql} AND status = '1'`, "ORDER BY lower(btrim(group_name))", scope.params, tx)).rows;
/** The guest names saved for a customer (optionally one division) in the branches the user may see: the Guest filter's list, each name once. */
const guestNamesOf = async (scope, customerId, divisionId, tx) => {
  const params = [...scope.params, customerId];
  let where = `${scope.sql} AND status = '1' AND company_customer_details_id = $${params.length} AND btrim(name) <> ''`;
  if (divisionId) { params.push(divisionId); where += ` AND company_customer_division_details_id = $${params.length}`; }
  return (await f_select("DISTINCT btrim(name) AS label", "public.md_booking_passengers_master_details", where, "ORDER BY 1 LIMIT 3000", params, tx)).rows.map((r) => r.label);
};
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
/** Does the booking have a vehicle row and a driver row (the allotment is complete)? */
const allotmentComplete = async (id, tx) => {
  const n = async (table) => (await f_select("1", `public.${table}`, "booking_details_id = $1", "LIMIT 1", [id], tx)).rowCount > 0;
  return (await n("td_booking_vehicle_allotement")) && (await n("td_booking_driver_details"));
};
const setStatus = (id, status, tx) => f_insert("public.td_booking_details", "status = $1", "", "booking_details_id = $2", 1, [status, id], tx);
/** Duty slip received: status 5, and the booking is open for billing (bill type 1 on the booking, its sales and its purchase side, as the old app did). */
const markSlipReceived = (id, status, tx) => f_insert("public.td_booking_details", "status = $1, bill_type = '1', sales_bill_type = '1', purchase_bill_type = '1'", "", "booking_details_id = $2", 1, [status, id], tx);
/** The duty slip was marked received by mistake: back to Dispatched, not open for billing. */
const markDispatchedAgain = (id, status, tx) => f_insert("public.td_booking_details", "status = $1, bill_type = '0', sales_bill_type = '0', purchase_bill_type = '0'", "", "booking_details_id = $2", 1, [status, id], tx);
const setBookingType = (id, type, tx) => f_insert("public.td_booking_details", "booking_type = $1", "", "booking_details_id = $2", 1, [type, id], tx);
const guestsOf = async (id, tx) =>
  (await f_select(`booking_passengers_details_id AS id, booking_passengers_master_details_id AS "masterId", name, contact_no AS phone, email, guest_id AS "externalId"`, "public.td_booking_passengers_details", "booking_details_id = $1", "ORDER BY booking_passengers_details_id", [id], tx)).rows;
const deleteGuest = (bookingId, guestRowId, tx) => f_delete("public.td_booking_passengers_details", "booking_details_id = $1 AND booking_passengers_details_id = $2", [bookingId, guestRowId], tx);
/** What a clone needs of a booking, in the shape the new-booking service takes (null when unknown / out of scope). */
const forClone = async (id, scope, tx) => {
  const b = await findOne(id, scope, { soon: 0, tz: "UTC" }, tx);
  return b;
};

/** Which channels the customer division allows for each kind of recipient (md_company_customer_division_details). */
const notifyFlags = async (divisionId, tx) => {
  const r = (await f_select(
    `booking_person_notification_email AS "bEmail", booking_person_notification_sms AS "bSms", booking_person_notification_whatsapp AS "bWhatsapp",
     guest_notification_email AS "gEmail", guest_notification_sms AS "gSms", guest_notification_whatsapp AS "gWhatsapp",
     other_person_notification_email AS "oEmail", other_person_notification_sms AS "oSms", other_person_notification_whatsapp AS "oWhatsapp"`,
    "public.md_company_customer_division_details", "company_customer_division_details_id = $1", "", [divisionId], tx)).rows[0];
  const on = (v) => String(v ?? "0").trim() === "1";
  const f = (p) => ({ email: on(r?.[`${p}Email`]), sms: on(r?.[`${p}Sms`]), whatsapp: on(r?.[`${p}Whatsapp`]) });
  return { bookedBy: f("b"), guest: f("g"), other: f("o") };
};
/** Who is on the booking's allotment: the supplier (supplier cars only) and the driver, with the numbers / email to reach them. */
const allotmentContacts = async (bookingId, tx) => {
  const sup = (await f_select(`btrim(v.vendor_name) AS name, v.contact_no1 AS phone, v.email AS email`, "public.td_booking_details bd JOIN public.md_vendor_details v ON v.vendor_details_id = bd.vendor_details_id",
    "bd.booking_details_id = $1 AND bd.booking_car_type = '2' AND bd.vendor_details_id > 0", "", [bookingId], tx)).rows[0] || null;
  const drv = (await f_select(`btrim(dd.name) AS name, dd.contact_no1 AS phone, COALESCE(NULLIF(btrim(d.email), ''), '') AS email`,
    "public.td_booking_driver_details dd LEFT JOIN public.md_driver_details d ON d.driver_details_id = dd.driver_details_id AND dd.driver_details_id > 0",
    "dd.booking_details_id = $1", "ORDER BY dd.booking_driver_details_id DESC LIMIT 1", [bookingId], tx)).rows[0] || null;
  return { supplier: sup, driver: drv };
};
/** Remember that the supplier / the driver were sent the guest details (the old app's sms_send_to_* flags; own driver vs supplier driver by the car type). */
const markDetailsSent = (id, { supplier, driver, ownCar }, tx) =>
  f_insert("public.td_booking_details",
    `sms_send_to_supplier = CASE WHEN $1 THEN '1' ELSE sms_send_to_supplier END, sms_send_to_own_driver = CASE WHEN $2 AND $4 THEN '1' ELSE sms_send_to_own_driver END, sms_send_to_supplier_driver = CASE WHEN $2 AND NOT $4 THEN '1' ELSE sms_send_to_supplier_driver END`,
    "", "booking_details_id = $3", 1, [supplier, driver, id, ownCar], tx);

/** Remember that the booked-by person / the guests were sent the confirmation (the old app's sms_send_to_* flags). */
const markNotified = (id, { bookedBy, guest }, tx) =>
  f_insert("public.td_booking_details", `sms_send_to_booked_by = CASE WHEN $1 THEN '1' ELSE sms_send_to_booked_by END, sms_send_to_guest = CASE WHEN $2 THEN '1' ELSE sms_send_to_guest END`, "", "booking_details_id = $3", 1, [bookedBy, guest, id], tx);

/** The vehicle and driver details went to the booked-by person / the guests: remember the fingerprint; sending again after it changed marks them "updated". */
const markVehicleDetailsSent = (id, { bookedBy, guest, fingerprint }, tx) =>
  f_insert("public.td_booking_details",
    `vd_booked_by_updated = CASE WHEN $1 THEN vd_booked_by_updated OR (vd_booked_by_hash IS NOT NULL AND vd_booked_by_hash <> $3::text) ELSE vd_booked_by_updated END,
     vd_booked_by_hash = CASE WHEN $1 THEN $3::text ELSE vd_booked_by_hash END,
     vd_guest_updated = CASE WHEN $2 THEN vd_guest_updated OR (vd_guest_hash IS NOT NULL AND vd_guest_hash <> $3::text) ELSE vd_guest_updated END,
     vd_guest_hash = CASE WHEN $2 THEN $3::text ELSE vd_guest_hash END`,
    "", "booking_details_id = $4", 1, [bookedBy, guest, fingerprint, id], tx);

module.exports = { guestNamesOf, markVehicleDetailsSent, allotmentContacts, markDetailsSent, notifyFlags, markNotified, list, findOne, findForWrite, dispatchGate, suppliers, groups, cities, vehicleTypes, labels, deleteLabels, setRemarks, setBookingType, allotmentComplete, setStatus, markSlipReceived, markDispatchedAgain, cancel, guestsOf, deleteGuest, forClone, SORTABLE, SEARCHABLE };
