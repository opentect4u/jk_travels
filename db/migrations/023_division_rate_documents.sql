-- Supporting documents (PDF / image) of a division car rate contract (agreement). A contract can hold many; each belongs to ONE contract,
-- so choosing another contract date on the rate screen shows that contract's files.
CREATE TABLE IF NOT EXISTS public.md_division_car_rate_document (
  division_car_rate_document_id serial PRIMARY KEY,
  division_car_rate_agreement_id integer NOT NULL REFERENCES public.md_division_car_rate_agreement (division_car_rate_agreement_id),
  file_name varchar(255) NOT NULL,            -- generated name on disk (never the client's)
  original_name varchar(200) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by integer
);
CREATE INDEX IF NOT EXISTS md_division_car_rate_document_ix ON public.md_division_car_rate_document (division_car_rate_agreement_id);
