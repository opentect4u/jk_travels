/** SQL of Operations > Sales - Receipts (tables td_sales_receipt, td_sales_receipt_activity). Every statement goes through f_select / f_insert; values are always $n parameters. */
const { f_select, f_insert } = require("./MasterModule");

const LEGACY_RECEIPTS = `archive.${["td", "booking", "sales", "payment"].join("_")}`;

/** Customers the caller may take money from (their own branch is the receipt's branch). */
const customers = async (scope, tx) =>
  (await f_select(`c.company_customer_details_id AS id, btrim(c.company_name) AS name, c.company_details_id AS "branchId", cb.company_name AS "branchName"`,
    `public.md_company_customer_details c LEFT JOIN public.md_company_details cb ON cb.company_details_id = c.company_details_id`,
    `${scope.sql} AND c.status = '1' AND c.company_details_id > 0`, "ORDER BY lower(btrim(c.company_name))", scope.params, tx)).rows;

/** One customer the caller may use (null when unknown / out of scope / inactive). */
const customerById = async (id, scope, tx) =>
  (await f_select(`c.company_customer_details_id AS id, btrim(c.company_name) AS name, c.company_details_id AS "branchId", (c.status = '1') AS active`,
    "public.md_company_customer_details c", `${scope.sql} AND c.company_customer_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

/** The active bank accounts of a branch (where received money can land). */
const banks = async (branchIds, tx) =>
  (await f_select(`b.bank_details_id AS id, b.company_details_id AS "branchId", btrim(b.bank_name) AS "bankName", btrim(b.branch_name) AS "branchName", btrim(b.account_holder_name) AS holder, btrim(b.account_no) AS "accountNo"`,
    "public.md_bank_details b", "b.status = '1' AND b.company_details_id = ANY($1::int[])", "ORDER BY lower(btrim(b.bank_name)), b.account_no", [branchIds], tx)).rows;

const bankOfBranch = async (id, branchId, tx) =>
  (await f_select("b.bank_details_id AS id", "public.md_bank_details b", "b.bank_details_id = $1 AND b.company_details_id = $2 AND b.status = '1'", "", [id, branchId], tx)).rows[0] || null;

/** Highest number used so far by a company and year, the legacy receipts included (their numbers end in 8 digits). */
const lastSequence = async (billingFrom, fy, tx) =>
  Number((await f_select(
    `GREATEST(
       COALESCE((SELECT MAX(receipt_seq) FROM public.td_sales_receipt WHERE billing_from = $1 AND financial_year = $2), 0),
       COALESCE((SELECT MAX(substring(payment_no from '[0-9]{8}$')::int) FROM ${LEGACY_RECEIPTS} WHERE billing_from = $1 AND financial_year = $2 AND payment_no ~ '[0-9]{8}$'), 0)) AS last`,
    "(SELECT 1) x", "TRUE", "", [billingFrom, fy], tx)).rows[0].last);

/** One lock for all receipt numbering (released at commit), so two people saving together never get the same number. */
const lockNumbers = (tx) => f_select("pg_advisory_xact_lock(hashtext('sales-receipt-number'))", "(SELECT 1) x", "TRUE", "", [], tx);

const COLS = ["company_details_id", "billing_from", "financial_year", "receipt_seq", "receipt_no", "receipt_date", "company_customer_details_id", "payment_type_id", "payment_mode_id", "chq_txn_no", "chq_txn_date", "bank_details_id", "amount", "attachment", "remarks", "create_by"];
const insert = async (row, tx) =>
  (await f_insert(null, null, null, "", 0, COLS.map((c) => row[c]), tx,
    `INSERT INTO public.td_sales_receipt (${COLS.join(", ")}) VALUES (${COLS.map((_, n) => `$${n + 1}`).join(", ")}) RETURNING sales_receipt_id`)).rows[0].sales_receipt_id;

/** Edit an unsettled receipt (status '1' is part of the WHERE: a settled / cancelled one is never changed). Returns the rows changed. */
const update = async (id, v, employeeId, tx) =>
  (await f_insert("public.td_sales_receipt",
    "receipt_date = $2, payment_type_id = $3, payment_mode_id = $4, chq_txn_no = $5, chq_txn_date = $6, bank_details_id = $7, amount = $8, attachment = $9, remarks = $10, update_at = now(), update_by = $11",
    "", "sales_receipt_id = $1 AND status = '1'", 1, [id, v.receipt_date, v.payment_type_id, v.payment_mode_id, v.chq_txn_no, v.chq_txn_date, v.bank_details_id, v.amount, v.attachment, v.remarks, employeeId], tx)).rowCount;

const cancel = async (id, employeeId, tx) =>
  (await f_insert("public.td_sales_receipt", "status = '3', cancel_at = now(), cancel_by = $2", "", "sales_receipt_id = $1 AND status = '1'", 1, [id, employeeId], tx)).rowCount;

const addActivity = (id, text, employeeId, tx) =>
  f_insert(null, null, null, "", 0, [id, text, employeeId], tx, "INSERT INTO public.td_sales_receipt_activity (sales_receipt_id, activity, employee_details_id) VALUES ($1, $2, $3)");

const activityOf = async (id, tx) =>
  (await f_select(`a.activity, to_char(a.activity_at, 'YYYY-MM-DD HH24:MI') AS "at", e.name AS "by"`,
    "public.td_sales_receipt_activity a LEFT JOIN public.md_employee_details e ON e.employee_details_id = a.employee_details_id", "a.sales_receipt_id = $1", "ORDER BY a.activity_at DESC, a.sales_receipt_activity_id DESC", [id], tx)).rows;

const FROM = `public.td_sales_receipt r
  JOIN public.md_company_customer_details c ON c.company_customer_details_id = r.company_customer_details_id
  LEFT JOIN public.md_bank_details b ON b.bank_details_id = r.bank_details_id AND r.bank_details_id > 0`;
const ROW_COLS = `r.sales_receipt_id AS id, r.receipt_no AS "receiptNo", r.billing_from AS "billingFrom", r.status, btrim(c.company_name) AS customer, r.company_customer_details_id AS "customerId", r.company_details_id AS "branchId",
  to_char(r.receipt_date, 'YYYY-MM-DD') AS "receiptDate", r.payment_type_id AS "paymentTypeId", r.payment_mode_id AS "paymentModeId", r.chq_txn_no AS "chqTxnNo", to_char(r.chq_txn_date, 'YYYY-MM-DD') AS "chqTxnDate",
  r.bank_details_id AS "bankId", btrim(b.bank_name) AS "bankName", btrim(b.branch_name) AS "bankBranch", btrim(b.account_holder_name) AS "bankHolder", btrim(b.account_no) AS "bankAccountNo",
  r.amount::float AS amount, (SELECT s.settlement_no FROM public.td_sales_settlement s WHERE s.sales_settlement_id = r.sales_settlement_id) AS "settlementNo", r.remarks, (r.attachment <> '') AS "hasAttachment", to_char(r.create_at, 'YYYY-MM-DD HH24:MI') AS "createdAt", to_char(r.cancel_at, 'YYYY-MM-DD HH24:MI') AS "cancelledAt"`;

const LIST_SORTABLE = { receiptNo: "r.receipt_seq", receiptDate: "r.receipt_date", customer: "lower(btrim(c.company_name))", amount: "r.amount", id: "r.sales_receipt_id" };
const LIST_SEARCHABLE = ["r.receipt_no", "c.company_name", "r.chq_txn_no", "r.remarks"];
const STAGE_STATUS = { unsettled: "1", settled: "2", cancelled: "3" };

/** One page of receipts + the totals of the whole filtered list (cancelled receipts are not counted). Returns { rows, total, sums }. */
const listPage = async (scope, f, q, tx) => {
  const params = [...scope.params];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  const where = [scope.sql];
  if (STAGE_STATUS[f.stage]) where.push(`r.status = ${add(STAGE_STATUS[f.stage])}`);
  if (f.billingFrom) where.push(`r.billing_from = ${add(f.billingFrom)}`);
  if (f.customerId) where.push(`r.company_customer_details_id = ${add(f.customerId)}`);
  if (f.receiptNo) where.push(`r.receipt_no ILIKE ${add(`%${f.receiptNo.replace(/[\\%_]/g, "\\$&")}%`)}`);
  if (f.from) where.push(`r.receipt_date >= ${add(f.from)}::date`);
  if (f.to) where.push(`r.receipt_date <= ${add(f.to)}::date`);
  const s = q.search(params.length + 1);
  params.push(...s.params);
  where.push(s.sql);
  const cond = where.join(" AND ");
  const sums = (await f_select(`COUNT(*)::int AS total, COALESCE(SUM(r.amount) FILTER (WHERE r.status <> '3'), 0)::float AS amount`, FROM, cond, "", params, tx)).rows[0];
  const limit = add(q.pageSize), offset = add(q.offset);
  const rows = (await f_select(ROW_COLS, FROM, cond, `${q.orderBy}, r.sales_receipt_id DESC LIMIT ${limit} OFFSET ${offset}`, params, tx)).rows;
  return { rows, total: sums.total, sums: { amount: sums.amount } };
};

/** One receipt the caller may see (scope on r.company_details_id), with the stored attachment name. */
const byId = async (id, scope, tx, lock = false) =>
  (await f_select(`${ROW_COLS}, r.attachment AS "attachmentFile"`, FROM, `${scope.sql} AND r.sales_receipt_id = $${scope.params.length + 1}`, lock ? "FOR UPDATE OF r" : "", [...scope.params, id], tx)).rows[0] || null;

/** The email address saved for a customer (empty when none). */
const customerEmail = async (customerId, tx) =>
  (await f_select("NULLIF(btrim(email), '') AS email", "public.md_company_customer_details", "company_customer_details_id = $1", "", [customerId], tx)).rows[0]?.email ?? null;

module.exports = { customerEmail, customers, customerById, banks, bankOfBranch, lastSequence, lockNumbers, insert, update, cancel, addActivity, activityOf, listPage, byId, LIST_SORTABLE, LIST_SEARCHABLE };
