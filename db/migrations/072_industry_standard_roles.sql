-- Migration 072: Industry-Standard Hospitality Role Matrix (11 Roles)
-- Expands role CHECK constraints across users, property_users, and staff_access_requests
-- to support Night Auditor, F&B Captain, Kitchen Chef, Storekeeper, Banquet Sales, and Maintenance.

DO $$
DECLARE
  c_name text;
BEGIN
  -- 1. Drop & recreate role check on users
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'users'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%housekeeping%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  -- 2. Drop & recreate role check on property_users
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'property_users'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%housekeeping%'
  LOOP
    EXECUTE format('ALTER TABLE property_users DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;

  -- 3. Drop & recreate assigned_role check on staff_access_requests (if table exists)
  IF to_regclass('public.staff_access_requests') IS NOT NULL THEN
    FOR c_name IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'staff_access_requests'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%housekeeping%'
    LOOP
      EXECUTE format('ALTER TABLE staff_access_requests DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;

    ALTER TABLE staff_access_requests
      ADD CONSTRAINT staff_access_requests_assigned_role_check
      CHECK (
        assigned_role IS NULL OR assigned_role IN (
          'owner', 'manager', 'accountant', 'night_auditor', 'frontdesk',
          'fb_captain', 'kitchen', 'storekeeper', 'banquet_sales', 'housekeeping', 'maintenance'
        )
      );
  END IF;

  -- 4. Update announcements default target_roles if present
  IF to_regclass('public.announcements') IS NOT NULL THEN
    ALTER TABLE announcements
      ALTER COLUMN target_roles SET DEFAULT ARRAY[
        'owner', 'manager', 'accountant', 'night_auditor', 'frontdesk',
        'fb_captain', 'kitchen', 'storekeeper', 'banquet_sales', 'housekeeping', 'maintenance'
      ];
  END IF;
END $$;

ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (
    role IN (
      'owner', 'manager', 'accountant', 'night_auditor', 'frontdesk',
      'fb_captain', 'kitchen', 'storekeeper', 'banquet_sales', 'housekeeping', 'maintenance'
    )
  );

ALTER TABLE property_users
  ADD CONSTRAINT property_users_role_check
  CHECK (
    role IN (
      'owner', 'manager', 'accountant', 'night_auditor', 'frontdesk',
      'fb_captain', 'kitchen', 'storekeeper', 'banquet_sales', 'housekeeping', 'maintenance'
    )
  );
