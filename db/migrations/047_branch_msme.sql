-- Branch master: MSME (Udyam) registration number and certificate file (both optional).
ALTER TABLE public.md_company_details ADD COLUMN IF NOT EXISTS msme_no text NOT NULL DEFAULT '';
ALTER TABLE public.md_company_details ADD COLUMN IF NOT EXISTS msme_attach text NOT NULL DEFAULT '';
