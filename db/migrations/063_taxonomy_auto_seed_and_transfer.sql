-- 063_taxonomy_auto_seed_and_transfer.sql
-- 1. Ensure properties without seeded expense_categories or inventory_categories receive standard defaults
-- 2. Ensure full CRUD grants exist for taxonomy tables

DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN SELECT id, tenant_id FROM properties LOOP
    IF NOT EXISTS (SELECT 1 FROM expense_categories ec WHERE ec.property_id = p.id) THEN
      INSERT INTO expense_categories (tenant_id, property_id, code, name, icon, badge_color, gl_account_code, description, is_system)
      VALUES
        (p.tenant_id, p.id, 'DIESEL_GENSET', 'GenSet Diesel & Fuel', '⛽', 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300', '5020', 'Diesel for power backup generator sets and maintenance oils.', false),
        (p.tenant_id, p.id, 'KITCHEN_PERISHABLES', 'Milk, Bread & Perishables', '🥛', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300', '5010', 'Fresh cow milk, artisan breads, eggs, dairy and daily vegetables.', false),
        (p.tenant_id, p.id, 'GUEST_LAUNDRY', 'Outsourced Guest Laundry', '🧺', 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300', '5050', 'Dry cleaning and urgent pressing outsourced to local partner laundries.', false),
        (p.tenant_id, p.id, 'PROPERTY_REPAIRS', 'Plumbing & Electrical Spares', '🔧', 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300', '5030', 'Emergency pipe washers, taps, MCB switches, fuses and AC capacitors.', false),
        (p.tenant_id, p.id, 'STAFF_WELFARE', 'Staff Tea & Welfare', '☕', 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300', '5040', 'Duty staff evening tea, biscuits, pantry welfare and shift rations.', false),
        (p.tenant_id, p.id, 'FRONT_DESK_SUPPLIES', 'Stationery & Key Sleeves', '📝', 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300', '5060', 'Thermal receipt rolls, RFID keycard jackets, registration pads.', false),
        (p.tenant_id, p.id, 'MUNICIPAL_UTILITIES', 'Water Tanker & Municipal', '💧', 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300', '5020', 'Commercial emergency water tankers, garbage cess and municipality refills.', false),
        (p.tenant_id, p.id, 'OTHER', 'General Petty Cash Sundry', '📦', 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300', '5030', 'Unclassified emergency petty cash disbursements.', false)
      ON CONFLICT (property_id, code) DO NOTHING;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM inventory_categories ic WHERE ic.property_id = p.id) THEN
      INSERT INTO inventory_categories (tenant_id, property_id, code, name, icon, description, is_system)
      VALUES
        (p.tenant_id, p.id, 'GROCERY', 'Dry Groceries & Staples', '🌾', 'Rice, flour, pulses, cooking oils, grains and dry store essentials', false),
        (p.tenant_id, p.id, 'DAIRY_PERISHABLES', 'Dairy & Perishables', '🥛', 'Fresh cow milk, curd, paneer, butter, cheese, bread and eggs', false),
        (p.tenant_id, p.id, 'MEAT_POULTRY', 'Meat & Poultry', '🥩', 'Fresh chicken, mutton, fresh seafood and cold cuts', false),
        (p.tenant_id, p.id, 'SPICES_CONDIMENTS', 'Spices & Condiments', '🧂', 'Garam masala, saffron, turmeric, sauces, pastes and vinegars', false),
        (p.tenant_id, p.id, 'BEVERAGES_BAR', 'Beverages & Bar', '☕', 'Coffee beans, premium tea leaves, syrups, squash, mocktail concentrates', false),
        (p.tenant_id, p.id, 'HOUSEKEEPING_AMENITIES', 'Housekeeping & Toiletries', '🪥', 'Guest dental kits, luxury shampoos, soaps, combs and sanitary pouches', false),
        (p.tenant_id, p.id, 'LINEN_LAUNDRY', 'Linen & Bedding Store', '🧺', 'Bedsheets, duvet covers, pillowcases, bath mats and pool towels', false),
        (p.tenant_id, p.id, 'CLEANING_CHEMICALS', 'Cleaning & Sanitizers', '🧼', 'Taski R1/R2 chemicals, floor cleaners, dishwashing bars and bleaches', false)
      ON CONFLICT (property_id, code) DO NOTHING;
    END IF;
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON expense_categories TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_categories TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON hotel_vendors TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON common_expense_items TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON menu_categories TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON room_types TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON banquet_venues TO erp_app;
