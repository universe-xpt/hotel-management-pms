'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  btnCls,
  btnGhostCls,
  CustomDropdown,
  FieldError,
  inputCls,
  StatCard,
  StatusBadge,
} from '@/components/ui';
import { validateCashCompliance } from '@/lib/validation';
import { FormSubmit } from '@/components/form-submit';
import { formatStayDates, formatDateTime } from '@/lib/format';
import {
  addFolioCharge,
  claimReceiptToFolioAction,
  collectFolioPayment,
  collectSplitPaymentAction,
  dismissUnclaimedReceiptAction,
  issueInvoice,
  refundFolioPaymentAction,
  simulateUnclaimedReceiptAction,
  type SplitTenderInput,
} from './actions';
import { StayManageModal } from '../reservations/stay-manage-modal';
import { UpiQrCard } from './upi-qr-card';
import { UpiSettingsModal } from './upi-settings-modal';
import { WhatsAppInvoiceModal } from './whatsapp-invoice-modal';
import { FolioPrintModal } from './folio-print-modal';
import { PosMachineCard } from './pos-machine-card';
import { PosSlipModal } from './pos-slip-modal';
import { PosTerminalsModal } from './pos-terminals-modal';

export interface FolioData {
  property?: {
    name: string;
    gstin?: string | null;
    upiId: string | null;
    upiMerchantName: string | null;
  };
  posTerminals?: {
    id: string;
    name: string;
    terminalId: string;
    merchantId?: string;
    provider: string;
    connectionType: string;
    ipAddress?: string;
    port?: number;
    isDefault?: boolean;
    liveMode?: boolean;
    status: string;
  }[];
  unclaimedReceipts?: {
    id: string;
    provider: string;
    terminalIdCode?: string | null;
    method: string;
    amount: number;
    utrOrRrn?: string | null;
    payerVpa?: string | null;
    payerName?: string | null;
    receivedAt: string;
  }[];
  webhookConfig?: {
    tenantId: string;
    propertyId: string;
    webhookKey: string | null;
  };
  reservation: {
    id: string;
    status: string;
    totalAmount: number;
    checkIn: string;
    checkOut: string;
    billingGroupId?: string | null;
    billingGroupName?: string | null;
    roomNumber: string;
    guestName: string;
    guestPhone: string | null;
    guestEmail: string | null;
  };
  folio: {
    id: string;
    status: string;
    currency: string;
    subtotal: number;
    taxTotal: number;
    discountTotal: number;
    total: number;
    paidTotal: number;
    balanceDue: number;
    overpaymentAmount?: number;
    items: {
      id: string;
      description: string;
      quantity: number;
      unitPrice: number;
      taxRate: number;
      lineTotal: number;
      taxCategoryCode: string;
      hsnSac: string;
      cgstAmount: number;
      sgstAmount: number;
      igstAmount: number;
      isInterstate: boolean;
      createdAt: string;
    }[];
    payments: {
      id: string;
      amount: number;
      method: string;
      transactionType?: 'payment' | 'refund' | string;
      reference?: string;
      status: string;
      panNumber?: string;
      notes?: string;
      payerName?: string;
      payerPhone?: string;
      paymentBatchId?: string;
      gatewayProvider?: string;
      corporateCompanyName?: string;
      createdAt: string;
      posTerminalId?: string;
      cardBrand?: string;
      cardLastFour?: string;
      bankRrn?: string;
      authCode?: string;
      posSlipData?: any;
      posTerminalName?: string;
      posTerminalIdCode?: string;
    }[];
    invoices: {
      id: string;
      invoiceNumber: string;
      financialYear: string;
      invoiceType: string;
      hotelGstin?: string | null;
      guestGstin?: string | null;
      guestCompanyName?: string | null;
      placeOfSupplyStateCode?: string | null;
      isInterstate?: boolean;
      totalTaxableAmount?: number;
      cgstAmount?: number;
      sgstAmount?: number;
      igstAmount?: number;
      grandTotal: number;
      irnStatus: string;
      irnHash?: string;
      signedQrCode?: string;
      issuedAt: string;
    }[];
  };
}

export function FolioView({
  folioData,
  currency,
  readOnly,
  userRole,
  propertyUpi,
  ancillaryServices = [],
}: {
  folioData: FolioData;
  currency: string;
  readOnly: boolean;
  userRole?: string;
  propertyUpi?: {
    upiId: string | null;
    upiMerchantName: string | null;
    propertyName: string;
  };
  ancillaryServices?: {
    id: string;
    name: string;
    categoryCode: string;
    sacCode: string;
    gstRate: number;
    defaultPrice: number;
    description?: string | null;
  }[];
}) {
  const router = useRouter();
  const { reservation, folio } = folioData;
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentAmount, setPaymentAmount] = useState(folio.balanceDue > 0 ? folio.balanceDue : 0);
  const [payerName, setPayerName] = useState('');
  const [allowExtraDeposit, setAllowExtraDeposit] = useState(false);
  const [splitMode, setSplitMode] = useState(false);
  const [splitTenders, setSplitTenders] = useState<SplitTenderInput[]>([
    { method: 'qr_box', amount: Math.round((folio.balanceDue / 2) * 100) / 100 || 0, payerName: '', reference: '' },
    { method: 'cash', amount: Math.max(0, Math.round((folio.balanceDue - Math.round((folio.balanceDue / 2) * 100) / 100) * 100) / 100), payerName: '', reference: '' },
  ]);
  const [splitSaving, setSplitSaving] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [unclaimedReceipts, setUnclaimedReceipts] = useState(folioData.unclaimedReceipts ?? []);
  const [receiptActionBusy, setReceiptActionBusy] = useState(false);
  const [reference, setReference] = useState('');
  const [invoiceType, setInvoiceType] = useState('B2C');
  const [selectedInvoiceForWhatsApp, setSelectedInvoiceForWhatsApp] = useState<any | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState<any | null>(null);
  const [showPreCheckinModal, setShowPreCheckinModal] = useState(false);
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [showPosModal, setShowPosModal] = useState(false);
  const [viewingSlip, setViewingSlip] = useState<any | null>(null);
  const [showManageStay, setShowManageStay] = useState(false);
  const [manageStayTab, setManageStayTab] = useState<'stay' | 'guest' | 'room'>('stay');
  const [selectedPresetSvc, setSelectedPresetSvc] = useState<string>('custom');
  const [chargeCategory, setChargeCategory] = useState('FNB_ROOM_SERVICE');
  const [chargeDescription, setChargeDescription] = useState('');
  const [chargeUnitPrice, setChargeUnitPrice] = useState('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundMethod, setRefundMethod] = useState<'cash' | 'upi' | 'bank_transfer' | 'card'>('cash');
  const [refundAmount, setRefundAmount] = useState<string>('');
  const [refundReason, setRefundReason] = useState<string>('Excess booking cash returned to guest');
  const [refundRef, setRefundRef] = useState<string>('');
  const [refundSaving, setRefundSaving] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  useEffect(() => {
    setPaymentAmount(folio.balanceDue > 0 ? folio.balanceDue : 0);
    setAllowExtraDeposit(false);
    setCashTendered('');
    setUnclaimedReceipts(folioData.unclaimedReceipts ?? []);
  }, [folio.balanceDue, folioData.unclaimedReceipts]);

  const overpaymentAmount = Math.max(
    0,
    Math.round((folio.overpaymentAmount ?? folio.paidTotal - folio.total) * 100) / 100,
  );
  const canDiscretionaryRefund =
    userRole === 'owner' || userRole === 'manager' || userRole === 'accountant';
  const isSettled = folio.balanceDue <= 0.01;
  const singleCashCheck = validateCashCompliance(
    paymentMethod,
    Number(paymentAmount),
    undefined,
  );
  const singlePaymentAmountErr =
    paymentAmount > 0 &&
    paymentMethod === 'cash' &&
    Number(paymentAmount) >= 200_000
      ? singleCashCheck.amountError
      : null;

  const refundAmtNum = parseFloat(refundAmount);
  const liveRefundAmtErr =
    refundAmount.trim() !== '' &&
    (!Number.isFinite(refundAmtNum) || refundAmtNum <= 0)
      ? 'Enter a refund amount greater than ₹0.'
      : Number.isFinite(refundAmtNum) && folio.paidTotal > 0 && refundAmtNum > folio.paidTotal
        ? `Refund cannot exceed total paid (${money(folio.paidTotal, currency)}).`
        : null;
  const liveRefundReasonErr =
    refundReason.trim() !== '' && refundReason.trim().length < 3
      ? 'Reason must be at least 3 characters.'
      : null;
  const primaryInvoice = folio.invoices.find((inv) => inv.invoiceType === 'B2C' || inv.invoiceType === 'B2B');
  const hasIssuedInvoice = Boolean(primaryInvoice);
  const nextRecommendedStep: 2 | 3 | 4 = !isSettled ? 2 : !hasIssuedInvoice ? 3 : 4;

  function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function handleClaimUnclaimed(receiptId: string) {
    setReceiptActionBusy(true);
    setSplitError(null);
    const res = await claimReceiptToFolioAction(receiptId, folio.id, payerName.trim() || undefined);
    setReceiptActionBusy(false);
    if (!res.ok) {
      setSplitError(res.error);
      return;
    }
    setUnclaimedReceipts((prev) => prev.filter((r) => r.id !== receiptId));
    router.refresh();
  }

  async function handleDismissUnclaimed(receiptId: string) {
    await dismissUnclaimedReceiptAction(receiptId);
    setUnclaimedReceipts((prev) => prev.filter((r) => r.id !== receiptId));
  }

  async function handleSimulateQrDrop() {
    const sample = folio.balanceDue > 2000 ? Math.min(3000, Math.round(folio.balanceDue / 2)) : Math.max(500, folio.balanceDue);
    const res = await simulateUnclaimedReceiptAction(sample, 'paytm_edc', payerName.trim() || reservation.guestName);
    if (res.ok && res.receipt) {
      setUnclaimedReceipts((prev) => [res.receipt, ...prev]);
    }
  }

  async function handleSubmitSplit() {
    const valid = splitTenders.filter((t) => Number(t.amount) > 0);
    if (valid.length === 0) {
      setSplitError('Enter at least one positive tender amount.');
      return;
    }
    for (let idx = 0; idx < valid.length; idx++) {
      const t = valid[idx];
      const chk = validateCashCompliance(t.method, Number(t.amount), t.panNumber);
      if (chk.amountError || chk.panError) {
        setSplitError(`Tender #${idx + 1}: ${chk.amountError || chk.panError}`);
        return;
      }
    }
    setSplitError(null);
    setSplitSaving(true);
    const res = await collectSplitPaymentAction(folio.id, valid);
    setSplitSaving(false);
    if (!res.ok) {
      setSplitError(res.error);
      return;
    }
    setSplitMode(false);
    setAllowExtraDeposit(false);
    router.refresh();
  }

  function openRefundModal(defaultAmt: number) {
    setRefundError(null);
    setRefundMethod('cash');
    setRefundAmount(defaultAmt > 0 ? String(defaultAmt) : '');
    setRefundReason(
      overpaymentAmount > 0
        ? 'Excess booking advance cash returned to guest'
        : 'Guest refund / stay modification',
    );
    setRefundRef('');
    setShowRefundModal(true);
  }

  async function handleSubmitRefund(e: React.FormEvent) {
    e.preventDefault();
    const amt = parseFloat(refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setRefundError('Enter a valid refund amount greater than zero.');
      return;
    }
    if (!refundReason.trim() || refundReason.trim().length < 3) {
      setRefundError('Enter a clear reason for returning cash / issuing refund.');
      return;
    }
    setRefundSaving(true);
    setRefundError(null);
    const res = await refundFolioPaymentAction(folio.id, {
      method: refundMethod,
      amount: amt,
      reason: refundReason.trim(),
      reference: refundRef.trim() || undefined,
      payerName: reservation.guestName,
    });
    setRefundSaving(false);
    if (!res.ok) {
      setRefundError(res.error);
      return;
    }
    setShowRefundModal(false);
    router.refresh();
  }

  const webhookEndpointUrl = folioData.webhookConfig?.webhookKey
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/api/public/payments/webhook/${folioData.webhookConfig.tenantId}/${folioData.webhookConfig.propertyId}/${folioData.webhookConfig.webhookKey}/razorpay_pos`
    : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 1. Stay Summary, Quick Actions & Financial KPIs */}
      <div className="rounded-2xl sm:rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-border pb-4 sm:pb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-border bg-muted px-2.5 py-1 font-mono text-xs font-extrabold uppercase tracking-wider text-foreground">
                Room {reservation.roomNumber}
              </span>
              <StatusBadge status={reservation.status as any} />
              <span className="rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                Folio #{folio.id.slice(0, 8).toUpperCase()} · <span className="uppercase text-foreground">{folio.status}</span>
              </span>
              {reservation.billingGroupId && reservation.billingGroupName && (
                <Link
                  href={`/billing?mode=group&groupId=${reservation.billingGroupId}`}
                  className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/20 transition-colors"
                >
                  💍 Group: {reservation.billingGroupName} →
                </Link>
              )}
            </div>
            <h2 className="mt-2 font-display text-xl sm:text-3xl font-black text-foreground truncate">{reservation.guestName}</h2>
            <p className="mt-1 text-xs sm:text-sm font-medium text-muted-foreground">
              {formatStayDates(reservation.checkIn, reservation.checkOut)}
              {reservation.guestPhone ? ` · ${reservation.guestPhone}` : ''}
              {reservation.guestEmail ? ` · ${reservation.guestEmail}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setManageStayTab('stay');
                  setShowManageStay(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all cursor-pointer shadow-xs"
                title="Edit stay dates, rate, guest info, companions, shift room, or check in/out"
              >
                <span>Edit Stay / Check-Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedInvoiceForPrint(null);
                setShowPrintModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-500/30 bg-teal-500/10 px-3 py-2 text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-500/20 transition-all cursor-pointer"
              title="Print 80mm or 58mm thermal receipt or A4 invoice"
            >
              <span>🖨️</span>
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPosModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all cursor-pointer"
            >
              <span>💳</span>
              <span>POS ({folioData.posTerminals?.length || 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPreCheckinModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-all cursor-pointer"
            >
              <span>💬</span>
              <span>WhatsApp</span>
            </button>
          </div>
        </div>

        {/* Financial KPI Summary */}
        <div className="mt-4 sm:mt-5 grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
          <StatCard label="Subtotal (Taxable)" value={money(folio.subtotal, currency)} detail="Tariff & Services" />
          <StatCard label="GST Total" value={money(folio.taxTotal, currency)} detail="CGST + SGST / IGST" />
          <StatCard label="Total Billed" value={money(folio.total, currency)} detail="Inclusive of Taxes" />
          <div
            className={`rounded-2xl border p-3 sm:p-5 lg:p-6 shadow-2xs min-w-0 ${
              isSettled
                ? 'border-emerald-500/30 bg-emerald-500/5'
                : 'border-rose-500/30 bg-rose-500/5'
            }`}
          >
            <p className="text-[10px] sm:text-[13px] font-extrabold uppercase tracking-wider text-muted-foreground truncate">
              Balance Due
            </p>
            <div
              className={`mt-1.5 sm:mt-3 font-display text-xl sm:text-3xl 2xl:text-4xl font-black tabular-nums tracking-tight truncate ${
                isSettled ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}
              title={money(folio.balanceDue, currency)}
            >
              {money(folio.balanceDue, currency)}
            </div>
            <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-sm font-semibold text-muted-foreground truncate">
              {folio.paidTotal > 0 ? `Paid: ${money(folio.paidTotal, currency)}` : 'No payments collected yet'}
            </p>
          </div>
        </div>
      </div>

      {/* 2. Guided 4-Step Cashiering Order Bar */}
      <section aria-label="Cashiering Flow Steps" className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-foreground">
            How to Complete This Folio (Follow Steps 1 → 4)
          </p>
          <span className="text-xs font-semibold text-muted-foreground">
            {nextRecommendedStep === 2
              ? 'Next action: Collect pending balance in Step 2 below.'
              : nextRecommendedStep === 3
              ? 'Next action: Generate final GST Tax Invoice in Step 3 below.'
              : 'All settled & invoiced — ready to print receipt or check out guest.'}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Step 1 */}
          <button
            type="button"
            onClick={() => scrollToSection('step-charges')}
            className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
              hasIssuedInvoice
                ? 'border-border bg-muted/40'
                : 'border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Step 1</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  hasIssuedInvoice
                    ? 'bg-muted text-muted-foreground'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {hasIssuedInvoice ? 'Locked' : `${folio.items.length} items`}
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm font-extrabold text-foreground">Add Extra Charges</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Room service, F&amp;B, laundry, late fee</p>
          </button>

          {/* Step 2 */}
          <button
            type="button"
            onClick={() => scrollToSection('step-payment')}
            className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
              nextRecommendedStep === 2
                ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
                : 'border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Step 2</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  isSettled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-primary text-primary-foreground'
                }`}
              >
                {isSettled ? '✓ Settled' : 'Action Due'}
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm font-extrabold text-foreground">Collect Payment</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {isSettled ? `Paid ${money(folio.paidTotal, currency)}` : `Collect ${money(folio.balanceDue, currency)}`}
            </p>
          </button>

          {/* Step 3 */}
          <button
            type="button"
            onClick={() => scrollToSection('step-invoice')}
            className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
              nextRecommendedStep === 3
                ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
                : hasIssuedInvoice
                ? 'border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10'
                : 'border-border bg-muted/30 hover:bg-muted/50'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Step 3</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  hasIssuedInvoice
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : nextRecommendedStep === 3
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {hasIssuedInvoice ? '✓ Issued' : nextRecommendedStep === 3 ? 'Next Step' : 'Pending'}
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm font-extrabold text-foreground">Issue Tax Invoice</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {primaryInvoice ? primaryInvoice.invoiceNumber : 'Generate GST B2C / B2B IRN'}
            </p>
          </button>

          {/* Step 4 */}
          <button
            type="button"
            onClick={() => {
              if (!readOnly && nextRecommendedStep === 4 && reservation.status === 'checked_in') {
                setShowManageStay(true);
              } else {
                scrollToSection('step-settlement');
              }
            }}
            className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
              nextRecommendedStep === 4
                ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
                : 'border-border bg-muted/30 hover:bg-muted/50'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Step 4</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  reservation.status === 'checked_out'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : nextRecommendedStep === 4
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {reservation.status === 'checked_out' ? '✓ Departed' : nextRecommendedStep === 4 ? 'Ready' : 'Final Step'}
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm font-extrabold text-foreground">Print &amp; Check Out</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Share GST slip &amp; complete departure</p>
          </button>
        </div>
      </section>

      {/* 3. Itemized Charges Table */}
      <section aria-labelledby="folio-items-title" className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5 sm:px-6 bg-muted/30">
          <div>
            <h3 id="folio-items-title" className="font-display text-base sm:text-lg font-black text-foreground">
              Itemized Charges &amp; Indian GST Breakdown
            </h3>
            <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground font-medium">
              Includes statutory SAC codes (996311 accommodation, 996331 F&amp;B)
            </p>
          </div>
          <span className="rounded-full bg-card border border-border px-3 py-1 text-xs font-bold text-foreground shrink-0">
            {folio.items.length} {folio.items.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-border md:hidden">
          {folio.items.length === 0 ? (
            <div className="p-5 text-center text-xs text-muted-foreground">
              No itemized charges recorded yet. Use <strong className="text-foreground">Step 1 · Post New Charge</strong> below to add room extras, F&amp;B, or services.
            </div>
          ) : (
            folio.items.map((item) => (
              <div key={item.id} className="p-3.5 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground">{item.description}</p>
                    <p className="text-[11px] text-muted-foreground">
                      SAC <span className="font-mono font-semibold text-foreground">{item.hsnSac}</span> · {item.taxCategoryCode} · {item.quantity} × {money(item.unitPrice, currency)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-black text-foreground">
                    {money(item.lineTotal, currency)}
                  </span>
                </div>
                {(item.cgstAmount > 0 || item.sgstAmount > 0 || item.igstAmount > 0) && (
                  <p className="text-[11px] text-muted-foreground">
                    {item.igstAmount > 0
                      ? `IGST: ${money(item.igstAmount, currency)}`
                      : `CGST: ${money(item.cgstAmount, currency)} · SGST: ${money(item.sgstAmount, currency)}`}
                  </p>
                )}
              </div>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="border-b border-border bg-muted/50 font-black uppercase tracking-wider text-muted-foreground text-xs">
              <tr>
                <th className="px-5 py-3.5">Description</th>
                <th className="px-5 py-3.5">SAC / Category</th>
                <th className="px-5 py-3.5">Qty</th>
                <th className="px-5 py-3.5">Rate</th>
                <th className="px-5 py-3.5">CGST</th>
                <th className="px-5 py-3.5">SGST</th>
                <th className="px-5 py-3.5">IGST</th>
                <th className="px-5 py-3.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {folio.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-xs sm:text-sm text-muted-foreground">
                    No itemized charges recorded yet. Use <strong className="text-foreground">Step 1 · Post New Charge</strong> below to add room extras, F&amp;B, or services.
                  </td>
                </tr>
              ) : (
                folio.items.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3.5 font-bold text-foreground">{item.description}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      <span className="font-mono font-bold text-foreground">{item.hsnSac}</span> · {item.taxCategoryCode}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-foreground">{item.quantity}</td>
                    <td className="px-5 py-3.5 font-semibold text-foreground">{money(item.unitPrice, currency)}</td>
                    <td className="px-5 py-3.5 text-muted-foreground font-medium">
                      {item.cgstAmount > 0 ? money(item.cgstAmount, currency) : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground font-medium">
                      {item.sgstAmount > 0 ? money(item.sgstAmount, currency) : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground font-medium">
                      {item.igstAmount > 0 ? money(item.igstAmount, currency) : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-black text-foreground">
                      {money(item.lineTotal, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Step-by-Step Action Cards (Equal Height + Bottom-Aligned Buttons) */}
      {!readOnly && (
        <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3 items-stretch">
          {/* STEP 1: Add Charge */}
          <form
            id="step-charges"
            action={addFolioCharge}
            className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4"
          >
            <div className="space-y-4">
              <input type="hidden" name="folioId" value={folio.id} />
              <input type="hidden" name="reservationId" value={reservation.id} />

              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-foreground">
                    Step 1 · Charges
                  </span>
                  <h4 className="mt-1.5 text-base font-extrabold text-foreground">Post New Charge</h4>
                  <p className="text-xs text-muted-foreground">Add F&amp;B, Laundry, Minibar, or Extra Bed before invoicing</p>
                </div>
                {hasIssuedInvoice && (
                  <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                    Invoice Issued
                  </span>
                )}
              </div>

              {hasIssuedInvoice && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                  A tax invoice is already issued. Any new service charge may require a separate Debit Note.
                </div>
              )}

              {ancillaryServices.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    ⚡ Quick-Select Preset Charge (Rate Card)
                  </label>
                  <CustomDropdown
                    size="sm"
                    value={selectedPresetSvc}
                    onChange={(val) => {
                      setSelectedPresetSvc(val);
                      if (val === 'custom') return;
                      const svc = ancillaryServices.find((s) => s.id === val);
                      if (!svc) return;
                      const catMap: Record<string, string> = {
                        EXTRA_BED: 'ACCOMMODATION',
                        LAUNDRY: 'LAUNDRY',
                        SPA: 'SPA',
                        TRANSPORT: 'OTHER',
                        MINIBAR: 'FNB_ROOM_SERVICE',
                        MISC: 'OTHER',
                      };
                      setChargeCategory(catMap[svc.categoryCode] || 'OTHER');
                      setChargeDescription(svc.name);
                      setChargeUnitPrice(String(svc.defaultPrice));
                    }}
                    options={[
                      { value: 'custom', label: 'Custom Charge (Type Manually)' },
                      ...ancillaryServices.map((svc) => ({
                        value: svc.id,
                        label: `${svc.name} — ₹${Number(svc.defaultPrice).toLocaleString('en-IN')}`,
                      })),
                    ]}
                    aria-label="Quick-Select Service Charge"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">Service Category</label>
                <CustomDropdown
                  name="category"
                  value={chargeCategory}
                  onChange={setChargeCategory}
                  options={[
                    { value: 'ACCOMMODATION', label: 'Accommodation / Extra Bed (SAC 996311)' },
                    { value: 'FNB_ROOM_SERVICE', label: 'Room Service (SAC 996331 - 5% GST)' },
                    { value: 'FNB_REST', label: 'Restaurant Dining (SAC 996331 - 5% GST)' },
                    { value: 'LAUNDRY', label: 'Guest Laundry (SAC 9997 - 18% GST)' },
                    { value: 'SPA', label: 'Spa & Wellness (SAC 999721 - 18% GST)' },
                    { value: 'OTHER', label: 'Incidentals / Pickup / Other (18% GST)' },
                  ]}
                  aria-label="Service Category"
                />
              </div>

              <label className="block text-xs font-semibold text-foreground">
                Item Description
                <input
                  name="description"
                  required
                  value={chargeDescription}
                  onChange={(e) => setChargeDescription(e.target.value)}
                  placeholder="e.g. Extra Bed or Club Sandwich"
                  className={`${inputCls} mt-1.5`}
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-foreground">
                  Quantity
                  <input
                    name="quantity"
                    type="number"
                    step="1"
                    min="1"
                    max="100"
                    defaultValue="1"
                    required
                    className={`${inputCls} mt-1.5`}
                  />
                </label>
                <label className="block text-xs font-semibold text-foreground">
                  Unit Price (₹)
                  <input
                    name="unitPrice"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={chargeUnitPrice}
                    onChange={(e) => setChargeUnitPrice(e.target.value)}
                    placeholder="0.00"
                    className={`${inputCls} mt-1.5`}
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                <input name="isInterstate" type="checkbox" className="h-4 w-4 accent-primary rounded" />
                <span>Inter-state guest (apply IGST instead of CGST + SGST)</span>
              </label>
            </div>

            <FormSubmit className={`${btnCls} w-full`} pendingLabel="Posting charge…">
              + Post Charge to Folio
            </FormSubmit>
          </form>

          {/* STEP 2: Collect Payment */}
          <form
            id="step-payment"
            action={collectFolioPayment}
            className={`flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-xs space-y-4 ${
              nextRecommendedStep === 2 ? 'border-primary ring-2 ring-primary/20' : 'border-border'
            }`}
          >
            <div className="space-y-4">
              <input type="hidden" name="folioId" value={folio.id} />
              <input type="hidden" name="reservationId" value={reservation.id} />

              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                      nextRecommendedStep === 2
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground'
                    }`}
                  >
                    Step 2 · Settlement
                  </span>
                  <h4 className="mt-1.5 text-base font-extrabold text-foreground">Collect Payment</h4>
                  <p className="text-xs text-muted-foreground">UPI, POS Card Terminal, Cash, Bank Transfer, or City Ledger</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                    isSettled
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {isSettled ? '✓ Paid in Full' : `Due: ${money(folio.balanceDue, currency)}`}
                </span>
              </div>

              {isSettled && !allowExtraDeposit ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white text-xs font-black">
                        ✓
                      </span>
                      <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
                        {overpaymentAmount > 0 ? 'Paid in Full (+ Excess Cash Refundable)' : 'Balance Completely Settled'}
                      </p>
                    </div>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                      {money(folio.paidTotal, currency)} has already been collected against {money(folio.total, currency)} billed.{' '}
                      {!hasIssuedInvoice
                        ? 'Proceed to Step 3 to generate the final GST Tax Invoice.'
                        : 'Proceed to Print Receipt or Check Out.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentAmount(500);
                          setAllowExtraDeposit(true);
                        }}
                        className={`${btnGhostCls} min-h-[36px] px-3 py-1.5 text-xs`}
                      >
                        + Collect Additional Advance / Deposit
                      </button>
                      {(overpaymentAmount > 0 || (canDiscretionaryRefund && folio.paidTotal > 0)) && !readOnly && (
                        <button
                          type="button"
                          onClick={() => openRefundModal(overpaymentAmount > 0 ? overpaymentAmount : folio.paidTotal)}
                          className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                        >
                          ↩️ {overpaymentAmount > 0 ? `Return Extra Cash (${money(overpaymentAmount, currency)})` : 'Issue Refund / Return Cash'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Incoming Standalone QR / Soundbox Webhook Receipts */}
                  <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-foreground">
                        🔊 Incoming QR Box / Machine Receipts ({unclaimedReceipts.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleSimulateQrDrop()}
                        className="rounded-lg border border-border bg-card px-2 py-1 text-[10px] font-bold text-foreground hover:bg-muted cursor-pointer"
                        title="Test a payment arriving on a standalone Counter QR Box"
                      >
                        + Test QR Drop
                      </button>
                    </div>
                    {unclaimedReceipts.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        Payments made on standalone QR boxes appear here for 1-click apply to this room.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {unclaimedReceipts.map((rec) => (
                          <div key={rec.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-2 text-[11px]">
                            <div className="min-w-0">
                              <p className="font-bold text-foreground">
                                {money(rec.amount, currency)} · <span className="uppercase">{rec.provider}</span>
                              </p>
                              <p className="text-[10px] text-muted-foreground truncate">
                                {rec.payerName || 'Guest'} · UTR {rec.utrOrRrn || '—'}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={receiptActionBusy}
                                onClick={() => void handleClaimUnclaimed(rec.id)}
                                className="rounded-md bg-primary px-2 py-1 text-[10px] font-bold text-primary-foreground cursor-pointer"
                              >
                                Apply
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDismissUnclaimed(rec.id)}
                                className="rounded-md border border-border px-1.5 py-1 text-[10px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                                title="Ignore receipt"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Toggle: Single Tender vs Multi-Mode Split */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2 text-xs">
                    <span className="font-bold text-foreground">
                      {splitMode ? 'Multi-Mode / Multi-Payer Split' : 'Single Payment Tender'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitError(null);
                        setSplitMode((v) => !v);
                      }}
                      className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-muted cursor-pointer"
                    >
                      {splitMode ? 'Switch to Single Mode' : 'Split QR + Cash / Card'}
                    </button>
                  </div>

                  {splitError && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      {splitError}
                    </div>
                  )}

                  {splitMode ? (
                    <div className="space-y-2.5">
                      {splitTenders.map((t, idx) => {
                        const rowCheck = validateCashCompliance(t.method, Number(t.amount), t.panNumber);
                        return (
                        <div key={idx} className="space-y-2 rounded-xl border border-border bg-muted/20 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-foreground">Tender #{idx + 1}</span>
                            {splitTenders.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setSplitTenders((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-[11px] font-bold text-rose-600 cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="min-w-0">
                              <CustomDropdown
                                size="sm"
                                value={t.method}
                                onChange={(val) =>
                                  setSplitTenders((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, method: val as any } : r)),
                                  )
                                }
                                options={[
                                  { value: 'qr_box', label: 'Counter QR / Soundbox' },
                                  { value: 'upi', label: 'Dynamic UPI QR' },
                                  { value: 'pos_machine', label: 'POS EDC Machine' },
                                  { value: 'cash', label: 'Cash (INR)' },
                                  { value: 'card', label: 'Card Slip' },
                                  { value: 'bank_transfer', label: 'NEFT / RTGS' },
                                ]}
                              />
                            </div>
                            <div className="min-w-0">
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                data-error-managed="true"
                                aria-invalid={Boolean(rowCheck.amountError)}
                                value={t.amount}
                                onChange={(e) =>
                                  setSplitTenders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, amount: parseFloat(e.target.value) || 0 } : r,
                                    ),
                                  )
                                }
                                placeholder="Amount ₹"
                                className={inputCls}
                              />
                              <FieldError message={rowCheck.amountError} />
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={t.payerName ?? ''}
                              onChange={(e) =>
                                setSplitTenders((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, payerName: e.target.value } : r)),
                                )
                              }
                              placeholder="Payer Name (Optional)"
                              className={inputCls}
                            />
                            <input
                              type="text"
                              value={t.reference ?? ''}
                              onChange={(e) =>
                                setSplitTenders((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, reference: e.target.value } : r)),
                                )
                              }
                              placeholder={t.method === 'cash' && t.amount > 50000 ? 'PAN (enter below)' : 'UTR / Ref'}
                              className={inputCls}
                            />
                          </div>
                          {t.method === 'cash' && t.amount > 50000 && (
                            <div className="min-w-0">
                              <input
                                type="text"
                                maxLength={10}
                                data-error-managed="true"
                                aria-invalid={Boolean(rowCheck.panError)}
                                value={t.panNumber ?? ''}
                                onChange={(e) =>
                                  setSplitTenders((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, panNumber: e.target.value.toUpperCase() } : r,
                                    ),
                                  )
                                }
                                placeholder="PAN Number (Required > ₹50k) *"
                                className={`${inputCls} uppercase font-mono`}
                              />
                              <FieldError message={rowCheck.panError} />
                            </div>
                          )}
                        </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => {
                          const used = splitTenders.reduce((s, r) => s + (Number(r.amount) || 0), 0);
                          const left = Math.max(0, Math.round((folio.balanceDue - used) * 100) / 100);
                          setSplitTenders((prev) => [...prev, { method: 'cash', amount: left, payerName: '', reference: '' }]);
                        }}
                        className={`${btnGhostCls} w-full min-h-[36px] text-xs`}
                      >
                        + Add Another Payment Mode / Payer
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-foreground mb-1.5">Payment Method</label>
                        <CustomDropdown
                          name="method"
                          value={paymentMethod}
                          onChange={(val) => setPaymentMethod(val)}
                          options={[
                            { value: 'cash', label: 'Cash (INR)' },
                            { value: 'qr_box', label: 'Counter QR Box / Soundbox' },
                            { value: 'upi', label: 'UPI Dynamic QR / VPA' },
                            { value: 'pos_machine', label: 'POS Machine (EDC Terminal - Card/UPI)' },
                            { value: 'card', label: 'Credit / Debit Card (Manual)' },
                            { value: 'bank_transfer', label: 'NEFT / RTGS Bank Transfer' },
                            { value: 'corporate_ledger', label: 'Corporate Direct Billing (City Ledger)' },
                          ]}
                          aria-label="Payment Method"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="text-xs font-semibold text-foreground">Amount (₹)</label>
                          {allowExtraDeposit && (
                            <button
                              type="button"
                              onClick={() => {
                                setAllowExtraDeposit(false);
                                setPaymentAmount(0);
                              }}
                              className="text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              Cancel Extra Deposit
                            </button>
                          )}
                        </div>
                        <input
                          name="amount"
                          type="number"
                          step="0.01"
                          min="0.01"
                          data-error-managed={singlePaymentAmountErr ? 'true' : undefined}
                          aria-invalid={Boolean(singlePaymentAmountErr)}
                          value={paymentAmount}
                          onChange={(e) => setPaymentAmount(parseFloat(e.target.value) || 0)}
                          required
                          className={inputCls}
                        />
                        <FieldError message={singlePaymentAmountErr} />
                      </div>

                      {folio.balanceDue > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-muted-foreground font-semibold mr-0.5">Quick Fill:</span>
                          <button
                            type="button"
                            onClick={() => setPaymentAmount(folio.balanceDue)}
                            className="rounded-lg border border-border bg-muted px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted/80 cursor-pointer"
                          >
                            Full ({money(folio.balanceDue, currency)})
                          </button>
                          {folio.balanceDue > 1000 && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPaymentAmount(Math.round(folio.balanceDue / 2))}
                                className="rounded-lg border border-border bg-muted px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted/80 cursor-pointer"
                              >
                                50% ({money(Math.round(folio.balanceDue / 2), currency)})
                              </button>
                              <button
                                type="button"
                                onClick={() => setPaymentAmount(Math.min(49999, folio.balanceDue))}
                                className="rounded-lg border border-border bg-muted px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted/80 cursor-pointer"
                              >
                                Max Non-PAN Cash (₹49,999)
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {paymentMethod === 'pos_machine' && (
                        <PosMachineCard
                          amount={paymentAmount}
                          currency={currency}
                          folioId={folio.id}
                          reservationId={reservation.id}
                          terminals={folioData.posTerminals || []}
                          onSetReference={(ref) => setReference(ref)}
                          onOpenManageTerminals={() => setShowPosModal(true)}
                        />
                      )}

                      {paymentMethod === 'upi' && (
                        <UpiQrCard
                          amount={paymentAmount}
                          currency={currency}
                          hotelName={propertyUpi?.propertyName || folioData.property?.name || 'Hotel Operations'}
                          roomNumber={reservation.roomNumber}
                          guestName={reservation.guestName}
                          folioId={folio.id}
                          upiId={propertyUpi?.upiId ?? folioData.property?.upiId}
                          upiMerchantName={propertyUpi?.upiMerchantName ?? folioData.property?.upiMerchantName}
                          isOwner={userRole === 'owner'}
                          onOpenUpiSettings={() => setShowUpiModal(true)}
                          onSimulatePaid={(utr) => setReference(utr)}
                        />
                      )}

                      {paymentMethod === 'qr_box' && (
                        <div className="rounded-xl border border-teal-500/30 bg-teal-500/10 p-3 text-xs text-teal-900 dark:text-teal-200 space-y-1">
                          <p className="font-bold">Counter QR Box / Soundbox Mode</p>
                          <p>
                            Ask guest to pay {money(paymentAmount, currency)} on your counter QR/Soundbox. Once confirmed, record it here — any remaining balance can immediately be collected via Cash or Card.
                          </p>
                        </div>
                      )}

                      {paymentMethod === 'cash' && (
                        <div className="space-y-2.5">
                          <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-[11px] font-bold text-foreground">
                                Cash Tendered by Guest (Change Helper)
                              </label>
                              <span className="text-[10px] text-muted-foreground">Optional</span>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={cashTendered}
                              onChange={(e) => setCashTendered(e.target.value)}
                              placeholder={`e.g. ${(Math.ceil((paymentAmount || 0) / 500) * 500) || 2000}`}
                              className={inputCls}
                            />
                            {(() => {
                              const given = parseFloat(cashTendered) || 0;
                              const change = Math.round((given - (paymentAmount || 0)) * 100) / 100;
                              if (given > 0 && change > 0) {
                                return (
                                  <div className="flex items-center justify-between rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs">
                                    <span className="font-bold text-emerald-800 dark:text-emerald-200">
                                      💵 Give Back Change to Guest:
                                    </span>
                                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-300">
                                      {money(change, currency)}
                                    </span>
                                  </div>
                                );
                              }
                              return null;
                            })()}
                            <p className="text-[10px] text-muted-foreground">
                              Net cash added to Front Desk Drawer: <strong className="font-mono">{money(paymentAmount, currency)}</strong>
                            </p>
                          </div>

                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-5 text-amber-900 dark:text-amber-200 space-y-1">
                            <p className="font-bold">Statutory Cash Limits (India):</p>
                            <p>• Max single cash receipt is ₹1,99,999 (Sec 269ST). ₹2L+ must use UPI/Card.</p>
                            <p>• Cash &gt; ₹50,000 requires PAN card number (Rule 114B).</p>
                            {paymentAmount >= 200000 && (
                              <p className="mt-1 rounded-lg border border-rose-500/40 bg-rose-500/15 p-2 text-xs font-bold text-rose-700 dark:text-rose-200">
                                Section 269ST Block: Split ₹2L+ into Cash (&lt; ₹2L) and UPI/Card.
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {paymentMethod === 'cash' && paymentAmount > 50000 && (
                        <label className="block text-xs font-semibold text-rose-600 dark:text-rose-400">
                          Guest PAN Card Number <span className="font-bold">*</span>
                          <input
                            name="panNumber"
                            required
                            maxLength={10}
                            placeholder="e.g. ABCDE1234F"
                            className={`${inputCls} mt-1.5 uppercase font-mono`}
                          />
                        </label>
                      )}

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-foreground">
                          Paid By (If not guest)
                          <input
                            name="payerName"
                            value={payerName}
                            onChange={(e) => setPayerName(e.target.value)}
                            placeholder="e.g. Father / Host"
                            className={`${inputCls} mt-1.5 text-xs`}
                          />
                        </label>
                        <label className="block text-xs font-semibold text-foreground">
                          UTR / Reference ID
                          <input
                            name="reference"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="Optional if Cash / Box"
                            className={`${inputCls} mt-1.5 font-mono text-xs`}
                          />
                        </label>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            {(!isSettled || allowExtraDeposit) && (
              splitMode ? (
                <button
                  type="button"
                  disabled={splitSaving || splitTenders.reduce((s, r) => s + (Number(r.amount) || 0), 0) <= 0}
                  onClick={() => void handleSubmitSplit()}
                  className={`${btnCls} w-full`}
                >
                  {splitSaving
                    ? 'Collecting Split Payment…'
                    : `Collect Split ${money(
                        splitTenders.reduce((s, r) => s + (Number(r.amount) || 0), 0),
                        currency,
                      )}`}
                </button>
              ) : (
                <FormSubmit
                  disabled={(paymentMethod === 'cash' && paymentAmount >= 200000) || paymentAmount <= 0}
                  className={`${btnCls} w-full`}
                  pendingLabel="Recording payment…"
                >
                  {paymentMethod === 'cash' && paymentAmount >= 200000
                    ? 'Blocked by Sec 269ST (₹2L+ Cash)'
                    : `Collect ${money(paymentAmount, currency)}`}
                </FormSubmit>
              )
            )}
          </form>

          {/* STEP 3: Issue GST Tax Invoice */}
          <form
            id="step-invoice"
            action={issueInvoice}
            className={`flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-xs space-y-4 ${
              nextRecommendedStep === 3 ? 'border-primary ring-2 ring-primary/20' : 'border-border'
            }`}
          >
            <div className="space-y-4">
              <input type="hidden" name="folioId" value={folio.id} />
              <input type="hidden" name="reservationId" value={reservation.id} />

              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                      nextRecommendedStep === 3
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground'
                    }`}
                  >
                    Step 3 · Tax Invoice
                  </span>
                  <h4 className="mt-1.5 text-base font-extrabold text-foreground">Issue GST Tax Invoice</h4>
                  <p className="text-xs text-muted-foreground">Generate final statutory invoice &amp; 64-char IRN after charges</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                    hasIssuedInvoice
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : nextRecommendedStep === 3
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {hasIssuedInvoice ? '✓ Issued' : nextRecommendedStep === 3 ? 'Next Step' : 'When Ready'}
                </span>
              </div>

              {hasIssuedInvoice && primaryInvoice && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                  <p className="font-bold">Invoice {primaryInvoice.invoiceNumber} Issued</p>
                  <p className="text-[11px]">Print or send on WhatsApp from Step 4 below, or issue a Credit / Debit Note if adjusting tax.</p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">Invoice Category</label>
                <CustomDropdown
                  name="invoiceType"
                  value={invoiceType}
                  onChange={(val) => setInvoiceType(val as 'B2C' | 'B2B' | 'CREDIT_NOTE' | 'DEBIT_NOTE')}
                  options={[
                    { value: 'B2C', label: 'B2C (Individual Guest)' },
                    { value: 'B2B', label: 'B2B (Corporate / Company GSTIN)' },
                    { value: 'CREDIT_NOTE', label: 'Credit Note (Refund / Sec 34)' },
                    { value: 'DEBIT_NOTE', label: 'Debit Note (Post-Invoice Charge)' },
                  ]}
                  aria-label="Invoice Category"
                />
              </div>

              {invoiceType === 'B2B' && (
                <>
                  <label className="block text-xs font-semibold text-foreground">
                    Company GSTIN (15 characters) <span className="text-rose-600 dark:text-rose-400">*</span>
                    <input
                      name="guestGstin"
                      required
                      maxLength={15}
                      placeholder="e.g. 27AAAAA0000A1Z5"
                      className={`${inputCls} mt-1.5 uppercase font-mono`}
                    />
                  </label>
                  <label className="block text-xs font-semibold text-foreground">
                    Company Legal Name <span className="text-rose-600 dark:text-rose-400">*</span>
                    <input
                      name="guestCompanyName"
                      required
                      placeholder="e.g. Tata Consultancy Services Ltd"
                      className={`${inputCls} mt-1.5`}
                    />
                  </label>
                </>
              )}

              <label className="block text-xs font-semibold text-foreground">
                Place of Supply (State Code)
                <input
                  name="placeOfSupplyStateCode"
                  defaultValue="27"
                  maxLength={2}
                  pattern="(0[1-9]|[12][0-9]|3[0-8])"
                  title="Enter a 2-digit Indian GST state code between 01 and 38"
                  className={`${inputCls} mt-1.5 font-mono`}
                />
                <span className="mt-1 block text-[11px] text-muted-foreground">27 = Maharashtra, 29 = Karnataka, 07 = Delhi</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                <input name="isInterstate" type="checkbox" className="h-4 w-4 accent-primary rounded" />
                <span>Inter-state billing (IGST)</span>
              </label>
            </div>

            <FormSubmit className={`${btnCls} w-full`} pendingLabel="Issuing GST invoice…">
              Generate Tax Invoice &amp; IRN
            </FormSubmit>
          </form>
        </div>
      )}

      {/* 5. Step 4: Payment History, Issued Invoices & Print/Share */}
      <div id="step-settlement" className="grid gap-5 md:grid-cols-2">
        {/* Payments History */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2.5">
            <h4 className="text-sm font-extrabold text-foreground">Payment History</h4>
            <span className="text-xs font-bold text-muted-foreground">
              {folio.payments.length} {folio.payments.length === 1 ? 'receipt' : 'receipts'}
            </span>
          </div>

          {folio.payments.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">No payments recorded for this folio yet. Use Step 2 above to collect payment.</p>
          ) : (
            <div className="divide-y divide-border">
              {folio.payments.map((p) => {
                const isRefund = p.amount < 0 || p.transactionType === 'refund';
                return (
                <div key={p.id} className="py-3 flex items-center justify-between text-xs gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isRefund && (
                        <span className="inline-flex items-center rounded bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 text-[10px] font-black uppercase text-rose-700 dark:text-rose-300">
                          ↩️ Refund Paid Out
                        </span>
                      )}
                      {p.method === 'pos_machine' ? (
                        <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 border border-indigo-500/30 px-1.5 py-0.5 text-[10px] font-black uppercase text-indigo-700 dark:text-indigo-300">
                          <span>💳</span> POS Machine
                        </span>
                      ) : (
                        <span className="font-bold uppercase text-foreground">{p.method.replace('_', ' ')}</span>
                      )}
                      {p.cardBrand && (
                        <span className="font-bold text-[11px] text-foreground">
                          {p.cardBrand} {p.cardLastFour ? `(**** ${p.cardLastFour})` : ''}
                        </span>
                      )}
                      {p.payerName && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                          {isRefund ? 'Refunded to:' : 'Paid by:'} {p.payerName}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">{formatDateTime(p.createdAt)}</p>
                    {p.bankRrn && (
                      <p className="font-mono text-[11px] text-muted-foreground">
                        Bank RRN: <span className="font-bold text-foreground">{p.bankRrn}</span>
                        {p.authCode ? ` · Auth: ${p.authCode}` : ''}
                      </p>
                    )}
                    {p.panNumber && <p className="font-mono text-[11px] text-rose-600 dark:text-rose-400">PAN: {p.panNumber}</p>}
                    {p.notes && isRefund && <p className="text-[11px] text-rose-700 dark:text-rose-300">{p.notes}</p>}
                    {p.reference && !p.bankRrn && <p className="text-[11px] text-muted-foreground truncate">Ref: {p.reference}</p>}

                    {p.posSlipData && (
                      <button
                        type="button"
                        onClick={() => setViewingSlip(p.posSlipData)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer pt-0.5"
                      >
                        <span>🧾 View POS Charge Slip</span>
                      </button>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-mono font-bold text-sm ${isRefund ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {money(p.amount, currency)}
                    </p>
                    <span className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      isRefund
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}>
                      {isRefund ? 'refunded out' : p.status}
                    </span>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Issued Tax Invoices */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2.5">
            <h4 className="text-sm font-extrabold text-foreground">Step 4 · Statutory GST Invoices Issued</h4>
            <span className="text-xs font-bold text-muted-foreground">
              {folio.invoices.length} {folio.invoices.length === 1 ? 'invoice' : 'invoices'}
            </span>
          </div>

          {folio.invoices.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">
              No tax invoice generated yet. Once charges and payments look right, use <strong className="text-foreground">Step 3</strong> above to issue one.
            </p>
          ) : (
            <div className="space-y-3">
              {folio.invoices.map((inv) => (
                <div key={inv.id} className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-foreground">{inv.invoiceNumber}</span>
                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                      {inv.invoiceType}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground text-xs">
                    <span>FY: {inv.financialYear}</span>
                    <span className="font-mono font-extrabold text-foreground">{money(inv.grandTotal, currency)}</span>
                  </div>
                  {inv.irnHash && (
                    <p className="truncate font-mono text-[10px] text-muted-foreground" title={inv.irnHash}>
                      IRN: {inv.irnHash}
                    </p>
                  )}
                  {inv.signedQrCode && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                      <span>✓ E-Invoice Signed QR Ready</span>
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-border flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedInvoiceForPrint(inv);
                          setShowPrintModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-500/15 border border-teal-500/30 px-2.5 py-1.5 text-xs font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-500/25 transition-all cursor-pointer"
                      >
                        <span>🖨️ Print Slip</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedInvoiceForWhatsApp(inv)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-all cursor-pointer"
                      >
                        <span>💬 WhatsApp</span>
                      </button>
                    </div>
                    <span className="text-[11px] text-muted-foreground font-medium">Statutory Tax Invoice</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* WhatsApp Invoice Dispatch Modal */}
      {selectedInvoiceForWhatsApp && (
        <WhatsAppInvoiceModal
          isOpen={true}
          onClose={() => setSelectedInvoiceForWhatsApp(null)}
          guestName={reservation.guestName}
          guestPhone={reservation.guestPhone}
          hotelName="Hotel Operations"
          roomNumber={reservation.roomNumber}
          invoiceNumber={selectedInvoiceForWhatsApp.invoiceNumber}
          amount={selectedInvoiceForWhatsApp.grandTotal}
        />
      )}

      {/* WhatsApp Pre-Check-in Modal */}
      {showPreCheckinModal && (
        <WhatsAppInvoiceModal
          isOpen={true}
          onClose={() => setShowPreCheckinModal(false)}
          guestName={reservation.guestName}
          guestPhone={reservation.guestPhone}
          hotelName="Hotel Operations"
          roomNumber={reservation.roomNumber}
          amount={folio.total}
        />
      )}

      {/* Owner-Only UPI Receiver Settings Modal */}
      <UpiSettingsModal
        isOpen={showUpiModal}
        onClose={() => setShowUpiModal(false)}
        currentUpiId={propertyUpi?.upiId ?? folioData.property?.upiId ?? ''}
        currentMerchantName={propertyUpi?.upiMerchantName ?? folioData.property?.upiMerchantName ?? propertyUpi?.propertyName ?? ''}
        propertyName={propertyUpi?.propertyName || folioData.property?.name || 'Hotel'}
        reservationId={reservation.id}
        isOwner={userRole === 'owner'}
      />

      {/* POS EDC Machines Management Modal */}
      {showPosModal && (
        <PosTerminalsModal
          terminals={folioData.posTerminals || []}
          isOwnerOrManager={userRole === 'owner' || userRole === 'manager'}
          reservationId={reservation.id}
          webhookUrl={webhookEndpointUrl}
          onClose={() => setShowPosModal(false)}
        />
      )}

      {/* Front Desk 80mm / 58mm / A4 Thermal Receipt Print Modal */}
      {showPrintModal && (
        <FolioPrintModal
          folioData={folioData}
          currency={currency}
          selectedInvoice={selectedInvoiceForPrint}
          onClose={() => {
            setShowPrintModal(false);
            setSelectedInvoiceForPrint(null);
          }}
        />
      )}

      {/* POS EDC Charge Slip Modal */}
      {viewingSlip && (
        <PosSlipModal slip={viewingSlip} onClose={() => setViewingSlip(null)} />
      )}

      {/* Stay Edit, Room Shift & Desk Operations Modal */}
      <StayManageModal
        reservationId={reservation.id}
        isOpen={showManageStay}
        onClose={() => setShowManageStay(false)}
        currency={currency}
        readOnly={readOnly}
        userRole={userRole}
        initialTab={manageStayTab}
        onChanged={() => router.refresh()}
      />

      {/* Return Extra Cash / Guest Refund Modal */}
      {showRefundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-foreground">↩️ Return Extra Cash / Issue Refund</h3>
                <p className="text-[11px] text-muted-foreground">
                  Deducts cash from Front Desk Cash Drawer (1010) &amp; posts Guest Ledger GL adjustment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRefundModal(false)}
                className="text-muted-foreground hover:text-foreground font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            {overpaymentAmount > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                Guest overpaid by <strong className="font-mono">{money(overpaymentAmount, currency)}</strong> (Paid{' '}
                {money(folio.paidTotal, currency)} vs Billed {money(folio.total, currency)}).
              </div>
            )}
            {refundError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                ⚠️ {refundError}
              </div>
            )}
            <form onSubmit={handleSubmitRefund} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Refund Mode *</label>
                <CustomDropdown
                  value={refundMethod}
                  onChange={(v) => setRefundMethod(v as 'cash' | 'upi' | 'bank_transfer' | 'card')}
                  options={[
                    { value: 'cash', label: 'Cash Returned from Front Desk Drawer (1010)' },
                    { value: 'upi', label: 'UPI Refund from Bank Account (1020)' },
                    { value: 'bank_transfer', label: 'NEFT / Bank Transfer Refund (1020)' },
                    { value: 'card', label: 'Card Reversal (1020)' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Amount to Return ({currency}) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  data-error-managed="true"
                  aria-invalid={Boolean(liveRefundAmtErr)}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className={inputCls}
                />
                <FieldError message={liveRefundAmtErr} />
              </div>
              <div>
                <label className="block font-bold mb-1">Reason *</label>
                <input
                  type="text"
                  required
                  data-error-managed="true"
                  aria-invalid={Boolean(liveRefundReasonErr)}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Early checkout / excess cash advance returned"
                  className={inputCls}
                />
                <FieldError message={liveRefundReasonErr} />
              </div>
              <div>
                <label className="block font-bold mb-1">Reference / Slip (Optional)</label>
                <input
                  type="text"
                  value={refundRef}
                  onChange={(e) => setRefundRef(e.target.value)}
                  placeholder="Optional UTR or cash voucher ref"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowRefundModal(false)}
                  className={`${btnGhostCls} px-4 py-2 text-xs`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundSaving}
                  className={`${btnCls} px-4 py-2 text-xs disabled:opacity-50`}
                >
                  {refundSaving ? 'Processing…' : 'Confirm Cash Return / Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function money(amount: number | null | undefined, currency = 'INR') {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    maximumFractionDigits: 2,
  }).format(safe);
}
