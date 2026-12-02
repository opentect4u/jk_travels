-- auth.sessions: two columns of the first design that nothing uses.
--  tenant_id        was a copy of the employee's home branch; the working branch is session scope (scope_mode / scope_branch_id).
--  department_scope was never written (always NULL) and never read.
ALTER TABLE auth.sessions DROP COLUMN IF EXISTS tenant_id, DROP COLUMN IF EXISTS department_scope;
