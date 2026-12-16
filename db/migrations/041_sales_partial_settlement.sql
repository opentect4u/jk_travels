-- Part settlement (industry-standard receivable ledger): an invoice keeps its original total; what has been received / adjusted against it
-- is accumulated in settled_amount, so balance = payable_total - settled_amount. Paid = balance <= 0. Cancelling a settlement gives its applied amounts back.
-- td_sales_invoice.sales_settlement_id is no longer used (kept for history of fully settled invoices).

ALTER TABLE public.td_sales_invoice ADD COLUMN IF NOT EXISTS settled_amount numeric(14,2) NOT NULL DEFAULT 0;
UPDATE public.td_sales_invoice SET settled_amount = payable_total WHERE sales_settlement_id > 0 AND settled_amount = 0;
DO $$ BEGIN
  ALTER TABLE public.td_sales_invoice ADD CONSTRAINT ck_td_sales_invoice_settled CHECK (settled_amount >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- item.amount = the invoice balance (or receipt value) when settled; item.applied = what this settlement took off it
ALTER TABLE public.td_sales_settlement_item ADD COLUMN IF NOT EXISTS applied numeric(14,2);
UPDATE public.td_sales_settlement_item SET applied = amount WHERE applied IS NULL;
ALTER TABLE public.td_sales_settlement_item ALTER COLUMN applied SET NOT NULL;
ALTER TABLE public.td_sales_settlement_item ALTER COLUMN applied SET DEFAULT 0;
