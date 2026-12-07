-- Group Booking: a group (event) of a customer division with its booking person; its bookings are uploaded from an Excel sheet.
ALTER TABLE public.td_booking_group_details
  ADD COLUMN IF NOT EXISTS event_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS booking_person_details_id integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS person_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS person_phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS person_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS person_external_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS td_booking_group_division_ix ON public.td_booking_group_details (company_customer_division_details_id);
