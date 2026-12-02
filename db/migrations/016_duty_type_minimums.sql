-- Duty type master: default Min Hour / Min KM (pre-filled in the division rate card) and the new "Fluid Rate" category.
ALTER TABLE public.md_duty_type_details
  ADD COLUMN IF NOT EXISTS min_hr integer,
  ADD COLUMN IF NOT EXISTS min_km integer;

INSERT INTO public.md_duty_type_category (duty_type_category_id, duty_type_category, sequence)
SELECT 3, 'Fluid Rate', 3
WHERE NOT EXISTS (SELECT 1 FROM public.md_duty_type_category WHERE lower(duty_type_category) = 'fluid rate');

-- Names such as "Local (8Hrs / 80KMs)" already say their minimums.
UPDATE public.md_duty_type_details
SET min_hr = (regexp_match(duty_type_details, '(\d+)\s*Hrs\s*/\s*(\d+)\s*KMs', 'i'))[1]::int,
    min_km = (regexp_match(duty_type_details, '(\d+)\s*Hrs\s*/\s*(\d+)\s*KMs', 'i'))[2]::int
WHERE min_hr IS NULL AND min_km IS NULL AND duty_type_details ~* '\d+\s*Hrs\s*/\s*\d+\s*KMs';
