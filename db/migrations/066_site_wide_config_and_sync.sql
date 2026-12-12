-- 066_site_wide_config_and_sync.sql
-- 1. Standard Hotel Check-in/Check-out times & contact/tagline metadata on properties
-- 2. Ancillary Services & Folio Charge Rate Card (Extra Bed, Airport Pickup, Spa, Laundry, etc.)
-- 3. Unified Property Lookups (Departments, Shifts, Storage Locations, Units, Lost & Found Lockers, Concierge Quick Requests)
-- 4. Live Guest Service Requests table connecting /guest-portal directly to Housekeeping & Front Desk

-- 1. Extend properties with configurable defaults
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS default_check_in_time text NOT NULL DEFAULT '12:00',
  ADD COLUMN IF NOT EXISTS default_check_out_time text NOT NULL DEFAULT '11:00',
  ADD COLUMN IF NOT EXISTS tagline text,
  ADD COLUMN IF NOT EXISTS contact_phone text;

-- 2. Ancillary Services & Folio Charge Rate Card
CREATE TABLE IF NOT EXISTS ancillary_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name text NOT NULL,
  category_code text NOT NULL DEFAULT 'OTHER',
  sac_code text NOT NULL DEFAULT '996331',
  gst_rate numeric(5,2) NOT NULL DEFAULT 18.00,
  default_price numeric(12,2) NOT NULL DEFAULT 0.00,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, name)
);

CREATE INDEX IF NOT EXISTS ancillary_services_prop_idx ON ancillary_services(property_id);

ALTER TABLE ancillary_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE ancillary_services FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON ancillary_services;
CREATE POLICY tenant_isolation ON ancillary_services
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON ancillary_services;
CREATE POLICY property_isolation ON ancillary_services
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON ancillary_services TO erp_app;

-- 3. Unified Property Lookups (CRUD-managed options across Inventory, Staff, Housekeeping, Concierge)
CREATE TABLE IF NOT EXISTS property_lookups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('department', 'shift', 'storage_location', 'inventory_unit', 'lost_found_locker', 'concierge_request')),
  code text NOT NULL,
  label text NOT NULL,
  icon text NOT NULL DEFAULT '•',
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, kind, code)
);

CREATE INDEX IF NOT EXISTS property_lookups_prop_kind_idx ON property_lookups(property_id, kind);

ALTER TABLE property_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_lookups FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON property_lookups;
CREATE POLICY tenant_isolation ON property_lookups
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON property_lookups;
CREATE POLICY property_isolation ON property_lookups
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON property_lookups TO erp_app;

-- 4. Live Guest Service Requests (Guest QR Portal -> Housekeeping & Front Desk)
CREATE TABLE IF NOT EXISTS guest_service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  room_number text NOT NULL,
  guest_name text,
  request_title text NOT NULL,
  category text NOT NULL DEFAULT 'housekeeping',
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  assigned_to text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guest_service_requests_prop_status_idx ON guest_service_requests(property_id, status, created_at DESC);

ALTER TABLE guest_service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_service_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON guest_service_requests;
CREATE POLICY tenant_isolation ON guest_service_requests
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS property_isolation ON guest_service_requests;
CREATE POLICY property_isolation ON guest_service_requests
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id())
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND property_id = current_property_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON guest_service_requests TO erp_app;

-- Backfill defaults across all existing properties
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN SELECT id, tenant_id FROM properties LOOP
    INSERT INTO ancillary_services (tenant_id, property_id, name, category_code, sac_code, gst_rate, default_price, description, sort_order)
    VALUES
      (p.tenant_id, p.id, 'Extra Bed / Rollaway Mattress', 'ACCOMMODATION', '996311', 5.00, 850.00, 'Per-night extra bed with linen setup', 1),
      (p.tenant_id, p.id, 'Airport / Railway Transfer', 'OTHER', '996412', 5.00, 1500.00, 'Private sedan pickup or drop service', 2),
      (p.tenant_id, p.id, 'Late Checkout Charge', 'ACCOMMODATION', '996311', 5.00, 1200.00, 'Extended stay beyond standard checkout time', 3),
      (p.tenant_id, p.id, 'Express Laundry & Steam Press', 'LAUNDRY', '999712', 18.00, 350.00, 'Same-day wash, iron & garment fold', 4),
      (p.tenant_id, p.id, 'Ayurvedic Spa & Wellness (60 min)', 'SPA', '999721', 18.00, 2200.00, 'Full body relaxation massage session', 5),
      (p.tenant_id, p.id, 'Early Check-in Fee', 'ACCOMMODATION', '996311', 5.00, 1000.00, 'Room allocation prior to standard check-in', 6)
    ON CONFLICT (property_id, name) DO NOTHING;

    INSERT INTO property_lookups (tenant_id, property_id, kind, code, label, icon, description, sort_order)
    VALUES
      -- Departments (used by Staff + Inventory Requisition)
      (p.tenant_id, p.id, 'department', 'front_office', 'Front Office', '🛎️', 'Reception, check-ins, guest relations & cashiering', 1),
      (p.tenant_id, p.id, 'department', 'main_kitchen', 'Main Kitchen', '🍳', 'Hot kitchen & room service preparation', 2),
      (p.tenant_id, p.id, 'department', 'banquet_kitchen', 'Banquet Kitchen', '🎉', 'Large events, conference & wedding catering', 3),
      (p.tenant_id, p.id, 'department', 'bar_lounge', 'Bar & Lounge', '🍸', 'Beverages, mocktails & spirits counter', 4),
      (p.tenant_id, p.id, 'department', 'housekeeping', 'Housekeeping', '🧹', 'Room cleaning, linen, laundry & amenities', 5),
      (p.tenant_id, p.id, 'department', 'accounts', 'Accounts & Finance', '💼', 'Audit, GL bookkeeping & vendor settlements', 6),
      (p.tenant_id, p.id, 'department', 'maintenance', 'Engineering & Maintenance', '🔧', 'Plumbing, electrical, HVAC & DG power', 7),
      -- Shifts
      (p.tenant_id, p.id, 'shift', 'morning', 'Morning Shift', '🌅', '07:00 AM - 03:30 PM', 1),
      (p.tenant_id, p.id, 'shift', 'evening', 'Evening Shift', '🌇', '03:00 PM - 11:30 PM', 2),
      (p.tenant_id, p.id, 'shift', 'night', 'Night Shift', '🌙', '11:00 PM - 07:30 AM', 3),
      (p.tenant_id, p.id, 'shift', 'general', 'General', '🕒', '09:30 AM - 06:30 PM / Split', 4),
      -- Inventory Storage Locations
      (p.tenant_id, p.id, 'storage_location', 'main_store', 'Main Store', '📦', 'Central dry pantry & bulk inventory', 1),
      (p.tenant_id, p.id, 'storage_location', 'cold_room', 'Cold Room & Chiller', '❄️', 'Dairy, meats, frozen & perishables', 2),
      (p.tenant_id, p.id, 'storage_location', 'hk_linen_store', 'Housekeeping Store', '🧺', 'Towels, amenities, guest toiletries & chemicals', 3),
      (p.tenant_id, p.id, 'storage_location', 'bar_cellar', 'Bar Cellar', '🍾', 'Beverages, syrups & bottled stock', 4),
      -- Inventory UOM Units
      (p.tenant_id, p.id, 'inventory_unit', 'kg', 'kg (Kilograms)', '⚖️', 'Weight in kilograms', 1),
      (p.tenant_id, p.id, 'inventory_unit', 'litres', 'litres (Litres)', '🧴', 'Volume in litres', 2),
      (p.tenant_id, p.id, 'inventory_unit', 'pcs', 'pcs (Pieces)', '🔢', 'Individual countable units', 3),
      (p.tenant_id, p.id, 'inventory_unit', 'packets', 'packets (Packs)', '🛍️', 'Sealed sachets or packets', 4),
      (p.tenant_id, p.id, 'inventory_unit', 'bottles', 'bottles', '🍾', 'Bottled items', 5),
      (p.tenant_id, p.id, 'inventory_unit', 'grams', 'grams (g)', '🧂', 'Spices & fine weights', 6),
      (p.tenant_id, p.id, 'inventory_unit', 'boxes', 'boxes', '📦', 'Cartons & bulk boxes', 7),
      (p.tenant_id, p.id, 'inventory_unit', 'tins', 'tins (Cans)', '🥫', 'Tinned & canned supplies', 8),
      -- Lost & Found Storage Lockers
      (p.tenant_id, p.id, 'lost_found_locker', 'locker_a', 'Housekeeping Locker A', '🔐', 'Standard guest lost articles', 1),
      (p.tenant_id, p.id, 'lost_found_locker', 'front_desk_safe', 'Front Desk Safe (Valuables)', '🛡️', 'Jewellery, cash, passports & electronics', 2),
      (p.tenant_id, p.id, 'lost_found_locker', 'luggage_room', 'Bell Desk Luggage Room', '🧳', 'Large bags & left-behind suitcases', 3),
      -- Guest QR Portal Quick Service Requests
      (p.tenant_id, p.id, 'concierge_request', 'clean_towels', 'Clean Room & Fresh Towels', '🧹', 'Housekeeping room refresh & towel change', 1),
      (p.tenant_id, p.id, 'concierge_request', 'mineral_water', '2x Mineral Water Bottles', '💧', 'Complimentary bottled drinking water', 2),
      (p.tenant_id, p.id, 'concierge_request', 'iron_board', 'Iron & Ironing Board', '👔', 'Delivered to your room within 10 mins', 3),
      (p.tenant_id, p.id, 'concierge_request', 'luggage_assist', 'Bellboy Luggage Assistance', '🧳', 'Porter assistance for bags & checkout', 4),
      (p.tenant_id, p.id, 'concierge_request', 'wakeup_call', 'Morning Wake-Up Call', '⏰', 'Courtesy call from Reception desk', 5)
    ON CONFLICT (property_id, kind, code) DO NOTHING;
  END LOOP;
END $$;
