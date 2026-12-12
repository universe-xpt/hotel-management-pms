'use server';

import { revalidatePath } from 'next/cache';
import { api, errorMessage } from '@/lib/api';
import type { CreateCorporateAccountInput } from '@erp/shared';

export async function createCorporateAccountAction(input: CreateCorporateAccountInput) {
  try {
    const res = await api<any>('/hotel/corporate-accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/corporate');
    revalidatePath('/billing');
    return { ok: true, account: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function fetchCorporateLedgerAction(accountId: string) {
  try {
    const res = await api<any>(`/hotel/corporate-accounts/${accountId}/ledger`);
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function recordCorporatePaymentAction(
  accountId: string,
  input: { amount: number; method: string; reference?: string; notes?: string },
) {
  try {
    const res = await api<any>(`/hotel/corporate-accounts/${accountId}/payments`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/corporate');
    revalidatePath('/billing');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, payment: res.payment, account: res.account };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
