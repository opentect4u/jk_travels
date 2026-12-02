-- Employee master (public.employee_details).

-- 1) Employee code: 3 digits, incremental, starting at 100. Existing employees are numbered in the order they were created.
ALTER TABLE public.employee_details ADD COLUMN IF NOT EXISTS emp_code integer;

UPDATE public.employee_details e
   SET emp_code = n.code
  FROM (SELECT employee_details_id, 99 + row_number() OVER (ORDER BY employee_details_id) AS code FROM public.employee_details) n
 WHERE e.employee_details_id = n.employee_details_id AND e.emp_code IS NULL;

ALTER TABLE public.employee_details ALTER COLUMN emp_code SET NOT NULL;
ALTER TABLE public.employee_details DROP CONSTRAINT IF EXISTS employee_details_emp_code_chk;
ALTER TABLE public.employee_details ADD CONSTRAINT employee_details_emp_code_chk CHECK (emp_code BETWEEN 100 AND 999);
CREATE UNIQUE INDEX IF NOT EXISTS employee_details_emp_code_uq ON public.employee_details (emp_code);

-- 2) The mobile number (contact_no1) is the LOGIN name: two employees must never share it (the legacy app only hoped they would not).
CREATE UNIQUE INDEX IF NOT EXISTS employee_details_contact1_uq ON public.employee_details (contact_no1);

-- 3) An employee can be attached to a branch only once.
CREATE UNIQUE INDEX IF NOT EXISTS employee_branch_unique_uq ON public.employee_branch_details (employee_details_id, company_details_id);

-- 4) The next generated id must be above every existing one (rows were imported with explicit ids).
SELECT setval(pg_get_serial_sequence('public.employee_details', 'employee_details_id'),
              GREATEST((SELECT COALESCE(MAX(employee_details_id), 0) + 1 FROM public.employee_details),
                       (SELECT last_value FROM public.employee_details_employee_details_id_seq)), false);
SELECT setval(pg_get_serial_sequence('public.employee_branch_details', 'employee_branch_details_id'),
              GREATEST((SELECT COALESCE(MAX(employee_branch_details_id), 0) + 1 FROM public.employee_branch_details),
                       (SELECT last_value FROM public.employee_branch_details_employee_branch_details_id_seq)), false);
