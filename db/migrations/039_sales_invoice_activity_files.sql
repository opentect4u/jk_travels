-- Sales invoice list actions: View Activity, Attachment, Email, Edit. New tables only; td_sales_invoice itself is unchanged.

CREATE TABLE IF NOT EXISTS public.td_sales_invoice_activity (
  sales_invoice_activity_id serial PRIMARY KEY,
  sales_invoice_id   int NOT NULL REFERENCES public.td_sales_invoice(sales_invoice_id),
  activity           text NOT NULL,
  employee_details_id int NOT NULL DEFAULT 0,
  activity_at        timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_activity_invoice ON public.td_sales_invoice_activity (sales_invoice_id, activity_at);

-- supporting files of an invoice (customer PO, signed copy, ...): many per invoice, one file per upload; removing one keeps the row (active = false)
CREATE TABLE IF NOT EXISTS public.td_sales_invoice_attachment (
  sales_invoice_attachment_id serial PRIMARY KEY,
  sales_invoice_id   int NOT NULL REFERENCES public.td_sales_invoice(sales_invoice_id),
  title              text NOT NULL DEFAULT '',
  file_name          text NOT NULL,                       -- generated name on disk (uploads/sales-invoices)
  original_name      text NOT NULL DEFAULT '',
  active             boolean NOT NULL DEFAULT true,
  create_at          timestamp NOT NULL DEFAULT now(),
  create_by          int NOT NULL DEFAULT 0,
  remove_at          timestamp,
  remove_by          int
);
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_attachment_invoice ON public.td_sales_invoice_attachment (sales_invoice_id) WHERE active;
