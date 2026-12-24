/**
 * Dashboard figures. Every function takes `q` (bound parameters + the branch scope, see services/dashboard.service.js) and the day `d` (YYYY-MM-DD).
 * Read only; each is one query.
 */
const { f_select } = require("./MasterModule");

const one = async (sql, q) => (await f_select(null, null, "", "", q.list, null, sql)).rows[0] ?? {};
const all = async (sql, q) => (await f_select(null, null, "", "", q.list, null, sql)).rows;
const num = (e) => `COALESCE(${e}, 0)::float`;
const LIVE_BOOKING = "COALESCE(bd.cancel, '0') = '0'";

/** The work flow of bookings: how many are waiting at every step, and the urgent part of each. `win` = { fromMonths, toMonths } of the booking list tabs. */
function pipeline(q, d, win, o) {
  const D = `${q.p(d)}::date`;
  const inWin = `bd.start_date BETWEEN ${D} - make_interval(months => ${q.p(-win.fromMonths)}) AND ${D} + make_interval(months => ${q.p(win.toMonths)})`;
  const slipLate = q.p(o.slipOverdueDays);
  const supplier = "bd.booking_car_type = '2' AND bd.vendor_details_id > 0";
  return one(`SELECT
      COUNT(*) FILTER (WHERE bd.status = '2' AND ${inWin})::int AS booked,
      COUNT(*) FILTER (WHERE bd.status = '2' AND bd.start_date BETWEEN ${D} AND ${D} + 1)::int AS "bookedSoon",
      COUNT(*) FILTER (WHERE bd.status = '2' AND bd.start_date < ${D} AND ${inWin})::int AS "bookedPast",
      COUNT(*) FILTER (WHERE bd.status = '3' AND ${inWin})::int AS allotted,
      COUNT(*) FILTER (WHERE bd.status = '3' AND bd.start_date <= ${D} AND ${inWin})::int AS "allottedDue",
      COUNT(*) FILTER (WHERE bd.status = '4' AND ${inWin})::int AS dispatched,
      COUNT(*) FILTER (WHERE bd.status = '4' AND bd.end_date < ${D} - ${slipLate}::int AND ${inWin})::int AS "slipLate",
      COUNT(*) FILTER (WHERE bd.status = '5' AND bd.sales_bill_type = '1')::int AS "salesToClose",
      COUNT(*) FILTER (WHERE bd.status = '5' AND bd.sales_bill_type = '2')::int AS "salesToBill",
      ${num("SUM(bd.total_sales_value) FILTER (WHERE bd.status = '5' AND bd.sales_bill_type = '2')")} AS "salesToBillValue",
      COUNT(*) FILTER (WHERE bd.status = '5' AND bd.purchase_bill_type = '1' AND ${supplier})::int AS "purchaseToClose",
      COUNT(*) FILTER (WHERE bd.status = '5' AND bd.purchase_bill_type = '2' AND ${supplier})::int AS "purchaseToBill",
      ${num("SUM(bd.total_pv) FILTER (WHERE bd.status = '5' AND bd.purchase_bill_type = '2' AND " + supplier + ")")} AS "purchaseToBillValue",
      COUNT(*) FILTER (WHERE bd.status <> '8' AND bd.start_date = ${D})::int AS "startToday",
      COUNT(*) FILTER (WHERE bd.status <> '8' AND bd.start_date = ${D} + 1)::int AS "startTomorrow",
      COUNT(*) FILTER (WHERE bd.status IN ('3','4','5','6','7') AND bd.start_date <= ${D} AND bd.end_date >= ${D})::int AS "onRoad"
    FROM public.td_booking_details bd
    WHERE ${q.scope("bd.company_details_id")} AND ${LIVE_BOOKING} AND bd.start_date >= ${D} - make_interval(months => ${q.p(Math.max(-win.fromMonths, 24))}) AND bd.start_date <= ${D} + make_interval(months => ${q.p(win.toMonths + 1)})`, q);
}

/** Bookings cancelled today (by cancellation date). */
const cancelledToday = (q, d) => one(`SELECT COUNT(*)::int AS n FROM public.td_booking_details bd WHERE ${q.scope("bd.company_details_id")} AND bd.status = '8' AND left(bd.cancellation_date, 10) = ${q.p(d)}`, q);

/** Customers' side: invoiced this month, money received this month, what is still owed (and the overdue part), receipts not settled. */
function receivables(q, d, overdueDays) {
  const D = `${q.p(d)}::date`, od = q.p(overdueDays);
  const si = q.scope("i.company_details_id");
  const sr = q.scope("r.company_details_id");
  return one(`SELECT
      (SELECT ${num("SUM(i.invoice_total)")} FROM public.td_sales_invoice i WHERE ${si} AND i.status = '1' AND i.invoice_date >= date_trunc('month', ${D})::date AND i.invoice_date <= ${D}) AS "monthInvoiced",
      (SELECT COUNT(*)::int FROM public.td_sales_invoice i WHERE ${si} AND i.status = '1' AND i.invoice_date >= date_trunc('month', ${D})::date AND i.invoice_date <= ${D}) AS "monthInvoices",
      x.unpaid, x.balance, x.overdue, x."overdueBalance",
      (SELECT ${num("SUM(r.amount)")} FROM public.td_sales_receipt r WHERE ${sr} AND r.status <> '3' AND r.receipt_date >= date_trunc('month', ${D})::date AND r.receipt_date <= ${D}) AS "monthReceived",
      (SELECT COUNT(*)::int FROM public.td_sales_receipt r WHERE ${sr} AND r.status = '1') AS "receiptsToSettle"
    FROM (SELECT COUNT(*)::int AS unpaid, ${num("SUM(i.payable_total - i.settled_amount)")} AS balance,
            COUNT(*) FILTER (WHERE i.invoice_date < ${D} - ${od}::int)::int AS overdue, ${num(`SUM(i.payable_total - i.settled_amount) FILTER (WHERE i.invoice_date < ${D} - ${od}::int)`)} AS "overdueBalance"
          FROM public.td_sales_invoice i WHERE ${si} AND i.status = '1' AND i.payable_total - i.settled_amount > 0) x`, q);
}

/** Suppliers' side: purchase invoices this month, paid this month, still payable, payments not settled. */
function payables(q, d) {
  const D = `${q.p(d)}::date`;
  const pi = q.scope("i.company_details_id");
  const pp = q.scope("p.company_details_id");
  return one(`SELECT
      (SELECT ${num("SUM(i.invoice_total)")} FROM public.td_purchase_invoice i WHERE ${pi} AND i.status = '1' AND i.invoice_date >= date_trunc('month', ${D})::date AND i.invoice_date <= ${D}) AS "monthInvoiced",
      (SELECT COUNT(*)::int FROM public.td_purchase_invoice i WHERE ${pi} AND i.status = '1' AND i.invoice_date >= date_trunc('month', ${D})::date AND i.invoice_date <= ${D}) AS "monthInvoices",
      (SELECT COUNT(*)::int FROM public.td_purchase_invoice i WHERE ${pi} AND i.status = '1' AND i.payable_total - i.settled_amount > 0) AS unpaid,
      (SELECT ${num("SUM(i.payable_total - i.settled_amount)")} FROM public.td_purchase_invoice i WHERE ${pi} AND i.status = '1' AND i.payable_total - i.settled_amount > 0) AS balance,
      (SELECT ${num("SUM(p.amount)")} FROM public.td_purchase_payment p WHERE ${pp} AND p.status <> '3' AND p.payment_date >= date_trunc('month', ${D})::date AND p.payment_date <= ${D}) AS "monthPaid",
      (SELECT COUNT(*)::int FROM public.td_purchase_payment p WHERE ${pp} AND p.status = '1') AS "paymentsToSettle"`, q);
}

/** Vehicle papers (newest validity of each vehicle + document) and driver licences / letters: expired, and expiring within `warn` days. */
function documents(q, d, warn) {
  const D = `${q.p(d)}::date`, w = q.p(warn);
  const sv = q.scope("v.company_details_id"), sd = q.scope("dr.company_details_id");
  return one(`SELECT COUNT(*) FILTER (WHERE vu < ${D})::int AS expired, COUNT(*) FILTER (WHERE vu >= ${D} AND vu <= ${D} + ${w}::int)::int AS expiring FROM (
      SELECT doc.vu FROM public.md_vehicle_details v JOIN (SELECT vehicle_details_id, doc_type, MAX(valid_upto) AS vu FROM public.md_vehicle_document GROUP BY vehicle_details_id, doc_type) doc ON doc.vehicle_details_id = v.vehicle_details_id
        WHERE ${sv} AND v.status = '1'
      UNION ALL SELECT dr.dl_expire FROM public.md_driver_details dr WHERE ${sd} AND dr.status = '1' AND dr.dl_expire IS NOT NULL
      UNION ALL SELECT dr.auth_letter_valid_upto FROM public.md_driver_details dr WHERE ${sd} AND dr.status = '1' AND dr.auth_letter_valid_upto IS NOT NULL) x WHERE vu <= ${D} + ${w}::int`, q);
}

/** Own cars and drivers: how many there are and how many are on a trip today. */
function fleet(q, d) {
  const D = `${q.p(d)}::date`;
  const sb = q.scope("bd.company_details_id");
  return one(`SELECT
      (SELECT COUNT(*)::int FROM public.md_vehicle_details v WHERE ${q.scope("v.company_details_id")} AND v.status = '1') AS vehicles,
      (SELECT COUNT(*)::int FROM public.md_driver_details dr WHERE ${q.scope("dr.company_details_id")} AND dr.status = '1') AS drivers,
      COUNT(DISTINCT NULLIF(btrim(dd.vehicle_no), ''))::int AS "vehiclesBusy", COUNT(DISTINCT NULLIF(dd.driver_details_id, 0))::int AS "driversBusy"
    FROM public.td_booking_details bd
    JOIN LATERAL (SELECT x.vehicle_no, x.driver_details_id, x.vendor_or_own_car FROM public.td_booking_driver_details x WHERE x.booking_details_id = bd.booking_details_id ORDER BY x.booking_driver_details_id DESC LIMIT 1) dd ON dd.vendor_or_own_car = '1'
    WHERE ${sb} AND ${LIVE_BOOKING} AND bd.status IN ('3','4','5','6','7') AND bd.start_date <= ${D} AND bd.end_date >= ${D}`, q);
}

/** Bookings per trip start day (live and cancelled) from `from` to `to`. */
function bookingTrend(q, from, to) {
  const F = q.p(from), T = q.p(to);
  return all(`SELECT to_char(g.day, 'YYYY-MM-DD') AS day, COALESCE(b.live, 0)::int AS live, COALESCE(b.cancelled, 0)::int AS cancelled
    FROM generate_series(${F}::date, ${T}::date, interval '1 day') g(day)
    LEFT JOIN (SELECT bd.start_date AS day, COUNT(*) FILTER (WHERE bd.status <> '8') AS live, COUNT(*) FILTER (WHERE bd.status = '8') AS cancelled
      FROM public.td_booking_details bd WHERE ${q.scope("bd.company_details_id")} AND bd.start_date BETWEEN ${F}::date AND ${T}::date GROUP BY bd.start_date) b ON b.day = g.day::date
    ORDER BY g.day`, q);
}

/** Sales and purchase invoiced per month, the last `months` months up to `d`. `withPurchase` = false leaves the purchase figures at 0. */
function moneyTrend(q, d, months, withSales, withPurchase) {
  const D = `${q.p(d)}::date`, m = q.p(months - 1);
  const ss = q.scope("i.company_details_id"), ps = q.scope("i.company_details_id");
  return all(`SELECT to_char(g.m, 'YYYY-MM') AS month, COALESCE(s.v, 0)::float AS sales, COALESCE(p.v, 0)::float AS purchase
    FROM generate_series(date_trunc('month', ${D}) - make_interval(months => ${m}::int), date_trunc('month', ${D}), interval '1 month') g(m)
    LEFT JOIN (SELECT date_trunc('month', i.invoice_date) AS m, SUM(i.invoice_total) AS v FROM public.td_sales_invoice i WHERE ${withSales ? "TRUE" : "FALSE"} AND ${ss} AND i.status = '1' GROUP BY 1) s ON s.m = g.m
    LEFT JOIN (SELECT date_trunc('month', i.invoice_date) AS m, SUM(i.invoice_total) AS v FROM public.td_purchase_invoice i WHERE ${withPurchase ? "TRUE" : "FALSE"} AND ${ps} AND i.status = '1' GROUP BY 1) p ON p.m = g.m
    ORDER BY g.m`, q);
}

/** The customers with the most bookings this month (trip start date), with the sales value of their closed duties. */
function topCustomers(q, d, limit) {
  const D = q.p(d);
  return all(`SELECT btrim(cu.company_name) AS customer, COUNT(*)::int AS bookings, ${num("SUM(bd.total_sales_value)")} AS "salesValue"
    FROM public.td_booking_details bd JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = bd.company_customer_details_id
    WHERE ${q.scope("bd.company_details_id")} AND bd.status <> '8' AND bd.start_date >= date_trunc('month', ${D}::date)::date AND bd.start_date < (date_trunc('month', ${D}::date) + interval '1 month')::date
    GROUP BY cu.company_customer_details_id, btrim(cu.company_name) ORDER BY bookings DESC, "salesValue" DESC LIMIT ${q.p(limit)}`, q);
}

/** Every branch side by side (global view): today's trips, the work waiting at each step and the money still to come in. */
function branches(q, d, overdueDays) {
  const D = `${q.p(d)}::date`, od = q.p(overdueDays);
  return all(`SELECT c.company_details_id AS id, btrim(c.company_name) AS branch, COALESCE(b."startToday", 0)::int AS "startToday", COALESCE(b."onRoad", 0)::int AS "onRoad",
      COALESCE(b."toAllot", 0)::int AS "toAllot", COALESCE(b."toClose", 0)::int AS "toClose", COALESCE(b."toBill", 0)::int AS "toBill",
      COALESCE(s."monthInvoiced", 0)::float AS "monthInvoiced", COALESCE(s.balance, 0)::float AS balance, COALESCE(s."overdueBalance", 0)::float AS "overdueBalance"
    FROM public.md_company_details c
    LEFT JOIN (SELECT bd.company_details_id AS id,
        COUNT(*) FILTER (WHERE bd.status <> '8' AND bd.start_date = ${D}) AS "startToday",
        COUNT(*) FILTER (WHERE bd.status IN ('3','4','5','6','7') AND bd.start_date <= ${D} AND bd.end_date >= ${D}) AS "onRoad",
        COUNT(*) FILTER (WHERE bd.status = '2' AND bd.start_date BETWEEN ${D} AND ${D} + 1) AS "toAllot",
        COUNT(*) FILTER (WHERE bd.status = '5' AND bd.sales_bill_type = '1') AS "toClose",
        COUNT(*) FILTER (WHERE bd.status = '5' AND bd.sales_bill_type = '2') AS "toBill"
      FROM public.td_booking_details bd WHERE ${LIVE_BOOKING} AND bd.start_date >= ${D} - interval '24 months' AND bd.start_date <= ${D} + interval '6 months' GROUP BY bd.company_details_id) b ON b.id = c.company_details_id
    LEFT JOIN (SELECT i.company_details_id AS id,
        SUM(i.invoice_total) FILTER (WHERE i.invoice_date >= date_trunc('month', ${D})::date AND i.invoice_date <= ${D}) AS "monthInvoiced",
        SUM(i.payable_total - i.settled_amount) FILTER (WHERE i.payable_total - i.settled_amount > 0) AS balance,
        SUM(i.payable_total - i.settled_amount) FILTER (WHERE i.payable_total - i.settled_amount > 0 AND i.invoice_date < ${D} - ${od}::int) AS "overdueBalance"
      FROM public.td_sales_invoice i WHERE i.status = '1' GROUP BY i.company_details_id) s ON s.id = c.company_details_id
    ORDER BY c.sequence, c.company_name`, q);
}

/** The latest changes / failures of the audit trail. */
const activity = (q, types, hideUpdateModules, hidePathEnds, limit) => all(`SELECT a.audit_trail_id AS id, to_char(a.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS at, a.action_type AS type, a.level, a.user_name AS "userName", a.narration
    FROM public.td_audit_trail a WHERE a.is_deleted = '0' AND a.action_type = ANY(${q.p(types)}::text[]) AND (a.action_type <> 'ERROR' OR a.level = 'ERROR')
      AND NOT (a.action_type = 'UPDATE' AND COALESCE(a.module, '') = ANY(${q.p(hideUpdateModules)}::text[]))
      AND NOT (regexp_replace(split_part(COALESCE(a.api_path, ''), '?', 1), '^.*/', '') = ANY(${q.p(hidePathEnds)}::text[])) ORDER BY a.created_at DESC LIMIT ${q.p(limit)}`, q);

/** Locked user accounts (5 wrong passwords). */
const lockedUsers = (q) => one("SELECT COUNT(*)::int AS n FROM public.md_user WHERE locked_at IS NOT NULL", q);

module.exports = { pipeline, cancelledToday, receivables, payables, documents, fleet, bookingTrend, moneyTrend, topCustomers, branches, activity, lockedUsers };
