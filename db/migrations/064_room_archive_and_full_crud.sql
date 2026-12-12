-- 064_room_archive_and_full_crud.sql
-- Support safe room archival (is_active = false) when historical reservations/invoices exist,
-- while allowing clean deletion of unused rooms and transfer of upcoming stays.

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS rooms_prop_active_idx
  ON rooms(tenant_id, property_id, is_active, floor, number);

GRANT SELECT, INSERT, UPDATE, DELETE ON rooms TO erp_app;
