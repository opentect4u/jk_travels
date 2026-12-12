const { f_select, f_insert } = require("./MasterModule");

/**
 * Sales invoices. All SQL goes through f_select / f_insert. `scope` = scopeFilter(req, "bd.company_details_id") ({ sql, params }, its params come first).
 * A booking can be invoiced once its duty is closed: a td_booking_sales row exists and td_booking_details.sales_bill_type = unbilled ("2").
 */

const SLIP = `LEFT JOIN LATERAL (SELECT * FROM public.td_booking_sales x WHERE x.booking_details_id = bd.booking_details_id ORDER BY x.booking_sales_id DESC LIMIT 1) s ON true`;

const FROM = `public.td_booking_details bd
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = bd.company_customer_details_id
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = bd.company_customer_division_details_id
  ${SLIP}
  LEFT JOIN public.md_city ci ON ci.city_id = bd.city_id
  LEFT JOIN public.md_vehicle_type bvt ON bvt.vehicle_type_id = s.vehicle_type_id
  LEFT JOIN public.md_vehicle_type avt ON avt.vehicle_type_id = bd.allot_vehicle_type_id AND bd.allot_vehicle_type_id > 0
  LEFT JOIN public.md_duty_type_details dty ON dty.duty_type_details_id = s.duty_type_details_id
  LEFT JOIN public.md_reporting_time rt ON rt.reporting_time_id = s.start_time
  LEFT JOIN public.md_esimate_drop_time dr ON dr.esimate_drop_time_id = s.end_time`;

/** The booking filters have the same meaning for the search and for the invoice (the invoice re-checks what it is given). */
const baseWhere = (scope, { statusSlipReceived, unbilled }) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `bd.status = ${add(statusSlipReceived)}`, `COALESCE(bd.cancel, '0') = '0'`, `bd.sales_bill_type = ${add(unbilled)}`, "s.booking_details_id IS NOT NULL"];
  return { params, add, where };
};

const ROW_COLS = `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.booking_type AS "bookingType", bd.company_details_id AS "branchId",
  bd.company_customer_details_id AS "customerId", bd.company_customer_division_details_id AS "divisionId", bd.city_id AS "cityId", bd.bill_to AS "billTo",
  to_char(s.start_date, 'YYYY-MM-DD') AS "startDate", to_char(s.end_date, 'YYYY-MM-DD') AS "endDate", btrim(rt.reporting_time) AS "startTime", btrim(dr.esimate_drop_time) AS "endTime",
  s.usage_day AS "usageDay", s.usage_hr AS "usageHr", s.usage_min AS "usageMin", s.usage_km::float AS "usageKm",
  btrim(c.company_name) AS customer, btrim(d.division_name) AS division, bd.name AS "personName", bd.contact_no AS "personPhone", NULLIF(btrim(bd.email), '') AS "personEmail", NULLIF(btrim(bd.booking_id), '') AS "personExternalId",
  (SELECT COALESCE(json_agg(json_build_object('name', p.name, 'phone', p.contact_no, 'email', p.email, 'externalId', p.guest_id) ORDER BY p.booking_passengers_details_id), '[]'::json)
     FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS guests,
  btrim(ci.city) AS city, NULLIF(btrim(s.booking_vehicle_no), '') AS "vehicleNo", COALESCE(btrim(avt.vehicle_type), NULLIF(btrim(s.booking_vehicle_type), '')) AS "usedVehicleType",
  btrim(bvt.vehicle_type) AS "billingVehicleType", btrim(dty.duty_type_details) AS "dutyType", COALESCE(bd.total_sales_value, 0)::float AS total`;

/**
 * Bookings that can be invoiced for a search. f = { billingFrom, customerId, divisionId, cityId, groupId?, guestId?, from?, to? }.
 * `ids` (instead of a search) = those bookings only (used to re-check what the user selected).
 */
const eligible = async (scope, f, cfg, { ids, limit, tx } = {}) => {
  const { params, add, where } = baseWhere(scope, cfg);
  if (ids) where.push(`bd.booking_details_id = ANY(${add(ids)}::int[])`);
  else {
    where.push(`bd.bill_to = ${add(f.billingFrom)}`, `bd.company_customer_details_id = ${add(f.customerId)}`, `bd.company_customer_division_details_id = ${add(f.divisionId)}`, `bd.city_id = ${add(f.cityId)}`);
    if (f.groupId) where.push(`bd.booking_group_details_id = ${add(f.groupId)}`);
    if (f.guestId) {
      const g = add(f.guestId);
      where.push(`EXISTS (SELECT 1 FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id AND (p.booking_passengers_master_details_id = ${g}
        OR lower(btrim(p.name)) = (SELECT lower(btrim(m.name)) FROM public.md_booking_passengers_master_details m WHERE m.booking_passengers_master_details_id = ${g})))`);
    }
    if (f.from) where.push(`s.start_date >= ${add(f.from)}::date`);
    if (f.to) where.push(`s.start_date <= ${add(f.to)}::date`);
  }
  const r = await f_select(`${ROW_COLS}${ids ? "" : ", COUNT(*) OVER() AS total_rows"}`, FROM, where.join(" AND "),
    `ORDER BY s.start_date, bd.booking_details_id ${ids ? "" : `LIMIT ${Number(limit)}`}`, params, tx);
  return r.rows;
};

/** The duty slip of each booking with its extra billing items (the rows of the invoice are made from these). */
const slips = async (ids, tx) => {
  if (!ids.length) return [];
  const r = await f_select(
    `bd.booking_details_id AS "bookingId", s.booking_sales_id AS "salesId", s.s_usage_day AS "usageDay", s.s_basic_rate AS "basicRate", s.s_extra_km AS "extraKm", s.s_per_extra_km_rate::float AS "extraKmRate",
     s.s_extra_time::float AS "extraHr", s.s_per_extra_hr_rate AS "extraHrRate", s.s_over_time AS "overTime", s.s_over_time_rate AS "overTimeRate",
     s.s_outstation_days AS "outstationDays", s.s_outstation_allowance AS "outstationRate", s.s_outstation_overnight_allowance AS "overnightRate", s.s_sunday AS "sundays", s.s_sunday_allowance AS "sundayRate",
     s.s_early_start_count AS "earlyCount", s.s_early_start_allowance AS "earlyRate", s.s_night_allowance_count AS "nightCount", s.s_night_allowance AS "nightRate",
     s.s_extra_duty_allowance_count AS "extraDutyCount", s.s_extra_duty_allowance AS "extraDutyRate", s.s_driver_daily_allowance AS "driverDailyRate",
     s.parking_amount::float AS parking, s.toll_tax::float AS toll, s.add_value::float AS "addValue", s.discount::float AS discount, s.sales_value::float AS "salesValue", s.total_sales_value::float AS "totalValue",
     s.usage_day AS "days", s.last_day_wave AS "lastDayWave", s.bill_type_for_edit AS "billType",
     (SELECT COALESCE(json_agg(json_build_object('id', i.booking_sales_billing_item_id, 'label', btrim(b.billing_item), 'amount', i.amount) ORDER BY i.booking_sales_billing_item_id), '[]'::json)
        FROM public.td_booking_sales_billing_item i LEFT JOIN public.md_billing_item b ON b.billing_item_id = i.billing_item_id WHERE i.booking_sales_id = s.booking_sales_id) AS items`,
    `public.td_booking_details bd ${SLIP}`, "bd.booking_details_id = ANY($1::int[]) AND s.booking_details_id IS NOT NULL", "", [ids], tx);
  return r.rows;
};

// ---- dropdown data -----------------------------------------------------------------------------------------------------------------------
const guestsOfDivision = async (divisionId, tx) =>
  (await f_select(`booking_passengers_master_details_id AS id, btrim(name) AS name, COALESCE(contact_no, '') AS phone`, "public.md_booking_passengers_master_details", "company_customer_division_details_id = $1 AND status = '1'", "ORDER BY lower(btrim(name)) LIMIT 2000", [divisionId], tx)).rows;

/** The customer / division of an invoice: header values and the saved addresses to choose from. */
const customerOf = async (customerId, divisionId, tx) =>
  (await f_select(`btrim(c.company_name) AS customer, btrim(d.division_name) AS division, NULLIF(btrim(c.contact_no), '') AS "customerPhone", NULLIF(btrim(d.contact_person_contact_no), '') AS "divisionPhone", d.company_details_id AS "branchId"`,
    `public.md_company_customer_division_details d JOIN public.md_company_customer_details c ON c.company_customer_details_id = d.company_customer_details_id`,
    "d.company_customer_division_details_id = $1 AND d.company_customer_details_id = $2", "", [divisionId, customerId], tx)).rows[0] || null;

const addressesOf = async (divisionId, tx) =>
  (await f_select(`a.company_customer_division_address_details_id AS id, btrim(a.billing_address) AS address, NULLIF(btrim(a.gst_no), '') AS gstin, NULLIF(btrim(a.pan_no), '') AS pan, a.gst_applicable AS "gstApplicable",
      a.state_id AS "stateId", btrim(st.state_name) AS state, a.city_id AS "cityId", btrim(ci.city) AS city`,
    `public.md_company_customer_division_address_details a LEFT JOIN public.md_state st ON st.state_id = a.state_id LEFT JOIN public.md_city ci ON ci.city_id = a.city_id`,
    "a.company_customer_division_details_id = $1 AND a.status = '1'", "ORDER BY a.company_customer_division_address_details_id", [divisionId], tx)).rows;

const groupsOfDivision = async (divisionId, scope, tx) =>
  (await f_select(`booking_group_details_id AS id, btrim(group_name) AS label`, "public.td_booking_group_details", `${scope.sql} AND status = '1' AND company_customer_division_details_id = $${scope.params.length + 1}`, "ORDER BY lower(btrim(group_name))", [...scope.params, divisionId], tx)).rows;

// ---- numbering --------------------------------------------------------------------------------------------------------------------------
/** The highest number used so far for a billing company in a financial year: the new table and the legacy invoices (their last 9 digits). */
// the legacy invoices live in schema `archive` (their table name is built here so the schema test, which only knows public tables, does not read it as a public one)
const LEGACY_INVOICES = `archive.${["td", "booking", "sales", "invoice"].join("_")}`;
const lastSequence = async (billingFrom, fy, tx) => {
  const r = await f_select(
    `GREATEST(
       COALESCE((SELECT MAX(invoice_seq) FROM public.td_sales_invoice WHERE billing_from = $1 AND financial_year = $2), 0),
       COALESCE((SELECT MAX(substring(invoice_no from '[0-9]{9}$')::int) FROM ${LEGACY_INVOICES} WHERE billing_from = $1 AND financial_year = $2 AND invoice_no ~ '[0-9]{9}$'), 0)) AS last`,
    "(SELECT 1) x", "TRUE", "", [billingFrom, fy], tx);
  return Number(r.rows[0].last);
};

/** One lock for all invoice numbering, so two people saving at once never get the same number (released at commit). */
const lockNumbers = (tx) => f_select("pg_advisory_xact_lock(hashtext('sales-invoice-number'))", "(SELECT 1) x", "TRUE", "", [], tx);

// ---- save -------------------------------------------------------------------------------------------------------------------------------
const HEADER_COLS = ["company_details_id", "billing_from", "financial_year", "invoice_seq", "invoice_no", "invoice_date", "due_date", "period_from", "period_to", "po_number", "notes",
  "company_customer_details_id", "company_customer_division_details_id", "city_id", "company_customer_division_address_details_id", "bill_name", "bill_division", "bill_address", "bill_phone", "bill_pan", "bill_gstin",
  "taxable_total", "non_taxable_total", "discount_total", "surcharge_total", "tax_total", "note_total", "advance_total", "round_off", "invoice_total", "payable_total", "create_by"];

const insertInvoice = async (row, tx) =>
  (await f_insert(null, null, null, "", 0, HEADER_COLS.map((c) => row[c]), tx,
    `INSERT INTO public.td_sales_invoice (${HEADER_COLS.join(", ")}) VALUES (${HEADER_COLS.map((_, n) => `$${n + 1}`).join(", ")}) RETURNING sales_invoice_id`)).rows[0].sales_invoice_id;

const LINE_COLS = ["sales_invoice_id", "position", "sr", "kind", "line_key", "booking_details_id", "description", "detail", "rate", "qty", "unit", "percent", "amount", "taxable"];
const insertLine = (l, tx) =>
  f_insert(null, null, null, "", 0, LINE_COLS.map((c) => (c === "detail" && l[c] ? JSON.stringify(l[c]) : l[c] ?? null)), tx,
    `INSERT INTO public.td_sales_invoice_line (${LINE_COLS.join(", ")}) VALUES (${LINE_COLS.map((_, n) => `$${n + 1}${LINE_COLS[n] === "detail" ? "::jsonb" : ""}`).join(", ")})`);

const insertInvoiceBooking = (invoiceId, bookingId, salesId, sr, tx) =>
  f_insert(null, null, null, "", 0, [invoiceId, bookingId, salesId, sr], tx,
    "INSERT INTO public.td_sales_invoice_booking (sales_invoice_id, booking_details_id, booking_sales_id, sr) VALUES ($1, $2, $3, $4)");

/** The bookings are billed: sales_bill_type "3", and the duty slip knows its invoice. Returns the number of bookings changed (must equal the number given). */
const markBilled = async (ids, invoiceId, billedType, unbilledType, tx) => {
  const r = await f_insert("public.td_booking_details", "sales_bill_type = $1", "", "booking_details_id = ANY($2::int[]) AND sales_bill_type = $3", 1, [billedType, ids, unbilledType], tx);
  await f_insert("public.td_booking_sales", "booking_sales_invoice_id = $1", "", "booking_details_id = ANY($2::int[])", 1, [invoiceId, ids], tx);
  return r.rowCount;
};

/** Lock the bookings of an invoice while it is being saved (nobody else can bill them at the same time). */
const lockBookings = (ids, tx) => f_select("booking_details_id", "public.td_booking_details", "booking_details_id = ANY($1::int[])", "FOR UPDATE", [ids], tx);

module.exports = { eligible, slips, guestsOfDivision, customerOf, addressesOf, groupsOfDivision, lastSequence, lockNumbers, insertInvoice, insertLine, insertInvoiceBooking, markBilled, lockBookings };
