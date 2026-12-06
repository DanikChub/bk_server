-- Backend-owned shared cache for external work-calendar responses.
CREATE TABLE IF NOT EXISTS backend.work_calendar_cache (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
