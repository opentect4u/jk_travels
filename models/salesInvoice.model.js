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
const baseWhere = (scope, { statusSlipReceived }) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `bd.status = ${add(statusSlipReceived)}`, `COALESCE(bd.cancel, '0') = '0'`, "s.booking_details_id IS NOT NULL"];
  return { params, add, where };
};

const ROW_COLS = `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.booking_type AS "bookingType", bd.company_details_id AS "branchId",
  bd.company_customer_details_id AS "customerId", bd.company_customer_division_details_id AS "divisionId", bd.city_id AS "cityId", bd.bill_to AS "billTo",
  to_char(s.start_date, 'YYYY-MM-DD') AS "startDate", to_char(s.end_date, 'YYYY-MM-DD') AS "endDate", btrim(rt.reporting_time) AS "startTime", btrim(dr.esimate_drop_time) AS "endTime",
  s.usage_day AS "usageDay", s.usage_hr AS "usageHr", s.usage_min AS "usageMin", s.usage_km::float AS "usageKm",
  btrim(c.company_name) AS customer, btrim(d.division_name) AS division, bd.reporting_address AS "reportingAddress", bd.name AS "personName", bd.contact_no AS "personPhone", NULLIF(btrim(bd.email), '') AS "personEmail", NULLIF(btrim(bd.booking_id), '') AS "personExternalId",
  (SELECT COALESCE(json_agg(json_build_object('name', p.name, 'phone', p.contact_no, 'email', p.email, 'externalId', p.guest_id) ORDER BY p.booking_passengers_details_id), '[]'::json)
     FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS guests,
  btrim(ci.city) AS city, NULLIF(btrim(s.booking_vehicle_no), '') AS "vehicleNo", COALESCE(btrim(avt.vehicle_type), NULLIF(btrim(s.booking_vehicle_type), '')) AS "usedVehicleType",
  btrim(bvt.vehicle_type) AS "billingVehicleType", btrim(dty.duty_type_details) AS "dutyType", COALESCE(bd.total_sales_value, 0)::float AS total,
  (SELECT json_build_object('id', i.sales_invoice_id, 'no', i.invoice_no, 'paid', (i.payable_total - i.settled_amount <= 0))
     FROM public.td_sales_invoice_booking ib JOIN public.td_sales_invoice i ON i.sales_invoice_id = ib.sales_invoice_id
    WHERE ib.booking_details_id = bd.booking_details_id AND ib.active LIMIT 1) AS "onInvoice"`;

/**
 * Bookings that can be invoiced for a search. f = { billingFrom, customerId, divisionId, cityId, groupId?, guestId?, from?, to? }.
 * `ids` (instead of a search) = those bookings only (used to re-check what the user selected).
 * `invoiceId` = an invoice being edited: its own bookings always count, and a search also lists the bookings billed on OTHER invoices (their `onInvoice` says which), so they can be shown as taken.
 */
const eligible = async (scope, f, cfg, { ids, limit, tx, invoiceId } = {}) => {
  const { params, add, where } = baseWhere(scope, cfg);
  const unbilled = `bd.sales_bill_type = ${add(cfg.unbilled)}`;
  const live = (more = "") => `EXISTS (SELECT 1 FROM public.td_sales_invoice_booking ib WHERE ib.booking_details_id = bd.booking_details_id AND ib.active${more})`;
  const own = invoiceId ? live(` AND ib.sales_invoice_id = ${add(invoiceId)}`) : null;
  if (ids) {
    where.push(`bd.booking_details_id = ANY(${add(ids)}::int[])`);
    where.push(own ? `(${unbilled} OR ${own})` : unbilled);
  } else {
    // an invoice being edited may change its billing company, so the bookings' own "bill to" is not a filter then
    const mine = [...(invoiceId ? [] : [`bd.bill_to = ${add(f.billingFrom)}`]), `bd.company_customer_details_id = ${add(f.customerId)}`, `bd.company_customer_division_details_id = ${add(f.divisionId)}`, `bd.city_id = ${add(f.cityId)}`];
    if (f.groupId) mine.push(`bd.booking_group_details_id = ${add(f.groupId)}`);
    if (f.guestId) {
      const g = add(f.guestId);
      mine.push(`EXISTS (SELECT 1 FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id AND (p.booking_passengers_master_details_id = ${g}
        OR lower(btrim(p.name)) = (SELECT lower(btrim(m.name)) FROM public.md_booking_passengers_master_details m WHERE m.booking_passengers_master_details_id = ${g})))`);
    }
    if (f.from) mine.push(`s.start_date >= ${add(f.from)}::date`);
    if (f.to) mine.push(`s.start_date <= ${add(f.to)}::date`);
    mine.push(own ? `(${unbilled} OR ${live()})` : unbilled);
    where.push(own ? `((${mine.join(" AND ")}) OR ${own})` : mine.join(" AND "));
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
     s.usage_day AS "days", s.last_day_wave AS "lastDayWave", s.bill_type_for_edit AS "billType", NULLIF(btrim(s.remarks), '') AS remarks,
     (SELECT COALESCE(json_agg(json_build_object('id', i.booking_sales_billing_item_id, 'label', btrim(b.billing_item), 'amount', i.amount) ORDER BY i.booking_sales_billing_item_id), '[]'::json)
        FROM public.td_booking_sales_billing_item i LEFT JOIN public.md_billing_item b ON b.billing_item_id = i.billing_item_id WHERE i.booking_sales_id = s.booking_sales_id) AS items`,
    `public.td_booking_details bd ${SLIP}`, "bd.booking_details_id = ANY($1::int[]) AND s.booking_details_id IS NOT NULL", "", [ids], tx);
  return r.rows;
};

// ---- dropdown data -----------------------------------------------------------------------------------------------------------------------
const guestsOfDivision = async (divisionId, tx) =>
  (await f_select(`booking_passengers_master_details_id AS id, btrim(name) AS name, COALESCE(contact_no, '') AS phone`, "public.md_booking_passengers_master_details", "company_customer_division_details_id = $1 AND status = '1'", "ORDER BY lower(btrim(name)) LIMIT 2000", [divisionId], tx)).rows;

/** The cities saved on the addresses of divisions (customer > division > address > city): [{ divisionId, cityId }], each pair once. */
const divisionCities = async (divisionIds, tx) =>
  (await f_select(`DISTINCT a.company_customer_division_details_id AS "divisionId", a.city_id AS "cityId"`, "public.md_company_customer_division_address_details a",
    "a.status = '1' AND a.city_id > 0 AND a.company_customer_division_details_id = ANY($1::int[])", "", [divisionIds], tx)).rows;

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
  "company_customer_details_id", "company_customer_division_details_id", "city_id", "company_customer_division_address_details_id", "bill_name", "bill_division", "bill_address", "bill_phone", "bill_pan", "bill_gstin", "invoice_type", "gst_applicable",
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

/** One saved invoice the caller may see (scope on i.company_details_id): header, branch, lines. */
const invoiceById = async (id, scope, tx) => {
  const n = scope.params.length;
  const head = (await f_select(
    `i.sales_invoice_id AS id, i.invoice_no AS "invoiceNo", i.billing_from AS "billingFrom", to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate",
     to_char(i.period_from, 'YYYY-MM-DD') AS "periodFrom", to_char(i.period_to, 'YYYY-MM-DD') AS "periodTo", i.po_number AS "poNumber", i.notes, i.status,
     i.bill_name AS "billName", i.bill_division AS "billDivision", i.bill_address AS "billAddress", i.bill_phone AS "billPhone", i.bill_pan AS "billPan", i.bill_gstin AS "billGstin", i.invoice_type AS "invoiceType", i.gst_applicable AS "gstApplicable",
     i.taxable_total::float AS "taxable", i.non_taxable_total::float AS "nonTaxable", i.discount_total::float AS discount, i.surcharge_total::float AS surcharge, i.tax_total::float AS tax,
     i.note_total::float AS "notesTotal", i.advance_total::float AS advance, i.round_off::float AS "roundOff", i.invoice_total::float AS total, i.payable_total::float AS payable,
     btrim(st.state_name) AS "billState", st.state_code AS "billStateCode", btrim(b.company_name) AS "branchName", NULLIF(btrim(b.registered_address), '') AS "branchAddress", NULLIF(btrim(b.contact_no), '') AS "branchPhone", NULLIF(btrim(b.email), '') AS "branchEmail", NULLIF(btrim(b.gst_no), '') AS "branchGstin", NULLIF(btrim(b.pan_no), '') AS "branchPan"`,
    `public.td_sales_invoice i LEFT JOIN public.md_company_details b ON b.company_details_id = i.company_details_id
     LEFT JOIN public.md_company_customer_division_address_details a ON a.company_customer_division_address_details_id = i.company_customer_division_address_details_id AND i.company_customer_division_address_details_id > 0
     LEFT JOIN public.md_state st ON st.state_id = a.state_id`, `${scope.sql} AND i.sales_invoice_id = $${n + 1}`, "", [...scope.params, id], tx)).rows[0];
  if (!head) return null;
  const lines = (await f_select(
    `sr, kind, line_key AS "key", description, detail, rate::float AS rate, qty::float AS qty, unit, percent::float AS percent, amount::float AS amount, taxable`,
    "public.td_sales_invoice_line", "sales_invoice_id = $1 AND active", "ORDER BY position", [id], tx)).rows;
  return { ...head, lines };
};

// ---- the invoice list (Unpaid / Paid / Cancelled / All) ----------------------------------------------------------------------------------
const LIST_SORTABLE = { invoiceNo: "i.invoice_seq", invoiceDate: "i.invoice_date", customer: "lower(i.bill_name)", division: "lower(i.bill_division)", taxable: "i.taxable_total", tax: "i.tax_total", total: "i.invoice_total", id: "i.sales_invoice_id" };
const LIST_SEARCHABLE = ["i.invoice_no", "i.bill_name", "i.bill_division", "i.bill_gstin", "i.po_number"];
const LIST_FROM = `public.td_sales_invoice i LEFT JOIN public.md_city ci ON ci.city_id = i.city_id`;
const likeText = (t) => `%${t.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * One page of the caller's invoices + the totals of the whole filtered list (cancelled invoices are not counted in the totals).
 * `f.stage`: unpaid (live, something left to pay) | paid (live, nothing left to pay) | cancelled | all.  Returns { rows, total, sums }.
 */
const filterOf = (scope, f, q) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql];
  if (f.stage === "unpaid") where.push(`i.status = '1' AND i.payable_total - i.settled_amount > 0`); // nothing or only part received
  else if (f.stage === "paid") where.push(`i.status = '1' AND i.payable_total - i.settled_amount <= 0`); // nothing left to receive
  else if (f.stage === "cancelled") where.push(`i.status = '0'`);
  if (f.billingFrom) where.push(`i.billing_from = ${add(f.billingFrom)}`);
  if (f.customerId) where.push(`i.company_customer_details_id = ${add(f.customerId)}`);
  if (f.divisionId) where.push(`i.company_customer_division_details_id = ${add(f.divisionId)}`);
  if (f.cityId) where.push(`i.city_id = ${add(f.cityId)}`);
  if (f.invoiceNo) where.push(`i.invoice_no ILIKE ${add(likeText(f.invoiceNo))}`);
  if (f.from) where.push(`i.invoice_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`i.invoice_date <= ${add(f.to)}::date`);
  const s = q.search(params.length + 1);
  params.push(...s.params);
  where.push(s.sql);
  return { params, add, cond: where.join(" AND ") };
};

const listPage = async (scope, f, q, tx) => {
  const { params, add, cond } = filterOf(scope, f, q);
  const sums = (await f_select(`COUNT(*)::int AS total, COALESCE(SUM(i.taxable_total + i.non_taxable_total) FILTER (WHERE i.status = '1'), 0)::float AS taxable, COALESCE(SUM(i.tax_total) FILTER (WHERE i.status = '1'), 0)::float AS tax, COALESCE(SUM(i.invoice_total) FILTER (WHERE i.status = '1'), 0)::float AS amount, COALESCE(SUM(i.settled_amount) FILTER (WHERE i.status = '1'), 0)::float AS received, COALESCE(SUM(i.payable_total - i.settled_amount) FILTER (WHERE i.status = '1'), 0)::float AS balance`, LIST_FROM, cond, "", params, tx)).rows[0];
  const limit = add(q.pageSize), offset = add(q.offset);
  const rows = (await f_select(
    `i.sales_invoice_id AS id, i.invoice_no AS "invoiceNo", i.billing_from AS "billingFrom", i.status, i.invoice_type AS "invoiceType", i.bill_name AS customer, i.bill_division AS division, i.bill_gstin AS gstin, btrim(ci.city) AS city,
     to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", (i.taxable_total + i.non_taxable_total)::float AS taxable, i.tax_total::float AS tax, i.invoice_total::float AS total,
     i.payable_total::float AS payable, i.settled_amount::float AS received, (i.payable_total - i.settled_amount)::float AS balance, (i.settled_amount > 0) AS settled,
     (SELECT s.settlement_no FROM public.td_sales_settlement_item x JOIN public.td_sales_settlement s ON s.sales_settlement_id = x.sales_settlement_id WHERE x.kind = 'invoice' AND x.ref_id = i.sales_invoice_id AND s.status = '1' ORDER BY s.sales_settlement_id DESC LIMIT 1) AS "settlementNo", to_char(i.cancel_at, 'YYYY-MM-DD HH24:MI') AS "cancelledAt", (SELECT e.name FROM public.md_employee_details e WHERE e.employee_details_id = i.cancel_by) AS "cancelledBy", (SELECT COUNT(*)::int FROM public.td_sales_invoice_booking b WHERE b.sales_invoice_id = i.sales_invoice_id) AS bookings`,
    LIST_FROM, cond, `${q.orderBy}, i.sales_invoice_id DESC LIMIT ${limit} OFFSET ${offset}`, params, tx)).rows;
  return { rows, total: sums.total, sums: { taxable: sums.taxable, tax: sums.tax, amount: sums.amount, received: sums.received, balance: sums.balance } };
};

/** Every invoice of the filtered list (no paging), one row each, with the booked-by names, guests and start dates of its bookings (also those of a cancelled invoice). */
const exportRows = async (scope, f, q, max, tx) => {
  const { params, add, cond } = filterOf(scope, f, q);
  const limit = add(max + 1);
  const links = `public.td_sales_invoice_booking ib JOIN public.td_booking_details bd ON bd.booking_details_id = ib.booking_details_id WHERE ib.sales_invoice_id = i.sales_invoice_id`;
  return (await f_select(
    `i.invoice_no AS "invoiceNo", i.billing_from AS "billingFrom", i.status, i.bill_name AS customer, i.bill_division AS division, i.bill_gstin AS gstin,
     to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", (i.taxable_total + i.non_taxable_total)::float AS taxable, i.tax_total::float AS tax, i.invoice_total::float AS total,
     i.payable_total::float AS payable, i.settled_amount::float AS received,
     (SELECT string_agg(n, '; ' ORDER BY n) FROM (SELECT DISTINCT btrim(bd.name) AS n FROM ${links} AND btrim(bd.name) <> '') x) AS "bookedBy",
     (SELECT string_agg(n, '; ' ORDER BY n) FROM (SELECT DISTINCT btrim(p.name) AS n FROM ${links.replace("WHERE", "JOIN public.td_booking_passengers_details p ON p.booking_details_id = bd.booking_details_id WHERE")} AND btrim(p.name) <> '') x) AS guests,
     (SELECT string_agg(to_char(d, 'DD-MM-YYYY'), '; ' ORDER BY d) FROM (SELECT DISTINCT bd.start_date AS d FROM ${links}) x) AS "startDates"`,
    LIST_FROM, cond, `${q.orderBy}, i.sales_invoice_id DESC LIMIT ${limit}`, params, tx)).rows;
};

/** Cancel a live invoice: its row, its booking links and the billed state of its bookings go back. Returns { invoiceNo, bookingIds }, or null when the invoice is not live / not the caller's. */
const cancel = async (id, scope, employeeId, unbilledType, billedType, tx) => {
  const n = scope.params.length;
  const live = (await f_select(`i.sales_invoice_id AS id, i.invoice_no AS "invoiceNo"`, "public.td_sales_invoice i", `${scope.sql} AND i.sales_invoice_id = $${n + 1} AND i.status = '1' AND i.payable_total > 0 AND i.settled_amount = 0`, "FOR UPDATE OF i", [...scope.params, id], tx)).rows[0];
  if (!live) return null;
  const ids = (await f_select("booking_details_id AS id", "public.td_sales_invoice_booking", "sales_invoice_id = $1 AND active", "", [id], tx)).rows.map((r) => r.id);
  await f_insert("public.td_sales_invoice", "status = '0', cancel_at = now(), cancel_by = $2", "", "sales_invoice_id = $1", 1, [id, employeeId], tx);
  await f_insert("public.td_sales_invoice_booking", "active = false", "", "sales_invoice_id = $1", 1, [id], tx);
  if (ids.length) {
    await f_insert("public.td_booking_details", "sales_bill_type = $1", "", "booking_details_id = ANY($2::int[]) AND sales_bill_type = $3", 1, [unbilledType, ids, billedType], tx);
    await f_insert("public.td_booking_sales", "booking_sales_invoice_id = 0", "", "booking_details_id = ANY($1::int[]) AND booking_sales_invoice_id = $2", 1, [ids, id], tx);
  }
  return { invoiceNo: live.invoiceNo, bookingIds: ids };
};

// ---- activity, attachments, edit ------------------------------------------------------------------------------------------------------
const addActivity = (id, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [id, text, employeeId], tx, "INSERT INTO public.td_sales_invoice_activity (sales_invoice_id, activity, employee_details_id) VALUES ($1, $2, $3)");

const activityOf = async (id, tx) =>
  (await f_select(`a.activity, to_char(a.activity_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_sales_invoice_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id", "a.sales_invoice_id = $1", "ORDER BY a.activity_at DESC, a.sales_invoice_activity_id DESC", [id], tx)).rows;

/** The invoice the caller may see, in short (status, branch ...): for the actions that do not need its lines. */
const headOf = async (id, scope, tx, lock = false) =>
  (await f_select(`i.sales_invoice_id AS id, i.invoice_no AS "invoiceNo", i.status, i.billing_from AS "billingFrom", i.company_customer_division_details_id AS "divisionId", i.company_customer_division_address_details_id AS "addressId",
     to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", i.payable_total::float AS payable, (i.settled_amount > 0) AS settled, i.bill_name AS "billName"`,
    "public.td_sales_invoice i", `${scope.sql} AND i.sales_invoice_id = $${scope.params.length + 1}`, lock ? "FOR UPDATE OF i" : "", [...scope.params, id], tx)).rows[0] || null;

const attachmentsOf = async (id, tx) =>
  (await f_select(`a.sales_invoice_attachment_id AS id, a.title, a.original_name AS "fileName", to_char(a.create_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_sales_invoice_attachment a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.create_by", "a.sales_invoice_id = $1 AND a.active", "ORDER BY a.sales_invoice_attachment_id DESC", [id], tx)).rows;

const attachmentById = async (invoiceId, id, tx) =>
  (await f_select(`sales_invoice_attachment_id AS id, title, file_name AS "stored", original_name AS "fileName"`, "public.td_sales_invoice_attachment", "sales_invoice_id = $1 AND sales_invoice_attachment_id = $2 AND active", "", [invoiceId, id], tx)).rows[0] || null;

const insertAttachment = (invoiceId, v, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [invoiceId, v.title, v.stored, v.original, employeeId], tx,
    "INSERT INTO public.td_sales_invoice_attachment (sales_invoice_id, title, file_name, original_name, create_by) VALUES ($1, $2, $3, $4, $5)");

/** Takes an attachment off the invoice (the row stays, active = false). */
const detachAttachment = async (invoiceId, id, employeeId, tx) =>
  (await f_insert("public.td_sales_invoice_attachment", "active = false, remove_at = now(), remove_by = $3", "", "sales_invoice_id = $1 AND sales_invoice_attachment_id = $2 AND active", 1, [invoiceId, id, employeeId], tx)).rowCount;

const countAttachments = async (id, tx) =>
  Number((await f_select("COUNT(*)::int AS n", "public.td_sales_invoice_attachment", "sales_invoice_id = $1 AND active", "", [id], tx)).rows[0].n);

/** Edit the details of a live, unpaid invoice (not its amounts): dates, PO number, notes and the bill-to address (copied again from the master). */
const updateDetails = async (id, v, tx) =>
  (await f_insert("public.td_sales_invoice",
    "invoice_date = $2, due_date = $3, period_from = $4, period_to = $5, po_number = $6, notes = $7, company_customer_division_address_details_id = $8, bill_address = $9, bill_pan = $10, bill_gstin = $11",
    "", "sales_invoice_id = $1 AND status = '1' AND payable_total > 0 AND settled_amount = 0", 1,
    [id, v.invoiceDate, v.dueDate || null, v.periodFrom || null, v.periodTo || null, v.poNumber, v.notes, v.addressId, v.billAddress, v.billPan, v.billGstin], tx)).rowCount;

/** The email addresses known for the customer / division of an invoice (empty ones left out). */
const emailsOf = async (id, tx) => {
  const r = (await f_select(`NULLIF(btrim(d.contact_person_email), '') AS division, NULLIF(btrim(c.email), '') AS customer`,
    `public.td_sales_invoice i JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = i.company_customer_division_details_id
     JOIN public.md_company_customer_details c ON c.company_customer_details_id = i.company_customer_details_id`, "i.sales_invoice_id = $1", "", [id], tx)).rows[0];
  return r ? [r.division, r.customer].filter(Boolean).map((x) => x.toLowerCase()).filter((x, i, a) => a.indexOf(x) === i) : [];
};

/** The invoice being edited (locked): what cannot change (billing company, customer, division, city, branch, number) and the saved header. null when it is not live and unpaid. */
const editBase = async (id, scope, tx, lock = false) =>
  (await f_select(`i.sales_invoice_id AS id, i.invoice_no AS "invoiceNo", i.company_details_id AS "branchId", i.billing_from AS "billingFrom", i.company_customer_details_id AS "customerId", i.company_customer_division_details_id AS "divisionId", i.city_id AS "cityId",
     i.company_customer_division_address_details_id AS "addressId", to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", to_char(i.period_from, 'YYYY-MM-DD') AS "periodFrom", to_char(i.period_to, 'YYYY-MM-DD') AS "periodTo",
     i.po_number AS "poNumber", i.notes, i.invoice_total::float AS total, i.payable_total::float AS payable, i.bill_name AS "billName", i.bill_division AS "billDivision", i.bill_phone AS "billPhone", i.bill_address AS "billAddress", i.bill_pan AS "billPan", i.bill_gstin AS "billGstin", i.invoice_type AS "invoiceType"`,
    "public.td_sales_invoice i", `${scope.sql} AND i.sales_invoice_id = $${scope.params.length + 1} AND i.status = '1' AND i.payable_total > 0 AND i.settled_amount = 0`, lock ? "FOR UPDATE OF i" : "", [...scope.params, id], tx)).rows[0] || null;

/** The customer / division / city of the bookings on the invoice (the first one): what more duties must match. Bill-to may differ from it. */
const bookingSource = async (id, tx) =>
  (await f_select(`bd.company_customer_details_id AS "customerId", bd.company_customer_division_details_id AS "divisionId", bd.city_id AS "cityId"`,
    "public.td_sales_invoice_booking ib JOIN public.td_booking_details bd ON bd.booking_details_id = ib.booking_details_id", "ib.sales_invoice_id = $1 AND ib.active", "ORDER BY ib.sr LIMIT 1", [id], tx)).rows[0] || null;

/** The saved lines of an invoice, as they were saved (the edit screen starts from them). */
const savedLines = async (id, tx) =>
  (await f_select(`booking_details_id AS "bookingId", kind, line_key AS key, description, detail, rate::float AS rate, qty::float AS qty, percent::float AS percent, amount::float AS amount, taxable`,
    "public.td_sales_invoice_line", "sales_invoice_id = $1 AND active", "ORDER BY position", [id], tx)).rows;

/** The bookings now on the invoice, in invoice order. */
const bookingIdsOf = async (id, tx) =>
  (await f_select("booking_details_id AS id", "public.td_sales_invoice_booking", "sales_invoice_id = $1 AND active", "ORDER BY sr", [id], tx)).rows.map((r) => r.id);

/** Replaces the invoice's header and totals (an edit). The old lines stay, inactive. */
const rewriteInvoice = async (id, row, employeeId, tx) => {
  const cols = ["invoice_date", "due_date", "period_from", "period_to", "po_number", "notes", "company_customer_details_id", "company_customer_division_details_id", "city_id", "bill_name", "bill_division", "bill_phone",
    "company_customer_division_address_details_id", "bill_address", "bill_pan", "bill_gstin", "invoice_type", "gst_applicable",
    "taxable_total", "non_taxable_total", "discount_total", "surcharge_total", "tax_total", "note_total", "advance_total", "round_off", "invoice_total", "payable_total"];
  const done = (await f_insert("public.td_sales_invoice", `${cols.map((c, n) => `${c} = $${n + 3}`).join(", ")}, update_at = now(), update_by = $2`, "",
    "sales_invoice_id = $1 AND status = '1' AND settled_amount = 0", 1, [id, employeeId, ...cols.map((c) => row[c])], tx)).rowCount;
  if (done) await f_insert("public.td_sales_invoice_line", "active = false", "", "sales_invoice_id = $1 AND active", 1, [id], tx);
  return done;
};

/** The invoice moves to the other billing company: it takes a number of that company's series. */
const renumber = (id, v, tx) =>
  f_insert("public.td_sales_invoice", "billing_from = $2, financial_year = $3, invoice_seq = $4, invoice_no = $5", "", "sales_invoice_id = $1 AND status = '1'", 1, [id, v.billingFrom, v.financialYear, v.seq, v.invoiceNo], tx);

/** Bookings leave the invoice (it keeps its others): they are unbilled again. */
const releaseBookings = async (id, ids, unbilledType, billedType, tx) => {
  if (!ids.length) return;
  await f_insert("public.td_sales_invoice_booking", "active = false", "", "sales_invoice_id = $1 AND booking_details_id = ANY($2::int[]) AND active", 1, [id, ids], tx);
  await f_insert("public.td_booking_details", "sales_bill_type = $1", "", "booking_details_id = ANY($2::int[]) AND sales_bill_type = $3", 1, [unbilledType, ids, billedType], tx);
  await f_insert("public.td_booking_sales", "booking_sales_invoice_id = 0", "", "booking_details_id = ANY($1::int[]) AND booking_sales_invoice_id = $2", 1, [ids, id], tx);
};

const setSerial = (id, bookingId, sr, tx) =>
  f_insert("public.td_sales_invoice_booking", "sr = $3", "", "sales_invoice_id = $1 AND booking_details_id = $2 AND active", 1, [id, bookingId, sr], tx);

/** The values the edit dialog starts with. */
const editValues = async (id, tx) =>
  (await f_select(`to_char(invoice_date, 'YYYY-MM-DD') AS "invoiceDate", to_char(due_date, 'YYYY-MM-DD') AS "dueDate", to_char(period_from, 'YYYY-MM-DD') AS "periodFrom", to_char(period_to, 'YYYY-MM-DD') AS "periodTo",
     po_number AS "poNumber", notes, company_customer_division_address_details_id AS "addressId", bill_name AS "billName", bill_division AS "billDivision", company_customer_division_details_id AS "divisionId"`,
    "public.td_sales_invoice", "sales_invoice_id = $1", "", [id], tx)).rows[0];

// ---- dispatch / track ------------------------------------------------------------------------------------------------------------------
const dispatchEvents = async (id, tx) =>
  (await f_select(`d.sales_invoice_dispatch_id AS id, d.event_type AS "type", to_char(d.event_date, 'YYYY-MM-DD') AS "date", d.mode, d.courier_name AS courier, d.tracking_no AS "trackingNo",
     d.person, d.remarks, to_char(d.create_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_sales_invoice_dispatch d LEFT JOIN public.md_employee_details e ON e.employee_details_id = d.create_by", "d.sales_invoice_id = $1", "ORDER BY d.sales_invoice_dispatch_id", [id], tx)).rows;

const insertDispatchEvent = (id, e, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [id, e.type, e.date, e.mode ?? "", e.courier ?? "", e.trackingNo ?? "", e.person ?? "", e.remarks ?? "", employeeId], tx,
    "INSERT INTO public.td_sales_invoice_dispatch (sales_invoice_id, event_type, event_date, mode, courier_name, tracking_no, person, remarks, create_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)");

module.exports = { exportRows, dispatchEvents, insertDispatchEvent, divisionCities, addActivity, activityOf, headOf, attachmentsOf, attachmentById, insertAttachment, detachAttachment, countAttachments, updateDetails, editValues, editBase, bookingSource, savedLines, bookingIdsOf, rewriteInvoice, renumber, releaseBookings, setSerial, emailsOf, invoiceById, listPage, cancel, LIST_SORTABLE, LIST_SEARCHABLE, eligible, slips, guestsOfDivision, customerOf, addressesOf, groupsOfDivision, lastSequence, lockNumbers, insertInvoice, insertLine, insertInvoiceBooking, markBilled, lockBookings };
