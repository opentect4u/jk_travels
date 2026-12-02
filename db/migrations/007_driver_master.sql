-- Driver master (public.driver_details). The legacy form only checked these in the browser; the database now guarantees them.
CREATE UNIQUE INDEX IF NOT EXISTS driver_details_contact1_uq ON public.driver_details (contact_no1);
CREATE UNIQUE INDEX IF NOT EXISTS driver_details_dl_no_uq ON public.driver_details (upper(btrim(dl_no))) WHERE btrim(dl_no) <> '';
