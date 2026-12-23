/** SQL of Operations > Purchase - Settlement (td_purchase_settlement, _item, _activity; it also flips the settlement fields of purchase invoices and payments). All through f_select / f_insert, values as $n. */
const { f_select, f_insert } = require("./MasterModule");

const LEGACY = `archive.${["td", "booking", "purchase", "settlement"].join("_")}`;

/** The unsettled payments of a supplier (oldest first). */
const paymentsOf = async (supplierId, branchId, limit, tx) =>
  (await f_select(`r.purchase_payment_id AS id, r.payment_no AS "paymentNo", to_char(r.payment_date, 'YYYY-MM-DD') AS "paymentDate", r.payment_type_id AS "paymentTypeId", r.payment_mode_id AS "paymentModeId",
     r.chq_txn_no AS "chqTxnNo", to_char(r.chq_txn_date, 'YYYY-MM-DD') AS "chqTxnDate", btrim(b.bank_name) AS "bankName", r.amount::float AS amount`,
    "public.td_purchase_payment r LEFT JOIN public.md_bank_details b ON b.bank_details_id = r.bank_details_id AND r.bank_details_id > 0",
    "r.vendor_details_id = $1 AND r.company_details_id = $2 AND r.status = '1'", `ORDER BY r.payment_date, r.purchase_payment_id LIMIT ${Number(limit)}`, [supplierId, branchId], tx)).rows;

/** The unpaid purchase invoices of a supplier (the amount to pay is the payable value after TDS, minus what is settled), optionally narrowed by city and invoice date. */
const invoicesOf = async (f, branchId, limit, tx) => {
  const params = [f.supplierId, branchId];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = ["i.vendor_details_id = $1", "i.company_details_id = $2", "i.status = '1'", "i.payable_total - i.settled_amount > 0"];
  if (f.cityId) where.push(`i.city_id = ${add(f.cityId)}`);
  if (f.from) where.push(`i.invoice_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`i.invoice_date <= ${add(f.to)}::date`);
  return (await f_select(`i.purchase_invoice_id AS id, i.invoice_no AS "invoiceNo", to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", NULLIF(i.supplier_invoice_no, '') AS "supplierInvoiceNo", btrim(ci.city) AS city,
     i.invoice_total::float AS total, i.tds_total::float AS tds, i.payable_total::float AS payable, i.settled_amount::float AS paid, (i.payable_total - i.settled_amount)::float AS amount`,
    "public.td_purchase_invoice i LEFT JOIN public.md_city ci ON ci.city_id = i.city_id", where.join(" AND "), `ORDER BY i.invoice_date, i.purchase_invoice_id LIMIT ${Number(limit)}`, params, tx)).rows;
};

/** Lock the chosen invoices / payments and read what they are NOW (so the amounts always come from the database, never from the browser). Rows that are not eligible are simply missing. */
const lockInvoices = async (ids, supplierId, branchId, tx) =>
  (await f_select(`i.purchase_invoice_id AS id, i.invoice_no AS "docNo", to_char(i.invoice_date, 'YYYY-MM-DD') AS "docDate", (i.payable_total - i.settled_amount)::float AS amount`, "public.td_purchase_invoice i",
    "i.purchase_invoice_id = ANY($1::int[]) AND i.vendor_details_id = $2 AND i.company_details_id = $3 AND i.status = '1' AND i.payable_total - i.settled_amount > 0",
    "ORDER BY i.purchase_invoice_id FOR UPDATE OF i", [ids, supplierId, branchId], tx)).rows;
const lockPayments = async (ids, supplierId, branchId, tx) =>
  (await f_select(`r.purchase_payment_id AS id, r.payment_no AS "docNo", to_char(r.payment_date, 'YYYY-MM-DD') AS "docDate", r.amount::float AS amount`, "public.td_purchase_payment r",
    "r.purchase_payment_id = ANY($1::int[]) AND r.vendor_details_id = $2 AND r.company_details_id = $3 AND r.status = '1'",
    "ORDER BY r.purchase_payment_id FOR UPDATE OF r", [ids, supplierId, branchId], tx)).rows;

const lastSequence = async (fy, tx) =>
  Number((await f_select(
    `GREATEST(
       COALESCE((SELECT MAX(settlement_seq) FROM public.td_purchase_settlement WHERE financial_year = $1), 0),
       COALESCE((SELECT MAX(substring(settlement_no from '[0-9]{8}$')::int) FROM ${LEGACY} WHERE financial_year = $1 AND settlement_no ~ '[0-9]{8}$'), 0)) AS last`,
    "(SELECT 1) x", "TRUE", "", [fy], tx)).rows[0].last);
const lockNumbers = (tx) => f_select("pg_advisory_xact_lock(hashtext('purchase-settlement-number'))", "(SELECT 1) x", "TRUE", "", [], tx);

const COLS = ["company_details_id", "financial_year", "settlement_seq", "settlement_no", "settlement_date", "vendor_details_id", "city_id", "invoice_value", "payment_value", "discount", "remarks", "create_by"];
const insert = async (row, tx) =>
  (await f_insert(null, null, null, "", 0, COLS.map((c) => row[c]), tx,
    `INSERT INTO public.td_purchase_settlement (${COLS.join(", ")}) VALUES (${COLS.map((_, n) => `$${n + 1}`).join(", ")}) RETURNING purchase_settlement_id`)).rows[0].purchase_settlement_id;

/** `row.amount` = the invoice balance (payment value) now; `row.applied` = what this settlement takes off it (a payment is always used whole). */
const insertItem = (settlementId, kind, row, tx) =>
  f_insert(null, null, null, "", 0, [settlementId, kind, row.id, row.docNo, row.docDate, row.amount, row.applied ?? row.amount], tx,
    "INSERT INTO public.td_purchase_settlement_item (purchase_settlement_id, kind, ref_id, doc_no, doc_date, amount, applied) VALUES ($1, $2, $3, $4, $5, $6, $7)");

/** Takes `applied` off each invoice's balance (settled_amount grows). The WHERE keeps it within the payable value: an invoice that changed meanwhile is not touched (the caller compares the count). Returns how many were updated. */
const settleInvoices = async (applied, tx) => {
  let n = 0;
  for (const x of applied)
    n += (await f_insert("public.td_purchase_invoice", "settled_amount = settled_amount + $2", "", "purchase_invoice_id = $1 AND status = '1' AND settled_amount + $2 <= payable_total", 1, [x.id, x.applied], tx)).rowCount;
  return n;
};
const settlePayments = async (settlementId, ids, tx) =>
  ids.length ? (await f_insert("public.td_purchase_payment", "status = '2', purchase_settlement_id = $1", "", "purchase_payment_id = ANY($2::int[]) AND status = '1'", 1, [settlementId, ids], tx)).rowCount : 0;

/** Cancel: lock the settlement, give the invoices and payments back. Returns { settlementNo } or null when it is not a live settlement of the caller. */
const cancel = async (id, scope, employeeId, tx) => {
  const live = (await f_select(`s.purchase_settlement_id AS id, s.settlement_no AS "settlementNo"`, "public.td_purchase_settlement s", `${scope.sql} AND s.purchase_settlement_id = $${scope.params.length + 1} AND s.status = '1'`, "FOR UPDATE OF s", [...scope.params, id], tx)).rows[0];
  if (!live) return null;
  await f_insert(null, null, null, "", 0, [id], tx,
    "UPDATE public.td_purchase_invoice i SET settled_amount = GREATEST(i.settled_amount - x.applied, 0) FROM public.td_purchase_settlement_item x WHERE x.purchase_settlement_id = $1 AND x.kind = 'invoice' AND x.ref_id = i.purchase_invoice_id");
  await f_insert("public.td_purchase_payment", "status = '1', purchase_settlement_id = 0", "", "purchase_settlement_id = $1 AND status = '2'", 1, [id], tx);
  await f_insert("public.td_purchase_settlement", "status = '2', cancel_at = now(), cancel_by = $2", "", "purchase_settlement_id = $1", 1, [id, employeeId], tx);
  return live;
};

const addActivity = (id, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [id, text, employeeId], tx, "INSERT INTO public.td_purchase_settlement_activity (purchase_settlement_id, activity, employee_details_id) VALUES ($1, $2, $3)");
const activityOf = async (id, tx) =>
  (await f_select(`a.activity, to_char(a.activity_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_purchase_settlement_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id", "a.purchase_settlement_id = $1", "ORDER BY a.activity_at DESC, a.purchase_settlement_activity_id DESC", [id], tx)).rows;

const FROM = `public.td_purchase_settlement s JOIN public.md_vendor_details c ON c.vendor_details_id = s.vendor_details_id`;
const ROW_COLS = `s.purchase_settlement_id AS id, s.settlement_no AS "settlementNo", s.status, btrim(c.vendor_name) AS supplier, s.vendor_details_id AS "supplierId",
  to_char(s.settlement_date, 'YYYY-MM-DD') AS "settlementDate", s.invoice_value::float AS "invoiceValue", s.payment_value::float AS "paymentValue", s.discount::float AS discount, (s.invoice_value - s.payment_value - s.discount)::float AS outstanding, s.remarks,
  to_char(s.cancel_at, 'YYYY-MM-DD HH24:MI') AS "cancelledAt", (SELECT COUNT(*)::int FROM public.td_purchase_settlement_item x WHERE x.purchase_settlement_id = s.purchase_settlement_id AND x.kind = 'invoice') AS "invoiceCount",
  (SELECT COUNT(*)::int FROM public.td_purchase_settlement_item x WHERE x.purchase_settlement_id = s.purchase_settlement_id AND x.kind = 'payment') AS "paymentCount"`;
const LIST_SORTABLE = { settlementNo: "s.settlement_seq", settlementDate: "s.settlement_date", supplier: "lower(btrim(c.vendor_name))", invoiceValue: "s.invoice_value", paymentValue: "s.payment_value", id: "s.purchase_settlement_id" };
const LIST_SEARCHABLE = ["s.settlement_no", "c.vendor_name", "s.remarks"];
const STAGE_STATUS = { settled: "1", cancelled: "2" };

const listPage = async (scope, f, q, tx) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql];
  if (STAGE_STATUS[f.stage]) where.push(`s.status = ${add(STAGE_STATUS[f.stage])}`);
  if (f.supplierId) where.push(`s.vendor_details_id = ${add(f.supplierId)}`);
  if (f.settlementNo) where.push(`s.settlement_no ILIKE ${add(`%${f.settlementNo.replace(/[\\%_]/g, "\\$&")}%`)}`);
  if (f.from) where.push(`s.settlement_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`s.settlement_date <= ${add(f.to)}::date`);
  const sq = q.search(params.length + 1);
  params.push(...sq.params);
  where.push(sq.sql);
  const cond = where.join(" AND ");
  const live = "FILTER (WHERE s.status = '1')";
  const sums = (await f_select(`COUNT(*)::int AS total, COALESCE(SUM(s.invoice_value) ${live}, 0)::float AS "invoiceValue", COALESCE(SUM(s.payment_value) ${live}, 0)::float AS "paymentValue", COALESCE(SUM(s.discount) ${live}, 0)::float AS discount, COALESCE(SUM(s.invoice_value - s.payment_value - s.discount) ${live}, 0)::float AS outstanding`, FROM, cond, "", params, tx)).rows[0];
  const limit = add(q.pageSize), offset = add(q.offset);
  const rows = (await f_select(ROW_COLS, FROM, cond, `${q.orderBy}, s.purchase_settlement_id DESC LIMIT ${limit} OFFSET ${offset}`, params, tx)).rows;
  const { total, ...rest } = sums;
  return { rows, total, sums: rest };
};

const byId = async (id, scope, tx) => {
  const row = (await f_select(ROW_COLS, FROM, `${scope.sql} AND s.purchase_settlement_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0];
  if (!row) return null;
  const items = (await f_select(`kind, ref_id AS "refId", doc_no AS "docNo", to_char(doc_date, 'YYYY-MM-DD') AS "docDate", amount::float AS amount, applied::float AS applied`, "public.td_purchase_settlement_item", "purchase_settlement_id = $1", "ORDER BY kind DESC, purchase_settlement_item_id", [id], tx)).rows;
  return { ...row, invoices: items.filter((x) => x.kind === "invoice"), payments: items.filter((x) => x.kind === "payment") };
};

/** The email address saved for a supplier (null when none). */
const supplierEmail = async (supplierId, tx) =>
  (await f_select("NULLIF(btrim(email), '') AS email", "public.md_vendor_details", "vendor_details_id = $1", "", [supplierId], tx)).rows[0]?.email ?? null;

module.exports = { supplierEmail, paymentsOf, invoicesOf, lockInvoices, lockPayments, lastSequence, lockNumbers, insert, insertItem, settleInvoices, settlePayments, cancel, addActivity, activityOf, listPage, byId, LIST_SORTABLE, LIST_SEARCHABLE };
