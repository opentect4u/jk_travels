const { f_select, f_insert } = require("./MasterModule");

// ---- dropdown data -------------------------------------------------------------------------------------------------------------

/** Active divisions (of active customers) the user may book for. The customer list of the screen is made from these. */
const divisionOptions = async (scope, tx) =>
  (await f_select(
    `d.company_customer_division_details_id AS id, btrim(d.division_name) AS name, c.company_customer_details_id AS "customerId", btrim(c.company_name) AS "customerName",
     d.company_details_id AS "branchId", cb.company_name AS "branchName"`,
    `public.md_company_customer_division_details d
       JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id
       LEFT JOIN public.md_company_details cb ON cb.company_details_id = d.company_details_id`,
    `${scope.sql} AND d.status = '1' AND c.status = '1' AND d.company_details_id > 0`,
    "ORDER BY lower(btrim(c.company_name)), lower(btrim(d.division_name))", scope.params, tx)).rows;

/** One division the user may book for (null when unknown / out of scope). */
const findDivision = async (id, scope, tx) =>
  (await f_select(
    `d.company_customer_division_details_id AS id, d.company_customer_details_id AS "customerId", d.company_details_id AS "branchId", (SELECT btrim(b.company_code) FROM public.md_company_details b WHERE b.company_details_id = d.company_details_id) AS "branchCode", (d.status = '1' AND c.status = '1') AS active`,
    `public.md_company_customer_division_details d JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id`,
    `d.company_customer_division_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Times sorted by the clock (the legacy ids are not in clock order). */
const lookups = async (tx) => {
  const one = (select, table, whr, order) => f_select(select, table, whr, order, [], tx).then((r) => r.rows);
  const [reportingTimes, dropTimes, garageTimes, cities, vehicleTypes, dutyTypes, labels] = await Promise.all([
    one("reporting_time_id AS id, reporting_time AS label", "public.md_reporting_time", "", "ORDER BY reporting_time"),
    one("esimate_drop_time_id AS id, esimate_drop_time AS label", "public.md_esimate_drop_time", "", "ORDER BY esimate_drop_time"),
    one("garage_before_time_id AS id, btrim(garage_before_time) AS label, COALESCE(NULLIF(minute, '')::int, 0) AS minutes", "public.md_garage_before_time", "", "ORDER BY minute::int"),
    one("city_id AS id, btrim(city) AS label", "public.md_city", "status = '1'", "ORDER BY lower(btrim(city))"),
    one("vehicle_type_id AS id, btrim(vehicle_type) AS label", "public.md_vehicle_type", "status = '1'", "ORDER BY lower(btrim(vehicle_type))"),
    one(`duty_type_details_id AS id, btrim(duty_type_details) AS label, duty_type_category_id AS "categoryId", COALESCE(min_hr, 0) AS "minHr", COALESCE(min_km, 0) AS "minKm"`, "public.md_duty_type_details", "status = '1'", "ORDER BY duty_type_category_id, duty_type_details_id"),
    one("labels_details_id AS id, btrim(labels_details) AS label", "public.md_labels_details", "status = '1'", "ORDER BY lower(btrim(labels_details))"),
  ]);
  return { reportingTimes, dropTimes, garageTimes, cities, vehicleTypes, dutyTypes, labels };
};

// ---- rates -----------------------------------------------------------------------------------------------------------------------

/** The agreement of the division that runs on `date` (the newest when old data has two). */
const agreementOn = async (divisionId, date, tx) =>
  (await f_select(`division_car_rate_agreement_id AS id, to_char(from_date, 'YYYY-MM-DD') AS "fromDate", to_char(to_date, 'YYYY-MM-DD') AS "toDate"`,
    "public.md_division_car_rate_agreement", "company_customer_division_details_id = $1 AND from_date <= $2 AND to_date >= $2",
    "ORDER BY division_car_rate_agreement_id DESC LIMIT 1", [divisionId, date], tx)).rows[0] || null;

/** Every city > vehicle type > duty type that has an APPLICABLE rate in the agreement (flat rows; the service nests them). */
const rateTreeRows = async (agreementId, tx) =>
  (await f_select(
    `ci.city_id AS "cityId", btrim(ci.city) AS city, rd.vehicle_type_id AS "vehicleTypeId", btrim(vt.vehicle_type) AS vehicle,
     ch.duty_type_details_id AS "dutyTypeId", btrim(dt.duty_type_details) AS duty, dt.duty_type_category_id AS "categoryId"`,
    `public.md_division_car_rate_details rd
       JOIN public.md_division_car_rate_chart_details ch ON ch.division_car_rate_details_id = rd.division_car_rate_details_id
       JOIN public.md_city ci ON (ci.city_id = rd.city_id OR rd.city_id = 0) AND ci.status = '1'   -- a rate set saved for "All cities" (city_id 0) applies to every active city
       JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = rd.vehicle_type_id AND vt.status = '1'
       JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = ch.duty_type_details_id AND dt.status = '1'`,
    "rd.division_car_rate_agreement_id = $1 AND ch.status = '1'",
    "ORDER BY lower(btrim(ci.city)), lower(btrim(vt.vehicle_type)), dt.duty_type_category_id, dt.duty_type_details_id", [agreementId], tx)).rows;

/** Vehicle type + duty type pairs that have an APPLICABLE (status 1) rate in the agreement for the city (or "all cities"). */
const applicableChoices = async (agreementId, cityId, tx) =>
  (await f_select(`DISTINCT rd.vehicle_type_id AS "vehicleTypeId", ch.duty_type_details_id AS "dutyTypeId"`,
    `public.md_division_car_rate_details rd JOIN public.md_division_car_rate_chart_details ch ON ch.division_car_rate_details_id = rd.division_car_rate_details_id`,
    "rd.division_car_rate_agreement_id = $1 AND rd.city_id IN ($2, 0) AND ch.status = '1'", "", [agreementId, cityId], tx)).rows;

/** The price of one city + vehicle type + duty type inside an agreement, with the allowances of its rate set (null when none / not applicable). */
const rateFor = async (agreementId, cityId, vehicleTypeId, dutyTypeId, tx) =>
  (await f_select(
    `COALESCE(ch.min_hr, 0) AS "minHr", COALESCE(ch.min_km, 0) AS "minKm", COALESCE(ch.basic_rate, 0) AS "basicRate", COALESCE(ch.extra_hr_rate, 0) AS "extraHrRate", COALESCE(ch.extra_km_rate, 0) AS "extraKmRate",
     ch.next_move_km AS "nextMoveKm", ch.next_move_hr AS "nextMoveHr", ch.next_move AS "nextMove",
     rd.over_time_per_hour AS "overTimePerHour", rd.outstation_allowance AS "outstationAllowance", rd.outstation_overnight_allowance AS "outstationOvernightAllowance",
     rd.sunday_allowance AS "sundayAllowance", rd.early_start_allowance AS "earlyStartAllowance", to_char(rd.early_start_time, 'HH24:MI:SS') AS "earlyStartTime",
     rd.night_allowance AS "nightAllowance", to_char(rd.night_allowance_time, 'HH24:MI:SS') AS "nightAllowanceTime", rd.extra_duty_allowance AS "extraDutyAllowance", rd.driver_daily_allowance AS "driverDailyAllowance"`,
    `public.md_division_car_rate_details rd JOIN public.md_division_car_rate_chart_details ch ON ch.division_car_rate_details_id = rd.division_car_rate_details_id`,
    "rd.division_car_rate_agreement_id = $1 AND rd.city_id IN ($2, 0) AND rd.vehicle_type_id = $3 AND ch.duty_type_details_id = $4 AND ch.status = '1'",
    "ORDER BY rd.city_id DESC, ch.division_car_rate_chart_details_id DESC LIMIT 1", [agreementId, cityId, vehicleTypeId, dutyTypeId], tx)).rows[0] || null;

const dutyType = async (id, tx) =>
  (await f_select(`duty_type_details_id AS id, duty_type_category_id AS "categoryId", COALESCE(min_hr, 0) AS "minHr", COALESCE(min_km, 0) AS "minKm"`, "public.md_duty_type_details", "duty_type_details_id = $1 AND status = '1'", "", [id], tx)).rows[0] || null;

/** Bookings of the division on the same city and dates (one per [start, end] pair of `days`, not cancelled) that carry one of the guests (same name + phone). */
const duplicateBookings = async (divisionId, cityId, days, guests, tx) =>
  (await f_select(
    `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", to_char(bd.start_date, 'YYYY-MM-DD') AS "startDate", to_char(bd.end_date, 'YYYY-MM-DD') AS "endDate", btrim(p.name) AS "guestName", p.contact_no AS "guestPhone"`,
    `public.td_booking_details bd JOIN public.td_booking_passengers_details p ON p.booking_details_id = bd.booking_details_id`,
    `bd.company_customer_division_details_id = $1 AND bd.city_id = $2 AND COALESCE(bd.cancel, '0') = '0' AND bd.status <> '8'
     AND (bd.start_date, bd.end_date) IN (SELECT s::date, e::date FROM unnest($3::text[], $4::text[]) AS t(s, e))
     AND EXISTS (SELECT 1 FROM unnest($5::text[], $6::text[]) AS g(n, ph) WHERE lower(btrim(p.name)) = g.n AND btrim(p.contact_no) = g.ph)`,
    "ORDER BY bd.booking_details_id DESC LIMIT 5",
    [divisionId, cityId, days.map((d) => d.start), days.map((d) => d.end), guests.map((g) => g.name.trim().toLowerCase()), guests.map((g) => g.phone.trim())], tx)).rows;

// ---- people (booking persons) and guests ----------------------------------------------------------------------------------------

/** Active people of a division whose name contains `q` (everybody when q is empty). strpos() instead of LIKE, so typed % and _ are plain text. */
const searchPeople = async (divisionId, q, limit, tx) =>
  (await f_select(`booking_person_details_id AS id, btrim(name) AS name, contact_no AS phone, email`, "public.md_booking_person_details",
    "company_customer_division_details_id = $1 AND status = '1' AND ($2 = '' OR strpos(lower(name), lower($2)) > 0)",
    "ORDER BY lower(btrim(name)), booking_person_details_id LIMIT $3", [divisionId, q, limit], tx)).rows;

const searchGuests = async (division, q, limit, tx) =>
  (await f_select(`booking_passengers_master_details_id AS id, btrim(name) AS name, contact_no AS phone, email`, "public.md_booking_passengers_master_details",
    "company_customer_details_id = $1 AND company_customer_division_details_id = $2 AND status = '1' AND ($3 = '' OR strpos(lower(name), lower($3)) > 0)",
    "ORDER BY lower(btrim(name)), booking_passengers_master_details_id LIMIT $4", [division.customerId, division.id, q, limit], tx)).rows;

/** Who already uses this phone number: kind "person" = booking persons of the division, "guest" = guests of the customer + division. `exceptId` = the one being edited. */
const phoneUsers = async (kind, division, phone, exceptId, tx) =>
  kind === "person"
    ? (await f_select("booking_person_details_id AS id, btrim(name) AS name", "public.md_booking_person_details",
        "company_customer_division_details_id = $1 AND contact_no = $2 AND booking_person_details_id <> $3", "ORDER BY booking_person_details_id LIMIT 3", [division.id, phone, exceptId], tx)).rows
    : (await f_select("booking_passengers_master_details_id AS id, btrim(name) AS name", "public.md_booking_passengers_master_details",
        "company_customer_details_id = $1 AND company_customer_division_details_id = $2 AND contact_no = $3 AND booking_passengers_master_details_id <> $4",
        "ORDER BY booking_passengers_master_details_id LIMIT 3", [division.customerId, division.id, phone, exceptId], tx)).rows;

/**
 * Addresses the given guests (master ids of a division) were booked with before, newest first, each address once. `column` = reporting_address | drop_address.
 * Sources: the guest master row and every earlier booking of those guests in the division.
 */
const guestAddresses = async (division, guestIds, column, limit, tx) =>
  (await f_select("a.address", `(
      SELECT btrim(m.${column}) AS address, 0 AS ord FROM public.md_booking_passengers_master_details m
        WHERE m.booking_passengers_master_details_id = ANY($1::int[]) AND m.company_customer_division_details_id = $2
      UNION ALL
      SELECT btrim(b.${column}), b.booking_details_id FROM public.td_booking_details b
        JOIN public.td_booking_passengers_details p ON p.booking_details_id = b.booking_details_id
        WHERE p.booking_passengers_master_details_id = ANY($1::int[]) AND b.company_customer_division_details_id = $2
    ) a`, "a.address <> ''", "GROUP BY a.address ORDER BY max(a.ord) DESC, a.address LIMIT $3", [guestIds, division.id, limit], tx)).rows.map((r) => r.address);

const personById = async (divisionId, id, tx) =>
  (await f_select("booking_person_details_id AS id, btrim(name) AS name, contact_no AS phone, email", "public.md_booking_person_details",
    "booking_person_details_id = $1 AND company_customer_division_details_id = $2 AND status = '1'", "", [id, divisionId], tx)).rows[0] || null;

const personByNamePhone = async (divisionId, name, phone, tx) =>
  (await f_select("booking_person_details_id AS id, btrim(name) AS name, contact_no AS phone, email", "public.md_booking_person_details",
    "company_customer_division_details_id = $1 AND lower(btrim(name)) = lower($2) AND contact_no = $3", "ORDER BY booking_person_details_id LIMIT 1", [divisionId, name, phone], tx)).rows[0] || null;

/** Only the phone number and email of a person change from the booking screen (name, division and active flag stay as they are). */
const updatePersonContact = (id, phone, email, tx) =>
  f_insert("public.md_booking_person_details", "contact_no = $1, email = $2", "", "booking_person_details_id = $3", 1, [phone, email, id], tx);

const guestById = async (division, id, tx) =>
  (await f_select("booking_passengers_master_details_id AS id, btrim(name) AS name, contact_no AS phone, email", "public.md_booking_passengers_master_details",
    "booking_passengers_master_details_id = $1 AND company_customer_details_id = $2 AND company_customer_division_details_id = $3 AND status = '1'", "", [id, division.customerId, division.id], tx)).rows[0] || null;

const guestByNamePhone = async (division, name, phone, tx) =>
  (await f_select("booking_passengers_master_details_id AS id, btrim(name) AS name, contact_no AS phone, email", "public.md_booking_passengers_master_details",
    "company_customer_details_id = $1 AND company_customer_division_details_id = $2 AND lower(btrim(name)) = lower($3) AND contact_no = $4",
    "ORDER BY booking_passengers_master_details_id LIMIT 1", [division.customerId, division.id, name, phone], tx)).rows[0] || null;

const updateGuestContact = (id, phone, email, tx) =>
  f_insert("public.md_booking_passengers_master_details", "contact_no = $1, email = $2", "", "booking_passengers_master_details_id = $3", 1, [phone, email, id], tx);

/** A guest met for the first time is added to the division's guest master (with the addresses of this booking, as the old app did). */
const insertGuest = async (division, g, reportingAddress, dropAddress, tx) =>
  (await f_insert(null, null, null, "", 0, [division.branchId, division.customerId, division.id, g.name, g.phone, g.email, reportingAddress, dropAddress], tx,
    `INSERT INTO public.md_booking_passengers_master_details
       (company_details_id, company_customer_details_id, company_customer_division_details_id, name, contact_no, contact_no2, email, reporting_address, drop_address, status)
     VALUES ($1, $2, $3, $4, $5, '', $6, $7, $8, '1') RETURNING booking_passengers_master_details_id`)).rows[0].booking_passengers_master_details_id;

// ---- the booking itself -------------------------------------------------------------------------------------------------------------

/** Last running number of a branch + financial year (booking numbers JK + branch code + month + year code + 6 digits; the old JK + date numbers are not counted). Locks that sequence until the transaction ends, so two people saving at once never get the same number. */
async function lastSequence(branchId, branchCode, financialYear, tx) {
  await f_select("pg_advisory_xact_lock(7001, $1)", null, "", "", [branchId], tx);
  return (await f_select("COALESCE(MAX(right(booking_no, 6)::int), 0) AS n", "public.td_booking_details",
    "company_details_id = $1 AND financial_year = $2 AND booking_no ~ $3", "", [branchId, financialYear, `^JK${branchCode.replace(/[^A-Za-z0-9]/g, "")}[0-9]{2}${financialYear}[0-9]{6}$`], tx)).rows[0].n;
}

/** `row` = { column: value } of td_booking_details (columns with a database default are left out). */
async function insertBooking(row, tx) {
  const cols = Object.keys(row);
  const r = await f_insert(null, null, null, "", 0, Object.values(row), tx,
    `INSERT INTO public.td_booking_details (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING booking_details_id`);
  return r.rows[0].booking_details_id;
}

const insertPassenger = (bookingId, masterId, g, tx) =>
  f_insert(null, null, null, "", 0, [masterId, bookingId, g.name, g.phone, g.email, g.externalId], tx,
    `INSERT INTO public.td_booking_passengers_details (booking_passengers_master_details_id, booking_details_id, name, contact_no, contact_no2, email, guest_id) VALUES ($1, $2, $3, $4, '', $5, $6)`);

const insertLabel = (bookingId, labelId, tx) =>
  f_insert(null, null, null, "", 0, [bookingId, labelId], tx, `INSERT INTO public.td_booking_labels_details (booking_details_id, labels_details_id) VALUES ($1, $2)`);

const insertActivity = (bookingId, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [bookingId, text, employeeId], tx,
    `INSERT INTO public.td_booking_activity (booking_details_id, booking_activity, employee_details_id, activity_date_time, entry_date) VALUES ($1, $2, $3, now(), CURRENT_DATE)`);

/** A booking the caller may see (by its own branch), for the documents. `createdRecently` = made by this employee within the last `minutes`. */
const findForDocuments = async (id, scope, employeeId, minutes, tx) =>
  (await f_select(
    `b.booking_details_id AS id, b.booking_no AS "bookingNo",
     (b.create_by = $${scope.params.length + 2} AND b.create_at >= (CURRENT_TIMESTAMP - make_interval(mins => $${scope.params.length + 3}))) AS "createdRecently"`,
    "public.td_booking_details b", `b.booking_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id, employeeId ?? 0, minutes], tx)).rows[0] || null;

module.exports = {
  divisionOptions, findDivision, guestAddresses, lookups, agreementOn, rateTreeRows, applicableChoices, rateFor, dutyType, duplicateBookings,
  searchPeople, searchGuests, phoneUsers, personById, personByNamePhone, updatePersonContact, guestById, guestByNamePhone, updateGuestContact, insertGuest,
  lastSequence, insertBooking, insertPassenger, insertLabel, insertActivity, findForDocuments,
};
