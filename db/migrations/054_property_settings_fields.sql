-- 054_property_settings_fields.sql
-- Persist property-level statutory compliance, loyalty CRM, and hotel identity settings

ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS boi_hotel_code text NOT NULL DEFAULT 'BOI-MH-MUM-4821',
  ADD COLUMN IF NOT EXISTS police_jurisdiction text NOT NULL DEFAULT 'Marine Drive Police Station, Zone 1',
  ADD COLUMN IF NOT EXISTS rule114b_cash_limit numeric(12,2) NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS loyalty_silver_pct numeric(5,2) NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS loyalty_gold_pct numeric(5,2) NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS loyalty_platinum_pct numeric(5,2) NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS loyalty_points_per_100 integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS review_delay text NOT NULL DEFAULT '2_hours',
  ADD COLUMN IF NOT EXISTS google_review_url text NOT NULL DEFAULT 'https://g.page/r/grandazure/review';

GRANT SELECT, UPDATE (
  name,
  timezone,
  currency,
  gstin,
  fssai_license_number,
  boi_hotel_code,
  police_jurisdiction,
  rule114b_cash_limit,
  loyalty_silver_pct,
  loyalty_gold_pct,
  loyalty_platinum_pct,
  loyalty_points_per_100,
  review_delay,
  google_review_url
) ON properties TO erp_app;
