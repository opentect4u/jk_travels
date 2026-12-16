-- Sales receipts (Operations > Sales - Receipts): money received from a customer. A receipt is not tied to an invoice; a later "Sales settlement"
-- matches receipts with invoices (then status becomes '2' settled). New tables: the legacy receipt tables stay in the `archive` schema untouched.

CREATE TABLE IF NOT EXISTS public.td_sales_receipt (
  sales_receipt_id   serial PRIMARY KEY,
  company_details_id int  NOT NULL,                       -- the branch (the customer's branch)
  billing_from       char(1) NOT NULL,                    -- 1 = JK Travels (MJKT), 2 = JK Enterprise (MJKE)
  financial_year     text NOT NULL,                       -- "2627"
  receipt_seq        int  NOT NULL,
  receipt_no         text NOT NULL,                       -- "MJKT262700000301"
  receipt_date       date NOT NULL,
  company_customer_details_id int NOT NULL,
  payment_type_id    smallint NOT NULL,                   -- 1 Advance, 2 On Account, 3 Invoice Wise (config.salesReceipts.paymentTypes)
  payment_mode_id    smallint NOT NULL,                   -- 1 Cash, 2 Cheque, 3 NEFT / RTGS, 4 UPI (config.salesReceipts.paymentModes)
  chq_txn_no         text NOT NULL DEFAULT '',
  chq_txn_date       date,
  bank_details_id    int  NOT NULL DEFAULT 0,             -- the bank the money came to (not for cash)
  amount             numeric(14,2) NOT NULL CHECK (amount > 0),
  attachment         text NOT NULL DEFAULT '',            -- stored file name (uploads/sales-receipts)
  remarks            text NOT NULL DEFAULT '',
  status             char(1) NOT NULL DEFAULT '1',        -- 1 unsettled, 2 settled, 3 cancelled
  sales_settlement_id int NOT NULL DEFAULT 0,
  create_at          timestamp NOT NULL DEFAULT now(),
  create_by          int NOT NULL DEFAULT 0,
  update_at          timestamp,
  update_by          int,
  cancel_at          timestamp,
  cancel_by          int
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_receipt_no  ON public.td_sales_receipt (billing_from, receipt_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_receipt_seq ON public.td_sales_receipt (billing_from, financial_year, receipt_seq);
CREATE INDEX IF NOT EXISTS ix_td_sales_receipt_customer ON public.td_sales_receipt (company_customer_details_id, receipt_date);

-- keep new ids clear of the legacy ones
DO $$
DECLARE m int;
BEGIN
  SELECT COALESCE(MAX(booking_sales_payment_id), 0) INTO m FROM archive.td_booking_sales_payment;
  PERFORM setval(pg_get_serial_sequence('public.td_sales_receipt', 'sales_receipt_id'), GREATEST(m, 1), m > 0);
END $$;

CREATE TABLE IF NOT EXISTS public.td_sales_receipt_activity (
  sales_receipt_activity_id serial PRIMARY KEY,
  sales_receipt_id   int NOT NULL REFERENCES public.td_sales_receipt(sales_receipt_id),
  activity           text NOT NULL,
  employee_details_id int NOT NULL DEFAULT 0,
  activity_at        timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_sales_receipt_activity ON public.td_sales_receipt_activity (sales_receipt_id, activity_at);
