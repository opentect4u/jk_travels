-- Per-user permissions: which screens a user may open and what they may do there (view, add, edit, ...). The Superadmin has everything and has no rows.
-- Keys are "<page>.<operation>", e.g. suppliers.edit (the catalog is backend/config/permissions.js).
CREATE TABLE IF NOT EXISTS public.md_user_permission (
  user_id        integer      NOT NULL REFERENCES public.md_user (user_id) ON DELETE CASCADE,
  permission_key varchar(80)  NOT NULL,
  granted_by     integer,                       -- md_user.user_id of the Superadmin (null = copied from the role's defaults)
  granted_at     timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission_key)
);

-- What a role starts with: copied to a user when they are created with the role or get their first role (then adjusted per user).
CREATE TABLE IF NOT EXISTS public.md_role_permission (
  role_id        smallint     NOT NULL REFERENCES public.md_roles (role_id) ON DELETE CASCADE,
  permission_key varchar(80)  NOT NULL,
  PRIMARY KEY (role_id, permission_key)
);

-- Admin: what the old role check let an Admin do (the Employee / Other roles start with nothing).
INSERT INTO public.md_role_permission (role_id, permission_key)
SELECT r.role_id, p.page || '.' || o.op
  FROM public.md_roles r
 CROSS JOIN (VALUES ('customers'), ('divisions'), ('division-rates'), ('booking-persons'), ('vehicle-types'), ('vehicles'), ('banks'), ('suppliers'), ('supplier-vehicles'),
                    ('supplier-drivers'), ('supplier-rates'), ('employees'), ('drivers'), ('duty-types')) AS p(page)
 CROSS JOIN (VALUES ('view'), ('add'), ('edit')) AS o(op)
 WHERE r.role_code = 'ADMIN'
ON CONFLICT DO NOTHING;
INSERT INTO public.md_role_permission (role_id, permission_key) SELECT role_id, 'supplier-rate-view.view' FROM public.md_roles WHERE role_code = 'ADMIN' ON CONFLICT DO NOTHING;

-- Existing users keep what they could do before: copy their role's defaults.
INSERT INTO public.md_user_permission (user_id, permission_key)
SELECT u.user_id, rp.permission_key FROM public.md_user u JOIN public.md_role_permission rp ON rp.role_id = u.role_id
ON CONFLICT DO NOTHING;

-- A new user (or one who had no role) receives the defaults of their role. Later role changes leave the permissions alone: the Superadmin adjusts them.
CREATE OR REPLACE FUNCTION public.fn_md_user_role_defaults() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.role_id IS NULL) THEN
    INSERT INTO public.md_user_permission (user_id, permission_key)
    SELECT NEW.user_id, rp.permission_key FROM public.md_role_permission rp WHERE rp.role_id = NEW.role_id
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS md_user_role_defaults_ins ON public.md_user;
CREATE TRIGGER md_user_role_defaults_ins AFTER INSERT ON public.md_user FOR EACH ROW EXECUTE FUNCTION public.fn_md_user_role_defaults();
DROP TRIGGER IF EXISTS md_user_role_defaults_upd ON public.md_user;
CREATE TRIGGER md_user_role_defaults_upd AFTER UPDATE OF role_id ON public.md_user FOR EACH ROW EXECUTE FUNCTION public.fn_md_user_role_defaults();

COMMENT ON TABLE public.md_user_permission IS 'Per-user permissions ("<page>.<operation>"). The Superadmin has no rows and can do everything.';
