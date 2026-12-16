-- Purchase invoices (Operations > Purchase - Invoice > Add Purchase Invoice): what a supplier bills us for closed purchase duties.
-- New tables; the legacy purchase invoices stay in the `archive` schema untouched (their numbers are continued).

CREATE TABLE IF NOT EXISTS public.td_purchase_invoice (
  purchase_invoice_id  serial PRIMARY KEY,
  company_details_id   int  NOT NULL,                      -- the branch the supplier belongs to
  financial_year       text NOT NULL,                      -- "2627"
  invoice_seq          int  NOT NULL,
  invoice_no           text NOT NULL,                      -- "PJKT262700000493"
  invoice_date         date NOT NULL,                      -- the day it was entered
  vendor_details_id    int  NOT NULL,                      -- the supplier
  city_id              int  NOT NULL,
  vendor_address_details_id int NOT NULL,
  supplier_invoice_no   text NOT NULL DEFAULT '',          -- the number on the supplier's own bill
  supplier_invoice_date date,
  attachment           text NOT NULL DEFAULT '',           -- the supplier's bill (file name on disk)
  bill_name            text NOT NULL DEFAULT '',           -- supplier details copied at save time
  bill_address         text NOT NULL DEFAULT '',
  bill_gstin           text NOT NULL DEFAULT '',
  bill_pan             text NOT NULL DEFAULT '',
  state_id             int  NOT NULL DEFAULT 0,
  state_code           int  NOT NULL DEFAULT 0,
  gross_total          numeric(14,2) NOT NULL DEFAULT 0,   -- sum of the duties' purchase value
  discount_total       numeric(14,2) NOT NULL DEFAULT 0,
  taxable_total        numeric(14,2) NOT NULL DEFAULT 0,   -- gross less discount
  gst_applicable       char(1) NOT NULL DEFAULT '0',
  gst_per              numeric(5,2) NOT NULL DEFAULT 0,
  gst_total            numeric(14,2) NOT NULL DEFAULT 0,
  round_off            numeric(14,2) NOT NULL DEFAULT 0,
  invoice_total        numeric(14,2) NOT NULL DEFAULT 0,   -- whole rupees: taxable + GST rounded
  tds_applicable       char(1) NOT NULL DEFAULT '0',
  tds_per              numeric(5,2) NOT NULL DEFAULT 0,
  tds_total            numeric(14,2) NOT NULL DEFAULT 0,   -- whole rupees
  payable_total        numeric(14,2) NOT NULL DEFAULT 0,   -- invoice_total less TDS
  status               char(1) NOT NULL DEFAULT '1',       -- 1 active, 0 cancelled
  purchase_settlement_id int NOT NULL DEFAULT 0,           -- set by the purchase settlement (not built yet)
  create_at            timestamp NOT NULL DEFAULT now(),
  create_by            int NOT NULL DEFAULT 0,
  cancel_at            timestamp,
  cancel_by            int
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_invoice_no  ON public.td_purchase_invoice (invoice_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_invoice_seq ON public.td_purchase_invoice (financial_year, invoice_seq);
CREATE INDEX IF NOT EXISTS ix_td_purchase_invoice_supplier ON public.td_purchase_invoice (vendor_details_id, invoice_date);

-- keep new ids clear of the legacy ones
DO $$
DECLARE m int;
BEGIN
  SELECT COALESCE(MAX(booking_purchase_invoice_id), 0) INTO m FROM archive.td_booking_purchase_invoice;
  PERFORM setval(pg_get_serial_sequence('public.td_purchase_invoice', 'purchase_invoice_id'), GREATEST(m, 1), m > 0);
END $$;

CREATE TABLE IF NOT EXISTS public.td_purchase_invoice_booking (
  purchase_invoice_booking_id serial PRIMARY KEY,
  purchase_invoice_id int NOT NULL REFERENCES public.td_purchase_invoice(purchase_invoice_id),
  booking_details_id  int NOT NULL,
  booking_purchase_id int NOT NULL DEFAULT 0,
  amount              numeric(14,2) NOT NULL DEFAULT 0,    -- the duty's purchase value at the time
  active              boolean NOT NULL DEFAULT true
);
-- a booking is on at most ONE live purchase invoice
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_purchase_invoice_booking_live ON public.td_purchase_invoice_booking (booking_details_id) WHERE active;
CREATE INDEX IF NOT EXISTS ix_td_purchase_invoice_booking_invoice ON public.td_purchase_invoice_booking (purchase_invoice_id);
