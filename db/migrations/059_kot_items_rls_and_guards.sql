-- 059_kot_items_rls_and_guards.sql
-- Enable defense-in-depth tenant + property RLS on kot_order_items via parent kot_orders

ALTER TABLE kot_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE kot_order_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON kot_order_items;
CREATE POLICY tenant_isolation ON kot_order_items
  USING (
    EXISTS (
      SELECT 1 FROM kot_orders k
      WHERE k.id = order_id
        AND k.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM kot_orders k
      WHERE k.id = order_id
        AND k.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    )
  );

DROP POLICY IF EXISTS property_isolation ON kot_order_items;
CREATE POLICY property_isolation ON kot_order_items
  USING (
    EXISTS (
      SELECT 1 FROM kot_orders k
      WHERE k.id = order_id
        AND k.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
        AND (
          nullif(current_setting('app.property_id', true), '') IS NULL
          OR k.property_id = nullif(current_setting('app.property_id', true), '')::uuid
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM kot_orders k
      WHERE k.id = order_id
        AND k.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
        AND (
          nullif(current_setting('app.property_id', true), '') IS NULL
          OR k.property_id = nullif(current_setting('app.property_id', true), '')::uuid
        )
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON kot_order_items TO erp_app;
  END IF;
END $$;
