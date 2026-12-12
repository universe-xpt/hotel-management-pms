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

export async function updateCorporateAccountAction(
  accountId: string,
  input: {
    companyName?: string;
    gstin?: string;
    panNumber?: string;
    contactPerson?: string;
    contactEmail?: string;
    contactPhone?: string;
    creditLimit?: number;
    creditPeriodDays?: number;
    isActive?: boolean;
  },
) {
  try {
    const res = await api<any>(`/hotel/corporate-accounts/${accountId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/corporate');
    revalidatePath('/billing');
    return { ok: true, account: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteCorporateAccountAction(accountId: string) {
  try {
    const res = await api<any>(`/hotel/corporate-accounts/${accountId}`, {
      method: 'DELETE',
    });
    revalidatePath('/corporate');
    revalidatePath('/billing');
    return { ok: true, message: res.message, archived: res.archived };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
