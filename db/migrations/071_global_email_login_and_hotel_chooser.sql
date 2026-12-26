-- Migration 071: Global Email-First Multi-Hotel Authentication Helper (Zero Organization Code Needed)
-- Allows restricted erp_app role to resolve all active (tenant, property, user) workspaces
-- matching an email address in a single indexed call while keeping FORCE ROW LEVEL SECURITY intact.

create index if not exists users_lower_email_active_idx
  on users (lower(trim(email)))
  where is_active;

create or replace function resolve_login_identities(p_email text)
returns table (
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
  role text
)
language sql
security definer
set search_path = public
as $$
  select
    t.id as tenant_id,
    t.slug as tenant_slug,
    t.name as tenant_name,
    u.id as user_id,
    u.email,
    u.full_name,
    u.password_hash,
    u.auth_version,
    p.id as property_id,
    p.name as property_name,
    p.is_default,
    pu.role
  from users u
  join tenants t on t.id = u.tenant_id and t.status = 'active'
  join property_users pu on pu.tenant_id = u.tenant_id and pu.user_id = u.id
  join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id and p.status = 'active'
  where lower(trim(u.email)) = lower(trim(p_email))
    and u.is_active
  order by p.is_default desc, t.created_at asc, p.created_at asc;
$$;

revoke all on function resolve_login_identities(text) from public;
grant execute on function resolve_login_identities(text) to erp_app, erp_owner;
