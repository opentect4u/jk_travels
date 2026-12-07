-- Booking list ticks for "Send details to customer & guest": what was sent last (a fingerprint of vehicle + driver + rate) and whether it was sent again after a change.
-- The booking confirmation and the supplier / driver ticks keep using the old sms_send_to_* flags.
ALTER TABLE public.td_booking_details
  ADD COLUMN IF NOT EXISTS vd_booked_by_hash text,
  ADD COLUMN IF NOT EXISTS vd_booked_by_updated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vd_guest_hash text,
  ADD COLUMN IF NOT EXISTS vd_guest_updated boolean NOT NULL DEFAULT false;
