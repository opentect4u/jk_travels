-- Whether GST was charged on a sales invoice. The customer address's "GST applicable" flag decides it; with "No" nothing is taxable, no tax is added and the
-- invoice prints the reverse charge (RCM) narration. Existing invoices were all taxed as typed, so they stay "true".
ALTER TABLE public.td_sales_invoice ADD COLUMN IF NOT EXISTS gst_applicable boolean NOT NULL DEFAULT true;
