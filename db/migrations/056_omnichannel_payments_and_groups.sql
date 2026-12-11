-- 056_omnichannel_payments_and_groups.sql
-- Industry-standard Omnichannel Payments (Cloud EDC, Dynamic QR, Standalone Soundbox/QR, Split-Tender)
-- and Multi-Room Wedding/Event Billing Groups with Multi-Payer Allocation

-- 1. Webhook signing key on properties for provider-agnostic incoming payment notifications
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS payment_webhook_key text;

UPDATE properties
SET payment_webhook_key = encode(gen_random_bytes(20), 'hex')
WHERE payment_webhook_key IS NULL;

ALTER TABLE properties
  ALTER COLUMN payment_webhook_key SET DEFAULT encode(gen_random_bytes(20), 'hex');

GRANT SELECT, UPDATE (payment_webhook_key) ON properties TO erp_app;

-- 2. Billing Groups (Weddings, Events, Corporate Blocks)
CREATE TABLE IF NOT EXISTS billing_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  name text NOT NULL,
  group_type text NOT NULL DEFAULT 'wedding' CHECK (group_type IN ('wedding', 'event', 'corporate', 'family', 'group')),
  host_name text NOT NULL,
  host_phone text,
  host_email text,
  host_gstin text,
  company_name text,
  billing_scope text NOT NULL DEFAULT 'all' CHECK (billing_scope IN ('all', 'room_only')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'settled', 'closed')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, property_id, id),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS billing_groups_prop_status_idx ON billing_groups(tenant_id, property_id, status);

ALTER TABLE billing_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_groups FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON billing_groups;
CREATE POLICY tenant_isolation ON billing_groups
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON billing_groups;
CREATE POLICY property_isolation ON billing_groups
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON billing_groups;
CREATE TRIGGER enforce_property_scope BEFORE INSERT OR UPDATE ON billing_groups
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON billing_groups TO erp_app;

-- 3. Link reservations optionally to a Billing Group
ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS billing_group_id uuid REFERENCES billing_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS reservations_billing_group_idx
  ON reservations(billing_group_id) WHERE billing_group_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE (billing_group_id) ON reservations TO erp_app;

-- 4. Expand folio_payments methods and add Multi-Payer / Batch tracking
ALTER TABLE folio_payments DROP CONSTRAINT IF EXISTS folio_payments_method_check;
ALTER TABLE folio_payments ADD CONSTRAINT folio_payments_method_check
  CHECK (method IN ('cash', 'card', 'upi', 'qr_box', 'bank_transfer', 'corporate_ledger', 'pos_machine', 'other'));

ALTER TABLE folio_payments
  ADD COLUMN IF NOT EXISTS payer_name text,
  ADD COLUMN IF NOT EXISTS payer_phone text,
  ADD COLUMN IF NOT EXISTS payment_batch_id uuid,
  ADD COLUMN IF NOT EXISTS gateway_provider text,
  ADD COLUMN IF NOT EXISTS payment_intent_id uuid;

CREATE INDEX IF NOT EXISTS folio_payments_batch_idx
  ON folio_payments(payment_batch_id) WHERE payment_batch_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE (payer_name, payer_phone, payment_batch_id, gateway_provider, payment_intent_id) ON folio_payments TO erp_app;

-- 5. Expand pos_terminals for all QR Box & Hardware EDC providers + encrypted credentials
ALTER TABLE pos_terminals DROP CONSTRAINT IF EXISTS pos_terminals_provider_check;
ALTER TABLE pos_terminals ADD CONSTRAINT pos_terminals_provider_check
  CHECK (provider IN (
    'pine_labs', 'paytm_edc', 'razorpay_pos', 'phonepe_qr', 'bharatpe_qr',
    'cashfree_qr', 'mswipe', 'innoviti', 'ingenico_lan', 'stripe_terminal',
    'static_qr_box', 'generic_serial', 'generic_ip'
  ));

ALTER TABLE pos_terminals DROP CONSTRAINT IF EXISTS pos_terminals_connection_type_check;
ALTER TABLE pos_terminals ADD CONSTRAINT pos_terminals_connection_type_check
  CHECK (connection_type IN ('cloud_lan', 'local_ip', 'web_serial', 'aggregator_qr', 'webhook_only', 'standalone'));

ALTER TABLE pos_terminals
  ADD COLUMN IF NOT EXISTS api_key_ciphertext text,
  ADD COLUMN IF NOT EXISTS api_key_iv text,
  ADD COLUMN IF NOT EXISTS api_key_auth_tag text,
  ADD COLUMN IF NOT EXISTS webhook_secret_ciphertext text,
  ADD COLUMN IF NOT EXISTS webhook_secret_iv text,
  ADD COLUMN IF NOT EXISTS webhook_secret_auth_tag text,
  ADD COLUMN IF NOT EXISTS live_mode boolean NOT NULL DEFAULT false;

GRANT SELECT, INSERT, UPDATE, DELETE ON pos_terminals TO erp_app;

-- 6. Payment Intents (PMS push-to-machine or dynamic QR orders awaiting webhook/poll)
CREATE TABLE IF NOT EXISTS payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  folio_id uuid REFERENCES reservation_folios(id) ON DELETE CASCADE,
  billing_group_id uuid REFERENCES billing_groups(id) ON DELETE CASCADE,
  pos_terminal_id uuid REFERENCES pos_terminals(id) ON DELETE SET NULL,
  provider text NOT NULL,
  payment_method text NOT NULL DEFAULT 'pos_machine',
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  external_ref text NOT NULL,
  payer_name text,
  payer_phone text,
  qr_payload text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'captured', 'failed', 'expired', 'cancelled')),
  gateway_txn_id text,
  gateway_rrn text,
  raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS payment_intents_folio_idx ON payment_intents(folio_id, status);
CREATE INDEX IF NOT EXISTS payment_intents_ref_idx ON payment_intents(property_id, external_ref);

ALTER TABLE payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_intents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON payment_intents;
CREATE POLICY tenant_isolation ON payment_intents
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON payment_intents;
CREATE POLICY property_isolation ON payment_intents
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON payment_intents;
CREATE TRIGGER enforce_property_scope BEFORE INSERT OR UPDATE ON payment_intents
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON payment_intents TO erp_app;

-- 7. Unmatched Standalone QR / Machine Receipts Inbox (1-click claim to any room or group)
CREATE TABLE IF NOT EXISTS unmatched_payment_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  provider text NOT NULL,
  pos_terminal_id uuid REFERENCES pos_terminals(id) ON DELETE SET NULL,
  terminal_id_code text,
  method text NOT NULL DEFAULT 'qr_box',
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  utr_or_rrn text,
  payer_vpa text,
  payer_name text,
  status text NOT NULL DEFAULT 'unclaimed' CHECK (status IN ('unclaimed', 'claimed', 'dismissed')),
  claimed_folio_id uuid REFERENCES reservation_folios(id) ON DELETE SET NULL,
  claimed_group_id uuid REFERENCES billing_groups(id) ON DELETE SET NULL,
  claimed_by uuid,
  claimed_at timestamptz,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS unmatched_receipts_prop_status_idx
  ON unmatched_payment_receipts(tenant_id, property_id, status, received_at DESC);

ALTER TABLE unmatched_payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE unmatched_payment_receipts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON unmatched_payment_receipts;
CREATE POLICY tenant_isolation ON unmatched_payment_receipts
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON unmatched_payment_receipts;
CREATE POLICY property_isolation ON unmatched_payment_receipts
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON unmatched_payment_receipts;
CREATE TRIGGER enforce_property_scope BEFORE INSERT OR UPDATE ON unmatched_payment_receipts
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON unmatched_payment_receipts TO erp_app;
