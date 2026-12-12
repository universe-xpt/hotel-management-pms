-- 062_cash_drawer_float_and_refunds.sql
-- 1. Daily Front Desk Opening Cash Drawer & Strict Blind Shift Closeout Audit
-- 2. Cash Drawer Float Top-Ups ("Paid In" change additions) with 2-step verification
-- 3. Guest Folio Refunds / Overpayment Cash Return ("Paid Out") on folio_payments

CREATE TABLE IF NOT EXISTS frontdesk_cash_drawers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  drawer_date date NOT NULL DEFAULT current_date,
  opening_float numeric(12,2) NOT NULL DEFAULT 0 CHECK (opening_float >= 0),
  carried_from_date date,
  opened_by uuid REFERENCES users(id) ON DELETE SET NULL,
  opened_by_name text NOT NULL DEFAULT 'Front Desk',
  opened_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  closing_counted_cash numeric(12,2) CHECK (closing_counted_cash IS NULL OR closing_counted_cash >= 0),
  expected_closing_cash numeric(12,2),
  variance_amount numeric(12,2),
  closing_notes text,
  closed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  closed_by_name text,
  closed_at timestamptz,
  UNIQUE (property_id, drawer_date),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS frontdesk_cash_drawers_prop_date_idx
  ON frontdesk_cash_drawers(tenant_id, property_id, drawer_date DESC);

ALTER TABLE frontdesk_cash_drawers ENABLE ROW LEVEL SECURITY;
ALTER TABLE frontdesk_cash_drawers FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_isolation ON frontdesk_cash_drawers;
CREATE POLICY property_isolation ON frontdesk_cash_drawers
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
         AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
              AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON frontdesk_cash_drawers;
CREATE TRIGGER enforce_property_scope
  BEFORE INSERT OR UPDATE ON frontdesk_cash_drawers
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON frontdesk_cash_drawers TO erp_app;

-- Cash Drawer Movements (Opening Float declarations & Mid-Day Float Top-Ups)
CREATE TABLE IF NOT EXISTS cash_drawer_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  drawer_date date NOT NULL DEFAULT current_date,
  movement_type text NOT NULL CHECK (movement_type IN ('OPENING_FLOAT', 'FLOAT_TOP_UP')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  source text NOT NULL DEFAULT 'OWNER_SAFE' CHECK (source IN ('CARRY_FORWARD', 'BANK_WITHDRAWAL', 'OWNER_SAFE')),
  reference text,
  notes text,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
  submitted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_by_name text NOT NULL DEFAULT 'Front Desk',
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by_name text,
  approved_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS cash_drawer_movements_prop_date_idx
  ON cash_drawer_movements(tenant_id, property_id, drawer_date DESC, created_at DESC);

ALTER TABLE cash_drawer_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_drawer_movements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_isolation ON cash_drawer_movements;
CREATE POLICY property_isolation ON cash_drawer_movements
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
         AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
              AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON cash_drawer_movements;
CREATE TRIGGER enforce_property_scope
  BEFORE INSERT OR UPDATE ON cash_drawer_movements
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON cash_drawer_movements TO erp_app;

-- Allow explicit negative refund rows on folio_payments to track Guest Cash / UPI Refunds
ALTER TABLE folio_payments
  ADD COLUMN IF NOT EXISTS transaction_type text NOT NULL DEFAULT 'payment';

ALTER TABLE folio_payments DROP CONSTRAINT IF EXISTS folio_payments_transaction_type_check;
ALTER TABLE folio_payments ADD CONSTRAINT folio_payments_transaction_type_check
  CHECK (transaction_type IN ('payment', 'refund'));

DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'folio_payments'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%amount >%'
  LOOP
    EXECUTE format('ALTER TABLE folio_payments DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE folio_payments DROP CONSTRAINT IF EXISTS folio_payments_amount_check;
ALTER TABLE folio_payments ADD CONSTRAINT folio_payments_amount_check
  CHECK (
    (transaction_type = 'payment' AND amount > 0)
    OR (transaction_type = 'refund' AND amount < 0)
  );

GRANT SELECT, INSERT, UPDATE (transaction_type) ON folio_payments TO erp_app;
