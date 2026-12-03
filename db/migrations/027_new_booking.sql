-- New Booking screen.
-- 1) The ID a user types for each guest of a booking (employee no. / ticket no. ...). It belongs to the booking, not to the guest master.
ALTER TABLE public.td_booking_passengers_details ADD COLUMN IF NOT EXISTS guest_id varchar(50) NOT NULL DEFAULT '';

-- 2) Documents attached to a booking (PDF / image). Many per booking; the file name on disk is generated, the client's name is kept for display only.
CREATE TABLE IF NOT EXISTS public.td_booking_attachment (
  booking_attachment_id serial PRIMARY KEY,
  booking_details_id integer NOT NULL REFERENCES public.td_booking_details (booking_details_id),
  file_name varchar(255) NOT NULL,
  original_name varchar(200) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by integer
);
CREATE INDEX IF NOT EXISTS td_booking_attachment_ix ON public.td_booking_attachment (booking_details_id);

-- 3) The booking number counts up per branch and financial year: this index makes that lookup cheap.
CREATE INDEX IF NOT EXISTS td_booking_details_fy_ix ON public.td_booking_details (company_details_id, financial_year);

-- 4) Estimated drop time defaults to 23:59, which the old list (00:00 ... 23:45) did not have.
INSERT INTO public.md_esimate_drop_time (esimate_drop_time)
SELECT '23:59' WHERE NOT EXISTS (SELECT 1 FROM public.md_esimate_drop_time WHERE esimate_drop_time = '23:59');
