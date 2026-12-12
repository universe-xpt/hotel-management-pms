import type { PoolClient } from 'pg';

export interface FolioSyncResult {
  folioId: string;
  subtotal: number;
  taxTotal: number;
  total: number;
  paidTotal: number;
  balanceDue: number;
  status: string;
}

/**
 * Atomically recompute folio subtotal/tax/total from non-void items,
 * reconcile captured payments -> open/part_paid/paid status,
 * and synchronize any parent billing_groups status.
 */
export async function recomputeFolioAndGroupStatus(c: PoolClient, folioId: string): Promise<FolioSyncResult | null> {
  const folioRow = (
    await c.query(
      `SELECT f.id, f.status, f.reservation_id, r.billing_group_id
       FROM reservation_folios f
       LEFT JOIN reservations r ON r.id = f.reservation_id
       WHERE f.id = $1
       FOR UPDATE OF f`,
      [folioId],
    )
  ).rows[0];

  if (!folioRow) return null;

  const totals = (
    await c.query(
      `SELECT greatest(0, coalesce(sum(quantity * unit_price), 0))::numeric(12,2) AS subtotal,
              greatest(0, coalesce(sum(cgst_amount + sgst_amount + igst_amount), 0))::numeric(12,2) AS tax_total,
              greatest(0, coalesce(sum(line_total), 0))::numeric(12,2) AS total
       FROM folio_items
       WHERE folio_id = $1 AND coalesce(status, 'posted') <> 'void'`,
      [folioId],
    )
  ).rows[0];

  const paidRow = (
    await c.query(
      `SELECT coalesce(sum(amount), 0)::float8 AS paid
       FROM folio_payments
       WHERE folio_id = $1 AND status = 'captured'`,
      [folioId],
    )
  ).rows[0];

  const subtotal = Number(totals.subtotal ?? 0);
  const taxTotal = Number(totals.tax_total ?? 0);
  const total = Number(totals.total ?? 0);
  const paidTotal = Number(paidRow?.paid ?? 0);
  const balanceDue = Math.max(0, Math.round((total - paidTotal) * 100) / 100);

  let nextStatus = folioRow.status;
  if (folioRow.status !== 'void') {
    if (total > 0 && paidTotal >= total - 0.01) {
      nextStatus = 'paid';
    } else if (folioRow.status === 'issued') {
      nextStatus = 'issued';
    } else if (paidTotal > 0.01) {
      nextStatus = 'part_paid';
    } else {
      nextStatus = 'open';
    }
  }

  await c.query(
    `UPDATE reservation_folios
     SET subtotal = $2, tax_total = $3, total = $4, status = $5, updated_at = now()
     WHERE id = $1`,
    [folioId, subtotal, taxTotal, total, nextStatus],
  );

  // Keep linked wedding/corporate billing group status synchronized when charges or payments change
  if (folioRow.billing_group_id) {
    const groupRow = (
      await c.query(
        `SELECT coalesce(sum(greatest(0, rf.total - coalesce((
                  SELECT sum(fp.amount) FROM folio_payments fp
                  WHERE fp.folio_id = rf.id AND fp.status = 'captured'
                ), 0))), 0)::float8 AS remaining,
                count(rf.id)::int AS folio_count
         FROM reservations r
         JOIN reservation_folios rf ON rf.reservation_id = r.id
         WHERE r.billing_group_id = $1
           AND r.status <> 'cancelled'
           AND rf.status <> 'void'`,
        [folioRow.billing_group_id],
      )
    ).rows[0];

    if (Number(groupRow?.folio_count ?? 0) > 0) {
      const nextGroupStatus = Number(groupRow.remaining ?? 0) <= 0.01 ? 'settled' : 'active';
      await c.query(
        `UPDATE billing_groups
         SET status = $2, updated_at = now()
         WHERE id = $1 AND status <> 'cancelled'`,
        [folioRow.billing_group_id, nextGroupStatus],
      );
    }
  }

  return {
    folioId,
    subtotal,
    taxTotal,
    total,
    paidTotal,
    balanceDue,
    status: nextStatus,
  };
}

export interface GlJournalLineInput {
  accountCode: string;
  debit?: number;
  credit?: number;
  narration?: string;
}

/**
 * Post a balanced double-entry journal entry into Chart of Accounts if matching system accounts exist.
 * Idempotent when sourceReferenceId is supplied.
 */
export async function postGlJournal(
  c: PoolClient,
  params: {
    tenantId: string;
    propertyId: string;
    voucherPrefix: string;
    voucherDate?: string;
    sourceModule: string;
    sourceReferenceId?: string | null;
    narration: string;
    userId?: string | null;
    lines: GlJournalLineInput[];
  },
): Promise<{ posted: boolean; voucherNumber?: string }> {
  const cleanLines = params.lines
    .map((l) => ({
      accountCode: l.accountCode,
      debit: Math.round(Number(l.debit ?? 0) * 100) / 100,
      credit: Math.round(Number(l.credit ?? 0) * 100) / 100,
      narration: l.narration ?? null,
    }))
    .filter((l) => l.debit > 0 || l.credit > 0);

  if (cleanLines.length < 2) return { posted: false };

  const totalDebit = Math.round(cleanLines.reduce((s, l) => s + l.debit, 0) * 100) / 100;
  const totalCredit = Math.round(cleanLines.reduce((s, l) => s + l.credit, 0) * 100) / 100;
  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.05) {
    return { posted: false };
  }

  if (params.sourceReferenceId) {
    const exists = await c.query(
      `SELECT id FROM journal_entries
       WHERE tenant_id = $1 AND property_id = $2 AND source_module = $3 AND source_reference_id = $4
       LIMIT 1`,
      [params.tenantId, params.propertyId, params.sourceModule, params.sourceReferenceId],
    );
    if ((exists.rowCount ?? 0) > 0) return { posted: false };
  }

  const codes = [...new Set(cleanLines.map((l) => l.accountCode))];
  const accRows = (
    await c.query(
      `SELECT id, account_code, account_type
       FROM chart_of_accounts
       WHERE property_id = $1 AND account_code = ANY($2::text[]) AND is_active = true`,
      [params.propertyId, codes],
    )
  ).rows;
  const accMap = new Map<string, { id: string; accountType: string }>(
    accRows.map((r: any) => [r.account_code, { id: r.id, accountType: r.account_type }]),
  );

  // Skip gracefully if the property has not seeded those Chart of Accounts entries
  for (const l of cleanLines) {
    if (!accMap.has(l.accountCode)) return { posted: false };
  }

  const voucherNumber = `${params.voucherPrefix}-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 90)}`;
  const entryRes = await c.query(
    `INSERT INTO journal_entries (
       tenant_id, property_id, voucher_number, voucher_date, source_module,
       source_reference_id, narration, total_debit, total_credit, created_by
     )
     VALUES ($1, $2, $3, coalesce($4::date, current_date), $5, $6, $7, $8, $9, $10)
     ON CONFLICT (tenant_id, property_id, source_module, source_reference_id)
       WHERE source_reference_id IS NOT NULL
     DO NOTHING
     RETURNING id, voucher_number AS "voucherNumber"`,
    [
      params.tenantId,
      params.propertyId,
      voucherNumber,
      params.voucherDate ?? null,
      params.sourceModule,
      params.sourceReferenceId ?? null,
      params.narration,
      totalDebit,
      totalCredit,
      params.userId ?? null,
    ],
  );

  const entry = entryRes.rows[0];
  if (!entry) return { posted: false };

  for (const l of cleanLines) {
    const acc = accMap.get(l.accountCode)!;
    await c.query(
      `INSERT INTO journal_lines (
         tenant_id, property_id, journal_entry_id, account_id, debit_amount, credit_amount, line_narration
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [params.tenantId, params.propertyId, entry.id, acc.id, l.debit, l.credit, l.narration],
    );

    const delta =
      acc.accountType === 'ASSET' || acc.accountType === 'EXPENSE'
        ? l.debit - l.credit
        : l.credit - l.debit;

    await c.query(
      `UPDATE chart_of_accounts
       SET current_balance = current_balance + $2
       WHERE id = $1 AND property_id = $3`,
      [acc.id, delta, params.propertyId],
    );
  }

  return { posted: true, voucherNumber: entry.voucherNumber };
}
