-- 057_pos_bytea_credentials.sql
-- Store AES-256-GCM encrypted POS API keys and webhook secrets as bytea to match decryptSensitiveField()

ALTER TABLE pos_terminals
  ALTER COLUMN api_key_ciphertext TYPE bytea USING NULL::bytea,
  ALTER COLUMN api_key_iv TYPE bytea USING NULL::bytea,
  ALTER COLUMN api_key_auth_tag TYPE bytea USING NULL::bytea,
  ALTER COLUMN webhook_secret_ciphertext TYPE bytea USING NULL::bytea,
  ALTER COLUMN webhook_secret_iv TYPE bytea USING NULL::bytea,
  ALTER COLUMN webhook_secret_auth_tag TYPE bytea USING NULL::bytea;
