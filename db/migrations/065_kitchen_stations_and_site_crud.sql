-- 065_kitchen_stations_and_site_crud.sql
-- 1. Dynamic Kitchen Stations catalog (removes hardcoded enum restriction on menu_items.kitchen_station)
-- 2. Dynamic Banquet Menu Packages catalog
-- 3. Persistent Dining Floor Zones (replaces browser-only localStorage zones)

-- Drop legacy hardcoded check constraint on menu_items.kitchen_station
ALTER TABLE menu_items DROP CONSTRAINT IF EXISTS menu_items_kitchen_station_check;

-- 1. Kitchen Stations
CREATE TABLE IF NOT EXISTS kitchen_stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  icon text NOT NULL DEFAULT '🍳',
  printer_name text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, code)
);

CREATE INDEX IF NOT EXISTS kitchen_stations_prop_idx ON kitchen_stations(property_id);

ALTER TABLE kitchen_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE kitchen_stations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON kitchen_stations;
CREATE POLICY tenant_isolation ON kitchen_stations
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON kitchen_stations;
CREATE POLICY property_isolation ON kitchen_stations
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON kitchen_stations TO erp_app;

-- 2. Banquet Menu Packages
CREATE TABLE IF NOT EXISTS banquet_menu_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name text NOT NULL,
  default_rate numeric(12,2) NOT NULL DEFAULT 850.00,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, name)
);

CREATE INDEX IF NOT EXISTS banquet_menu_packages_prop_idx ON banquet_menu_packages(property_id);

ALTER TABLE banquet_menu_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE banquet_menu_packages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON banquet_menu_packages;
CREATE POLICY tenant_isolation ON banquet_menu_packages
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON banquet_menu_packages;
CREATE POLICY property_isolation ON banquet_menu_packages
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON banquet_menu_packages TO erp_app;

-- 3. Dining Zones (Floor Plan Sections)
CREATE TABLE IF NOT EXISTS dining_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name text NOT NULL,
  icon text NOT NULL DEFAULT '🪑',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, name)
);

CREATE INDEX IF NOT EXISTS dining_zones_prop_idx ON dining_zones(property_id);

ALTER TABLE dining_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE dining_zones FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON dining_zones;
CREATE POLICY tenant_isolation ON dining_zones
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON dining_zones;
CREATE POLICY property_isolation ON dining_zones
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON dining_zones TO erp_app;

-- Normalize any legacy mismatched station codes written by older dropdowns
UPDATE menu_items SET kitchen_station = 'bakery' WHERE kitchen_station = 'bakery_dessert';
UPDATE menu_items SET kitchen_station = 'bar' WHERE kitchen_station = 'bar_beverages';
UPDATE menu_items SET kitchen_station = 'pantry' WHERE kitchen_station = 'chinese_wok';

-- Backfill existing properties cleanly
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN SELECT id, tenant_id FROM properties LOOP
    INSERT INTO kitchen_stations (tenant_id, property_id, code, name, icon, sort_order)
    VALUES
      (p.tenant_id, p.id, 'main_kitchen', 'Main Kitchen & Curry', '🍳', 1),
      (p.tenant_id, p.id, 'tandoor', 'Tandoor & Clay Oven', '🔥', 2),
      (p.tenant_id, p.id, 'bar', 'Bar & Beverages', '🍸', 3),
      (p.tenant_id, p.id, 'pantry', 'Pantry & Cold Kitchen', '🥗', 4),
      (p.tenant_id, p.id, 'bakery', 'Bakery & Desserts', '🥖', 5)
    ON CONFLICT (property_id, code) DO NOTHING;

    INSERT INTO banquet_menu_packages (tenant_id, property_id, name, default_rate, description, sort_order)
    VALUES
      (p.tenant_id, p.id, 'Standard Buffet', 850.00, '3 Starters, 3 Mains, 2 Breads, Dal, Rice & Dessert', 1),
      (p.tenant_id, p.id, 'Royal Awadhi Feast', 1150.00, 'Welcome Drink, 4 Starters, 4 Mains, Biryani, Assorted Breads & 2 Desserts', 2),
      (p.tenant_id, p.id, 'Imperial Mughlai & Continental Spread', 1450.00, 'Live Counters, 5 Starters, 5 Mains, International Desserts & Beverage Bar', 3),
      (p.tenant_id, p.id, 'Cocktail Snacks & Gala Dinner', 1650.00, 'Pass-around Canapes, Grazing Table & Fine-Dining Buffet', 4),
      (p.tenant_id, p.id, 'Custom Corporate Hi-Tea', 450.00, 'Artisanal Coffee/Tea, Cookies, Cutlets & Savoury Sandwiches', 5)
    ON CONFLICT (property_id, name) DO NOTHING;

    INSERT INTO dining_zones (tenant_id, property_id, name, icon, sort_order)
    SELECT DISTINCT
      p.tenant_id,
      p.id,
      coalesce(nullif(trim(section), ''), 'Main AC Hall'),
      '🪑',
      0
    FROM restaurant_tables
    WHERE property_id = p.id
    ON CONFLICT (property_id, name) DO NOTHING;

    INSERT INTO dining_zones (tenant_id, property_id, name, icon, sort_order)
    VALUES (p.tenant_id, p.id, 'Main AC Hall', '🪑', 1)
    ON CONFLICT (property_id, name) DO NOTHING;
  END LOOP;
END $$;
