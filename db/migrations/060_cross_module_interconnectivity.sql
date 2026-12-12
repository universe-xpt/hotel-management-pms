-- 060_cross_module_interconnectivity.sql
-- Cross-module ledger & settlement synchronization:
-- 1. Corporate City Ledger repayments & reconciliation table (corporate_payments)
-- 2. Banquet advance payment method & audit timestamps
-- 3. Idempotent GL journal index for automated daily/operational postings

CREATE TABLE IF NOT EXISTS corporate_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  corporate_account_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'bank_transfer'
    CHECK (method IN ('bank_transfer', 'cheque', 'upi', 'cash', 'card')),
  reference text,
  notes text,
  received_by uuid REFERENCES users(id) ON DELETE SET NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, property_id, corporate_account_id) REFERENCES corporate_accounts(tenant_id, property_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS corporate_payments_account_idx
  ON corporate_payments(tenant_id, property_id, corporate_account_id, paid_at DESC);

ALTER TABLE corporate_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_payments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_isolation ON corporate_payments;
CREATE POLICY property_isolation ON corporate_payments
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
         AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
              AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON corporate_payments;
CREATE TRIGGER enforce_property_scope
  BEFORE INSERT OR UPDATE ON corporate_payments
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON corporate_payments TO erp_app;

-- Banquet payment mode tracking for cash drawer & income reconciliation
ALTER TABLE banquet_bookings
  ADD COLUMN IF NOT EXISTS advance_payment_mode text NOT NULL DEFAULT 'cash'
    CHECK (advance_payment_mode IN ('cash', 'upi', 'card', 'bank_transfer')),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Fast idempotency lookup for automated Night Audit / operational GL journal entries
CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_auto_source_uidx
  ON journal_entries (tenant_id, property_id, source_module, source_reference_id)
  WHERE source_reference_id IS NOT NULL;
