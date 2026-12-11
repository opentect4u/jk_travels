-- Close purchase duty (Operations > Purchase - Duties) writes td_booking_purchase and its extra billing items: bring the two tables back from the `archive` schema.
ALTER TABLE IF EXISTS archive.td_booking_purchase SET SCHEMA public;
ALTER TABLE IF EXISTS archive.td_booking_purchase_billing_item SET SCHEMA public;
-- odometer readings can have up to 10 digits ("real" keeps ~7 significant digits)
ALTER TABLE public.td_booking_purchase
  ALTER COLUMN garage_out_km TYPE numeric(14,2),
  ALTER COLUMN garage_in_km  TYPE numeric(14,2),
  ALTER COLUMN usage_km      TYPE numeric(14,2);
