-- Purchase settlement (Operations > Purchase - Settlement): matches a supplier's unsettled payments with their unpaid purchase invoices.
-- Ledger model like the sales side: an invoice keeps its payable value; what has been paid / discounted against it accumulates in settled_amount,
-- balance = payable_total - settled_amount, Paid = balance <= 0. Payments become Settled; cancelling a settlement gives everything back.
-- New tables: the legacy settlement tables stay in the `archive` schema untouched.

ALTER TABLE public.td_purchase_invoice ADD COLUMN IF NOT EXISTS settled_amount numeric(14,2) NOT NULL DEFAULT 0;
UPDATE public.td_purchase_invoice SET settled_amount = payable_total WHERE purchase_settlement_id > 0 AND settled_amount = 0;
DO $$ BEGIN
  ALTER TABLE public.td_purchase_invoice ADD CONSTRAINT ck_td_purchase_invoice_settled CHECK (settled_amount >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.td_purchase_settlement (
  purchase_settlement_id serial PRIMARY KEY,
  company_details_id  int  NOT NULL,                      -- the branch (the supplier's branch)
  financial_year      text NOT NULL,
  settlement_seq      int  NOT NULL,
  settlement_no       text NOT NULL,                      -- "PSJKT262700000275"
  settlement_date     date NOT NULL,
  vendor_details_id   int  NOT NULL,
  city_id             int  NOT NULL DEFAULT 0,            -- the filter used on the invoice side (0 = all)
  invoice_value       numeric(14,2) NOT NULL,             -- balance of the invoices taken in
  payment_value       numeric(14,2) NOT NULL DEFAULT 0,
  discount            numeric(14,2) NOT NULL DEFAULT 0,
  remarks             text NOT NULL DEFAULT '',
  status              char(1) NOT NULL DEFAULT '1',       -- 1 settled, 2 cancelled
  create_at           timestamp NOT NULL DEFAULT now(),
  create_by           int NOT NULL DEFAULT 0,
  cancel_at           timestamp,
  cancel_by           int,
  CHECK (invoice_value > 0 AND payment_value >= 0 AND discount >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_settlement_no  ON public.td_purchase_settlement (settlement_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_settlement_seq ON public.td_purchase_settlement (financial_year, settlement_seq);
CREATE INDEX IF NOT EXISTS ix_td_purchase_settlement_vendor ON public.td_purchase_settlement (vendor_details_id, settlement_date);

DO $$
DECLARE m int;
BEGIN
  SELECT COALESCE(MAX(booking_purchase_settlement_id), 0) INTO m FROM archive.td_booking_purchase_settlement;
  PERFORM setval(pg_get_serial_sequence('public.td_purchase_settlement', 'purchase_settlement_id'), GREATEST(m, 1), m > 0);
END $$;

-- what was settled (kept for ever, even after a cancel releases the invoices / payments); amount = balance / value then, applied = taken off it
CREATE TABLE IF NOT EXISTS public.td_purchase_settlement_item (
  purchase_settlement_item_id serial PRIMARY KEY,
  purchase_settlement_id int NOT NULL REFERENCES public.td_purchase_settlement(purchase_settlement_id),
  kind        text NOT NULL CHECK (kind IN ('invoice', 'payment')),
  ref_id      int  NOT NULL,                              -- purchase_invoice_id / purchase_payment_id
  doc_no      text NOT NULL,
  doc_date    date NOT NULL,
  amount      numeric(14,2) NOT NULL,
  applied     numeric(14,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_td_purchase_settlement_item ON public.td_purchase_settlement_item (purchase_settlement_id);

CREATE TABLE IF NOT EXISTS public.td_purchase_settlement_activity (
  purchase_settlement_activity_id serial PRIMARY KEY,
  purchase_settlement_id int NOT NULL REFERENCES public.td_purchase_settlement(purchase_settlement_id),
  activity            text NOT NULL,
  employee_details_id int NOT NULL DEFAULT 0,
  activity_at         timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_purchase_settlement_activity ON public.td_purchase_settlement_activity (purchase_settlement_id, activity_at);
