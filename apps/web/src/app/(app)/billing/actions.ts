'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';

export async function addFolioCharge(formData: FormData) {
  const folioId = String(formData.get('folioId') ?? '');
  const reservationId = String(formData.get('reservationId') ?? '');
  const category = String(formData.get('category') ?? 'ACCOMMODATION');
  const description = String(formData.get('description') ?? '').trim();
  const quantity = parseFloat(String(formData.get('quantity') ?? '1')) || 1;
  const unitPrice = parseFloat(String(formData.get('unitPrice') ?? '0')) || 0;
  const isInterstate = formData.get('isInterstate') === 'on';

  try {
    await api(`/hotel/folios/${folioId}/charges`, {
      method: 'POST',
      body: JSON.stringify({ category, description, quantity, unitPrice, isInterstate }),
    });
  } catch (err) {
    if ((err as any)?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    const message = err instanceof Error ? err.message : 'Could not add folio charge';
    redirect(`/billing?reservationId=${reservationId}&error=${encodeURIComponent(message)}`);
  }

  revalidatePath('/billing');
  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/income');
  revalidatePath('/dashboard');
  redirect(`/billing?reservationId=${reservationId}&ok=Charge+added+with+GST`);
}

export async function collectFolioPayment(formData: FormData) {
  const folioId = String(formData.get('folioId') ?? '');
  const reservationId = String(formData.get('reservationId') ?? '');
  const method = String(formData.get('method') ?? 'cash');
  const amount = parseFloat(String(formData.get('amount') ?? '0')) || 0;
  const reference = String(formData.get('reference') ?? '').trim() || undefined;
  const payerName = String(formData.get('payerName') ?? '').trim() || undefined;
  const payerPhone = String(formData.get('payerPhone') ?? '').trim() || undefined;
  const panNumber = String(formData.get('panNumber') ?? '').trim() || undefined;
  const corporateAccountId = String(formData.get('corporateAccountId') ?? '').trim() || undefined;

  // POS Machine metadata
  const posTerminalId = String(formData.get('posTerminalId') ?? '').trim() || undefined;
  const cardBrand = String(formData.get('cardBrand') ?? '').trim() || undefined;
  const cardLastFour = String(formData.get('cardLastFour') ?? '').trim() || undefined;
  const bankRrn = String(formData.get('bankRrn') ?? '').trim() || undefined;
  const authCode = String(formData.get('authCode') ?? '').trim() || undefined;
  let posSlipData: any = undefined;
  const rawSlip = formData.get('posSlipData');
  if (rawSlip && typeof rawSlip === 'string') {
    try {
      posSlipData = JSON.parse(rawSlip);
    } catch {}
  }

  try {
    await api(`/hotel/folios/${folioId}/payments`, {
      method: 'POST',
      body: JSON.stringify({
        method,
        amount,
        reference,
        payerName,
        payerPhone,
        panNumber,
        corporateAccountId,
        posTerminalId,
        cardBrand,
        cardLastFour,
        bankRrn,
        authCode,
        posSlipData,
      }),
    });
  } catch (err) {
    if ((err as any)?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    const message = err instanceof Error ? err.message : 'Could not collect payment';
    redirect(`/billing?reservationId=${reservationId}&error=${encodeURIComponent(message)}`);
  }

  revalidatePath('/billing');
  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/corporate');
  revalidatePath('/expenses');
  revalidatePath('/income');
  revalidatePath('/dashboard');
  redirect(`/billing?reservationId=${reservationId}&ok=Payment+collected+successfully`);
}

export async function issueInvoice(formData: FormData) {
  const folioId = String(formData.get('folioId') ?? '');
  const reservationId = String(formData.get('reservationId') ?? '');
  const invoiceType = String(formData.get('invoiceType') ?? 'B2C');
  const guestGstin = String(formData.get('guestGstin') ?? '').trim() || undefined;
  const guestCompanyName = String(formData.get('guestCompanyName') ?? '').trim() || undefined;
  const placeOfSupplyStateCode = String(formData.get('placeOfSupplyStateCode') ?? '27').trim();
  const isInterstate = formData.get('isInterstate') === 'on';

  try {
    await api(`/hotel/folios/${folioId}/invoice`, {
      method: 'POST',
      body: JSON.stringify({
        invoiceType,
        guestGstin,
        guestCompanyName,
        placeOfSupplyStateCode,
        isInterstate,
      }),
    });
  } catch (err) {
    if ((err as any)?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    const message = err instanceof Error ? err.message : 'Could not issue GST invoice';
    redirect(`/billing?reservationId=${reservationId}&error=${encodeURIComponent(message)}`);
  }

  revalidatePath('/billing');
  revalidatePath('/income');
  revalidatePath('/corporate');
  redirect(`/billing?reservationId=${reservationId}&ok=Official+GST+Tax+Invoice+issued+with+IRN`);
}

export async function updateUpiSettingsAction(formData: FormData) {
  const upiId = String(formData.get('upiId') ?? '').trim().toLowerCase();
  const upiMerchantName = String(formData.get('upiMerchantName') ?? '').trim() || undefined;
  const reservationId = String(formData.get('reservationId') ?? '');
  const back = String(formData.get('back') ?? '');

  const redirectBase = back || (reservationId ? `/billing?reservationId=${reservationId}` : '/billing');

  try {
    const res = await api<{ message: string }>('/hotel/upi-settings', {
      method: 'PATCH',
      body: JSON.stringify({ upiId, upiMerchantName }),
    });
    revalidatePath('/billing');
    revalidatePath('/settings');
    redirect(`${redirectBase}${redirectBase.includes('?') ? '&' : '?'}ok=${encodeURIComponent(res.message || 'Receiver UPI ID updated successfully')}`);
  } catch (err: any) {
    if ((err as any)?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    const message = err instanceof Error ? err.message : 'Failed to update receiver UPI ID';
    redirect(`${redirectBase}${redirectBase.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`);
  }
}

// --- POS Machine Server Actions ---

export async function initiatePosChargeAction(input: {
  terminalId: string;
  folioId: string;
  amount: number;
  currency?: string;
  reservationId?: string;
}) {
  try {
    const res = await api<any>('/hotel/pos/initiate-charge', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/billing');
    return { success: true, data: res };
  } catch (err: any) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'POS machine transaction failed or timed out',
    };
  }
}

export async function pingPosTerminalAction(terminalId: string) {
  try {
    const res = await api<any>(`/hotel/pos/terminals/${terminalId}/ping`, {
      method: 'POST',
    });
    return { success: true, data: res };
  } catch (err: any) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Could not reach POS terminal',
    };
  }
}

export async function createPosTerminalAction(formData: FormData) {
  const name = String(formData.get('name') ?? '').trim();
  const terminalId = String(formData.get('terminalId') ?? '').trim();
  const merchantId = String(formData.get('merchantId') ?? '').trim() || undefined;
  const provider = String(formData.get('provider') ?? 'pine_labs');
  const connectionType = String(formData.get('connectionType') ?? 'cloud_lan');
  const ipAddress = String(formData.get('ipAddress') ?? '').trim() || undefined;
  const port = parseInt(String(formData.get('port') ?? '8080'), 10) || 8080;
  const isDefault = formData.get('isDefault') === 'on';
  const liveMode = formData.get('liveMode') === 'on';
  const apiKey = String(formData.get('apiKey') ?? '').trim() || undefined;
  const webhookSecret = String(formData.get('webhookSecret') ?? '').trim() || undefined;
  const reservationId = String(formData.get('reservationId') ?? '');
  const back = String(formData.get('back') ?? '');

  const redirectBase = back || (reservationId ? `/billing?reservationId=${reservationId}` : '/billing');

  try {
    await api('/hotel/pos/terminals', {
      method: 'POST',
      body: JSON.stringify({
        name,
        terminalId,
        merchantId,
        provider,
        connectionType,
        ipAddress,
        port,
        isDefault,
        liveMode,
        apiKey,
        webhookSecret,
      }),
    });
    revalidatePath('/billing');
    revalidatePath('/settings');
    redirect(`${redirectBase}${redirectBase.includes('?') ? '&' : '?'}ok=POS+terminal+registered+successfully`);
  } catch (err: any) {
    if ((err as any)?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    const message = err instanceof Error ? err.message : 'Failed to register POS terminal';
    redirect(`${redirectBase}${redirectBase.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`);
  }
}

export async function getPosIntentStatusAction(intentId: string) {
  try {
    const res = await api<{
      id: string;
      status: string;
      amount: number;
      externalRef: string;
      gatewayRrn?: string | null;
      qrPayload?: string | null;
    }>(`/hotel/pos/payment-intents/${intentId}/status`);
    return { ok: true as const, intent: res };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e) };
  }
}

export async function getPosTerminalsAction() {
  try {
    const res = await api<{ terminals: any[] }>('/hotel/pos/terminals');
    return res.terminals || [];
  } catch {
    return [];
  }
}

// --- Split-Tender, Standalone QR Claim & Group Billing Server Actions ---

export interface SplitTenderInput {
  method: 'cash' | 'card' | 'upi' | 'qr_box' | 'bank_transfer' | 'corporate_ledger' | 'pos_machine' | 'other';
  amount: number;
  payerName?: string;
  payerPhone?: string;
  reference?: string;
  panNumber?: string;
  notes?: string;
  posTerminalId?: string;
  gatewayProvider?: string;
}

export async function collectSplitPaymentAction(
  folioId: string,
  tenders: SplitTenderInput[],
): Promise<{ ok: true; balanceDue: number } | { ok: false; error: string }> {
  try {
    const res = await api<{ balanceDue: number }>(`/hotel/folios/${folioId}/split-payment`, {
      method: 'POST',
      body: JSON.stringify({ tenders }),
    });
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/corporate');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, balanceDue: res.balanceDue };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function claimReceiptToFolioAction(
  receiptId: string,
  folioId: string,
  payerName?: string,
): Promise<{ ok: true; balanceDue: number } | { ok: false; error: string }> {
  try {
    const res = await api<{ balanceDue: number }>(`/hotel/payments/unclaimed/${receiptId}/claim-folio`, {
      method: 'POST',
      body: JSON.stringify({ folioId, payerName }),
    });
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, balanceDue: res.balanceDue };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function dismissUnclaimedReceiptAction(
  receiptId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/hotel/payments/unclaimed/${receiptId}/dismiss`, { method: 'POST' });
    revalidatePath('/billing');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function simulateUnclaimedReceiptAction(
  amount: number,
  provider = 'paytm_edc',
  payerName?: string,
): Promise<{ ok: true; receipt: any } | { ok: false; error: string }> {
  try {
    const receipt = await api('/hotel/payments/simulate-unclaimed-receipt', {
      method: 'POST',
      body: JSON.stringify({ amount, provider, payerName }),
    });
    revalidatePath('/billing');
    return { ok: true, receipt };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function fetchBillingGroupsAction() {
  try {
    const groups = await api<any[]>('/hotel/billing-groups');
    return { ok: true as const, groups };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e), groups: [] };
  }
}

export async function fetchBillingGroupDetailAction(groupId: string) {
  try {
    const detail = await api<any>(`/hotel/billing-groups/${groupId}`);
    return { ok: true as const, detail };
  } catch (e) {
    return { ok: false as const, error: errorMessage(e) };
  }
}

export async function createBillingGroupAction(payload: {
  name: string;
  groupType: 'wedding' | 'event' | 'corporate' | 'family' | 'group';
  hostName: string;
  hostPhone?: string;
  hostEmail?: string;
  hostGstin?: string;
  companyName?: string;
  billingScope: 'all' | 'room_only';
  notes?: string;
  reservationIds: string[];
}): Promise<{ ok: true; group: any } | { ok: false; error: string }> {
  try {
    const group = await api('/hotel/billing-groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    revalidatePath('/billing');
    return { ok: true, group };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function linkGroupReservationsAction(
  groupId: string,
  reservationIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/hotel/billing-groups/${groupId}/link-reservations`, {
      method: 'POST',
      body: JSON.stringify({ reservationIds }),
    });
    revalidatePath('/billing');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function unlinkGroupReservationAction(
  groupId: string,
  reservationId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/hotel/billing-groups/${groupId}/unlink-reservation/${reservationId}`, {
      method: 'POST',
    });
    revalidatePath('/billing');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function settleGroupBillingAction(
  groupId: string,
  tenders: SplitTenderInput[],
  reservationIds?: string[],
): Promise<{ ok: true; groupRemainingBalance: number; paymentsCount: number } | { ok: false; error: string }> {
  try {
    const res = await api<{ groupRemainingBalance: number; payments: any[] }>(
      `/hotel/billing-groups/${groupId}/settle`,
      {
        method: 'POST',
        body: JSON.stringify({ tenders, reservationIds, allocationStrategy: 'sequential' }),
      },
    );
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/corporate');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, groupRemainingBalance: res.groupRemainingBalance, paymentsCount: res.payments.length };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function claimReceiptToGroupAction(
  groupId: string,
  receiptId: string,
): Promise<{ ok: true; groupRemainingBalance: number } | { ok: false; error: string }> {
  try {
    const res = await api<{ groupRemainingBalance: number }>(
      `/hotel/billing-groups/${groupId}/claim-receipt/${receiptId}`,
      { method: 'POST' },
    );
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, groupRemainingBalance: res.groupRemainingBalance };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function refundFolioPaymentAction(
  folioId: string,
  input: {
    method: 'cash' | 'upi' | 'bank_transfer' | 'card';
    amount: number;
    reason: string;
    reference?: string;
    payerName?: string;
  },
): Promise<{ ok: true; message: string; overpaymentAmount: number; paidTotal: number } | { ok: false; error: string }> {
  try {
    const res = await api<any>(`/hotel/folios/${folioId}/refund`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return {
      ok: true,
      message: res.message || 'Refund processed.',
      overpaymentAmount: res.overpaymentAmount ?? 0,
      paidTotal: res.paidTotal ?? 0,
    };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

