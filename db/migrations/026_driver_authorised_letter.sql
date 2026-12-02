-- Driver authorised letter (number, valid-upto date, scanned copy) and the car washing charge.
ALTER TABLE public.md_driver_details
  ADD COLUMN IF NOT EXISTS auth_letter_no varchar(50) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS auth_letter_valid_upto date,
  ADD COLUMN IF NOT EXISTS auth_letter varchar(255) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS car_washing_charge numeric(12,2) NOT NULL DEFAULT 0;
