-- Purchase payments (Operations > Purchase - Payment): money paid to a supplier. A payment is not tied to an invoice; a later "Purchase settlement"
-- matches payments with purchase invoices (then status becomes '2' settled). New tables: the legacy payment tables stay in the `archive` schema untouched.

CREATE TABLE IF NOT EXISTS public.td_purchase_payment (
  purchase_payment_id serial PRIMARY KEY,
  company_details_id  int  NOT NULL,                      -- the branch (the supplier's branch)
  financial_year      text NOT NULL,                      -- "2627"
  payment_seq         int  NOT NULL,
  payment_no          text NOT NULL,                      -- "PPJKT262700000449"
  payment_date        date NOT NULL,
  vendor_details_id   int  NOT NULL,
  payment_type_id     smallint NOT NULL,                  -- 1 Advance, 2 On Account, 3 Invoice Wise (config.purchasePayments.paymentTypes)
  payment_mode_id     smallint NOT NULL,                  -- 1 Cash, 2 Cheque, 3 NEFT / RTGS, 4 UPI
  chq_txn_no          text NOT NULL DEFAULT '',
  chq_txn_date        date,
  bank_details_id     int  NOT NULL DEFAULT 0,            -- the bank the money was paid from (not for cash)
  amount              numeric(14,2) NOT NULL CHECK (amount > 0),
  attachment          text NOT NULL DEFAULT '',           -- stored file name (uploads/purchase-payments)
  remarks             text NOT NULL DEFAULT '',
  status              char(1) NOT NULL DEFAULT '1',       -- 1 unsettled, 2 settled, 3 cancelled
  purchase_settlement_id int NOT NULL DEFAULT 0,
  create_at           timestamp NOT NULL DEFAULT now(),
  create_by           int NOT NULL DEFAULT 0,
  update_at           timestamp,
  update_by           int,
  cancel_at           timestamp,
  cancel_by           int
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_payment_no  ON public.td_purchase_payment (payment_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_payment_seq ON public.td_purchase_payment (financial_year, payment_seq);
CREATE INDEX IF NOT EXISTS ix_td_purchase_payment_vendor ON public.td_purchase_payment (vendor_details_id, payment_date);

-- keep new ids clear of the legacy ones
DO $$
DECLARE m int;
BEGIN
  SELECT COALESCE(MAX(booking_purchase_payment_id), 0) INTO m FROM archive.td_booking_purchase_payment;
  PERFORM setval(pg_get_serial_sequence('public.td_purchase_payment', 'purchase_payment_id'), GREATEST(m, 1), m > 0);
END $$;

CREATE TABLE IF NOT EXISTS public.td_purchase_payment_activity (
  purchase_payment_activity_id serial PRIMARY KEY,
  purchase_payment_id int NOT NULL REFERENCES public.td_purchase_payment(purchase_payment_id),
  activity            text NOT NULL,
  employee_details_id int NOT NULL DEFAULT 0,
  activity_at         timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_purchase_payment_activity ON public.td_purchase_payment_activity (purchase_payment_id, activity_at);
