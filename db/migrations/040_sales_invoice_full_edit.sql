-- Full edit of a sales invoice: the old lines are kept (active = false) when an edit replaces them, and the invoice remembers who edited it last.
ALTER TABLE public.td_sales_invoice_line ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE public.td_sales_invoice ADD COLUMN IF NOT EXISTS update_at timestamp;
ALTER TABLE public.td_sales_invoice ADD COLUMN IF NOT EXISTS update_by int;
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_line_live ON public.td_sales_invoice_line (sales_invoice_id, position) WHERE active;
