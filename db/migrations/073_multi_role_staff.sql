-- Migration 073: Additive Multi-Role Staff Support (1-Click Small Hotel Presets + Multi-Role Bundles)
-- Keeps property_users.role as the primary display/landing role and adds property_users.roles text[]
-- for additive permissions across multiple departments without switching accounts.

ALTER TABLE property_users
  ADD COLUMN IF NOT EXISTS roles text[];

UPDATE property_users
SET roles = ARRAY[role]
WHERE roles IS NULL OR cardinality(roles) = 0;

ALTER TABLE property_users
  ALTER COLUMN roles SET DEFAULT ARRAY['frontdesk']::text[],
  ALTER COLUMN roles SET NOT NULL;

ALTER TABLE property_users
  DROP CONSTRAINT IF EXISTS property_users_roles_check;

ALTER TABLE property_users
  ADD CONSTRAINT property_users_roles_check
  CHECK (
    cardinality(roles) >= 1
    AND roles <@ ARRAY[
      'owner', 'manager', 'accountant', 'night_auditor', 'frontdesk',
      'fb_captain', 'kitchen', 'storekeeper', 'banquet_sales', 'housekeeping', 'maintenance'
    ]::text[]
  );

CREATE INDEX IF NOT EXISTS property_users_roles_gin_idx
  ON property_users USING gin (roles);

-- Optional multi-role approval support on staff_access_requests
DO $$
BEGIN
  IF to_regclass('public.staff_access_requests') IS NOT NULL THEN
    ALTER TABLE staff_access_requests
      ADD COLUMN IF NOT EXISTS assigned_roles text[];
  END IF;
END $$;

-- Recreate resolve_login_identities(text) to return roles[] alongside primary role
DROP FUNCTION IF EXISTS resolve_login_identities(text);

CREATE OR REPLACE FUNCTION resolve_login_identities(p_email text)
RETURNS TABLE (
  tenant_id uuid,
  tenant_slug text,
  tenant_name text,
  user_id uuid,
  email text,
  full_name text,
  password_hash text,
  auth_version int,
  property_id uuid,
  property_name text,
  is_default boolean,
  role text,
  roles text[]
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id AS tenant_id,
    t.slug AS tenant_slug,
    t.name AS tenant_name,
    u.id AS user_id,
    u.email,
    u.full_name,
    u.password_hash,
    u.auth_version,
    p.id AS property_id,
    p.name AS property_name,
    p.is_default,
    pu.role,
    CASE
      WHEN pu.roles IS NOT NULL AND cardinality(pu.roles) >= 1 THEN pu.roles
      ELSE ARRAY[pu.role]
    END AS roles
  FROM users u
  JOIN tenants t ON t.id = u.tenant_id AND t.status = 'active'
  JOIN property_users pu ON pu.tenant_id = u.tenant_id AND pu.user_id = u.id
  JOIN properties p ON p.tenant_id = pu.tenant_id AND p.id = pu.property_id AND p.status = 'active'
  WHERE lower(trim(u.email)) = lower(trim(p_email))
    AND u.is_active
  ORDER BY p.is_default DESC, t.created_at ASC, p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION resolve_login_identities(text) FROM public;
GRANT EXECUTE ON FUNCTION resolve_login_identities(text) TO erp_app, erp_owner;
