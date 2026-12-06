-- Persistent storage for the OIDC provider's short-lived grants and sessions.
-- Kept in the backend-owned schema; the legacy OpenIddict tables remain untouched.
CREATE TABLE IF NOT EXISTS backend.oidc_provider_models (
  model text NOT NULL,
  id text NOT NULL,
  payload jsonb NOT NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (model, id)
);
CREATE INDEX IF NOT EXISTS oidc_provider_models_expires_at_idx
  ON backend.oidc_provider_models (expires_at);
CREATE INDEX IF NOT EXISTS oidc_provider_models_model_idx
  ON backend.oidc_provider_models (model);
CREATE INDEX IF NOT EXISTS oidc_provider_models_session_uid_idx
  ON backend.oidc_provider_models ((payload ->> 'uid'))
  WHERE model = 'Session';
CREATE INDEX IF NOT EXISTS oidc_provider_models_user_code_idx
  ON backend.oidc_provider_models ((payload ->> 'userCode'))
  WHERE model = 'DeviceCode';
CREATE INDEX IF NOT EXISTS oidc_provider_models_grant_id_idx
  ON backend.oidc_provider_models ((payload ->> 'grantId'))
  WHERE payload ? 'grantId';
