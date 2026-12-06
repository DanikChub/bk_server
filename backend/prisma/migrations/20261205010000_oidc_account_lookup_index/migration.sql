CREATE INDEX IF NOT EXISTS oidc_provider_models_account_id_idx
  ON backend.oidc_provider_models ((payload ->> 'accountId'))
  WHERE model IN ('Grant', 'Session');
