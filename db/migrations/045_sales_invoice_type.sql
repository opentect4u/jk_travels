-- Sales invoice type: B2B (billed to the customer's division, as before) or B2C (billed to the guest: name, reporting address, phone, PAN, GSTIN typed on the invoice).
-- A B2C invoice keeps its bookings' customer / division / city for filters and settlement; the bill_* columns carry the guest's details.
ALTER TABLE public.td_sales_invoice ADD COLUMN IF NOT EXISTS invoice_type char(3) NOT NULL DEFAULT 'B2B';
DO $$ BEGIN
  ALTER TABLE public.td_sales_invoice ADD CONSTRAINT ck_td_sales_invoice_type CHECK (invoice_type IN ('B2B', 'B2C'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
