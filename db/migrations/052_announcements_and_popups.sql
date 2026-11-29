-- 052_announcements_and_popups.sql
-- In-app popups, subscription reminders, and broadcast announcements

create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade,
  title text not null,
  message text not null,
  category text not null default 'update' check (category in ('subscription_reminder', 'system_update', 'maintenance', 'feature_release', 'billing')),
  badge text,
  action_label text,
  action_url text,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  target_roles text[] default array['owner', 'manager', 'frontdesk', 'housekeeping'],
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists announcements_active_idx on announcements(is_active, starts_at, expires_at);

-- Seed helpful system updates
insert into announcements (title, message, category, badge, action_label, action_url)
values
  (
    '56th GST Council Accommodation Slabs Live',
    'Your hotel billing engine is verified for 5% (tariff <= Rs 7,500) and 18% (tariff > Rs 7,500) accommodation tax slabs with integer paise precision.',
    'system_update',
    'Statutory GST',
    'Review Tax Engine',
    '/billing'
  ),
  (
    'Mobile KYC QR Bridge & Zero-Desktop ID Masking',
    'Front desk staff can now scan guest Aadhaar, PAN, and Passports directly from any mobile phone via secure QR bridge with instant client-side UIDAI Section 29 masking.',
    'feature_release',
    'KYC Security',
    'Try in Guest Directory',
    '/guests'
  )
on conflict do nothing;
