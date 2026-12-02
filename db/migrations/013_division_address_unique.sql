-- A division has at most one address per city (the old form hid cities already used; the database now guarantees it).
CREATE UNIQUE INDEX IF NOT EXISTS md_division_address_city_uq ON public.md_company_customer_division_address_details (company_customer_division_details_id, city_id);
