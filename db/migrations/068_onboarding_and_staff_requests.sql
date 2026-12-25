-- Migration 068: Paid/HQ-Only Owner Onboarding Queue, Offline Payment References, and Google 1-Click Staff Access Requests

-- 1. Enrich SaaS subscription invoices for face-to-face / offline payment references (Cash, UPI UTR, NEFT, Cheque)
alter table platform_subscription_invoices
  add column if not exists reference_number text,
  add column if not exists notes text;

-- 2. Public self-serve onboarding requests (no free unpaid 'owner' workspace creation)
create table if not exists hotel_onboarding_requests (
  id uuid primary key default gen_random_uuid(),
  hotel_name text not null,
  requested_slug text not null,
  owner_name text not null,
  owner_email text not null,
  contact_phone text not null,
  city text,
  plan_key text not null check (plan_key in ('starter', 'growth', 'enterprise')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
  notes text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  provisioned_tenant_id uuid references tenants(id) on delete set null,
  reviewed_by uuid references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists hotel_onboarding_requests_status_idx
  on hotel_onboarding_requests(status, created_at desc);

grant select, insert, update, delete on hotel_onboarding_requests to erp_app;

-- 3. Staff access requests submitted via Google 1-Click Login (reviewed by Owner or Manager)
create table if not exists staff_access_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  property_id uuid not null references properties(id) on delete cascade,
  email text not null,
  full_name text not null,
  google_sub text,
  requested_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  assigned_role text check (assigned_role in ('owner', 'manager', 'accountant', 'frontdesk', 'housekeeping')),
  reviewed_by uuid references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists staff_access_requests_pending_unique_idx
  on staff_access_requests(tenant_id, property_id, lower(email))
  where status = 'pending';

create index if not exists staff_access_requests_property_status_idx
  on staff_access_requests(tenant_id, property_id, status, created_at desc);

alter table staff_access_requests enable row level security;

drop policy if exists tenant_isolation_staff_access_requests on staff_access_requests;
create policy tenant_isolation_staff_access_requests on staff_access_requests
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

grant select, insert, update, delete on staff_access_requests to erp_app;
