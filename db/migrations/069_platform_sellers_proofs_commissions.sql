-- Migration 069: Platform HQ Seller Attribution, Payment Proof Verification Loop, & Automated Commission Ledger

create table if not exists platform_sellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  full_name text not null,
  email text,
  phone text,
  account_mode text not null default 'shared_roster'
    check (account_mode in ('dedicated', 'shared_roster', 'shared_login')),
  can_auto_mark_paid boolean not null default false,
  commission_type text not null default 'percent'
    check (commission_type in ('percent', 'flat')),
  commission_value numeric(12,2) not null default 10,
  renewal_commission_percent numeric(5,2) not null default 0,
  is_active boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists platform_sellers_user_idx on platform_sellers(user_id);
create index if not exists platform_sellers_email_idx on platform_sellers(lower(email));

alter table tenants
  add column if not exists onboarded_by_seller_id uuid references platform_sellers(id) on delete set null,
  add column if not exists onboarded_by_name text,
  add column if not exists onboarded_by_user_id uuid references users(id) on delete set null,
  add column if not exists contracted_monthly_fee numeric(12,2);

alter table platform_subscription_invoices
  drop constraint if exists platform_subscription_invoices_status_check;

alter table platform_subscription_invoices
  add constraint platform_subscription_invoices_status_check
  check (status in ('pending', 'proof_submitted', 'paid', 'failed', 'rejected', 'refunded'));

alter table platform_subscription_invoices
  add column if not exists sold_by_seller_id uuid references platform_sellers(id) on delete set null,
  add column if not exists sold_by_name text,
  add column if not exists submitted_by_user_id uuid references users(id) on delete set null,
  add column if not exists proof_image_data text,
  add column if not exists payer_notes text,
  add column if not exists verified_by_user_id uuid references users(id) on delete set null,
  add column if not exists verified_by_name text,
  add column if not exists verified_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists is_first_sale boolean not null default false;

create table if not exists platform_commissions (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references platform_sellers(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  invoice_id uuid not null unique references platform_subscription_invoices(id) on delete cascade,
  collected_amount numeric(12,2) not null,
  commission_type text not null check (commission_type in ('percent', 'flat')),
  commission_rate numeric(12,2) not null,
  commission_amount numeric(12,2) not null,
  status text not null default 'earned' check (status in ('earned', 'paid', 'void')),
  payout_reference text,
  payout_notes text,
  paid_at timestamptz,
  paid_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists platform_commissions_seller_idx on platform_commissions(seller_id, status, created_at desc);

grant select, insert, update, delete on platform_sellers to erp_app;
grant select, insert, update, delete on platform_commissions to erp_app;
