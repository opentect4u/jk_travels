-- Authentication / session tables. Lives in its own schema so it never touches the migrated legacy tables.
CREATE SCHEMA IF NOT EXISTS auth;

-- One row per employee: lock state, upgraded password hash, permission version.
CREATE TABLE IF NOT EXISTS auth.user_security (
  employee_details_id integer PRIMARY KEY REFERENCES public.employee_details (employee_details_id) ON DELETE CASCADE,
  password_hash       text,                       -- scrypt hash; NULL = still using the legacy MD5 in employee_details.password
  permission_version  integer     NOT NULL DEFAULT 1,
  failed_attempts     integer     NOT NULL DEFAULT 0,
  locked_at           timestamptz,                -- NOT NULL = locked, only an admin can unlock
  last_login_at       timestamptz,
  password_changed_at timestamptz
);

CREATE TABLE IF NOT EXISTS auth.sessions (
  session_id_hash     char(64)    PRIMARY KEY,    -- SHA-256 of the cookie value; the raw id is never stored
  tenant_id           integer     NOT NULL,       -- = employee_details.company_details_id
  user_id             integer     NOT NULL REFERENCES public.employee_details (employee_details_id) ON DELETE CASCADE,
  permission_version  integer     NOT NULL,
  department_scope    jsonb,
  csrf_token          text        NOT NULL,
  ip                  text,
  user_agent          text,
  created_at          timestamptz NOT NULL,
  last_seen_at        timestamptz NOT NULL,
  idle_expires_at     timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at          timestamptz,
  revoke_reason       text
);
CREATE INDEX IF NOT EXISTS sessions_user_active_idx ON auth.sessions (user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS sessions_cleanup_idx     ON auth.sessions (absolute_expires_at, idle_expires_at);

-- Permanent audit trail. Never cleaned up by the session job.
CREATE TABLE IF NOT EXISTS auth.login_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer,                            -- NULL when the username does not exist; no FK so history survives deletions
  username    text,
  event       text        NOT NULL,
  reason      text,
  ip          text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_history_user_idx ON auth.login_history (user_id, created_at DESC);

-- Single-use captcha challenges (answer stored hashed).
CREATE TABLE IF NOT EXISTS auth.captcha_challenges (
  id          uuid PRIMARY KEY,
  answer_hash char(64)    NOT NULL,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS captcha_expires_idx ON auth.captcha_challenges (expires_at);
