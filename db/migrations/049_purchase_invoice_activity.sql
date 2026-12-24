-- Purchase invoice list actions: View Activity, Download, Email. What happened to an invoice (created, viewed, downloaded, emailed, cancelled).
CREATE TABLE IF NOT EXISTS public.td_purchase_invoice_activity (
  purchase_invoice_activity_id serial PRIMARY KEY,
  purchase_invoice_id int NOT NULL REFERENCES public.td_purchase_invoice(purchase_invoice_id),
  activity            text NOT NULL,
  employee_details_id int NOT NULL DEFAULT 0,
  activity_at         timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_purchase_invoice_activity_invoice ON public.td_purchase_invoice_activity (purchase_invoice_id, activity_at);
