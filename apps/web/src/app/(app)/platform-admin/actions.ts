'use server';

import { revalidatePath } from 'next/cache';
import { api, errorMessage } from '@/lib/api';

export async function onboardHotelAction(fd: FormData) {
  try {
    const name = String(fd.get('name') ?? '').trim();
    const slug = String(fd.get('slug') ?? '').trim().toLowerCase();
    const contactEmail = String(fd.get('contactEmail') ?? '').trim().toLowerCase();
    const contactPhone = String(fd.get('contactPhone') ?? '').trim();
    const planKey = String(fd.get('planKey') ?? 'growth').trim();
    const ownerName = String(fd.get('ownerName') ?? '').trim();
    const rawPassword = String(fd.get('ownerPassword') ?? '').trim();
    const billingStatus = String(fd.get('billingStatus') ?? 'paid').trim();
    const billingCycle = String(fd.get('billingCycle') ?? 'monthly').trim();
    const trialDays = parseInt(String(fd.get('trialDays') ?? '14'), 10);
    const paymentMethod = String(fd.get('paymentMethod') ?? 'offline_upi').trim();
    const rawAmountPaid = String(fd.get('amountPaid') ?? '').trim();
    const referenceNumber = String(fd.get('referenceNumber') ?? '').trim();
    const paymentNotes = String(fd.get('paymentNotes') ?? '').trim();
    const proofImageData = String(fd.get('proofImageData') ?? '').trim();
    const sellerId = String(fd.get('sellerId') ?? '').trim();
    const requestId = String(fd.get('requestId') ?? '').trim();
    const initialFloors = parseInt(String(fd.get('initialFloors') ?? '3'), 10);
    const roomsPerFloor = parseInt(String(fd.get('roomsPerFloor') ?? '4'), 10);
    const seedInitialRooms = fd.get('seedInitialRooms') === 'true';

    const res = await api<any>('/platform/onboard-hotel', {
      method: 'POST',
      body: JSON.stringify({
        name,
        ...(slug ? { slug } : {}),
        contactEmail,
        contactPhone,
        planKey,
        ownerName,
        ...(rawPassword ? { ownerPassword: rawPassword } : {}),
        billingStatus,
        billingCycle,
        trialDays: Number.isFinite(trialDays) ? trialDays : 14,
        paymentMethod,
        ...(rawAmountPaid !== '' && !Number.isNaN(Number(rawAmountPaid)) ? { amountPaid: Number(rawAmountPaid) } : {}),
        ...(referenceNumber ? { referenceNumber } : {}),
        ...(paymentNotes ? { paymentNotes } : {}),
        ...(proofImageData ? { proofImageData } : {}),
        ...(sellerId ? { sellerId } : {}),
        ...(requestId ? { requestId } : {}),
        initialFloors,
        roomsPerFloor,
        seedInitialRooms,
      }),
    });

    revalidatePath('/platform-admin');
    return {
      ok:
        res?.message ||
        `Successfully onboarded '${name}'! Owner ${contactEmail} can now sign in via Google 1-Click.`,
    };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function recordOfflinePaymentAction(
  tenantId: string,
  payload: {
    planKey?: 'starter' | 'growth' | 'enterprise';
    billingCycle: 'monthly' | 'annual';
    amount?: number;
    paymentMethod: 'offline_cash' | 'offline_upi' | 'offline_bank_transfer' | 'offline_cheque' | 'razorpay_mandate';
    referenceNumber?: string;
    notes?: string;
    proofImageData?: string;
    sellerId?: string;
  },
) {
  try {
    const res = await api<any>(`/platform/tenants/${tenantId}/record-payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Offline subscription payment recorded.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function verifyInvoiceAction(
  invoiceId: string,
  payload: { amountVerified?: number; referenceNumber?: string; notes?: string; months?: number },
) {
  try {
    const res = await api<any>(`/platform/invoices/${invoiceId}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Invoice verified and marked PAID.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function rejectInvoiceAction(invoiceId: string, reason: string) {
  try {
    const res = await api<any>(`/platform/invoices/${invoiceId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Payment proof rejected.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function createSellerAction(payload: {
  fullName: string;
  email?: string;
  phone?: string;
  accountMode: 'dedicated' | 'shared_roster' | 'shared_login';
  canAutoMarkPaid: boolean;
  commissionType: 'percent' | 'flat';
  commissionValue: number;
  renewalCommissionPercent: number;
  password?: string;
}) {
  try {
    const res = await api<any>('/platform/sellers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Seller added.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function updateSellerAction(
  sellerId: string,
  payload: {
    isActive?: boolean;
    canAutoMarkPaid?: boolean;
    commissionType?: 'percent' | 'flat';
    commissionValue?: number;
    renewalCommissionPercent?: number;
  },
) {
  try {
    const res = await api<any>(`/platform/sellers/${sellerId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Seller updated.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function markCommissionPaidAction(
  commissionId: string,
  payload: { payoutReference: string; payoutNotes?: string },
) {
  try {
    const res = await api<any>(`/platform/commissions/${commissionId}/mark-paid`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Commission payout recorded.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function importBankStatementAction(csvText: string, batchLabel?: string) {
  try {
    const res = await api<any>('/platform/bank-reconcile/import', {
      method: 'POST',
      body: JSON.stringify({ csvText, ...(batchLabel ? { batchLabel } : {}) }),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Bank statement imported and reconciled.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function claimBankEntryAction(
  entryId: string,
  payload: {
    tenantId: string;
    planKey?: 'starter' | 'growth' | 'enterprise';
    billingCycle: 'monthly' | 'annual';
    sellerId?: string;
  },
) {
  try {
    const res = await api<any>(`/platform/bank-reconcile/entries/${entryId}/claim`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Bank credit attached and invoice marked PAID.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function rejectOnboardingRequestAction(requestId: string) {
  try {
    const res = await api<any>(`/platform/onboard-requests/${requestId}/reject`, {
      method: 'POST',
    });
    revalidatePath('/platform-admin');
    return { ok: res?.message || 'Onboarding request rejected.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function updateTenantStatusAction(tenantId: string, status: 'active' | 'suspended', churnReason?: string) {
  try {
    await api(`/platform/tenants/${tenantId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, churnReason }),
    });
    revalidatePath('/platform-admin');
    return { ok: `Updated status to ${status}` };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function updateTenantPlanAction(tenantId: string, planKey: 'starter' | 'growth' | 'enterprise') {
  try {
    await api(`/platform/tenants/${tenantId}/plan`, {
      method: 'PATCH',
      body: JSON.stringify({ planKey }),
    });
    revalidatePath('/platform-admin');
    return { ok: `Updated subscription plan to ${planKey.toUpperCase()}` };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}
