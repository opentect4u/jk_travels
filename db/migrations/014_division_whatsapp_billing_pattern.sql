-- Division: a WhatsApp channel for each of the three notification groups, and the division's billing pattern (Pan India / Kolkata type).
-- Existing divisions get WhatsApp off and no billing pattern yet (it is chosen the next time the division is saved).
ALTER TABLE public.md_company_customer_division_details
  ADD COLUMN IF NOT EXISTS guest_notification_whatsapp char(1) NOT NULL DEFAULT '0',
  ADD COLUMN IF NOT EXISTS booking_person_notification_whatsapp char(1) NOT NULL DEFAULT '0',
  ADD COLUMN IF NOT EXISTS other_person_notification_whatsapp char(1) NOT NULL DEFAULT '0',
  ADD COLUMN IF NOT EXISTS billing_patern_id integer REFERENCES public.md_billing_patern (billing_patern_id);
