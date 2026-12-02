-- A new employee may be created without a role. They can sign in, but see a "no role assigned" dashboard with the menus disabled
-- until a Superadmin / Admin gives them a role.
ALTER TABLE public.md_user ALTER COLUMN role_id DROP NOT NULL;
COMMENT ON COLUMN public.md_user.role_id IS 'FK md_roles: 1=Superadmin, 2=Admin, 3=Employee, 4=Other. NULL = no role assigned yet (menus disabled).';
