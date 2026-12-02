-- Branch scope of a login session.
-- A "branch" is a row of the legacy table public.company_details; public.employee_branch_details says which branches an employee may use.
-- After login the user works either GLOBALLY (Superadmin only) or inside ONE branch. NULL = not chosen yet (the chooser is shown).
-- The choice lives on the session, so switching it is one UPDATE and every following request is filtered by it.
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS scope_mode      text;
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS scope_branch_id integer;

ALTER TABLE auth.sessions DROP CONSTRAINT IF EXISTS sessions_scope_chk;
ALTER TABLE auth.sessions ADD CONSTRAINT sessions_scope_chk CHECK (
  (scope_mode IS NULL     AND scope_branch_id IS NULL) OR
  (scope_mode = 'GLOBAL'  AND scope_branch_id IS NULL) OR
  (scope_mode = 'BRANCH'  AND scope_branch_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS employee_branch_employee_idx ON public.employee_branch_details (employee_details_id);
