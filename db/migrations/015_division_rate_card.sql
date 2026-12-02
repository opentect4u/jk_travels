-- Division rate card screen: a duty-chart row can be Applicable / Not applicable and its figures may be left blank.
ALTER TABLE public.md_division_car_rate_chart_details
  ADD COLUMN IF NOT EXISTS status char(1) NOT NULL DEFAULT '1', -- '1' applicable, '0' not applicable (every existing row is applicable)
  ALTER COLUMN min_hr DROP NOT NULL,
  ALTER COLUMN min_km DROP NOT NULL,
  ALTER COLUMN basic_rate DROP NOT NULL,
  ALTER COLUMN extra_km_rate DROP NOT NULL,
  ALTER COLUMN extra_hr_rate DROP NOT NULL;

-- A rate set now takes its billing pattern from its division. Give divisions that have none yet the pattern of their most recent rate set.
UPDATE public.md_company_customer_division_details d
   SET billing_patern_id = (SELECT r.billing_patern_id FROM public.md_division_car_rate_details r
                             WHERE r.company_customer_division_details_id = d.company_customer_division_details_id
                             ORDER BY r.division_car_rate_details_id DESC LIMIT 1)
 WHERE d.billing_patern_id IS NULL;
