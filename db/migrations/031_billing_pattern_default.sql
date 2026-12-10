-- Every rate set gets Pan India Type (id 1) unless another billing pattern is chosen. Existing rate sets keep what they have.
ALTER TABLE public.md_division_car_rate_details ALTER COLUMN billing_patern_id SET DEFAULT 1;
ALTER TABLE public.md_vendor_car_rate_details ALTER COLUMN billing_patern_id SET DEFAULT 1;
