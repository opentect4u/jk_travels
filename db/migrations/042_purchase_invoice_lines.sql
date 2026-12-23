-- Purchase invoice built like the sales invoice: editable rows (duty rows with their sub rows, custom rows, discount, tax, TDS ...) are saved as lines.
-- Invoices made before this keep working: they have no lines, the print falls back to their header totals.

ALTER TABLE public.td_purchase_invoice ADD COLUMN IF NOT EXISTS notes             text NOT NULL DEFAULT '';
ALTER TABLE public.td_purchase_invoice ADD COLUMN IF NOT EXISTS non_taxable_total numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE public.td_purchase_invoice ADD COLUMN IF NOT EXISTS surcharge_total   numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE public.td_purchase_invoice ADD COLUMN IF NOT EXISTS note_total        numeric(14,2) NOT NULL DEFAULT 0;   -- credit (-) / debit (+) notes

CREATE TABLE IF NOT EXISTS public.td_purchase_invoice_line (
  purchase_invoice_line_id serial PRIMARY KEY,
  purchase_invoice_id int NOT NULL REFERENCES public.td_purchase_invoice(purchase_invoice_id),
  position           int NOT NULL,                        -- order on the invoice
  sr                 int,                                 -- serial number shown (a duty's rows share one)
  kind               text NOT NULL,                       -- booking | extra | custom | note | discount | surcharge | tax | tds | credit | debit
  line_key           text NOT NULL DEFAULT '',            -- sub row of a duty: extraKm, outstation, toll ...
  booking_details_id int,
  description        text NOT NULL DEFAULT '',
  detail             jsonb,                               -- duty rows: the duty block (booking no, guest, dates, vehicle, usage ...)
  rate               numeric(14,2),
  qty                numeric(14,3),
  unit               text NOT NULL DEFAULT '',
  percent            numeric(7,3),                        -- tax / TDS / percent discount / percent surcharge
  amount             numeric(14,2) NOT NULL DEFAULT 0,    -- signed: discounts, credit notes and TDS are negative
  taxable            boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS ix_td_purchase_invoice_line_invoice ON public.td_purchase_invoice_line (purchase_invoice_id, position);
