-- Role master + every employee gets exactly one role.
-- NOTE: the legacy table public.roles is the per-employee PERMISSION matrix (Y/N per module), not a list of roles.
-- It is left untouched; the role master is md_roles.
CREATE TABLE IF NOT EXISTS public.md_roles (
  role_id         smallint    PRIMARY KEY,
  role_code       varchar(20) NOT NULL UNIQUE,   -- stable code used in code/config: SUPERADMIN | ADMIN | EMPLOYEE | OTHER
  role_name       varchar(50) NOT NULL,          -- label shown to people
  hierarchy_level smallint    NOT NULL UNIQUE    -- 1 = most powerful; for "can manage someone of a lower level" checks
);

INSERT INTO public.md_roles (role_id, role_code, role_name, hierarchy_level) VALUES
  (1, 'SUPERADMIN', 'Superadmin', 1),
  (2, 'ADMIN',      'Admin',      2),
  (3, 'EMPLOYEE',   'Employee',   3),
  (4, 'OTHER',      'Other',      4)
ON CONFLICT (role_id) DO NOTHING;

ALTER TABLE public.employee_details ADD COLUMN IF NOT EXISTS role_id smallint REFERENCES public.md_roles (role_id);

-- Backfill from the legacy free-text column: ADMIN -> Admin, USER -> Employee, anything unexpected -> Other (least privilege).
UPDATE public.employee_details
   SET role_id = CASE upper(trim(role)) WHEN 'ADMIN' THEN 2 WHEN 'USER' THEN 3 ELSE 4 END
 WHERE role_id IS NULL;

-- From now on a role is mandatory: it has no default, so whoever creates an employee must choose one.
ALTER TABLE public.employee_details ALTER COLUMN role_id SET NOT NULL;

COMMENT ON COLUMN public.employee_details.role_id IS 'FK md_roles: 1=Superadmin, 2=Admin, 3=Employee, 4=Other. Replaces the legacy free-text "role" column (kept, no longer read).';
