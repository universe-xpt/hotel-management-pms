'use server';

import { revalidatePath } from 'next/cache';
import { api, errorMessage } from '@/lib/api';

function revalidateFinanceHub() {
  revalidatePath('/income');
  revalidatePath('/expenses');
  revalidatePath('/dashboard');
  revalidatePath('/settings');
}

export async function createChartAccountAction(input: {
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  subCategory?: string;
}) {
  try {
    const account = await api<any>('/hotel/accounting/chart-of-accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidateFinanceHub();
    return { ok: true, account };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateChartAccountAction(
  id: string,
  input: { accountName?: string; subCategory?: string; isActive?: boolean },
) {
  try {
    const account = await api<any>(`/hotel/accounting/chart-of-accounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidateFinanceHub();
    return { ok: true, account };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteChartAccountAction(id: string) {
  try {
    const res = await api<any>(`/hotel/accounting/chart-of-accounts/${id}`, {
      method: 'DELETE',
    });
    revalidateFinanceHub();
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function postJournalEntryAction(input: {
  voucherDate?: string;
  narration: string;
  lines: Array<{ accountId: string; debitAmount: number; creditAmount: number; lineNarration?: string }>;
}) {
  try {
    const res = await api<any>('/hotel/accounting/journal-entries', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidateFinanceHub();
    return { ok: true, voucherNumber: res.voucherNumber };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function exportGstr1Action(from: string, to: string) {
  try {
    const data = await api<any>(
      `/hotel/income/export/gstr-1?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function exportTallyXmlAction(from: string, to: string) {
  try {
    const data = await api<string>(
      `/hotel/income/export/tally-xml?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    return { ok: true, xml: typeof data === 'string' ? data : JSON.stringify(data) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
