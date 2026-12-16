-- Sales settlement (Operations > Sales - Settlement): matches a customer's unsettled receipts with their unpaid invoices.
-- invoice value (payable) = receipts + TDS + adjustment. The invoices become Paid and the receipts Settled; cancelling the settlement puts them back.
-- New tables: the legacy settlement tables stay in the `archive` schema untouched.

ALTER TABLE public.td_sales_invoice ADD COLUMN IF NOT EXISTS sales_settlement_id int NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.td_sales_settlement (
  sales_settlement_id serial PRIMARY KEY,
  company_details_id  int  NOT NULL,                      -- the branch (the customer's branch)
  billing_from        char(1) NOT NULL,                   -- 1 = JK Travels (SJKT), 2 = JK Enterprise (SJKE)
  financial_year      text NOT NULL,
  settlement_seq      int  NOT NULL,
  settlement_no       text NOT NULL,                      -- "SJKT262700000201"
  settlement_date     date NOT NULL,
  company_customer_details_id int NOT NULL,
  company_customer_division_details_id int NOT NULL DEFAULT 0,   -- the filters used on the invoice side (0 = all)
  city_id             int NOT NULL DEFAULT 0,
  invoice_value       numeric(14,2) NOT NULL,
  receipt_value       numeric(14,2) NOT NULL DEFAULT 0,
  tds                 numeric(14,2) NOT NULL DEFAULT 0,
  adjustment          numeric(14,2) NOT NULL DEFAULT 0,
  remarks             text NOT NULL DEFAULT '',
  status              char(1) NOT NULL DEFAULT '1',       -- 1 settled, 2 cancelled
  create_at           timestamp NOT NULL DEFAULT now(),
  create_by           int NOT NULL DEFAULT 0,
  cancel_at           timestamp,
  cancel_by           int,
  CHECK (invoice_value > 0 AND receipt_value >= 0 AND tds >= 0 AND adjustment >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_settlement_no  ON public.td_sales_settlement (billing_from, settlement_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_settlement_seq ON public.td_sales_settlement (billing_from, financial_year, settlement_seq);
CREATE INDEX IF NOT EXISTS ix_td_sales_settlement_customer ON public.td_sales_settlement (company_customer_details_id, settlement_date);

DO $$
DECLARE m int;
BEGIN
  SELECT COALESCE(MAX(booking_sales_settlement_id), 0) INTO m FROM archive.td_booking_sales_settlement;
  PERFORM setval(pg_get_serial_sequence('public.td_sales_settlement', 'sales_settlement_id'), GREATEST(m, 1), m > 0);
END $$;

-- what was settled (kept for ever, even after a cancel releases the invoices / receipts)
CREATE TABLE IF NOT EXISTS public.td_sales_settlement_item (
  sales_settlement_item_id serial PRIMARY KEY,
  sales_settlement_id int NOT NULL REFERENCES public.td_sales_settlement(sales_settlement_id),
  kind        text NOT NULL CHECK (kind IN ('invoice', 'receipt')),
  ref_id      int  NOT NULL,                              -- sales_invoice_id / sales_receipt_id
  doc_no      text NOT NULL,
  doc_date    date NOT NULL,
  amount      numeric(14,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_td_sales_settlement_item ON public.td_sales_settlement_item (sales_settlement_id);

CREATE TABLE IF NOT EXISTS public.td_sales_settlement_activity (
  sales_settlement_activity_id serial PRIMARY KEY,
  sales_settlement_id int NOT NULL REFERENCES public.td_sales_settlement(sales_settlement_id),
  activity            text NOT NULL,
  employee_details_id int NOT NULL DEFAULT 0,
  activity_at         timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_sales_settlement_activity ON public.td_sales_settlement_activity (sales_settlement_id, activity_at);
