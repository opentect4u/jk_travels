const { f_select, f_insert } = require("./MasterModule");

/**
 * Booking groups (td_booking_group_details). All SQL goes through f_select / f_insert.
 * `scope` = scopeFilter(req, "g.company_details_id"): { sql, params }, the params come first.
 */
const COLS = `g.booking_group_details_id AS id, btrim(g.group_name) AS "groupName", btrim(g.event_name) AS "eventName",
  g.company_details_id AS "branchId", g.company_customer_details_id AS "customerId", g.company_customer_division_details_id AS "divisionId",
  btrim(c.company_name) AS customer, btrim(d.division_name) AS division,
  g.booking_person_details_id AS "personId", g.person_name AS "personName", g.person_phone AS "personPhone", g.person_email AS "personEmail", g.person_external_id AS "personExternalId",
  to_char(g.event_from_date, 'YYYY-MM-DD') AS "fromDate", to_char(g.event_to_date, 'YYYY-MM-DD') AS "toDate", to_char(g.create_date, 'YYYY-MM-DD') AS "createdOn",
  btrim(COALESCE(g.remarks, '')) AS remarks, g.status AS "groupStatus",
  (SELECT count(*)::int FROM public.td_booking_details b WHERE b.booking_group_details_id = g.booking_group_details_id) AS "bookingCount",
  (SELECT count(*)::int FROM public.td_booking_details b WHERE b.booking_group_details_id = g.booking_group_details_id AND b.status <> '8' AND COALESCE(b.cancel, '0') = '0') AS "liveCount"`;
const FROM = `public.td_booking_group_details g
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = g.company_customer_details_id
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = g.company_customer_division_details_id`;

const findOne = async (id, scope, tx) =>
  (await f_select(COLS, FROM, `${scope.sql} AND g.booking_group_details_id = $${scope.params.length + 1} AND g.status IN ('1', '2')`, "", [...scope.params, id], tx)).rows[0] || null;

/** The columns of the table that can be sorted (key -> SQL). */
const SORTABLE = { customer: "lower(btrim(c.company_name))", division: "lower(btrim(d.division_name))", groupName: "lower(btrim(g.group_name))", bookingCount: "bookingCount", createdOn: "g.create_date", id: "g.booking_group_details_id" };
const SEARCHABLE = ["g.group_name", "g.event_name", "g.remarks", "c.company_name", "d.division_name"];

/** One page of the caller's groups created between f.from and f.to. Returns { rows, total }. */
const listPage = async (scope, f, q, tx) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `g.status IN ('1', '2')`, `g.create_date BETWEEN ${add(f.from)}::date AND ${add(f.to)}::date`];
  // each filter takes several values: a group matches when it is any of them (and every filter given must match)
  if (f.customerIds?.length) where.push(`g.company_customer_details_id = ANY(${add(f.customerIds)}::int[])`);
  if (f.divisionIds?.length) where.push(`g.company_customer_division_details_id = ANY(${add(f.divisionIds)}::int[])`);
  if (f.groupIds?.length) where.push(`g.booking_group_details_id = ANY(${add(f.groupIds)}::int[])`);
  const s = q.search(params.length + 1);
  params.push(...s.params);
  where.push(s.sql);
  const order = q.sort === "bookingCount" ? `ORDER BY "bookingCount" ${q.dir}` : q.orderBy;
  const r = await f_select(`${COLS}, COUNT(*) OVER() AS total`, FROM, where.join(" AND "), `${order}, g.booking_group_details_id DESC LIMIT ${add(q.pageSize)} OFFSET ${add(q.offset)}`, params, tx);
  return { rows: r.rows.map(({ total, ...row }) => row), total: r.rows.length ? Number(r.rows[0].total) : 0 };
};

/** Every active group of the caller (id, name, division) for the Group filter of the table. */
const forFilter = async (scope, tx) =>
  (await f_select(`g.booking_group_details_id AS id, btrim(g.group_name) AS label, g.company_customer_division_details_id AS "divisionId"`, "public.td_booking_group_details g", `${scope.sql} AND g.status IN ('1', '2')`, "ORDER BY lower(btrim(g.group_name))", scope.params, tx)).rows;

/** Another active group of this division with the same name (ignoring case)? */
const nameTaken = async (divisionId, name, exceptId = 0, tx) =>
  Boolean((await f_select("1", "public.td_booking_group_details", "company_customer_division_details_id = $1 AND lower(btrim(group_name)) = lower($2) AND status = '1' AND booking_group_details_id <> $3", "LIMIT 1", [divisionId, name, exceptId], tx)).rows[0]);

const insert = async (g, tx) =>
  (await f_insert(null, null, null, "", 0,
    [g.branchId, g.groupName, g.customerId, g.divisionId, g.today, g.remarks, g.personId, g.person.name, g.person.phone, g.person.email, g.person.externalId, g.employeeId], tx,
    `INSERT INTO public.td_booking_group_details (company_details_id, group_name, company_customer_details_id, company_customer_division_details_id, event_from_date, event_to_date, create_date, remarks, status,
        event_name, booking_person_details_id, person_name, person_phone, person_email, person_external_id, created_by)
     VALUES ($1, $2, $3, $4, $5::date, $5::date, $5::date, $6, '1', '', $7, $8, $9, $10, $11, $12) RETURNING booking_group_details_id`)).rows[0].booking_group_details_id;

/** The event dates follow the bookings of the group: the earliest start and the latest end. */
const refreshDates = (id, tx) =>
  f_insert(null, null, null, "", 0, [id], tx,
    `UPDATE public.td_booking_group_details g SET event_from_date = COALESCE(m.a, g.event_from_date), event_to_date = COALESCE(m.b, g.event_to_date)
       FROM (SELECT min(start_date) AS a, max(end_date) AS b FROM public.td_booking_details WHERE booking_group_details_id = $1) m
      WHERE g.booking_group_details_id = $1`);

/** Edit group info: name, remarks and the booking person (the person fields are copies on the group). */
const update = (id, g, tx) =>
  f_insert(null, null, null, "", 0, [id, g.groupName, g.remarks, g.personId, g.person.name, g.person.phone, g.person.email, g.person.externalId], tx,
    `UPDATE public.td_booking_group_details SET group_name = $2, remarks = $3, booking_person_details_id = $4, person_name = $5, person_phone = $6, person_email = $7, person_external_id = $8
      WHERE booking_group_details_id = $1`);

const BOOKING_COLS = `b.booking_details_id AS id, b.booking_no AS "bookingNo", b.status, COALESCE(b.cancel, '0') AS cancel, to_char(b.start_date, 'YYYY-MM-DD') AS "startDate", to_char(b.end_date, 'YYYY-MM-DD') AS "endDate",
  btrim(ci.city) AS city, COALESCE((SELECT string_agg(p.name, ', ' ORDER BY p.booking_passengers_details_id) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = b.booking_details_id), '') AS guests`;
const BOOKING_FROM = `public.td_booking_details b LEFT JOIN public.md_city ci ON ci.city_id = b.city_id`;

/** The bookings of a group, oldest date first. */
const bookingsOf = async (groupId, tx) =>
  (await f_select(BOOKING_COLS, BOOKING_FROM, "b.booking_group_details_id = $1", "ORDER BY b.start_date, b.booking_details_id", [groupId], tx)).rows;

/** Live bookings of the division that belong to no group, matching `q` (booking no. or guest): what can still be added to a group. */
const candidates = async (divisionId, q, limit, tx) => {
  const params = [divisionId];
  let extra = "";
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    extra = " AND (b.booking_no ILIKE $2 OR EXISTS (SELECT 1 FROM public.td_booking_passengers_details p WHERE p.booking_details_id = b.booking_details_id AND p.name ILIKE $2))";
  }
  return (await f_select(BOOKING_COLS, BOOKING_FROM,
    `b.company_customer_division_details_id = $1 AND COALESCE(b.booking_group_details_id, 0) = 0 AND b.status <> '8' AND COALESCE(b.cancel, '0') = '0'${extra}`,
    `ORDER BY b.start_date DESC, b.booking_details_id DESC LIMIT ${Number(limit)}`, params, tx)).rows;
};

/** Which of these booking ids are in this group (to remove) / still free and of this division (to add). */
const idsInGroup = async (groupId, ids, tx) =>
  (await f_select("b.booking_details_id AS id", "public.td_booking_details b", "b.booking_group_details_id = $1 AND b.booking_details_id = ANY($2::int[])", "", [groupId, ids], tx)).rows.map((r) => r.id);
const idsFree = async (divisionId, ids, tx) =>
  (await f_select("b.booking_details_id AS id", "public.td_booking_details b", "b.company_customer_division_details_id = $1 AND COALESCE(b.booking_group_details_id, 0) = 0 AND b.status <> '8' AND COALESCE(b.cancel, '0') = '0' AND b.booking_details_id = ANY($2::int[])", "", [divisionId, ids], tx)).rows.map((r) => r.id);
/** groupId 0 = no group. */
const setGroupOf = (ids, groupId, tx) =>
  f_insert("public.td_booking_details", "booking_group_details_id = $1", "", "booking_details_id = ANY($2::int[])", 1, [groupId, ids], tx);

/** The group's bookings that are not cancelled: { id, status }. */
const liveBookings = async (groupId, tx) =>
  (await f_select("b.booking_details_id AS id, b.status", "public.td_booking_details b", "b.booking_group_details_id = $1 AND b.status <> '8' AND COALESCE(b.cancel, '0') = '0'", "ORDER BY b.booking_details_id", [groupId], tx)).rows;

/** Group status: '1' active, '2' cancelled (the group stays in the list, read-only). */
const setStatus = (id, status, tx) => f_insert("public.td_booking_group_details", "status = $1", "", "booking_group_details_id = $2", 1, [status, id], tx);
/** Every booking of the group becomes an individual booking again (no group). */
const detachAll = (groupId, tx) => f_insert("public.td_booking_details", "booking_group_details_id = 0", "", "booking_group_details_id = $1", 1, [groupId], tx);

/**
 * The group's bookings that can still be sent to a supplier (Booked, confirmed, not cancelled), with everything the supplier needs; `others` = the other bookings of
 * the group that are not cancelled (already allotted / dispatched / unconfirmed): they are not part of this list.
 */
const supplierRows = async (groupId, tx) => {
  const rows = (await f_select(
    `b.booking_details_id AS id, b.booking_no AS "bookingNo", to_char(b.start_date, 'YYYY-MM-DD') AS "startDate", to_char(b.end_date, 'YYYY-MM-DD') AS "endDate",
     btrim(rt.reporting_time) AS "reportingTime", btrim(ci.city) AS city, btrim(vt.vehicle_type) AS "vehicleType",
     COALESCE((SELECT string_agg(p.name || CASE WHEN btrim(COALESCE(p.contact_no, '')) <> '' THEN ' (' || btrim(p.contact_no) || ')' ELSE '' END, ', ' ORDER BY p.booking_passengers_details_id)
                 FROM public.td_booking_passengers_details p WHERE p.booking_details_id = b.booking_details_id), '') AS guests,
     COALESCE(b.reporting_address, '') AS "reportingAddress", COALESCE(b.drop_address, '') AS "dropAddress", COALESCE(b.flight_train_number, '') AS flight, COALESCE(b.remarks, '') AS remarks`,
    `public.td_booking_details b LEFT JOIN public.md_reporting_time rt ON rt.reporting_time_id = b.reporting_time_id LEFT JOIN public.md_city ci ON ci.city_id = b.city_id LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = b.vehicle_type_id`,
    "b.booking_group_details_id = $1 AND b.status = '2' AND b.booking_type = '1' AND COALESCE(b.cancel, '0') = '0'", "ORDER BY b.start_date, b.booking_details_id", [groupId], tx)).rows;
  const others = Number((await f_select("count(*)::int AS n", "public.td_booking_details b", "b.booking_group_details_id = $1 AND b.status <> '8' AND COALESCE(b.cancel, '0') = '0' AND NOT (b.status = '2' AND b.booking_type = '1')", "", [groupId], tx)).rows[0].n);
  return { rows, others };
};

const insertActivity = (groupId, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [groupId, text, employeeId], tx,
    `INSERT INTO public.td_booking_group_activity_details (booking_group_details_id, booking_group_activity, employee_details_id, activity_date_time, entry_date) VALUES ($1, $2, $3, now(), CURRENT_DATE)`);

module.exports = { findOne, listPage, forFilter, setStatus, detachAll, supplierRows, SORTABLE, SEARCHABLE, nameTaken, insert, update, bookingsOf, candidates, idsInGroup, idsFree, setGroupOf, liveBookings, refreshDates, insertActivity };
