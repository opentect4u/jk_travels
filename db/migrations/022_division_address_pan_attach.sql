-- PAN card copy (PDF / image) of a division address, next to the GST certificate (gst_attach).
ALTER TABLE public.md_company_customer_division_address_details ADD COLUMN IF NOT EXISTS pan_attach varchar(255) NOT NULL DEFAULT '';
