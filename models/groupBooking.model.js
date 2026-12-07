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
  (SELECT count(*)::int FROM public.td_booking_details b WHERE b.booking_group_details_id = g.booking_group_details_id) AS "bookingCount"`;
const FROM = `public.td_booking_group_details g
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = g.company_customer_details_id
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = g.company_customer_division_details_id`;

const findOne = async (id, scope, tx) =>
  (await f_select(COLS, FROM, `${scope.sql} AND g.booking_group_details_id = $${scope.params.length + 1} AND g.status = '1'`, "", [...scope.params, id], tx)).rows[0] || null;

/** The newest groups of the caller's scope; `q` matches the group, event, customer or division name. */
const list = async (scope, q, limit, tx) => {
  const n = scope.params.length;
  const hasQ = Boolean(q);
  return (await f_select(COLS, FROM,
    `${scope.sql} AND g.status = '1'${hasQ ? ` AND (g.group_name ILIKE $${n + 1} OR g.event_name ILIKE $${n + 1} OR c.company_name ILIKE $${n + 1} OR d.division_name ILIKE $${n + 1})` : ""}`,
    `ORDER BY g.booking_group_details_id DESC LIMIT ${Number(limit)}`, hasQ ? [...scope.params, `%${q.replace(/[%_\\]/g, "\\$&")}%`] : scope.params, tx)).rows;
};

/** Another active group of this division with the same name (ignoring case)? */
const nameTaken = async (divisionId, name, tx) =>
  Boolean((await f_select("1", "public.td_booking_group_details", "company_customer_division_details_id = $1 AND lower(btrim(group_name)) = lower($2) AND status = '1'", "LIMIT 1", [divisionId, name], tx)).rows[0]);

const insert = async (g, tx) =>
  (await f_insert(null, null, null, "", 0,
    [g.branchId, g.groupName, g.customerId, g.divisionId, g.today, g.eventName, g.personId, g.person.name, g.person.phone, g.person.email, g.person.externalId, g.employeeId], tx,
    `INSERT INTO public.td_booking_group_details (company_details_id, group_name, company_customer_details_id, company_customer_division_details_id, event_from_date, event_to_date, create_date, remarks, status,
        event_name, booking_person_details_id, person_name, person_phone, person_email, person_external_id, created_by)
     VALUES ($1, $2, $3, $4, $5::date, $5::date, $5::date, '', '1', $6, $7, $8, $9, $10, $11, $12) RETURNING booking_group_details_id`)).rows[0].booking_group_details_id;

/** The event dates follow the bookings of the group: the earliest start and the latest end. */
const refreshDates = (id, tx) =>
  f_insert(null, null, null, "", 0, [id], tx,
    `UPDATE public.td_booking_group_details g SET event_from_date = COALESCE(m.a, g.event_from_date), event_to_date = COALESCE(m.b, g.event_to_date)
       FROM (SELECT min(start_date) AS a, max(end_date) AS b FROM public.td_booking_details WHERE booking_group_details_id = $1) m
      WHERE g.booking_group_details_id = $1`);

const insertActivity = (groupId, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [groupId, text, employeeId], tx,
    `INSERT INTO public.td_booking_group_activity_details (booking_group_details_id, booking_group_activity, employee_details_id, activity_date_time, entry_date) VALUES ($1, $2, $3, now(), CURRENT_DATE)`);

module.exports = { findOne, list, nameTaken, insert, refreshDates, insertActivity };
