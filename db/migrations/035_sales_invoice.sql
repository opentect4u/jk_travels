-- Sales invoices (Operations > Sales - Invoice > Add Sales Invoice). New tables: the legacy invoice tables stay in the `archive` schema untouched.
-- One invoice = a header (customer / division / address snapshot, dates, totals) + its bookings + its lines (booking rows, custom rows, taxes, discounts ...).

CREATE TABLE IF NOT EXISTS public.td_sales_invoice (
  sales_invoice_id   serial PRIMARY KEY,
  company_details_id int  NOT NULL,                       -- the branch
  billing_from       char(1) NOT NULL,                    -- 1 = JK Travels (JKT), 2 = JK Enterprise (JKE)
  financial_year     text NOT NULL,                       -- "2627"
  invoice_seq        int  NOT NULL,
  invoice_no         text NOT NULL,                       -- "JKT2627000004085"
  invoice_date       date NOT NULL,
  due_date           date,
  period_from        date,
  period_to          date,
  po_number          text NOT NULL DEFAULT '',
  notes              text NOT NULL DEFAULT '',
  company_customer_details_id          int NOT NULL,
  company_customer_division_details_id int NOT NULL,
  city_id            int NOT NULL,
  company_customer_division_address_details_id int NOT NULL DEFAULT 0,
  bill_name          text NOT NULL DEFAULT '',            -- what the invoice shows, copied at save time (later master changes do not alter an issued invoice)
  bill_division      text NOT NULL DEFAULT '',
  bill_address       text NOT NULL DEFAULT '',
  bill_phone         text NOT NULL DEFAULT '',
  bill_pan           text NOT NULL DEFAULT '',
  bill_gstin         text NOT NULL DEFAULT '',
  taxable_total      numeric(14,2) NOT NULL DEFAULT 0,    -- taxable value after discounts and surcharges
  non_taxable_total  numeric(14,2) NOT NULL DEFAULT 0,
  discount_total     numeric(14,2) NOT NULL DEFAULT 0,
  surcharge_total    numeric(14,2) NOT NULL DEFAULT 0,
  tax_total          numeric(14,2) NOT NULL DEFAULT 0,
  note_total         numeric(14,2) NOT NULL DEFAULT 0,    -- debit notes (+) less credit notes (-)
  advance_total      numeric(14,2) NOT NULL DEFAULT 0,
  round_off          numeric(14,2) NOT NULL DEFAULT 0,
  invoice_total      numeric(14,2) NOT NULL DEFAULT 0,    -- whole rupees
  payable_total      numeric(14,2) NOT NULL DEFAULT 0,    -- invoice_total less advances
  status             char(1) NOT NULL DEFAULT '1',        -- 1 active, 0 cancelled
  create_at          timestamp NOT NULL DEFAULT now(),
  create_by          int NOT NULL DEFAULT 0,
  cancel_at          timestamp,
  cancel_by          int
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_invoice_no ON public.td_sales_invoice (billing_from, invoice_no);
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_invoice_seq ON public.td_sales_invoice (billing_from, financial_year, invoice_seq);
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_division ON public.td_sales_invoice (company_customer_division_details_id, invoice_date);

-- keep new ids clear of the legacy ones (their numbers were never reused)
DO $$
DECLARE m int;
BEGIN
  SELECT COALESCE(MAX(booking_sales_invoice_id), 0) INTO m FROM archive.td_booking_sales_invoice;
  PERFORM setval(pg_get_serial_sequence('public.td_sales_invoice', 'sales_invoice_id'), GREATEST(m, 1), m > 0);
END $$;

CREATE TABLE IF NOT EXISTS public.td_sales_invoice_booking (
  sales_invoice_booking_id serial PRIMARY KEY,
  sales_invoice_id   int NOT NULL REFERENCES public.td_sales_invoice(sales_invoice_id),
  booking_details_id int NOT NULL,
  booking_sales_id   int NOT NULL DEFAULT 0,
  sr                 int NOT NULL,
  active             boolean NOT NULL DEFAULT true
);
-- a booking is on at most ONE live invoice
CREATE UNIQUE INDEX IF NOT EXISTS ux_td_sales_invoice_booking_live ON public.td_sales_invoice_booking (booking_details_id) WHERE active;
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_booking_invoice ON public.td_sales_invoice_booking (sales_invoice_id);

CREATE TABLE IF NOT EXISTS public.td_sales_invoice_line (
  sales_invoice_line_id serial PRIMARY KEY,
  sales_invoice_id   int NOT NULL REFERENCES public.td_sales_invoice(sales_invoice_id),
  position           int NOT NULL,                        -- order on the invoice
  sr                 int,                                 -- serial number shown (booking rows and their sub rows share one)
  kind               text NOT NULL,                       -- booking | extra | custom | note | discount | surcharge | tax | credit | debit | advance
  line_key           text NOT NULL DEFAULT '',            -- sub row of a booking: extraKm, outstation, night, toll ...
  booking_details_id int,
  description        text NOT NULL DEFAULT '',
  detail             jsonb,                               -- booking rows: the booking block (booking id, guest, dates, vehicle ...)
  rate               numeric(14,2),
  qty                numeric(14,3),
  unit               text NOT NULL DEFAULT '',
  percent            numeric(7,3),                        -- tax / percent discount / percent surcharge
  amount             numeric(14,2) NOT NULL DEFAULT 0,    -- signed: discounts, credit notes and advances are negative
  taxable            boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_line_invoice ON public.td_sales_invoice_line (sales_invoice_id, position);
