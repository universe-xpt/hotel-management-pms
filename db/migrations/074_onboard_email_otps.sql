-- Migration 074: Pre-registration Email OTP Verification for /onboard Step 3
-- Ensures owner email addresses are verified before advancing to Step 4 / payment / workspace creation.

create table if not exists onboard_email_otps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  otp_hash text not null check (otp_hash ~ '^[a-f0-9]{64}$'),
  attempts integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists onboard_email_otps_lookup_idx
  on onboard_email_otps (lower(trim(email)), created_at desc);

revoke all on onboard_email_otps from public;
grant select, insert, update, delete on onboard_email_otps to erp_app;
