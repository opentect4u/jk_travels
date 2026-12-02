-- PAN card copy (PDF / image) of a supplier's address, next to the GST certificate (gst_attach).
ALTER TABLE public.md_vendor_address_details ADD COLUMN IF NOT EXISTS pan_attach varchar(255) NOT NULL DEFAULT '';
