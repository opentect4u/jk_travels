-- Odometer readings can have up to 10 digits; "real" keeps only ~7 significant digits, so use an exact numeric.
ALTER TABLE public.td_booking_sales
  ALTER COLUMN garage_out_km TYPE numeric(14,2),
  ALTER COLUMN garage_in_km  TYPE numeric(14,2),
  ALTER COLUMN usage_km      TYPE numeric(14,2),
  ALTER COLUMN extra_km      TYPE numeric(14,2);
