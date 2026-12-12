-- 061_accountant_role_and_finance_hub.sql
-- 1. Add 'accountant' role to users and property_users role check constraints
-- 2. Add cash_deposits table for 2-step Front Desk Shift Cash Drop -> Manager/Accountant Bank Deposit verification
-- 3. Map expense_categories to system General Ledger 50xx expense accounts

DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'users'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%housekeeping%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'property_users'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%housekeeping%'
  LOOP
    EXECUTE format('ALTER TABLE property_users DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('owner', 'manager', 'accountant', 'frontdesk', 'housekeeping'));

ALTER TABLE property_users
  ADD CONSTRAINT property_users_role_check
  CHECK (role IN ('owner', 'manager', 'accountant', 'frontdesk', 'housekeeping'));

-- 2-Step Shift Cash Drop / Bank Remittance Table
CREATE TABLE IF NOT EXISTS cash_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  destination text NOT NULL DEFAULT 'BANK_ACCOUNT'
    CHECK (destination IN ('BANK_ACCOUNT', 'OWNER_SAFE')),
  reference text,
  notes text,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'DEPOSITED', 'REJECTED')),
  submitted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_by_name text NOT NULL DEFAULT 'Front Desk',
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by_name text,
  approved_at timestamptz,
  rejection_reason text,
  deposit_date date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, property_id) REFERENCES properties(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS cash_deposits_prop_date_idx
  ON cash_deposits(tenant_id, property_id, deposit_date DESC, created_at DESC);

ALTER TABLE cash_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_deposits FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_isolation ON cash_deposits;
CREATE POLICY property_isolation ON cash_deposits
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
         AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
              AND property_id = current_property_id());

DROP TRIGGER IF EXISTS enforce_property_scope ON cash_deposits;
CREATE TRIGGER enforce_property_scope
  BEFORE INSERT OR UPDATE ON cash_deposits
  FOR EACH ROW EXECUTE FUNCTION enforce_current_property();

GRANT SELECT, INSERT, UPDATE, DELETE ON cash_deposits TO erp_app;

-- Map Expense Categories to proper Chart of Accounts 50xx Expense GL codes
ALTER TABLE expense_categories
  ADD COLUMN IF NOT EXISTS gl_account_code text NOT NULL DEFAULT '5030';

UPDATE expense_categories SET gl_account_code = '5010' WHERE code = 'KITCHEN_PERISHABLES';
UPDATE expense_categories SET gl_account_code = '5020' WHERE code IN ('DIESEL_GENSET', 'MUNICIPAL_UTILITIES');
UPDATE expense_categories SET gl_account_code = '5030' WHERE code IN ('PROPERTY_REPAIRS', 'OTHER');
UPDATE expense_categories SET gl_account_code = '5040' WHERE code = 'STAFF_WELFARE';
UPDATE expense_categories SET gl_account_code = '5050' WHERE code = 'GUEST_LAUNDRY';
UPDATE expense_categories SET gl_account_code = '5060' WHERE code = 'FRONT_DESK_SUPPLIES';
