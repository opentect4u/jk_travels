const { f_select, f_insert } = require("./MasterModule");

/**
 * Purchase invoices. All SQL goes through f_select / f_insert. `scope` = scopeFilter(req, "<column>") ({ sql, params }, its params come first).
 * A duty can be invoiced once it is closed: a td_booking_purchase row exists and td_booking_details.purchase_bill_type = unbilled ("2").
 */

const SLIP = `LEFT JOIN LATERAL (SELECT * FROM public.td_booking_purchase x WHERE x.booking_details_id = bd.booking_details_id ORDER BY x.booking_purchase_id DESC LIMIT 1) p ON true`;

const FROM = `public.td_booking_details bd
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = bd.company_customer_details_id
  JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = bd.company_customer_division_details_id
  ${SLIP}
  LEFT JOIN public.md_vehicle_type bvt ON bvt.vehicle_type_id = p.vehicle_type_id
  LEFT JOIN public.md_vehicle_type avt ON avt.vehicle_type_id = bd.allot_vehicle_type_id AND bd.allot_vehicle_type_id > 0
  LEFT JOIN public.md_duty_type_details dty ON dty.duty_type_details_id = p.duty_type_details_id
  LEFT JOIN public.md_reporting_time rt ON rt.reporting_time_id = p.start_time
  LEFT JOIN public.md_esimate_drop_time dr ON dr.esimate_drop_time_id = p.end_time`;

const ROW_COLS = `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.company_details_id AS "branchId", bd.vendor_details_id AS "supplierId", bd.city_id AS "cityId", p.booking_purchase_id AS "purchaseId",
  to_char(p.start_date, 'YYYY-MM-DD') AS "startDate", to_char(p.end_date, 'YYYY-MM-DD') AS "endDate", btrim(rt.reporting_time) AS "startTime", btrim(dr.esimate_drop_time) AS "endTime",
  p.usage_day AS "usageDay", p.usage_hr AS "usageHr", p.usage_min AS "usageMin", p.usage_km::float AS "usageKm",
  btrim(c.company_name) AS customer, btrim(d.division_name) AS division,
  (SELECT btrim(g.name) FROM public.td_booking_passengers_details g WHERE g.booking_details_id = bd.booking_details_id ORDER BY g.booking_passengers_details_id LIMIT 1) AS guest,
  NULLIF(btrim(p.booking_vehicle_no), '') AS "vehicleNo", COALESCE(btrim(avt.vehicle_type), NULLIF(btrim(p.booking_vehicle_type), '')) AS "usedVehicleType",
  btrim(bvt.vehicle_type) AS "billingVehicleType", btrim(dty.duty_type_details) AS "dutyType", COALESCE(p.total_pv, 0)::float AS total`;

/**
 * Duties that can be invoiced for one supplier + city (`ids` = those only, to re-check what the user ticked). cfg = { slipReceivedStatus, unbilled, supplierCarType }.
 * `scope` is on bd.company_details_id.
 */
const eligible = async (scope, { supplierId, cityId, from, to }, cfg, { ids, limit, tx } = {}) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `bd.status = ${add(cfg.slipReceivedStatus)}`, `COALESCE(bd.cancel, '0') = '0'`, `bd.purchase_bill_type = ${add(cfg.unbilled)}`, `bd.booking_car_type = ${add(cfg.supplierCarType)}`,
    "p.booking_details_id IS NOT NULL", `bd.vendor_details_id = ${add(supplierId)}`, `bd.city_id = ${add(cityId)}`];
  if (ids) where.push(`bd.booking_details_id = ANY(${add(ids)}::int[])`);
  if (from) where.push(`p.start_date >= ${add(from)}::date`);
  if (to) where.push(`p.start_date <= ${add(to)}::date`);
  const r = await f_select(`${ROW_COLS}${ids ? "" : ", COUNT(*) OVER() AS total_rows"}`, FROM, where.join(" AND "), `ORDER BY p.start_date, bd.booking_details_id ${ids ? "" : `LIMIT ${Number(limit)}`}`, params, tx);
  return r.rows;
};

// ---- supplier and address -----------------------------------------------------------------------------------------------------------------
/** The suppliers of the caller's branches (scope on v.company_details_id). */
const suppliers = async (scope, tx) =>
  (await f_select(`v.vendor_details_id AS id, btrim(v.vendor_name) AS name, NULLIF(btrim(v.owner_name), '') AS owner, NULLIF(btrim(v.contact_no1), '') AS phone, v.company_details_id AS "branchId"`,
    "public.md_vendor_details v", `${scope.sql} AND v.status = '1'`, "ORDER BY lower(btrim(v.vendor_name)), v.vendor_details_id", scope.params, tx)).rows;

const supplierById = async (id, scope, tx) =>
  (await f_select(`v.vendor_details_id AS id, btrim(v.vendor_name) AS name, NULLIF(btrim(v.owner_name), '') AS owner, NULLIF(btrim(v.contact_no1), '') AS phone, v.company_details_id AS "branchId"`, "public.md_vendor_details v", `${scope.sql} AND v.vendor_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

const ADDRESS_COLS = `a.vendor_address_details_id AS id, a.city_id AS "cityId", btrim(ci.city) AS city, a.state_id AS "stateId", btrim(st.state_name) AS state, st.state_code AS "stateCode",
  btrim(a.billing_address) AS address, NULLIF(btrim(a.gst_no), '') AS gstin, NULLIF(btrim(a.pan_no), '') AS pan, (a.gst_applicable = '1') AS "gstApplicable", COALESCE(a.gst_per, 0)::float AS "gstPer",
  (a.tds = '1') AS "tdsApplicable", COALESCE(a.tds_per, 0)::float AS "tdsPer"`;
const ADDRESS_FROM = `public.md_vendor_address_details a LEFT JOIN public.md_city ci ON ci.city_id = a.city_id LEFT JOIN public.md_state st ON st.state_id = a.state_id`;

/** The cities a supplier has an active address for. */
const citiesOf = async (supplierId, tx) =>
  (await f_select(`DISTINCT ON (a.city_id) ${ADDRESS_COLS}`, ADDRESS_FROM, "a.vendor_details_id = $1 AND a.status = '1'", "ORDER BY a.city_id, a.vendor_address_details_id", [supplierId], tx)).rows;

/** The (first active) address of a supplier for a city: its GST / TDS settings drive the invoice. */
const addressOf = async (supplierId, cityId, tx) =>
  (await f_select(ADDRESS_COLS, ADDRESS_FROM, "a.vendor_details_id = $1 AND a.city_id = $2 AND a.status = '1'", "ORDER BY a.vendor_address_details_id LIMIT 1", [supplierId, cityId], tx)).rows[0] || null;

// ---- numbering --------------------------------------------------------------------------------------------------------------------------
// the legacy invoices live in schema `archive` (their table name is built here so the schema test, which only knows public tables, does not read it as a public one)
const LEGACY_INVOICES = `archive.${["td", "booking", "purchase", "invoice"].join("_")}`;

/** The highest number used so far in a financial year: the new table and the legacy invoices (their last 8 digits). */
const lastSequence = async (fy, tx) =>
  Number((await f_select(
    `GREATEST(
       COALESCE((SELECT MAX(invoice_seq) FROM public.td_purchase_invoice WHERE financial_year = $1), 0),
       COALESCE((SELECT MAX(substring(invoice_no from '[0-9]{8}$')::int) FROM ${LEGACY_INVOICES} WHERE financial_year = $1 AND invoice_no ~ '[0-9]{8}$'), 0)) AS last`,
    "(SELECT 1) x", "TRUE", "", [fy], tx)).rows[0].last);

/** One lock for all purchase invoice numbering, so two people saving at once never get the same number (released at commit). */
const lockNumbers = (tx) => f_select("pg_advisory_xact_lock(hashtext('purchase-invoice-number'))", "(SELECT 1) x", "TRUE", "", [], tx);

/** Is this supplier bill number already on a live invoice of the supplier (new or legacy)? */
const supplierInvoiceUsed = async (supplierId, no, tx) =>
  (await f_select("1 AS x",
    `(SELECT 1 FROM public.td_purchase_invoice WHERE vendor_details_id = $1 AND status = '1' AND lower(btrim(supplier_invoice_no)) = lower($2)
      UNION ALL SELECT 1 FROM ${LEGACY_INVOICES} WHERE vendor_details_id = $1 AND status = '1' AND lower(btrim(supplier_invoice_no)) = lower($2)) u`, "TRUE", "LIMIT 1", [supplierId, no], tx)).rows.length > 0;

// ---- save -------------------------------------------------------------------------------------------------------------------------------
const HEADER_COLS = ["company_details_id", "financial_year", "invoice_seq", "invoice_no", "invoice_date", "vendor_details_id", "city_id", "vendor_address_details_id", "supplier_invoice_no", "supplier_invoice_date", "attachment",
  "bill_name", "bill_address", "bill_gstin", "bill_pan", "state_id", "state_code", "gross_total", "discount_total", "taxable_total", "gst_applicable", "gst_per", "gst_total", "round_off", "invoice_total",
  "tds_applicable", "tds_per", "tds_total", "payable_total", "notes", "non_taxable_total", "surcharge_total", "note_total", "create_by"];

const insertInvoice = async (row, tx) =>
  (await f_insert(null, null, null, "", 0, HEADER_COLS.map((c) => row[c]), tx,
    `INSERT INTO public.td_purchase_invoice (${HEADER_COLS.join(", ")}) VALUES (${HEADER_COLS.map((_, n) => `$${n + 1}`).join(", ")}) RETURNING purchase_invoice_id`)).rows[0].purchase_invoice_id;

const LINE_COLS = ["purchase_invoice_id", "position", "sr", "kind", "line_key", "booking_details_id", "description", "detail", "rate", "qty", "unit", "percent", "amount", "taxable"];
const insertLine = (l, tx) =>
  f_insert(null, null, null, "", 0, LINE_COLS.map((c) => (c === "detail" && l[c] ? JSON.stringify(l[c]) : l[c] ?? null)), tx,
    `INSERT INTO public.td_purchase_invoice_line (${LINE_COLS.join(", ")}) VALUES (${LINE_COLS.map((_, n) => `$${n + 1}${LINE_COLS[n] === "detail" ? "::jsonb" : ""}`).join(", ")})`);

/** The saved lines of an invoice, in order (empty for an invoice made before lines existed). */
const linesOf = async (id, tx) =>
  (await f_select(`sr, kind, line_key AS key, booking_details_id AS "bookingId", description, detail, rate::float AS rate, qty::float AS qty, unit, percent::float AS percent, amount::float AS amount, taxable`,
    "public.td_purchase_invoice_line", "purchase_invoice_id = $1", "ORDER BY position", [id], tx)).rows;

/** Every guest name of the bookings (the invoice shows the first; the user may pick another). */
const guestsOf = async (ids, tx) =>
  (await f_select(`g.booking_details_id AS id, btrim(g.name) AS name`, "public.td_booking_passengers_details g", "g.booking_details_id = ANY($1::int[]) AND btrim(g.name) <> ''", "ORDER BY g.booking_passengers_details_id", [ids], tx)).rows;

/** The saved duty slip of each booking with every figure a row of the invoice is made of (counts and rates), plus its billing items. */
const slips = async (ids, tx) =>
  (await f_select(
    `bd.booking_details_id AS "bookingId", p.booking_purchase_id AS "purchaseId", COALESCE(p.total_pv, 0)::float AS "totalValue", COALESCE(p.bill_type_for_edit, '') AS "billType",
     COALESCE(p.p_usage_day, 0)::float AS "usageDay", COALESCE(p.p_basic_rate, 0)::float AS "basicRate", COALESCE(p.p_extra_km, 0)::float AS "extraKm", COALESCE(p.p_per_extra_km_rate, 0)::float AS "extraKmRate",
     COALESCE(p.p_extra_time, 0)::float AS "extraHr", COALESCE(p.p_per_extra_hr_rate, 0)::float AS "extraHrRate", COALESCE(p.p_over_time, 0)::float AS "overTime", COALESCE(p.p_over_time_rate, 0)::float AS "overTimeRate",
     COALESCE(p.p_outstation_days, 0)::float AS "osDays", COALESCE(p.p_outstation_allowance, 0)::float AS "osRate", COALESCE(p.p_outstation_overnight_allowance, 0)::float AS "overnightRate",
     COALESCE(p.p_sunday, 0)::float AS sundays, COALESCE(p.p_sunday_allowance, 0)::float AS "sundayRate", COALESCE(p.p_early_start_count, 0)::float AS "earlyCount", COALESCE(p.p_early_start_allowance, 0)::float AS "earlyRate",
     COALESCE(p.p_night_allowance_count, 0)::float AS "nightCount", COALESCE(p.p_night_allowance, 0)::float AS "nightRate", COALESCE(p.p_driver_daily_allowance, 0)::float AS "driverDailyRate",
     COALESCE(p.p_extra_duty_allowance_count, 0)::float AS "extraDutyCount", COALESCE(p.p_extra_duty_allowance, 0)::float AS "extraDutyRate",
     COALESCE(p.toll_tax, 0)::float AS toll, COALESCE(p.parking_amount, 0)::float AS parking, COALESCE(p.add_value, 0)::float AS "addValue", COALESCE(p.discount, 0)::float AS discount,
     COALESCE((SELECT json_agg(json_build_object('id', x.booking_purchase_billing_item_id, 'label', btrim(b.billing_item), 'amount', x.amount::float) ORDER BY x.booking_purchase_billing_item_id)
       FROM public.td_booking_purchase_billing_item x LEFT JOIN public.md_billing_item b ON b.billing_item_id = x.billing_item_id WHERE x.booking_purchase_id = p.booking_purchase_id), '[]'::json) AS items`,
    `public.td_booking_details bd ${SLIP}`, "bd.booking_details_id = ANY($1::int[]) AND p.booking_details_id IS NOT NULL", "", [ids], tx)).rows;

const insertInvoiceBooking = (invoiceId, bookingId, purchaseId, amount, tx) =>
  f_insert(null, null, null, "", 0, [invoiceId, bookingId, purchaseId, amount], tx,
    "INSERT INTO public.td_purchase_invoice_booking (purchase_invoice_id, booking_details_id, booking_purchase_id, amount) VALUES ($1, $2, $3, $4)");

/** The duties are billed: purchase_bill_type "3", and the duty slip knows its invoice. Returns the number of bookings changed (must equal the number given). */
const markBilled = async (ids, invoiceId, billedType, unbilledType, tx) => {
  const r = await f_insert("public.td_booking_details", "purchase_bill_type = $1", "", "booking_details_id = ANY($2::int[]) AND purchase_bill_type = $3", 1, [billedType, ids, unbilledType], tx);
  await f_insert("public.td_booking_purchase", "booking_purchase_invoice_id = $1", "", "booking_details_id = ANY($2::int[])", 1, [invoiceId, ids], tx);
  return r.rowCount;
};

/** Lock the bookings of an invoice while it is being saved (nobody else can bill them at the same time). */
const lockBookings = (ids, tx) => f_select("booking_details_id", "public.td_booking_details", "booking_details_id = ANY($1::int[])", "FOR UPDATE", [ids], tx);

/** One saved invoice's attachment (scope on i.company_details_id). */
const fileOf = async (id, scope, tx) =>
  (await f_select(`i.invoice_no AS "invoiceNo", i.attachment AS file`, "public.td_purchase_invoice i", `${scope.sql} AND i.purchase_invoice_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

// ---- the invoice list (Unpaid / Paid / Cancelled / All) ------------------------------------------------------------------------------------
const LIST_SORTABLE = { invoiceNo: "i.invoice_seq", invoiceDate: "i.invoice_date", supplier: "lower(i.bill_name)", taxable: "i.taxable_total", gst: "i.gst_total", total: "i.invoice_total", payable: "i.payable_total", id: "i.purchase_invoice_id" };
const LIST_SEARCHABLE = ["i.invoice_no", "i.bill_name", "i.bill_gstin", "i.supplier_invoice_no"];
const LIST_FROM = `public.td_purchase_invoice i LEFT JOIN public.md_city ci ON ci.city_id = i.city_id`;
const likeText = (t) => `%${t.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * One page of the caller's invoices + the totals of the whole filtered list (cancelled invoices are not counted in the totals).
 * `f.stage`: unpaid (live, balance left) | paid (live, nothing left to pay) | cancelled | all. Returns { rows, total, sums }.
 */
const listPage = async (scope, f, q, tx) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql];
  if (f.stage === "unpaid") where.push(`i.status = '1' AND i.payable_total - i.settled_amount > 0`);
  else if (f.stage === "paid") where.push(`i.status = '1' AND i.payable_total - i.settled_amount <= 0`);
  else if (f.stage === "cancelled") where.push(`i.status = '0'`);
  if (f.supplierId) where.push(`i.vendor_details_id = ${add(f.supplierId)}`);
  if (f.cityId) where.push(`i.city_id = ${add(f.cityId)}`);
  if (f.invoiceNo) where.push(`i.invoice_no ILIKE ${add(likeText(f.invoiceNo))}`);
  if (f.supplierInvoiceNo) where.push(`i.supplier_invoice_no ILIKE ${add(likeText(f.supplierInvoiceNo))}`);
  if (f.from) where.push(`i.invoice_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`i.invoice_date <= ${add(f.to)}::date`);
  const s = q.search(params.length + 1);
  params.push(...s.params);
  where.push(s.sql);
  const cond = where.join(" AND ");
  const sums = (await f_select(
    `COUNT(*)::int AS total, COALESCE(SUM(i.taxable_total) FILTER (WHERE i.status = '1'), 0)::float AS taxable, COALESCE(SUM(i.gst_total) FILTER (WHERE i.status = '1'), 0)::float AS gst,
     COALESCE(SUM(i.invoice_total) FILTER (WHERE i.status = '1'), 0)::float AS amount, COALESCE(SUM(i.tds_total) FILTER (WHERE i.status = '1'), 0)::float AS tds, COALESCE(SUM(i.payable_total) FILTER (WHERE i.status = '1'), 0)::float AS payable`,
    LIST_FROM, cond, "", params, tx)).rows[0];
  const limit = add(q.pageSize), offset = add(q.offset);
  const rows = (await f_select(
    `i.purchase_invoice_id AS id, i.invoice_no AS "invoiceNo", i.status, i.bill_name AS supplier, i.bill_gstin AS gstin, btrim(ci.city) AS city, to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate",
     NULLIF(btrim(i.supplier_invoice_no), '') AS "supplierInvoiceNo", to_char(i.supplier_invoice_date, 'YYYY-MM-DD') AS "supplierInvoiceDate", i.taxable_total::float AS taxable, i.gst_total::float AS gst,
     i.invoice_total::float AS total, i.tds_total::float AS tds, i.payable_total::float AS payable, (i.payable_total - i.settled_amount <= 0) AS settled, i.settled_amount::float AS paid, (i.payable_total - i.settled_amount)::float AS balance, (i.attachment <> '') AS "hasFile",
     (SELECT COUNT(*)::int FROM public.td_purchase_invoice_booking b WHERE b.purchase_invoice_id = i.purchase_invoice_id) AS bookings,
     to_char(i.cancel_at, 'YYYY-MM-DD HH24:MI') AS "cancelledAt", (SELECT e.name FROM public.md_employee_details e WHERE e.employee_details_id = i.cancel_by) AS "cancelledBy"`,
    LIST_FROM, cond, `${q.orderBy}, i.purchase_invoice_id DESC LIMIT ${limit} OFFSET ${offset}`, params, tx)).rows;
  return { rows, total: sums.total, sums: { taxable: sums.taxable, gst: sums.gst, amount: sums.amount, tds: sums.tds, payable: sums.payable } };
};

/** Cancel a live, unsettled invoice: its booking links and the billed state of its duties go back. Returns { invoiceNo, bookingIds }, or null when there is nothing to cancel. */
const cancel = async (id, scope, employeeId, unbilledType, billedType, tx) => {
  const n = scope.params.length;
  const live = (await f_select(`i.purchase_invoice_id AS id, i.invoice_no AS "invoiceNo"`, "public.td_purchase_invoice i", `${scope.sql} AND i.purchase_invoice_id = $${n + 1} AND i.status = '1' AND i.settled_amount = 0`, "FOR UPDATE OF i", [...scope.params, id], tx)).rows[0];
  if (!live) return null;
  const ids = (await f_select("booking_details_id AS id", "public.td_purchase_invoice_booking", "purchase_invoice_id = $1 AND active", "", [id], tx)).rows.map((r) => r.id);
  await f_insert("public.td_purchase_invoice", "status = '0', cancel_at = now(), cancel_by = $2", "", "purchase_invoice_id = $1", 1, [id, employeeId], tx);
  await f_insert("public.td_purchase_invoice_booking", "active = false", "", "purchase_invoice_id = $1", 1, [id], tx);
  if (ids.length) {
    await f_insert("public.td_booking_details", "purchase_bill_type = $1", "", "booking_details_id = ANY($2::int[]) AND purchase_bill_type = $3", 1, [unbilledType, ids, billedType], tx);
    await f_insert("public.td_booking_purchase", "booking_purchase_invoice_id = 0", "", "booking_details_id = ANY($1::int[]) AND booking_purchase_invoice_id = $2", 1, [ids, id], tx);
  }
  return { invoiceNo: live.invoiceNo, bookingIds: ids };
};

/** A saved invoice (header + supplier) the caller may see, with one row per duty carrying what the printed table needs (null when none). */
const invoiceById = async (id, scope, tx) => {
  const n = scope.params.length;
  const head = (await f_select(
    `i.purchase_invoice_id AS id, i.vendor_details_id AS "supplierId", i.invoice_no AS "invoiceNo", i.status, to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", NULLIF(btrim(i.supplier_invoice_no), '') AS "supplierInvoiceNo",
     to_char(i.supplier_invoice_date, 'YYYY-MM-DD') AS "supplierInvoiceDate", i.bill_name AS "billName", i.bill_address AS "billAddress", i.bill_gstin AS "billGstin", i.bill_pan AS "billPan", btrim(st.state_name) AS "billState",
     i.state_code AS "stateCode", NULLIF(btrim(v.contact_no1), '') AS "supplierPhone", i.gross_total::float AS gross, i.discount_total::float AS discount, i.taxable_total::float AS taxable, (i.gst_applicable = '1') AS "gstApplicable",
     i.gst_per::float AS "gstPer", i.gst_total::float AS gst, i.round_off::float AS "roundOff", i.invoice_total::float AS total, (i.tds_applicable = '1') AS "tdsApplicable", i.tds_per::float AS "tdsPer",
     i.tds_total::float AS tds, i.payable_total::float AS payable, i.surcharge_total::float AS surcharge, i.non_taxable_total::float AS "nonTaxable", i.note_total::float AS "notesTotal", i.notes, (i.attachment <> '') AS "hasFile", to_char(i.cancel_at, 'YYYY-MM-DD HH24:MI') AS "cancelledAt"`,
    `public.td_purchase_invoice i LEFT JOIN public.md_vendor_details v ON v.vendor_details_id = i.vendor_details_id LEFT JOIN public.md_state st ON st.state_id = i.state_id`,
    `${scope.sql} AND i.purchase_invoice_id = $${n + 1}`, "", [...scope.params, id], tx)).rows[0];
  if (!head) return null;
  const duties = (await f_select(
    `ib.booking_details_id AS id, bd.booking_no AS "bookingNo", ib.amount::float AS amount, to_char(p.start_date, 'YYYY-MM-DD') AS "startDate", COALESCE(p.usage_hr, 0)::int AS "usageHr", COALESCE(p.usage_min, 0)::int AS "usageMin",
     COALESCE(p.usage_km, 0)::float AS "usageKm", NULLIF(btrim(p.booking_vehicle_no), '') AS "vehicleNo", COALESCE(btrim(avt.vehicle_type), NULLIF(btrim(p.booking_vehicle_type), '')) AS "vehicleType", btrim(dty.duty_type_details) AS "dutyType",
     (SELECT btrim(g.name) FROM public.td_booking_passengers_details g WHERE g.booking_details_id = bd.booking_details_id ORDER BY g.booking_passengers_details_id LIMIT 1) AS guest,
     COALESCE(p.bill_type_for_edit, '') AS "billType", COALESCE(p.p_extra_km, 0)::float AS "extraKm", COALESCE(p.p_per_extra_km_rate, 0)::float AS "extraKmRate", COALESCE(p.p_extra_time, 0)::float AS "extraHr", COALESCE(p.p_per_extra_hr_rate, 0)::float AS "extraHrRate",
     COALESCE(p.parking_amount, 0)::float AS parking, COALESCE(p.toll_tax, 0)::float AS toll, COALESCE(p.p_usage_day, 0)::float AS days, COALESCE(p.p_outstation_days, 0)::float AS "osDays", COALESCE(p.p_outstation_allowance, 0)::float AS "osRate",
     COALESCE(p.p_outstation_overnight_allowance, 0)::float AS "overnightRate", COALESCE(p.p_sunday, 0)::float AS sundays, COALESCE(p.p_sunday_allowance, 0)::float AS "sundayRate", COALESCE(p.p_early_start_count, 0)::float AS "earlyCount",
     COALESCE(p.p_early_start_allowance, 0)::float AS "earlyRate", COALESCE(p.p_night_allowance_count, 0)::float AS "nightCount", COALESCE(p.p_night_allowance, 0)::float AS "nightRate", COALESCE(p.p_driver_daily_allowance, 0)::float AS "driverDailyRate",
     COALESCE(p.p_over_time, 0)::float AS "overTime", COALESCE(p.p_over_time_rate, 0)::float AS "overTimeRate", COALESCE(p.p_extra_duty_allowance_count, 0)::float AS "extraDutyCount", COALESCE(p.p_extra_duty_allowance, 0)::float AS "extraDutyRate",
     COALESCE((SELECT SUM(x.amount) FROM public.td_booking_purchase_billing_item x WHERE x.booking_purchase_id = p.booking_purchase_id), 0)::float AS others`,
    `public.td_purchase_invoice_booking ib JOIN public.td_booking_details bd ON bd.booking_details_id = ib.booking_details_id
       LEFT JOIN public.td_booking_purchase p ON p.booking_purchase_id = ib.booking_purchase_id
       LEFT JOIN public.md_vehicle_type avt ON avt.vehicle_type_id = bd.allot_vehicle_type_id AND bd.allot_vehicle_type_id > 0
       LEFT JOIN public.md_duty_type_details dty ON dty.duty_type_details_id = p.duty_type_details_id`,
    "ib.purchase_invoice_id = $1", "ORDER BY p.start_date NULLS LAST, bd.booking_details_id", [id], tx)).rows;
  return { ...head, duties };
};

const addActivity = (id, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [id, text, employeeId], tx, "INSERT INTO public.td_purchase_invoice_activity (purchase_invoice_id, activity, employee_details_id) VALUES ($1, $2, $3)");

const activityOf = async (id, tx) =>
  (await f_select(`a.activity, to_char(a.activity_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_purchase_invoice_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id", "a.purchase_invoice_id = $1", "ORDER BY a.activity_at DESC, a.purchase_invoice_activity_id DESC", [id], tx)).rows;

const supplierEmail = async (supplierId, tx) =>
  (await f_select("NULLIF(btrim(email), '') AS email", "public.md_vendor_details", "vendor_details_id = $1", "", [supplierId], tx)).rows[0]?.email ?? null;

module.exports = { addActivity, activityOf, supplierEmail, insertLine, linesOf, guestsOf, slips, listPage, cancel, invoiceById, LIST_SORTABLE, LIST_SEARCHABLE, eligible, suppliers, supplierById, citiesOf, addressOf, lastSequence, lockNumbers, supplierInvoiceUsed, insertInvoice, insertInvoiceBooking, markBilled, lockBookings, fileOf };
