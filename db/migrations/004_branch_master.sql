-- Branch master (public.company_details): branch codes must be unique (the legacy app only checked this in the browser).
CREATE UNIQUE INDEX IF NOT EXISTS company_details_code_uq ON public.company_details (upper(company_code));

-- Rows were imported with explicit ids: make sure the next generated id is above every existing one.
SELECT setval(pg_get_serial_sequence('public.company_details', 'company_details_id'),
              GREATEST((SELECT COALESCE(MAX(company_details_id), 0) + 1 FROM public.company_details),
                       (SELECT last_value FROM public.company_details_company_details_id_seq)), false);
