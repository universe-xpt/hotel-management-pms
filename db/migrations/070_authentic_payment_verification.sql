-- Migration 070: Authentic Bank Statement Reconciliation, Global Duplicate-UTR Lock, & Seller Cash Custody

-- 1. Global duplicate-UTR prevention across verified & pending-review SaaS invoices
create unique index if not exists platform_subscription_invoices_utr_unique_idx
  on platform_subscription_invoices (lower(trim(reference_number)))
  where reference_number is not null
    and length(trim(reference_number)) >= 4
    and status in ('proof_submitted', 'paid');

-- 2. Track exact verification source & physical cash custody
alter table platform_subscription_invoices
  add column if not exists verification_source text
    check (verification_source in ('bank_statement_csv', 'razorpay_webhook', 'cash_handover', 'manual_hq_bank_app')),
  add column if not exists cash_handover_status text not null default 'not_applicable'
    check (cash_handover_status in ('not_applicable', 'with_seller', 'deposited_to_hq')),
  add column if not exists bank_matched_entry_id uuid;

-- 3. Bank statement imported credits for tamper-proof offline UPI / NEFT / IMPS reconciliation
create table if not exists platform_bank_statement_entries (
  id uuid primary key default gen_random_uuid(),
  txn_date date,
  utr_number text not null,
  narration text not null,
  credit_amount numeric(12,2) not null check (credit_amount > 0),
  matched_invoice_id uuid references platform_subscription_invoices(id) on delete set null,
  claimed_tenant_id uuid references tenants(id) on delete set null,
  batch_label text,
  uploaded_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists platform_bank_statement_entries_utr_unique_idx
  on platform_bank_statement_entries (lower(trim(utr_number)));

create index if not exists platform_bank_statement_entries_unmatched_idx
  on platform_bank_statement_entries (matched_invoice_id, created_at desc);

grant select, insert, update, delete on platform_bank_statement_entries to erp_app;
