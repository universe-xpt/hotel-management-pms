-- =====================================================================
-- Migration 067: Production Live Inventory, Recipe Unit Conversion,
-- Cross-Module Consumption Sync, and Nightly/Weekly Purchase Orders
-- =====================================================================

-- 1. Upgrade raw_materials for 3-decimal perpetual stock & planning levels
DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'raw_materials'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%current_stock%'
  LOOP
    EXECUTE format('ALTER TABLE raw_materials DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE raw_materials
  ALTER COLUMN current_stock TYPE numeric(12,3),
  ALTER COLUMN minimum_alert_stock TYPE numeric(12,3);

ALTER TABLE raw_materials
  ADD COLUMN IF NOT EXISTS par_level numeric(12,3) NOT NULL DEFAULT 20.000,
  ADD COLUMN IF NOT EXISTS reorder_point numeric(12,3),
  ADD COLUMN IF NOT EXISTS lead_time_days integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_perishable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shelf_life_days integer,
  ADD COLUMN IF NOT EXISTS purchase_pack_size numeric(10,3) NOT NULL DEFAULT 1.000;

-- Backfill intelligent par levels & perishable flags on existing SKUs
UPDATE raw_materials
SET
  par_level = CASE
    WHEN par_level = 20.000 THEN GREATEST(minimum_alert_stock * 3, 10.000)
    ELSE par_level
  END,
  reorder_point = COALESCE(reorder_point, minimum_alert_stock),
  is_perishable = CASE
    WHEN is_perishable = true THEN true
    WHEN lower(category) LIKE '%dairy%'
      OR lower(category) LIKE '%meat%'
      OR lower(category) LIKE '%poultry%'
      OR lower(category) LIKE '%perish%'
      OR lower(category) LIKE '%produce%'
      OR lower(category) LIKE '%vegetable%'
      OR lower(name) LIKE '%milk%'
      OR lower(name) LIKE '%paneer%'
      OR lower(name) LIKE '%chicken%'
      OR lower(name) LIKE '%curd%'
      OR lower(name) LIKE '%bread%'
    THEN true
    ELSE false
  END,
  shelf_life_days = COALESCE(
    shelf_life_days,
    CASE
      WHEN lower(category) LIKE '%dairy%' OR lower(category) LIKE '%meat%' OR lower(category) LIKE '%poultry%' THEN 3
      ELSE 60
    END
  );

-- 2. Upgrade dish_recipes with recipe_unit (g, kg, ml, l, pcs, etc.)
ALTER TABLE dish_recipes
  ADD COLUMN IF NOT EXISTS recipe_unit text;

-- Backfill recipe_unit with the parent material's storage unit so existing ratios remain 1:1
UPDATE dish_recipes dr
SET recipe_unit = rm.unit
FROM raw_materials rm
WHERE rm.id = dr.raw_material_id
  AND dr.recipe_unit IS NULL;

-- 3. Upgrade stock_movements for reversals & cross-module consumption types
DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'stock_movements'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%movement_type%'
  LOOP
    EXECUTE format('ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_movement_type_check
  CHECK (movement_type IN (
    'RESTOCK',
    'CONSUMPTION',
    'WASTAGE',
    'AUDIT_ADJUSTMENT',
    'REVERSAL',
    'MINIBAR_ISSUE',
    'HOUSEKEEPING_ISSUE',
    'BANQUET_ISSUE'
  ));

ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS menu_item_id uuid REFERENCES menu_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS kot_order_item_id uuid REFERENCES kot_order_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS unit_quantity numeric(12,3),
  ADD COLUMN IF NOT EXISTS conversion_note text;

CREATE INDEX IF NOT EXISTS stock_movements_prop_type_date_idx
  ON stock_movements(property_id, movement_type, created_at DESC);

-- 4. Link Minibar Items to Raw Materials Inventory
ALTER TABLE minibar_items
  ADD COLUMN IF NOT EXISTS raw_material_id uuid REFERENCES raw_materials(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quantity_per_sale numeric(10,3) NOT NULL DEFAULT 1.000;

-- 5. Room Turnaround Amenity Standards (Housekeeping auto-deduction when room is marked Ready)
CREATE TABLE IF NOT EXISTS room_amenity_standards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  room_type_id uuid REFERENCES room_types(id) ON DELETE CASCADE,
  raw_material_id uuid NOT NULL REFERENCES raw_materials(id) ON DELETE CASCADE,
  quantity_per_turnaround numeric(10,3) NOT NULL CHECK (quantity_per_turnaround > 0),
  recipe_unit text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS room_amenity_standards_uniq_idx
  ON room_amenity_standards(
    property_id,
    coalesce(room_type_id, '00000000-0000-0000-0000-000000000000'::uuid),
    raw_material_id
  );

ALTER TABLE room_amenity_standards ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_amenity_standards FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON room_amenity_standards;
CREATE POLICY tenant_isolation ON room_amenity_standards
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON room_amenity_standards;
CREATE POLICY property_isolation ON room_amenity_standards
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON room_amenity_standards TO erp_app;

ALTER TABLE housekeeping_logs
  ADD COLUMN IF NOT EXISTS amenities_deducted boolean NOT NULL DEFAULT false;

-- 6. Banquet Catering Package BOM Recipes (Per-Pax Ingredient Planning & Depletion)
CREATE TABLE IF NOT EXISTS banquet_package_recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  package_id uuid NOT NULL REFERENCES banquet_menu_packages(id) ON DELETE CASCADE,
  raw_material_id uuid NOT NULL REFERENCES raw_materials(id) ON DELETE CASCADE,
  quantity_per_pax numeric(10,4) NOT NULL CHECK (quantity_per_pax > 0),
  recipe_unit text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, package_id, raw_material_id)
);

CREATE INDEX IF NOT EXISTS banquet_package_recipes_pkg_idx ON banquet_package_recipes(package_id);

ALTER TABLE banquet_package_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE banquet_package_recipes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON banquet_package_recipes;
CREATE POLICY tenant_isolation ON banquet_package_recipes
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON banquet_package_recipes;
CREATE POLICY property_isolation ON banquet_package_recipes
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON banquet_package_recipes TO erp_app;

ALTER TABLE banquet_bookings
  ADD COLUMN IF NOT EXISTS inventory_deducted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS inventory_deducted_at timestamptz;

-- 7. Deterministic Purchasing & Goods Receipt (PO -> GRN)
CREATE TABLE IF NOT EXISTS purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  po_number text NOT NULL,
  vendor_name text NOT NULL DEFAULT 'General Market / Open Purchase',
  horizon text NOT NULL DEFAULT 'TOMORROW' CHECK (horizon IN ('TOMORROW', 'WEEKLY', 'MONTHLY', 'MANUAL')),
  status text NOT NULL DEFAULT 'ORDERED' CHECK (status IN ('DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
  expected_delivery_date date NOT NULL DEFAULT (current_date + 1),
  total_estimated_cost numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by text,
  ordered_at timestamptz DEFAULT now(),
  received_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, po_number)
);

CREATE INDEX IF NOT EXISTS purchase_orders_prop_status_idx
  ON purchase_orders(property_id, status, expected_delivery_date);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  raw_material_id uuid NOT NULL REFERENCES raw_materials(id) ON DELETE CASCADE,
  item_name_snapshot text NOT NULL,
  unit text NOT NULL,
  current_stock_snapshot numeric(12,3) NOT NULL DEFAULT 0,
  suggested_qty numeric(12,3) NOT NULL DEFAULT 0,
  ordered_qty numeric(12,3) NOT NULL CHECK (ordered_qty > 0),
  received_qty numeric(12,3) NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  estimated_unit_cost numeric(12,2) NOT NULL DEFAULT 0,
  actual_unit_cost numeric(12,2),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS purchase_order_items_po_idx ON purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS purchase_order_items_mat_idx ON purchase_order_items(raw_material_id);

ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON purchase_orders;
CREATE POLICY tenant_isolation ON purchase_orders
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
DROP POLICY IF EXISTS property_isolation ON purchase_orders;
CREATE POLICY property_isolation ON purchase_orders
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON purchase_order_items;
CREATE POLICY tenant_isolation ON purchase_order_items
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
DROP POLICY IF EXISTS property_isolation ON purchase_order_items;
CREATE POLICY property_isolation ON purchase_order_items
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON purchase_orders TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON purchase_order_items TO erp_app;

-- 8. Seed 'ml' measurement unit and link starter banquet & amenity BOMs where SKUs exist
DO $$
DECLARE
  p record;
  mat_rice uuid;
  mat_paneer uuid;
  mat_butter uuid;
  mat_dal uuid;
  pkg_id uuid;
BEGIN
  FOR p IN SELECT id, tenant_id FROM properties LOOP
    INSERT INTO property_lookups (tenant_id, property_id, kind, code, label, icon, description, sort_order)
    VALUES (p.tenant_id, p.id, 'inventory_unit', 'ml', 'ml (Millilitres)', '💧', 'Liquid measures for syrups, milk & sauces', 9)
    ON CONFLICT (property_id, kind, code) DO NOTHING;

    SELECT id INTO mat_rice FROM raw_materials WHERE property_id = p.id AND name ILIKE '%Basmati Rice%' LIMIT 1;
    SELECT id INTO mat_paneer FROM raw_materials WHERE property_id = p.id AND name ILIKE '%Paneer%' LIMIT 1;
    SELECT id INTO mat_butter FROM raw_materials WHERE property_id = p.id AND name ILIKE '%Butter%' LIMIT 1;
    SELECT id INTO mat_dal FROM raw_materials WHERE property_id = p.id AND name ILIKE '%Urad Dal%' LIMIT 1;

    FOR pkg_id IN SELECT id FROM banquet_menu_packages WHERE property_id = p.id LOOP
      IF mat_rice IS NOT NULL THEN
        INSERT INTO banquet_package_recipes (tenant_id, property_id, package_id, raw_material_id, quantity_per_pax, recipe_unit)
        VALUES (p.tenant_id, p.id, pkg_id, mat_rice, 120, 'grams')
        ON CONFLICT (property_id, package_id, raw_material_id) DO NOTHING;
      END IF;
      IF mat_paneer IS NOT NULL THEN
        INSERT INTO banquet_package_recipes (tenant_id, property_id, package_id, raw_material_id, quantity_per_pax, recipe_unit)
        VALUES (p.tenant_id, p.id, pkg_id, mat_paneer, 110, 'grams')
        ON CONFLICT (property_id, package_id, raw_material_id) DO NOTHING;
      END IF;
      IF mat_butter IS NOT NULL THEN
        INSERT INTO banquet_package_recipes (tenant_id, property_id, package_id, raw_material_id, quantity_per_pax, recipe_unit)
        VALUES (p.tenant_id, p.id, pkg_id, mat_butter, 35, 'grams')
        ON CONFLICT (property_id, package_id, raw_material_id) DO NOTHING;
      END IF;
      IF mat_dal IS NOT NULL THEN
        INSERT INTO banquet_package_recipes (tenant_id, property_id, package_id, raw_material_id, quantity_per_pax, recipe_unit)
        VALUES (p.tenant_id, p.id, pkg_id, mat_dal, 75, 'grams')
        ON CONFLICT (property_id, package_id, raw_material_id) DO NOTHING;
      END IF;
    END LOOP;
  END LOOP;
END $$;
