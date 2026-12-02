-- md_user: everything about LOGGING IN lives here, separate from the employee master.
-- One user per employee (employee_details_id is unique). Moves out of md_employee_details: password (legacy MD5), role, role_id, login_status,
-- and out of auth.user_security: password_hash, failed_attempts, locked_at, last_login_at, password_changed_at, permission_version.
CREATE TABLE IF NOT EXISTS public.md_user (
  user_id             serial       PRIMARY KEY,
  employee_details_id integer      NOT NULL UNIQUE REFERENCES public.md_employee_details (employee_details_id) ON DELETE CASCADE,
  username            text         NOT NULL,                                   -- login name (kept equal to the employee's mobile number)
  password_hash       text,                                                    -- scrypt; NULL until the legacy MD5 password was upgraded at the first login
  legacy_password     text         NOT NULL DEFAULT '',                        -- MD5 of the old app, emptied once upgraded
  role_id             smallint     NOT NULL REFERENCES public.md_roles (role_id),
  login_status        char(1)      NOT NULL DEFAULT '1',                       -- '1' = may sign in, '0' = blocked
  permission_version  integer      NOT NULL DEFAULT 1,                         -- bumped when rights change; live sessions adopt it on their next request
  failed_attempts     integer      NOT NULL DEFAULT 0,
  locked_at           timestamptz,
  last_login_at       timestamptz,
  password_changed_at timestamptz,
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS md_user_username_uq ON public.md_user (lower(username));
CREATE INDEX IF NOT EXISTS md_user_role_ix ON public.md_user (role_id);

-- Copy every existing login. user_id = employee id for the existing rows, so live sessions and the login history keep pointing at the right user.
INSERT INTO public.md_user (user_id, employee_details_id, username, password_hash, legacy_password, role_id, login_status, permission_version, failed_attempts, locked_at, last_login_at, password_changed_at)
SELECT e.employee_details_id, e.employee_details_id, e.contact_no1, us.password_hash, CASE WHEN us.password_hash IS NULL THEN e.password ELSE '' END,
       e.role_id, e.login_status, COALESCE(us.permission_version, 1), COALESCE(us.failed_attempts, 0), us.locked_at, us.last_login_at, us.password_changed_at
FROM public.md_employee_details e
LEFT JOIN auth.user_security us ON us.employee_details_id = e.employee_details_id
ON CONFLICT DO NOTHING;
SELECT setval(pg_get_serial_sequence('public.md_user', 'user_id'), GREATEST((SELECT COALESCE(MAX(user_id), 1) FROM public.md_user), 1));

-- Sessions now belong to a USER.
ALTER TABLE auth.sessions DROP CONSTRAINT IF EXISTS sessions_user_id_fkey;
ALTER TABLE auth.sessions ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.md_user (user_id) ON DELETE CASCADE;

DROP TABLE auth.user_security;
ALTER TABLE public.md_employee_details DROP COLUMN password, DROP COLUMN role, DROP COLUMN role_id, DROP COLUMN login_status;

COMMENT ON TABLE public.md_user IS 'Login account of an employee: username, password, role, login permission, lock state, permission version.';
COMMENT ON COLUMN public.md_user.role_id IS 'FK md_roles: 1=Superadmin, 2=Admin, 3=Employee, 4=Other.';
