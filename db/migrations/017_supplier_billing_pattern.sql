-- Supplier: the billing pattern (Pan India / Kolkata type), chosen on the supplier's edit page.
-- Existing suppliers start with the pattern of their most recent rate set; the rest choose one the next time the supplier is saved.
ALTER TABLE public.md_vendor_details
  ADD COLUMN IF NOT EXISTS billing_patern_id integer REFERENCES public.md_billing_patern (billing_patern_id);

UPDATE public.md_vendor_details v SET billing_patern_id = (
  SELECT r.billing_patern_id FROM public.md_vendor_car_rate_details r WHERE r.vendor_details_id = v.vendor_details_id ORDER BY r.vendor_car_rate_details_id DESC LIMIT 1)
WHERE v.billing_patern_id IS NULL;
