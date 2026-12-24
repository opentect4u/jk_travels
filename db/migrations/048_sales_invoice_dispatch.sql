-- Sales invoice: Dispatch (the invoice was sent to the customer) and Track (what happened to it afterwards).
-- One row per event: DISPATCHED, IN_TRANSIT, DELIVERED, RETURNED. The latest event is the current status.
CREATE TABLE IF NOT EXISTS public.td_sales_invoice_dispatch (
  sales_invoice_dispatch_id serial PRIMARY KEY,
  sales_invoice_id    int  NOT NULL REFERENCES public.td_sales_invoice(sales_invoice_id),
  event_type          text NOT NULL CHECK (event_type IN ('DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED')),
  event_date          date NOT NULL,
  mode                text NOT NULL DEFAULT '',   -- courier / speed post / by hand / other (DISPATCHED only)
  courier_name        text NOT NULL DEFAULT '',
  tracking_no         text NOT NULL DEFAULT '',
  person              text NOT NULL DEFAULT '',   -- who received it (DELIVERED) / who carried it (by hand)
  remarks             text NOT NULL DEFAULT '',
  create_by           int  NOT NULL DEFAULT 0,
  create_at           timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_td_sales_invoice_dispatch_invoice ON public.td_sales_invoice_dispatch (sales_invoice_id, sales_invoice_dispatch_id);
