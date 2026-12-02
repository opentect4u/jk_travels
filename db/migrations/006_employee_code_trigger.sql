-- Safety net: any INSERT into employee_details that does not name an employee code (raw SQL, scripts, old tests) automatically
-- gets the next one (highest + 1, never below 100). The application itself allocates the code explicitly under the same lock.
CREATE OR REPLACE FUNCTION public.employee_assign_code() RETURNS trigger AS $$
BEGIN
  IF NEW.emp_code IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('employee.code'));
    SELECT GREATEST(COALESCE(MAX(emp_code), 99) + 1, 100) INTO NEW.emp_code FROM public.employee_details;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS employee_assign_code_trg ON public.employee_details;
CREATE TRIGGER employee_assign_code_trg BEFORE INSERT ON public.employee_details FOR EACH ROW EXECUTE FUNCTION public.employee_assign_code();
