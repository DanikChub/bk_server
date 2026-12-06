-- Additive infrastructure only. The public legacy schema remains unchanged.
SELECT pg_advisory_xact_lock(740051, 1);
DO $$ BEGIN
  IF to_regclass('public."AbpUsers"') IS NULL THEN
    RAISE EXCEPTION 'Apply database/init.sql first';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS backend;
CREATE TABLE IF NOT EXISTS backend.schema_migrations (
  name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS backend.auth_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public."AbpUsers" ("Id") ON DELETE CASCADE,
  tenant_id uuid,
  security_stamp text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx ON backend.auth_sessions (user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx ON backend.auth_sessions (expires_at);
CREATE TABLE IF NOT EXISTS backend.login_limits (
  key_hash text PRIMARY KEY, window_start timestamptz NOT NULL, attempts integer NOT NULL
);
