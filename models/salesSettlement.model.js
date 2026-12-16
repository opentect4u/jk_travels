/** SQL of Operations > Sales - Settlement (td_sales_settlement, _item, _activity; it also flips the settlement fields of invoices and receipts). All through f_select / f_insert, values as $n. */
const { f_select, f_insert } = require("./MasterModule");

const LEGACY = `archive.${["td", "booking", "sales", "settlement"].join("_")}`;

/** The unsettled receipts of a customer and company (oldest first). */
const receiptsOf = async (customerId, billingFrom, branchId, limit, tx) =>
  (await f_select(`r.sales_receipt_id AS id, r.receipt_no AS "receiptNo", to_char(r.receipt_date, 'YYYY-MM-DD') AS "receiptDate", r.payment_type_id AS "paymentTypeId", r.payment_mode_id AS "paymentModeId",
     r.chq_txn_no AS "chqTxnNo", to_char(r.chq_txn_date, 'YYYY-MM-DD') AS "chqTxnDate", btrim(b.bank_name) AS "bankName", r.amount::float AS amount`,
    "public.td_sales_receipt r LEFT JOIN public.md_bank_details b ON b.bank_details_id = r.bank_details_id AND r.bank_details_id > 0",
    "r.company_customer_details_id = $1 AND r.billing_from = $2 AND r.company_details_id = $3 AND r.status = '1'", `ORDER BY r.receipt_date, r.sales_receipt_id LIMIT ${Number(limit)}`, [customerId, billingFrom, branchId], tx)).rows;

/** The unpaid invoices of a customer and company (the amount to receive is the payable value), optionally narrowed by division, city and invoice date. */
const invoicesOf = async (f, branchId, limit, tx) => {
  const params = [f.customerId, f.billingFrom, branchId];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = ["i.company_customer_details_id = $1", "i.billing_from = $2", "i.company_details_id = $3", "i.status = '1'", "i.payable_total - i.settled_amount > 0"];
  if (f.divisionId) where.push(`i.company_customer_division_details_id = ${add(f.divisionId)}`);
  if (f.cityId) where.push(`i.city_id = ${add(f.cityId)}`);
  if (f.from) where.push(`i.invoice_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`i.invoice_date <= ${add(f.to)}::date`);
  return (await f_select(`i.sales_invoice_id AS id, i.invoice_no AS "invoiceNo", to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", i.bill_division AS division, btrim(ci.city) AS city,
     i.invoice_total::float AS total, i.advance_total::float AS advance, i.payable_total::float AS payable, i.settled_amount::float AS received, (i.payable_total - i.settled_amount)::float AS amount`,
    "public.td_sales_invoice i LEFT JOIN public.md_city ci ON ci.city_id = i.city_id", where.join(" AND "), `ORDER BY i.invoice_date, i.sales_invoice_id LIMIT ${Number(limit)}`, params, tx)).rows;
};

/** Lock the chosen invoices / receipts and read what they are NOW (so the amounts always come from the database, never from the browser). Rows that are not eligible are simply missing. */
const lockInvoices = async (ids, customerId, billingFrom, branchId, tx) =>
  (await f_select(`i.sales_invoice_id AS id, i.invoice_no AS "docNo", to_char(i.invoice_date, 'YYYY-MM-DD') AS "docDate", (i.payable_total - i.settled_amount)::float AS amount`, "public.td_sales_invoice i",
    "i.sales_invoice_id = ANY($1::int[]) AND i.company_customer_details_id = $2 AND i.billing_from = $3 AND i.company_details_id = $4 AND i.status = '1' AND i.payable_total - i.settled_amount > 0",
    "ORDER BY i.sales_invoice_id FOR UPDATE OF i", [ids, customerId, billingFrom, branchId], tx)).rows;
const lockReceipts = async (ids, customerId, billingFrom, branchId, tx) =>
  (await f_select(`r.sales_receipt_id AS id, r.receipt_no AS "docNo", to_char(r.receipt_date, 'YYYY-MM-DD') AS "docDate", r.amount::float AS amount`, "public.td_sales_receipt r",
    "r.sales_receipt_id = ANY($1::int[]) AND r.company_customer_details_id = $2 AND r.billing_from = $3 AND r.company_details_id = $4 AND r.status = '1'",
    "ORDER BY r.sales_receipt_id FOR UPDATE OF r", [ids, customerId, billingFrom, branchId], tx)).rows;

const lastSequence = async (billingFrom, fy, tx) =>
  Number((await f_select(
    `GREATEST(
       COALESCE((SELECT MAX(settlement_seq) FROM public.td_sales_settlement WHERE billing_from = $1 AND financial_year = $2), 0),
       COALESCE((SELECT MAX(substring(settlement_no from '[0-9]{8}$')::int) FROM ${LEGACY} WHERE billing_from = $1 AND financial_year = $2 AND settlement_no ~ '[0-9]{8}$'), 0)) AS last`,
    "(SELECT 1) x", "TRUE", "", [billingFrom, fy], tx)).rows[0].last);
const lockNumbers = (tx) => f_select("pg_advisory_xact_lock(hashtext('sales-settlement-number'))", "(SELECT 1) x", "TRUE", "", [], tx);

const COLS = ["company_details_id", "billing_from", "financial_year", "settlement_seq", "settlement_no", "settlement_date", "company_customer_details_id", "company_customer_division_details_id", "city_id", "invoice_value", "receipt_value", "tds", "adjustment", "remarks", "create_by"];
const insert = async (row, tx) =>
  (await f_insert(null, null, null, "", 0, COLS.map((c) => row[c]), tx,
    `INSERT INTO public.td_sales_settlement (${COLS.join(", ")}) VALUES (${COLS.map((_, n) => `$${n + 1}`).join(", ")}) RETURNING sales_settlement_id`)).rows[0].sales_settlement_id;

/** `row.amount` = the invoice balance (receipt value) now; `row.applied` = what this settlement takes off it (a receipt is always used whole). */
const insertItem = (settlementId, kind, row, tx) =>
  f_insert(null, null, null, "", 0, [settlementId, kind, row.id, row.docNo, row.docDate, row.amount, row.applied ?? row.amount], tx,
    "INSERT INTO public.td_sales_settlement_item (sales_settlement_id, kind, ref_id, doc_no, doc_date, amount, applied) VALUES ($1, $2, $3, $4, $5, $6, $7)");

/** Takes `applied` off each invoice's balance (settled_amount grows). The WHERE keeps it within the payable value: an invoice that changed meanwhile is not touched (the caller compares the count). Returns how many were updated. */
const settleInvoices = async (applied, tx) => {
  let n = 0;
  for (const x of applied)
    n += (await f_insert("public.td_sales_invoice", "settled_amount = settled_amount + $2", "", "sales_invoice_id = $1 AND status = '1' AND settled_amount + $2 <= payable_total", 1, [x.id, x.applied], tx)).rowCount;
  return n;
};
const settleReceipts = async (settlementId, ids, tx) =>
  ids.length ? (await f_insert("public.td_sales_receipt", "status = '2', sales_settlement_id = $1", "", "sales_receipt_id = ANY($2::int[]) AND status = '1'", 1, [settlementId, ids], tx)).rowCount : 0;

/** Cancel: lock the settlement, give the invoices and receipts back. Returns { settlementNo } or null when it is not a live settlement of the caller. */
const cancel = async (id, scope, employeeId, tx) => {
  const live = (await f_select(`s.sales_settlement_id AS id, s.settlement_no AS "settlementNo"`, "public.td_sales_settlement s", `${scope.sql} AND s.sales_settlement_id = $${scope.params.length + 1} AND s.status = '1'`, "FOR UPDATE OF s", [...scope.params, id], tx)).rows[0];
  if (!live) return null;
  await f_insert(null, null, null, "", 0, [id], tx,
    "UPDATE public.td_sales_invoice i SET settled_amount = GREATEST(i.settled_amount - x.applied, 0) FROM public.td_sales_settlement_item x WHERE x.sales_settlement_id = $1 AND x.kind = 'invoice' AND x.ref_id = i.sales_invoice_id");
  await f_insert("public.td_sales_receipt", "status = '1', sales_settlement_id = 0", "", "sales_settlement_id = $1 AND status = '2'", 1, [id], tx);
  await f_insert("public.td_sales_settlement", "status = '2', cancel_at = now(), cancel_by = $2", "", "sales_settlement_id = $1", 1, [id, employeeId], tx);
  return live;
};

const addActivity = (id, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [id, text, employeeId], tx, "INSERT INTO public.td_sales_settlement_activity (sales_settlement_id, activity, employee_details_id) VALUES ($1, $2, $3)");
const activityOf = async (id, tx) =>
  (await f_select(`a.activity, to_char(a.activity_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_sales_settlement_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id", "a.sales_settlement_id = $1", "ORDER BY a.activity_at DESC, a.sales_settlement_activity_id DESC", [id], tx)).rows;

const FROM = `public.td_sales_settlement s JOIN public.md_company_customer_details c ON c.company_customer_details_id = s.company_customer_details_id`;
const ROW_COLS = `s.sales_settlement_id AS id, s.settlement_no AS "settlementNo", s.billing_from AS "billingFrom", s.status, btrim(c.company_name) AS customer, s.company_customer_details_id AS "customerId",
  to_char(s.settlement_date, 'YYYY-MM-DD') AS "settlementDate", s.invoice_value::float AS "invoiceValue", s.receipt_value::float AS "receiptValue", s.tds::float AS tds, s.adjustment::float AS adjustment, (s.invoice_value - s.receipt_value - s.tds - s.adjustment)::float AS outstanding, s.remarks,
  to_char(s.cancel_at, 'YYYY-MM-DD HH24:MI') AS "cancelledAt", (SELECT COUNT(*)::int FROM public.td_sales_settlement_item x WHERE x.sales_settlement_id = s.sales_settlement_id AND x.kind = 'invoice') AS "invoiceCount",
  (SELECT COUNT(*)::int FROM public.td_sales_settlement_item x WHERE x.sales_settlement_id = s.sales_settlement_id AND x.kind = 'receipt') AS "receiptCount"`;
const LIST_SORTABLE = { settlementNo: "s.settlement_seq", settlementDate: "s.settlement_date", customer: "lower(btrim(c.company_name))", invoiceValue: "s.invoice_value", receiptValue: "s.receipt_value", id: "s.sales_settlement_id" };
const LIST_SEARCHABLE = ["s.settlement_no", "c.company_name", "s.remarks"];
const STAGE_STATUS = { settled: "1", cancelled: "2" };

const listPage = async (scope, f, q, tx) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql];
  if (STAGE_STATUS[f.stage]) where.push(`s.status = ${add(STAGE_STATUS[f.stage])}`);
  if (f.billingFrom) where.push(`s.billing_from = ${add(f.billingFrom)}`);
  if (f.customerId) where.push(`s.company_customer_details_id = ${add(f.customerId)}`);
  if (f.settlementNo) where.push(`s.settlement_no ILIKE ${add(`%${f.settlementNo.replace(/[\\%_]/g, "\\$&")}%`)}`);
  if (f.from) where.push(`s.settlement_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`s.settlement_date <= ${add(f.to)}::date`);
  const sq = q.search(params.length + 1);
  params.push(...sq.params);
  where.push(sq.sql);
  const cond = where.join(" AND ");
  const live = "FILTER (WHERE s.status = '1')";
  const sums = (await f_select(`COUNT(*)::int AS total, COALESCE(SUM(s.invoice_value) ${live}, 0)::float AS "invoiceValue", COALESCE(SUM(s.receipt_value) ${live}, 0)::float AS "receiptValue", COALESCE(SUM(s.tds) ${live}, 0)::float AS tds, COALESCE(SUM(s.adjustment) ${live}, 0)::float AS adjustment, COALESCE(SUM(s.invoice_value - s.receipt_value - s.tds - s.adjustment) ${live}, 0)::float AS outstanding`, FROM, cond, "", params, tx)).rows[0];
  const limit = add(q.pageSize), offset = add(q.offset);
  const rows = (await f_select(ROW_COLS, FROM, cond, `${q.orderBy}, s.sales_settlement_id DESC LIMIT ${limit} OFFSET ${offset}`, params, tx)).rows;
  const { total, ...rest } = sums;
  return { rows, total, sums: rest };
};

const byId = async (id, scope, tx) => {
  const row = (await f_select(ROW_COLS, FROM, `${scope.sql} AND s.sales_settlement_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0];
  if (!row) return null;
  const items = (await f_select(`kind, ref_id AS "refId", doc_no AS "docNo", to_char(doc_date, 'YYYY-MM-DD') AS "docDate", amount::float AS amount, applied::float AS applied`, "public.td_sales_settlement_item", "sales_settlement_id = $1", "ORDER BY kind DESC, sales_settlement_item_id", [id], tx)).rows;
  return { ...row, invoices: items.filter((x) => x.kind === "invoice"), receipts: items.filter((x) => x.kind === "receipt") };
};

/** The email address saved for a customer (null when none). */
const customerEmail = async (customerId, tx) =>
  (await f_select("NULLIF(btrim(email), '') AS email", "public.md_company_customer_details", "company_customer_details_id = $1", "", [customerId], tx)).rows[0]?.email ?? null;

module.exports = { customerEmail, receiptsOf, invoicesOf, lockInvoices, lockReceipts, lastSequence, lockNumbers, insert, insertItem, settleInvoices, settleReceipts, cancel, addActivity, activityOf, listPage, byId, LIST_SORTABLE, LIST_SEARCHABLE };
