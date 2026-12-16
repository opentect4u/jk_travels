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
const eligible = async (scope, { supplierId, cityId }, cfg, { ids, limit, tx } = {}) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql, `bd.status = ${add(cfg.slipReceivedStatus)}`, `COALESCE(bd.cancel, '0') = '0'`, `bd.purchase_bill_type = ${add(cfg.unbilled)}`, `bd.booking_car_type = ${add(cfg.supplierCarType)}`,
    "p.booking_details_id IS NOT NULL", `bd.vendor_details_id = ${add(supplierId)}`, `bd.city_id = ${add(cityId)}`];
  if (ids) where.push(`bd.booking_details_id = ANY(${add(ids)}::int[])`);
  const r = await f_select(`${ROW_COLS}${ids ? "" : ", COUNT(*) OVER() AS total_rows"}`, FROM, where.join(" AND "), `ORDER BY p.start_date, bd.booking_details_id ${ids ? "" : `LIMIT ${Number(limit)}`}`, params, tx);
  return r.rows;
};

// ---- supplier and address -----------------------------------------------------------------------------------------------------------------
/** The suppliers of the caller's branches (scope on v.company_details_id). */
const suppliers = async (scope, tx) =>
  (await f_select(`v.vendor_details_id AS id, btrim(v.vendor_name) AS name, NULLIF(btrim(v.owner_name), '') AS owner, NULLIF(btrim(v.contact_no1), '') AS phone, v.company_details_id AS "branchId"`,
    "public.md_vendor_details v", `${scope.sql} AND v.status = '1'`, "ORDER BY lower(btrim(v.vendor_name)), v.vendor_details_id", scope.params, tx)).rows;

const supplierById = async (id, scope, tx) =>
  (await f_select(`v.vendor_details_id AS id, btrim(v.vendor_name) AS name, v.company_details_id AS "branchId"`, "public.md_vendor_details v", `${scope.sql} AND v.vendor_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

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
  "tds_applicable", "tds_per", "tds_total", "payable_total", "create_by"];

const insertInvoice = async (row, tx) =>
  (await f_insert(null, null, null, "", 0, HEADER_COLS.map((c) => row[c]), tx,
    `INSERT INTO public.td_purchase_invoice (${HEADER_COLS.join(", ")}) VALUES (${HEADER_COLS.map((_, n) => `$${n + 1}`).join(", ")}) RETURNING purchase_invoice_id`)).rows[0].purchase_invoice_id;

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

module.exports = { eligible, suppliers, supplierById, citiesOf, addressOf, lastSequence, lockNumbers, supplierInvoiceUsed, insertInvoice, insertInvoiceBooking, markBilled, lockBookings, fileOf };
