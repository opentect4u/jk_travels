-- Supplier rate card screen (same design as the division one): a duty-chart row can be Applicable / Not applicable and its figures may be left blank.
ALTER TABLE public.md_vendor_car_rate_chart_details
  ADD COLUMN IF NOT EXISTS status char(1) NOT NULL DEFAULT '1', -- '1' applicable, '0' not applicable (every existing row is applicable)
  ALTER COLUMN min_hr DROP NOT NULL,
  ALTER COLUMN min_km DROP NOT NULL,
  ALTER COLUMN basic_rate DROP NOT NULL,
  ALTER COLUMN extra_km_rate DROP NOT NULL,
  ALTER COLUMN extra_hr_rate DROP NOT NULL;

-- A rate set takes its billing pattern from its supplier (set on the supplier's edit page, see 017): suppliers without one get the pattern of their latest rate set there.
