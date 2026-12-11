-- 055_reservation_stay_edit_fields.sql
-- Add stay details fields (special requests, occupancy counts, updated_at) on reservations

ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS special_requests text,
  ADD COLUMN IF NOT EXISTS adults integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS children integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

GRANT SELECT, INSERT, UPDATE (special_requests, adults, children, updated_at) ON reservations TO erp_app;
