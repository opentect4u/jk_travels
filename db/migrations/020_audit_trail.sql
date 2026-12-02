-- Audit trail: one row for everything a user does in the application (logins, clicks, page views, edits, saves, deletes) and for every error the
-- server returns (the system log). Rows are NEVER physically deleted: a delete is a soft delete (is_deleted, deleted_by, deleted_at + a line in the narration).
CREATE TABLE IF NOT EXISTS public.td_audit_trail (
  audit_trail_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action_type     varchar(20)  NOT NULL,                 -- LOGIN, LOGOUT, LOGIN_FAILED, CLICK, VIEW, EDIT, CREATE, UPDATE, DELETE, ERROR, SYSTEM
  level           varchar(10)  NOT NULL DEFAULT 'INFO',  -- INFO, WARN (4xx / failed sign-in), ERROR (5xx)
  user_id         integer,                               -- md_user.user_id (null when nobody is signed in)
  employee_id     integer,
  user_name       varchar(150),                          -- the person's name (the login name when they never got in)
  role_name       varchar(60),
  scope_branch_id integer,                               -- the branch the user was working in (null = Global / none)
  narration       text         NOT NULL,                 -- "Ravi clicked on 'Add supplier'"
  module          varchar(60),                           -- suppliers, customers, ...
  page_path       varchar(300),                          -- the screen the user was on
  http_method     varchar(10),
  api_path        varchar(300),
  status_code     smallint,
  error_code      varchar(60),
  error_detail    text,
  ip_address      varchar(64),
  user_agent      varchar(400),
  created_at      timestamptz  NOT NULL DEFAULT now(),
  created_by      varchar(150) NOT NULL DEFAULT 'system',
  is_deleted      char(1)      NOT NULL DEFAULT '0',     -- soft delete flag: '1' = deleted
  deleted_at      timestamptz,
  deleted_by      varchar(150),
  deleted_by_id   integer,
  CONSTRAINT td_audit_trail_action_ck CHECK (action_type IN ('LOGIN','LOGOUT','LOGIN_FAILED','CLICK','VIEW','EDIT','CREATE','UPDATE','DELETE','ERROR','SYSTEM')),
  CONSTRAINT td_audit_trail_level_ck  CHECK (level IN ('INFO','WARN','ERROR')),
  CONSTRAINT td_audit_trail_deleted_ck CHECK (is_deleted IN ('0','1'))
);

CREATE INDEX IF NOT EXISTS td_audit_trail_created_ix ON public.td_audit_trail (created_at DESC);
CREATE INDEX IF NOT EXISTS td_audit_trail_user_ix    ON public.td_audit_trail (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS td_audit_trail_action_ix  ON public.td_audit_trail (action_type, created_at DESC);

-- Guard: no physical DELETE / TRUNCATE; an UPDATE may only soft delete (is_deleted, deleted_*, narration), and a deleted row stays deleted.
-- A maintenance job (e.g. a retention purge) can lift the guard for its own transaction with: SET LOCAL audit.allow_purge = 'on'.
CREATE OR REPLACE FUNCTION public.fn_td_audit_trail_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('audit.allow_purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'Audit trail records are never deleted: mark them deleted (soft delete) instead.';
  END IF;
  IF (to_jsonb(NEW) - 'is_deleted' - 'deleted_at' - 'deleted_by' - 'deleted_by_id' - 'narration')
     IS DISTINCT FROM (to_jsonb(OLD) - 'is_deleted' - 'deleted_at' - 'deleted_by' - 'deleted_by_id' - 'narration') THEN
    RAISE EXCEPTION 'Audit trail records cannot be changed, only soft deleted.';
  END IF;
  IF OLD.is_deleted = '1' AND NEW.is_deleted = '0' THEN
    RAISE EXCEPTION 'A deleted audit trail record cannot be restored.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS td_audit_trail_guard_row ON public.td_audit_trail;
CREATE TRIGGER td_audit_trail_guard_row BEFORE UPDATE OR DELETE ON public.td_audit_trail FOR EACH ROW EXECUTE FUNCTION public.fn_td_audit_trail_guard();
DROP TRIGGER IF EXISTS td_audit_trail_guard_truncate ON public.td_audit_trail;
CREATE TRIGGER td_audit_trail_guard_truncate BEFORE TRUNCATE ON public.td_audit_trail FOR EACH STATEMENT EXECUTE FUNCTION public.fn_td_audit_trail_guard();

COMMENT ON TABLE public.td_audit_trail IS 'Audit trail + system log: every user action and every server error. Soft delete only.';
