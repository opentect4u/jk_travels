/**
 * The report catalogue. One entry per report: what the user may filter on, the columns of the result and the SQL that makes it.
 *
 *   filters  type "dateRange" (keys from / to), "id" (a master record, `source` names the list) or "enum" (`options`)
 *   columns  type text | date | int | money | decimal; `total: true` = summed in the closing row (all pages); `hide: md|lg|xl` = not shown on screens narrower than that (always in the download)
 *   sql(c)   returns the INNER query: it must return one column per `columns` key (camelCase, quoted). Every value goes through c.q.p(value) (a bound parameter)
 *            and the branch scope through c.q.scope(column). The engine sorts / searches / pages / totals on top of it.
 */
const config = require("../../config");

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
/** CASE expression turning a billing company code into its label. */
const billingCase = (col) => `CASE ${col} ${config.salesInvoices.billingFrom.map((b) => `WHEN ${lit(b.value)} THEN ${lit(b.code)}`).join(" ")} ELSE '' END`;
const modeCase = (list, col) => `CASE ${col}::int ${list.map((m) => `WHEN ${m.value} THEN ${lit(m.label)}`).join(" ")} ELSE '' END`;
const day = (col) => `to_char(${col}, 'YYYY-MM-DD')`;
const money = (expr) => `COALESCE(${expr}, 0)::float`;

const DATES = (label, def = "fy") => ({ key: "range", type: "dateRange", label, default: def });
const CUSTOMER = { key: "customerId", type: "id", source: "customers", label: "Customer" };
const SUPPLIER = { key: "supplierId", type: "id", source: "suppliers", label: "Supplier" };
const CITY = { key: "cityId", type: "id", source: "cities", label: "City" };
const VTYPE = { key: "vehicleTypeId", type: "id", source: "vehicleTypes", label: "Vehicle type" };
const col = (key, header, type = "text", extra = {}) => ({ key, header, type, ...extra });

const between = (c, expr) => {
  const w = [];
  if (c.f.from) w.push(`${expr} >= ${c.q.p(c.f.from)}::date`);
  if (c.f.to) w.push(`${expr} <= ${c.q.p(c.f.to)}::date`);
  return w;
};

const BOOKED = "'3','4','5','6','7'"; // allotted or beyond
const OWN_CAR = "dd.vendor_or_own_car = '1'";
const LAST_DRIVER = (alias = "dd") => `LEFT JOIN LATERAL (SELECT * FROM public.td_booking_driver_details x WHERE x.booking_details_id = bd.booking_details_id ORDER BY x.booking_driver_details_id DESC LIMIT 1) ${alias} ON bd.status IN (${BOOKED})`;
const STATUS_LABEL = `CASE bd.status WHEN '2' THEN 'Booked' WHEN '3' THEN 'Allotted' WHEN '8' THEN 'Cancelled' ELSE 'Dispatched' END`;

const GROUPS = {
  sales: { label: "Sales & receivables", perm: "reports-sales" },
  purchase: { label: "Purchase & payables", perm: "reports-purchase" },
  operations: { label: "Operations", perm: "reports-operations" },
};

const REPORTS = [
  // ---- sales ------------------------------------------------------------------------------------------------------------------------------
  {
    key: "sales-register", group: "sales", title: "Sales register", description: "Every sales invoice of the period with its GST, what was received and what is left. Cancelled invoices are listed with zero value.",
    filters: [DATES("Invoice date"), CUSTOMER, { key: "status", type: "enum", label: "Status", options: [{ value: "1", label: "Live" }, { value: "0", label: "Cancelled" }] }],
    columns: [col("invoiceDate", "Invoice date", "date"), col("invoiceNo", "Invoice no."), col("invoiceFor", "Invoice for", "text", { hide: "lg" }), col("type", "Type", "text", { hide: "xl" }), col("customer", "Customer"), col("division", "Division", "text", { hide: "xl" }), col("gstin", "GST no.", "text", { hide: "xl" }),
      col("taxable", "Taxable amt.", "money", { total: true }), col("tax", "GST", "money", { total: true }), col("total", "Invoice amt.", "money", { total: true }), col("received", "Received", "money", { total: true, hide: "lg" }), col("balance", "Balance", "money", { total: true }), col("status", "Status")],
    defaultSort: "invoiceDate", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("i.company_details_id"), ...between(c, "i.invoice_date")];
      if (c.f.customerId) w.push(`i.company_customer_details_id = ${c.q.p(c.f.customerId)}`);
      if (c.f.status) w.push(`i.status = ${c.q.p(c.f.status)}`);
      const live = "i.status = '1'";
      return `SELECT ${day("i.invoice_date")} AS "invoiceDate", i.invoice_no AS "invoiceNo", ${billingCase("i.billing_from")} AS "invoiceFor", i.invoice_type AS "type", i.bill_name AS customer, i.bill_division AS division, i.bill_gstin AS gstin,
        CASE WHEN ${live} THEN ${money("i.taxable_total + i.non_taxable_total")} ELSE 0 END AS taxable, CASE WHEN ${live} THEN ${money("i.tax_total")} ELSE 0 END AS tax, CASE WHEN ${live} THEN ${money("i.invoice_total")} ELSE 0 END AS total,
        CASE WHEN ${live} THEN ${money("i.settled_amount")} ELSE 0 END AS received, CASE WHEN ${live} THEN ${money("i.payable_total - i.settled_amount")} ELSE 0 END AS balance, CASE WHEN ${live} THEN 'Live' ELSE 'Cancelled' END AS status
        FROM public.td_sales_invoice i WHERE ${w.join(" AND ")}`;
    },
  },
  {
    key: "customer-outstanding", group: "sales", title: "Customer outstanding", description: "What each customer still owes: invoiced, received and the balance, with the oldest unpaid invoice.",
    filters: [DATES("Invoice date", "none"), CUSTOMER, { key: "due", type: "enum", label: "Show", options: [{ value: "1", label: "Only customers with a balance" }, { value: "0", label: "All customers" }], default: "1", noAll: true }],
    columns: [col("customer", "Customer"), col("invoices", "Invoices", "int", { total: true, hide: "md" }), col("invoiced", "Invoiced", "money", { total: true }), col("received", "Received", "money", { total: true }), col("balance", "Balance", "money", { total: true }), col("oldestDue", "Oldest unpaid", "date", { hide: "lg" }), col("oldestDays", "Days", "int")],
    defaultSort: "balance", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("i.company_details_id"), "i.status = '1'", ...between(c, "i.invoice_date")];
      if (c.f.customerId) w.push(`i.company_customer_details_id = ${c.q.p(c.f.customerId)}`);
      return `SELECT btrim(cu.company_name) AS customer, COUNT(*)::int AS invoices, ${money("SUM(i.invoice_total)")} AS invoiced, ${money("SUM(i.settled_amount)")} AS received, ${money("SUM(i.payable_total - i.settled_amount)")} AS balance,
        ${day("MIN(i.invoice_date) FILTER (WHERE i.payable_total - i.settled_amount > 0)")} AS "oldestDue", (CURRENT_DATE - MIN(i.invoice_date) FILTER (WHERE i.payable_total - i.settled_amount > 0))::int AS "oldestDays"
        FROM public.td_sales_invoice i JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = i.company_customer_details_id WHERE ${w.join(" AND ")}
        GROUP BY cu.company_customer_details_id, btrim(cu.company_name) ${c.f.due === "0" ? "" : "HAVING SUM(i.payable_total - i.settled_amount) > 0"}`;
    },
  },
  {
    key: "receipts-register", group: "sales", title: "Receipts register", description: "Money received from customers: receipt, mode, cheque / transaction number and whether it is settled against invoices.",
    filters: [DATES("Receipt date", "month"), CUSTOMER, { key: "mode", type: "enum", label: "Mode", options: config.salesReceipts.paymentModes.map((m) => ({ value: String(m.value), label: m.label })) },
      { key: "status", type: "enum", label: "Status", options: [{ value: "1", label: "Unsettled" }, { value: "2", label: "Settled" }, { value: "3", label: "Cancelled" }] }],
    columns: [col("receiptDate", "Receipt date", "date"), col("receiptNo", "Receipt no."), col("receivedBy", "Received in", "text", { hide: "lg" }), col("customer", "Customer"), col("mode", "Mode"), col("chqNo", "Cheque / txn no.", "text", { hide: "lg" }), col("chqDate", "Cheque / txn date", "date", { hide: "xl" }), col("amount", "Amount", "money", { total: true }), col("status", "Status"), col("remarks", "Remarks", "text", { hide: "xl" })],
    defaultSort: "receiptDate", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("r.company_details_id"), ...between(c, "r.receipt_date")];
      if (c.f.customerId) w.push(`r.company_customer_details_id = ${c.q.p(c.f.customerId)}`);
      if (c.f.mode) w.push(`r.payment_mode_id = ${c.q.p(Number(c.f.mode))}`);
      if (c.f.status) w.push(`r.status = ${c.q.p(c.f.status)}`);
      return `SELECT ${day("r.receipt_date")} AS "receiptDate", r.receipt_no AS "receiptNo", ${billingCase("r.billing_from")} AS "receivedBy", btrim(cu.company_name) AS customer, ${modeCase(config.salesReceipts.paymentModes, "r.payment_mode_id")} AS mode,
        r.chq_txn_no AS "chqNo", ${day("r.chq_txn_date")} AS "chqDate", CASE WHEN r.status = '3' THEN 0 ELSE ${money("r.amount")} END AS amount, CASE r.status WHEN '1' THEN 'Unsettled' WHEN '2' THEN 'Settled' ELSE 'Cancelled' END AS status, r.remarks AS remarks
        FROM public.td_sales_receipt r LEFT JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = r.company_customer_details_id WHERE ${w.join(" AND ")}`;
    },
  },

  // ---- purchase ---------------------------------------------------------------------------------------------------------------------------
  {
    key: "purchase-register", group: "purchase", title: "Purchase register", description: "Every supplier invoice of the period with its GST, TDS, what was paid and what is left. Cancelled invoices are listed with zero value.",
    filters: [DATES("Invoice date"), SUPPLIER, { key: "status", type: "enum", label: "Status", options: [{ value: "1", label: "Live" }, { value: "0", label: "Cancelled" }] }],
    columns: [col("invoiceDate", "Invoice date", "date"), col("invoiceNo", "Invoice no."), col("supplier", "Supplier"), col("gstin", "GST no.", "text", { hide: "xl" }), col("billNo", "Supplier bill no.", "text", { hide: "lg" }), col("billDate", "Supplier bill date", "date", { hide: "xl" }),
      col("taxable", "Taxable amt.", "money", { total: true }), col("gst", "GST", "money", { total: true }), col("total", "Invoice amt.", "money", { total: true }), col("tds", "TDS", "money", { total: true, hide: "lg" }), col("payable", "Payable", "money", { total: true }),
      col("paid", "Paid", "money", { total: true, hide: "lg" }), col("balance", "Balance", "money", { total: true }), col("status", "Status")],
    defaultSort: "invoiceDate", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("i.company_details_id"), ...between(c, "i.invoice_date")];
      if (c.f.supplierId) w.push(`i.vendor_details_id = ${c.q.p(c.f.supplierId)}`);
      if (c.f.status) w.push(`i.status = ${c.q.p(c.f.status)}`);
      const L = (e) => `CASE WHEN i.status = '1' THEN ${money(e)} ELSE 0 END`;
      return `SELECT ${day("i.invoice_date")} AS "invoiceDate", i.invoice_no AS "invoiceNo", i.bill_name AS supplier, i.bill_gstin AS gstin, i.supplier_invoice_no AS "billNo", ${day("i.supplier_invoice_date")} AS "billDate",
        ${L("i.taxable_total + i.non_taxable_total")} AS taxable, ${L("i.gst_total")} AS gst, ${L("i.invoice_total")} AS total, ${L("i.tds_total")} AS tds, ${L("i.payable_total")} AS payable, ${L("i.settled_amount")} AS paid,
        ${L("i.payable_total - i.settled_amount")} AS balance, CASE WHEN i.status = '1' THEN 'Live' ELSE 'Cancelled' END AS status
        FROM public.td_purchase_invoice i WHERE ${w.join(" AND ")}`;
    },
  },
  {
    key: "supplier-outstanding", group: "purchase", title: "Supplier outstanding", description: "What is still to be paid to each supplier: invoiced, TDS, paid and the balance, with the oldest unpaid invoice.",
    filters: [DATES("Invoice date", "none"), SUPPLIER, { key: "due", type: "enum", label: "Show", options: [{ value: "1", label: "Only suppliers with a balance" }, { value: "0", label: "All suppliers" }], default: "1", noAll: true }],
    columns: [col("supplier", "Supplier"), col("invoices", "Invoices", "int", { total: true, hide: "md" }), col("invoiced", "Invoiced", "money", { total: true, hide: "lg" }), col("tds", "TDS", "money", { total: true, hide: "lg" }), col("payable", "Payable", "money", { total: true }), col("paid", "Paid", "money", { total: true }),
      col("balance", "Balance", "money", { total: true }), col("oldestDue", "Oldest unpaid", "date", { hide: "lg" }), col("oldestDays", "Days", "int")],
    defaultSort: "balance", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("i.company_details_id"), "i.status = '1'", ...between(c, "i.invoice_date")];
      if (c.f.supplierId) w.push(`i.vendor_details_id = ${c.q.p(c.f.supplierId)}`);
      return `SELECT btrim(v.vendor_name) AS supplier, COUNT(*)::int AS invoices, ${money("SUM(i.invoice_total)")} AS invoiced, ${money("SUM(i.tds_total)")} AS tds, ${money("SUM(i.payable_total)")} AS payable, ${money("SUM(i.settled_amount)")} AS paid,
        ${money("SUM(i.payable_total - i.settled_amount)")} AS balance, ${day("MIN(i.invoice_date) FILTER (WHERE i.payable_total - i.settled_amount > 0)")} AS "oldestDue", (CURRENT_DATE - MIN(i.invoice_date) FILTER (WHERE i.payable_total - i.settled_amount > 0))::int AS "oldestDays"
        FROM public.td_purchase_invoice i JOIN public.md_vendor_details v ON v.vendor_details_id = i.vendor_details_id WHERE ${w.join(" AND ")}
        GROUP BY v.vendor_details_id, btrim(v.vendor_name) ${c.f.due === "0" ? "" : "HAVING SUM(i.payable_total - i.settled_amount) > 0"}`;
    },
  },
  {
    key: "payments-register", group: "purchase", title: "Payments register", description: "Money paid to suppliers: payment, mode, cheque / transaction number and whether it is settled against invoices.",
    filters: [DATES("Payment date", "month"), SUPPLIER, { key: "mode", type: "enum", label: "Mode", options: config.purchasePayments.paymentModes.map((m) => ({ value: String(m.value), label: m.label })) },
      { key: "status", type: "enum", label: "Status", options: [{ value: "1", label: "Unsettled" }, { value: "2", label: "Settled" }, { value: "3", label: "Cancelled" }] }],
    columns: [col("paymentDate", "Payment date", "date"), col("paymentNo", "Payment no."), col("supplier", "Supplier"), col("mode", "Mode"), col("chqNo", "Cheque / txn no.", "text", { hide: "lg" }), col("chqDate", "Cheque / txn date", "date", { hide: "xl" }), col("amount", "Amount", "money", { total: true }), col("status", "Status"), col("remarks", "Remarks", "text", { hide: "xl" })],
    defaultSort: "paymentDate", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("p.company_details_id"), ...between(c, "p.payment_date")];
      if (c.f.supplierId) w.push(`p.vendor_details_id = ${c.q.p(c.f.supplierId)}`);
      if (c.f.mode) w.push(`p.payment_mode_id = ${c.q.p(Number(c.f.mode))}`);
      if (c.f.status) w.push(`p.status = ${c.q.p(c.f.status)}`);
      return `SELECT ${day("p.payment_date")} AS "paymentDate", p.payment_no AS "paymentNo", btrim(v.vendor_name) AS supplier, ${modeCase(config.purchasePayments.paymentModes, "p.payment_mode_id")} AS mode, p.chq_txn_no AS "chqNo", ${day("p.chq_txn_date")} AS "chqDate",
        CASE WHEN p.status = '3' THEN 0 ELSE ${money("p.amount")} END AS amount, CASE p.status WHEN '1' THEN 'Unsettled' WHEN '2' THEN 'Settled' ELSE 'Cancelled' END AS status, p.remarks AS remarks
        FROM public.td_purchase_payment p LEFT JOIN public.md_vendor_details v ON v.vendor_details_id = p.vendor_details_id WHERE ${w.join(" AND ")}`;
    },
  },
  {
    key: "tds-report", group: "purchase", title: "TDS deducted from suppliers", description: "Supplier-wise TDS held back on purchase invoices (for the quarterly TDS return): PAN, taxable value, rate and the TDS amount.",
    filters: [DATES("Invoice date", "fy"), SUPPLIER],
    columns: [col("supplier", "Supplier"), col("pan", "PAN"), col("invoices", "Invoices", "int", { total: true }), col("taxable", "Taxable amt.", "money", { total: true }), col("rate", "TDS %", "decimal"), col("tds", "TDS amount", "money", { total: true })],
    defaultSort: "tds", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("i.company_details_id"), "i.status = '1'", "i.tds_total > 0", ...between(c, "i.invoice_date")];
      if (c.f.supplierId) w.push(`i.vendor_details_id = ${c.q.p(c.f.supplierId)}`);
      return `SELECT btrim(i.bill_name) AS supplier, i.bill_pan AS pan, COUNT(*)::int AS invoices, ${money("SUM(i.taxable_total + i.non_taxable_total)")} AS taxable, i.tds_per::float AS rate, ${money("SUM(i.tds_total)")} AS tds
        FROM public.td_purchase_invoice i WHERE ${w.join(" AND ")} GROUP BY i.vendor_details_id, btrim(i.bill_name), i.bill_pan, i.tds_per`;
    },
  },
  {
    key: "gst-summary", group: "purchase", title: "GST summary (month-wise)", description: "GST charged on sales against GST paid on purchases, month by month, and the difference (the GST you owe, or can claim).",
    filters: [DATES("Invoice date", "fy")],
    columns: [col("month", "Month"), col("salesTaxable", "Sales taxable", "money", { total: true }), col("salesGst", "GST on sales", "money", { total: true }), col("purchaseTaxable", "Purchase taxable", "money", { total: true }), col("purchaseGst", "GST on purchases", "money", { total: true }), col("net", "Net GST payable", "money", { total: true })],
    defaultSort: "month", defaultDir: "asc",
    sql(c) {
      const sw = [c.q.scope("i.company_details_id"), "i.status = '1'", ...between(c, "i.invoice_date")];
      const pw = [c.q.scope("i.company_details_id"), "i.status = '1'", ...between(c, "i.invoice_date")];
      return `SELECT m AS month, ${money("SUM(st)")} AS "salesTaxable", ${money("SUM(sg)")} AS "salesGst", ${money("SUM(pt)")} AS "purchaseTaxable", ${money("SUM(pg)")} AS "purchaseGst", ${money("SUM(sg) - SUM(pg)")} AS net FROM (
          SELECT to_char(i.invoice_date, 'YYYY-MM') AS m, i.taxable_total + i.non_taxable_total AS st, i.tax_total AS sg, 0 AS pt, 0 AS pg FROM public.td_sales_invoice i WHERE ${sw.join(" AND ")}
          UNION ALL
          SELECT to_char(i.invoice_date, 'YYYY-MM'), 0, 0, i.taxable_total + i.non_taxable_total, i.gst_total FROM public.td_purchase_invoice i WHERE ${pw.join(" AND ")}) x GROUP BY m`;
    },
  },

  // ---- operations -------------------------------------------------------------------------------------------------------------------------
  {
    key: "booking-register", group: "operations", title: "Booking register", description: "Every booking of the period with its guest, car, driver, supplier and value (sales, purchase and the margin once the duty is closed).",
    filters: [DATES("Trip start date", "month"), CUSTOMER, SUPPLIER, CITY, VTYPE, { key: "status", type: "enum", label: "Status", options: [{ value: "2", label: "Booked" }, { value: "3", label: "Allotted" }, { value: "dispatched", label: "Dispatched / duty slip" }, { value: "8", label: "Cancelled" }] }],
    columns: [col("bookingNo", "Booking no."), col("startDate", "Start date", "date"), col("endDate", "End date", "date", { hide: "xl" }), col("customer", "Customer"), col("division", "Division", "text", { hide: "xl" }), col("guest", "Guest", "text", { hide: "lg" }), col("city", "City", "text", { hide: "md" }), col("vehicleType", "Vehicle type", "text", { hide: "lg" }), col("dutyType", "Duty type", "text", { hide: "xl" }),
      col("supplier", "Supplier", "text", { hide: "lg" }), col("carNo", "Vehicle no.", "text", { hide: "lg" }), col("driver", "Driver", "text", { hide: "xl" }), col("salesValue", "Sales value", "money", { total: true }), col("purchaseValue", "Purchase value", "money", { total: true, hide: "md" }), col("margin", "Margin", "money", { total: true }), col("status", "Status")],
    defaultSort: "startDate", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("bd.company_details_id"), ...between(c, "bd.start_date")];
      if (c.f.customerId) w.push(`bd.company_customer_details_id = ${c.q.p(c.f.customerId)}`);
      if (c.f.supplierId) w.push(`bd.vendor_details_id = ${c.q.p(c.f.supplierId)}`);
      if (c.f.cityId) w.push(`bd.city_id = ${c.q.p(c.f.cityId)}`);
      if (c.f.vehicleTypeId) w.push(`bd.vehicle_type_id = ${c.q.p(c.f.vehicleTypeId)}`);
      if (c.f.status === "dispatched") w.push("bd.status IN ('4','5','6','7')"); else if (c.f.status) w.push(`bd.status = ${c.q.p(c.f.status)}`);
      return `SELECT bd.booking_no AS "bookingNo", ${day("bd.start_date")} AS "startDate", ${day("bd.end_date")} AS "endDate", btrim(cu.company_name) AS customer, btrim(dv.division_name) AS division,
        (SELECT string_agg(p.name, ', ' ORDER BY p.booking_passengers_details_id) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS guest, btrim(ci.city) AS city, vt.vehicle_type AS "vehicleType",
        dt.duty_type_details AS "dutyType", btrim(ve.vendor_name) AS supplier, dd.vehicle_no AS "carNo", dd.name AS driver, ${money("bd.total_sales_value")} AS "salesValue", ${money("bd.total_pv")} AS "purchaseValue",
        CASE WHEN bd.total_sales_value > 0 AND bd.total_pv > 0 THEN ${money("bd.total_sales_value - bd.total_pv")} ELSE 0 END AS margin, ${STATUS_LABEL} AS status
        FROM public.td_booking_details bd LEFT JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = bd.company_customer_details_id
        LEFT JOIN public.md_company_customer_division_details dv ON dv.company_customer_division_details_id = bd.company_customer_division_details_id LEFT JOIN public.md_city ci ON ci.city_id = bd.city_id
        LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = bd.vehicle_type_id LEFT JOIN public.md_duty_type_details dt ON dt.duty_type_details_id = bd.duty_type_details_id
        LEFT JOIN public.md_vendor_details ve ON ve.vendor_details_id = bd.vendor_details_id ${LAST_DRIVER()} WHERE ${w.join(" AND ")}`;
    },
  },
  {
    key: "customer-business", group: "operations", title: "Customer-wise business", description: "For each customer: bookings, cancellations, and the sales value against the purchase value (margin) of the closed duties.",
    filters: [DATES("Trip start date", "fy"), CUSTOMER, CITY],
    columns: [col("customer", "Customer"), col("bookings", "Bookings", "int", { total: true }), col("cancelled", "Cancelled", "int", { total: true, hide: "md" }), col("closed", "Closed duties", "int", { total: true, hide: "lg" }), col("salesValue", "Sales value", "money", { total: true }), col("purchaseValue", "Purchase value", "money", { total: true, hide: "md" }), col("margin", "Margin", "money", { total: true }), col("marginPct", "Margin %", "decimal")],
    defaultSort: "salesValue", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("bd.company_details_id"), ...between(c, "bd.start_date")];
      if (c.f.customerId) w.push(`bd.company_customer_details_id = ${c.q.p(c.f.customerId)}`);
      if (c.f.cityId) w.push(`bd.city_id = ${c.q.p(c.f.cityId)}`);
      return `SELECT customer, bookings, cancelled, closed, "salesValue", "purchaseValue", (CASE WHEN closed > 0 THEN "salesValue" - "purchaseValue" ELSE 0 END)::float AS margin,
          (CASE WHEN "salesValue" > 0 AND closed > 0 THEN round((("salesValue" - "purchaseValue") * 100 / "salesValue")::numeric, 2) ELSE 0 END)::float AS "marginPct" FROM (
          SELECT btrim(cu.company_name) AS customer, COUNT(*) FILTER (WHERE bd.status <> '8')::int AS bookings, COUNT(*) FILTER (WHERE bd.status = '8')::int AS cancelled,
            COUNT(*) FILTER (WHERE bd.status <> '8' AND bd.total_sales_value > 0 AND bd.total_pv > 0)::int AS closed,
            ${money("SUM(bd.total_sales_value) FILTER (WHERE bd.status <> '8' AND bd.total_sales_value > 0 AND bd.total_pv > 0)")} AS "salesValue", ${money("SUM(bd.total_pv) FILTER (WHERE bd.status <> '8' AND bd.total_sales_value > 0 AND bd.total_pv > 0)")} AS "purchaseValue"
          FROM public.td_booking_details bd JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = bd.company_customer_details_id WHERE ${w.join(" AND ")} GROUP BY cu.company_customer_details_id, btrim(cu.company_name)) x`;
    },
  },
  {
    key: "supplier-business", group: "operations", title: "Supplier-wise business", description: "For each supplier: duties given, cancellations and the purchase value of the closed duties.",
    filters: [DATES("Trip start date", "fy"), SUPPLIER, CITY],
    columns: [col("supplier", "Supplier"), col("duties", "Duties", "int", { total: true }), col("cancelled", "Cancelled", "int", { total: true }), col("closed", "Closed duties", "int", { total: true }), col("purchaseValue", "Purchase value", "money", { total: true })],
    defaultSort: "purchaseValue", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("bd.company_details_id"), "bd.vendor_details_id > 0", ...between(c, "bd.start_date")];
      if (c.f.supplierId) w.push(`bd.vendor_details_id = ${c.q.p(c.f.supplierId)}`);
      if (c.f.cityId) w.push(`bd.city_id = ${c.q.p(c.f.cityId)}`);
      return `SELECT btrim(ve.vendor_name) AS supplier, COUNT(*) FILTER (WHERE bd.status <> '8')::int AS duties, COUNT(*) FILTER (WHERE bd.status = '8')::int AS cancelled, COUNT(*) FILTER (WHERE bd.status <> '8' AND bd.total_pv > 0)::int AS closed,
        ${money("SUM(bd.total_pv) FILTER (WHERE bd.status <> '8' AND bd.total_pv > 0)")} AS "purchaseValue"
        FROM public.td_booking_details bd JOIN public.md_vendor_details ve ON ve.vendor_details_id = bd.vendor_details_id WHERE ${w.join(" AND ")} GROUP BY ve.vendor_details_id, btrim(ve.vendor_name)`;
    },
  },
  {
    key: "vehicle-wise", group: "operations", title: "Vehicle-wise duties (own cars)", description: "Own cars: the duties each did, the kilometres run and the sales value earned.",
    filters: [DATES("Trip start date", "month"), CITY],
    columns: [col("carNo", "Vehicle no."), col("vehicleType", "Vehicle type"), col("duties", "Duties", "int", { total: true }), col("days", "Days", "int", { total: true }), col("km", "Km run", "decimal", { total: true }), col("salesValue", "Sales value", "money", { total: true })],
    defaultSort: "salesValue", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("bd.company_details_id"), "bd.status <> '8'", OWN_CAR, "COALESCE(dd.vehicle_no, '') <> ''", ...between(c, "bd.start_date")];
      if (c.f.cityId) w.push(`bd.city_id = ${c.q.p(c.f.cityId)}`);
      return `SELECT dd.vehicle_no AS "carNo", string_agg(DISTINCT vt.vehicle_type, ', ') AS "vehicleType", COUNT(*)::int AS duties, COALESCE(SUM(GREATEST(bd.end_date - bd.start_date, 0) + 1), 0)::int AS days,
        COALESCE(SUM(sl.usage_km), 0)::float AS km, ${money("SUM(bd.total_sales_value)")} AS "salesValue"
        FROM public.td_booking_details bd ${LAST_DRIVER()} LEFT JOIN public.md_vehicle_type vt ON vt.vehicle_type_id = bd.allot_vehicle_type_id OR (bd.allot_vehicle_type_id = 0 AND vt.vehicle_type_id = bd.vehicle_type_id)
        LEFT JOIN LATERAL (SELECT usage_km FROM public.td_booking_sales s WHERE s.booking_details_id = bd.booking_details_id ORDER BY s.booking_sales_id DESC LIMIT 1) sl ON true WHERE ${w.join(" AND ")} GROUP BY dd.vehicle_no`;
    },
  },
  {
    key: "driver-wise", group: "operations", title: "Driver-wise duties (own drivers)", description: "Own drivers: the duties each did, the days and the kilometres run.",
    filters: [DATES("Trip start date", "month"), CITY],
    columns: [col("driver", "Driver"), col("phone", "Phone"), col("duties", "Duties", "int", { total: true }), col("days", "Days", "int", { total: true }), col("km", "Km run", "decimal", { total: true })],
    defaultSort: "duties", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("bd.company_details_id"), "bd.status <> '8'", OWN_CAR, "COALESCE(dd.name, '') <> ''", ...between(c, "bd.start_date")];
      if (c.f.cityId) w.push(`bd.city_id = ${c.q.p(c.f.cityId)}`);
      return `SELECT dd.name AS driver, MAX(dd.contact_no1) AS phone, COUNT(*)::int AS duties, COALESCE(SUM(GREATEST(bd.end_date - bd.start_date, 0) + 1), 0)::int AS days, COALESCE(SUM(sl.usage_km), 0)::float AS km
        FROM public.td_booking_details bd ${LAST_DRIVER()} LEFT JOIN LATERAL (SELECT usage_km FROM public.td_booking_sales s WHERE s.booking_details_id = bd.booking_details_id ORDER BY s.booking_sales_id DESC LIMIT 1) sl ON true
        WHERE ${w.join(" AND ")} GROUP BY COALESCE(dd.driver_details_id, 0), dd.name`;
    },
  },
  {
    key: "cancelled-bookings", group: "operations", title: "Cancelled bookings", description: "Bookings that were cancelled, with who and when, and the reason given.",
    filters: [DATES("Trip start date", "fy"), CUSTOMER],
    columns: [col("bookingNo", "Booking no."), col("startDate", "Start date", "date"), col("customer", "Customer"), col("guest", "Guest", "text", { hide: "lg" }), col("city", "City", "text", { hide: "md" }), col("cancelledOn", "Cancelled on"), col("cancelledBy", "Cancelled by", "text", { hide: "lg" }), col("reason", "Reason")],
    defaultSort: "startDate", defaultDir: "desc",
    sql(c) {
      const w = [c.q.scope("bd.company_details_id"), "bd.status = '8'", ...between(c, "bd.start_date")];
      if (c.f.customerId) w.push(`bd.company_customer_details_id = ${c.q.p(c.f.customerId)}`);
      return `SELECT bd.booking_no AS "bookingNo", ${day("bd.start_date")} AS "startDate", btrim(cu.company_name) AS customer,
        (SELECT string_agg(p.name, ', ' ORDER BY p.booking_passengers_details_id) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS guest, btrim(ci.city) AS city,
        bd.cancellation_date AS "cancelledOn", e.name AS "cancelledBy", bd.cancellation_reason AS reason
        FROM public.td_booking_details bd LEFT JOIN public.md_company_customer_details cu ON cu.company_customer_details_id = bd.company_customer_details_id LEFT JOIN public.md_city ci ON ci.city_id = bd.city_id
        LEFT JOIN public.md_employee_details e ON e.employee_details_id = bd.cancellation_by WHERE ${w.join(" AND ")}`;
    },
  },
  {
    key: "document-expiry", group: "operations", title: "Document expiry (vehicles & drivers)", description: "Vehicle papers (RC, road tax, insurance, CF, pollution, permit) and driver licences / authorisation letters that have expired or expire soon.",
    filters: [{ key: "within", type: "enum", label: "Expires within", options: [{ value: "0", label: "Already expired" }, { value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "90", label: "90 days" }, { value: "180", label: "180 days" }], default: "60", noAll: true }],
    columns: [col("kind", "For"), col("holder", "Vehicle / driver"), col("document", "Document"), col("validUpto", "Valid up to", "date"), col("daysLeft", "Days left", "int")],
    defaultSort: "validUpto", defaultDir: "asc",
    sql(c) {
      const limit = Number(c.f.within ?? 60);
      const cond = (e) => (limit === 0 ? `${e} < CURRENT_DATE` : `${e} <= CURRENT_DATE + ${c.q.p(limit)}::int`);
      const sv = c.q.scope("v.company_details_id"), sd = c.q.scope("d.company_details_id");
      // a vehicle document can be renewed many times: the newest validity of each vehicle + document counts
      const docLabel = `CASE doc.doc_type ${config.vehicle.documents.map((d) => `WHEN ${lit(d.key)} THEN ${lit(d.label)}`).join(" ")} ELSE doc.doc_type END`;
      const veh = `SELECT 'Vehicle' AS kind, v.car_no AS holder, ${docLabel} AS document, doc.vu FROM public.md_vehicle_details v
        JOIN (SELECT vehicle_details_id, doc_type, MAX(valid_upto) AS vu FROM public.md_vehicle_document GROUP BY vehicle_details_id, doc_type) doc ON doc.vehicle_details_id = v.vehicle_details_id
        WHERE ${sv} AND v.status = '1' AND ${cond("doc.vu")}`;
      return `SELECT kind, holder, document, ${day("vu")} AS "validUpto", (vu - CURRENT_DATE)::int AS "daysLeft" FROM (${veh}
        UNION ALL SELECT 'Driver', d.name, 'Driving licence', d.dl_expire FROM public.md_driver_details d WHERE ${sd} AND d.status = '1' AND d.dl_expire IS NOT NULL AND ${cond("d.dl_expire")}
        UNION ALL SELECT 'Driver', d.name, 'Authorisation letter', d.auth_letter_valid_upto FROM public.md_driver_details d WHERE ${sd} AND d.status = '1' AND d.auth_letter_valid_upto IS NOT NULL AND ${cond("d.auth_letter_valid_upto")}) x`;
    },
  },
];

module.exports = { REPORTS, GROUPS };
