'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Banner, btnCls, btnGhostCls, CustomDropdown, inputCls, selectCls } from '@/components/ui';
import {
  claimBankEntryAction,
  createSellerAction,
  importBankStatementAction,
  markCommissionPaidAction,
  onboardHotelAction,
  recordOfflinePaymentAction,
  rejectInvoiceAction,
  rejectOnboardingRequestAction,
  updateSellerAction,
  updateTenantPlanAction,
  updateTenantStatusAction,
  verifyInvoiceAction,
} from './actions';

function readProofImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a PNG, JPEG, or WebP image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1200;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export interface PlatformTenantDto {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  contactEmail: string | null;
  contactPhone: string | null;
  churnReason: string | null;
  churnedAt: string | null;
  createdAt: string;
  planKey: string;
  monthlyFee: number;
  subStatus: 'active' | 'trialing' | 'past_due' | 'canceled';
  propertiesCount: number;
  totalRooms: number;
  totalStaff: number;
  lifetimeRevenue: number;
  ownerName?: string;
  ownerEmail?: string;
  onboardedBySellerId?: string | null;
  onboardedByName?: string | null;
}

export interface OnboardingRequestDto {
  id: string;
  hotelName: string;
  requestedSlug: string;
  ownerName: string;
  ownerEmail: string;
  contactPhone: string;
  city: string | null;
  planKey: string;
  billingCycle: string;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface PlatformSellerDto {
  id: string;
  userId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  accountMode: 'dedicated' | 'shared_roster' | 'shared_login';
  canAutoMarkPaid: boolean;
  commissionType: 'percent' | 'flat';
  commissionValue: number;
  renewalCommissionPercent: number;
  isActive: boolean;
  createdAt: string;
  hotelsCount: number;
  totalRevenueCollected: number;
  commissionEarned: number;
  commissionPaid: number;
}

export interface PlatformInvoiceQueueDto {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  invoiceNumber: string;
  planKey: string;
  amount: number;
  status: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  paidAt: string | null;
  paymentMethod: string | null;
  referenceNumber: string | null;
  notes: string | null;
  payerNotes: string | null;
  proofImageData: string | null;
  soldBySellerId: string | null;
  soldByName: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  verificationSource?: string | null;
  cashHandoverStatus?: string | null;
  bankMatchedEntryId?: string | null;
  createdAt: string;
}

export interface BankStatementEntryDto {
  id: string;
  txnDate: string | null;
  utrNumber: string;
  narration: string;
  creditAmount: number;
  matchedInvoiceId: string | null;
  matchedInvoiceNumber: string | null;
  claimedTenantId: string | null;
  claimedTenantName: string | null;
  batchLabel: string | null;
  createdAt: string;
}

export interface PlatformCommissionDto {
  id: string;
  sellerId: string;
  sellerName: string;
  tenantId: string;
  tenantName: string;
  invoiceId: string;
  invoiceNumber: string;
  collectedAmount: number;
  commissionType: 'percent' | 'flat';
  commissionRate: number;
  commissionAmount: number;
  status: 'earned' | 'paid' | 'void';
  payoutReference: string | null;
  payoutNotes: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PlatformActorContext {
  isMasterFounder: boolean;
  isSharedLogin: boolean;
  canAutoMarkPaid: boolean;
  sellerId: string | null;
  sellerName: string | null;
  userName: string;
  userEmail: string;
}

export interface PlatformOverviewDto {
  actor?: PlatformActorContext;
  metrics: {
    mrr: number;
    arr: number;
    lifetimeRevenue: number;
    activeTenantsCount: number;
    activePropertiesCount: number;
    totalRoomsPowered: number;
    churnedCount: number;
    pastDueCount: number;
    churnRate: number;
    pendingRequestsCount?: number;
    pendingProofsCount?: number;
    commissionOwedTotal?: number;
  };
  tenants: PlatformTenantDto[];
  onboardingRequests?: OnboardingRequestDto[];
  sellers?: PlatformSellerDto[];
  pendingInvoices?: PlatformInvoiceQueueDto[];
  recentPaidInvoices?: PlatformInvoiceQueueDto[];
  commissions?: PlatformCommissionDto[];
  bankEntries?: BankStatementEntryDto[];
  pendingMigrations?: string[];
  timeline: {
    month: string;
    label: string;
    totalAmount: number;
    invoicesCount: number;
  }[];
  planTiers: any[];
}

export function PlatformAdminView({
  data,
  currentEmail,
  error: initialError,
  ok: initialOk,
}: {
  data: PlatformOverviewDto;
  currentEmail: string;
  error?: string;
  ok?: string;
}) {
  const [mainSection, setMainSection] = useState<'hotels' | 'proofs' | 'sellers' | 'receipts'>('hotels');
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'past_due' | 'churned'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [localFeedback, setLocalFeedback] = useState<{ error?: string; ok?: string } | null>(null);

  // Form state for new onboarding
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+91 ');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerPassword, setNewOwnerPassword] = useState('');
  const [newPlan, setNewPlan] = useState<'starter' | 'growth' | 'enterprise'>('growth');
  const [newBillingStatus, setNewBillingStatus] = useState<'paid' | 'trialing' | 'pending_payment'>('paid');
  const [newBillingCycle, setNewBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [newTrialDays, setNewTrialDays] = useState(14);
  const [newPaymentMethod, setNewPaymentMethod] = useState<
    'offline_upi' | 'offline_cash' | 'offline_bank_transfer' | 'offline_cheque'
  >('offline_upi');
  const [newAmountPaid, setNewAmountPaid] = useState('');
  const [newRefNumber, setNewRefNumber] = useState('');
  const [newPaymentNotes, setNewPaymentNotes] = useState('');
  const [newProofImage, setNewProofImage] = useState('');
  const [newProofFileName, setNewProofFileName] = useState('');
  const [newSellerId, setNewSellerId] = useState('');
  const [newRequestId, setNewRequestId] = useState('');
  const [initialFloors, setInitialFloors] = useState(3);
  const [roomsPerFloor, setRoomsPerFloor] = useState(4);
  const [seedRooms, setSeedRooms] = useState(true);

  // Offline / Face-to-Face payment modal state for existing tenants
  const [payTenant, setPayTenant] = useState<PlatformTenantDto | null>(null);
  const [payPlan, setPayPlan] = useState<'starter' | 'growth' | 'enterprise'>('growth');
  const [payCycle, setPayCycle] = useState<'monthly' | 'annual'>('monthly');
  const [payMethod, setPayMethod] = useState<
    'offline_upi' | 'offline_cash' | 'offline_bank_transfer' | 'offline_cheque'
  >('offline_upi');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payProofImage, setPayProofImage] = useState('');
  const [payProofFileName, setPayProofFileName] = useState('');
  const [paySellerId, setPaySellerId] = useState('');

  // Proof viewer & verification modal state
  const [inspectInvoice, setInspectInvoice] = useState<PlatformInvoiceQueueDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Seller creation modal & commission payout modal state
  const [isSellerModalOpen, setIsSellerModalOpen] = useState(false);
  const [sName, setSName] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sMode, setSMode] = useState<'dedicated' | 'shared_roster' | 'shared_login'>('dedicated');
  const [sAutoPaid, setSAutoPaid] = useState(false);
  const [sCommType, setSCommType] = useState<'percent' | 'flat'>('percent');
  const [sCommVal, setSCommVal] = useState('10');
  const [sRenewalPct, setSRenewalPct] = useState('0');
  const [sPassword, setSPassword] = useState('');

  const [payoutComm, setPayoutComm] = useState<PlatformCommissionDto | null>(null);
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutNotes, setPayoutNotes] = useState('');

  // Bank statement CSV reconciler state
  const [bankCsvText, setBankCsvText] = useState('');
  const [bankBatchLabel, setBankBatchLabel] = useState('');
  const [claimEntry, setClaimEntry] = useState<BankStatementEntryDto | null>(null);
  const [claimTenantId, setClaimTenantId] = useState('');
  const [claimBillingCycle, setClaimBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [claimSellerId, setClaimSellerId] = useState('');

  const {
    metrics,
    tenants,
    timeline,
    onboardingRequests = [],
    sellers = [],
    pendingInvoices = [],
    recentPaidInvoices = [],
    commissions = [],
    bankEntries = [],
  } = data;

  const unclaimedBankEntries = bankEntries.filter(
    (b) => !b.matchedInvoiceId && !b.claimedTenantId,
  );

  const actor: PlatformActorContext = data.actor || {
    isMasterFounder: true,
    isSharedLogin: false,
    canAutoMarkPaid: true,
    sellerId: null,
    sellerName: null,
    userName: currentEmail,
    userEmail: currentEmail,
  };

  const activeRosterSellers = sellers.filter(
    (s) => s.isActive && s.accountMode !== 'shared_login',
  );

  const filteredTenants = useMemo(() => {
    let list = tenants;
    if (filterTab === 'active') {
      list = list.filter((t) => t.status === 'active' && t.subStatus !== 'canceled');
    } else if (filterTab === 'past_due') {
      list = list.filter((t) => t.subStatus === 'past_due');
    } else if (filterTab === 'churned') {
      list = list.filter((t) => t.status === 'suspended' || t.subStatus === 'canceled');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.slug.toLowerCase().includes(q) ||
          (t.ownerName && t.ownerName.toLowerCase().includes(q)) ||
          (t.contactEmail && t.contactEmail.toLowerCase().includes(q)),
      );
    }
    return list;
  }, [tenants, filterTab, searchQuery]);

  // Max revenue in timeline for chart scaling
  const maxTimelineRevenue = useMemo(() => {
    if (!timeline.length) return 100000;
    const max = Math.max(...timeline.map((p) => p.totalAmount));
    return max > 0 ? max : 100000;
  }, [timeline]);

  function handleAutoSlug(name: string) {
    setNewName(name);
    const slugified = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30);
    setNewSlug(slugified);
  }

  function handleStatusToggle(tenantId: string, currentStatus: string) {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    const reason = nextStatus === 'suspended' ? 'Suspended by platform administrator' : undefined;
    startTransition(async () => {
      const res = await updateTenantStatusAction(tenantId, nextStatus, reason);
      setLocalFeedback(res);
    });
  }

  function handlePlanChange(tenantId: string, plan: 'starter' | 'growth' | 'enterprise') {
    startTransition(async () => {
      const res = await updateTenantPlanAction(tenantId, plan);
      setLocalFeedback(res);
    });
  }

  async function handleOnboardSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await onboardHotelAction(fd);
      setLocalFeedback(res);
      if (res.ok) {
        setIsOnboardOpen(false);
        setNewName('');
        setNewSlug('');
        setNewEmail('');
        setNewOwnerName('');
        setNewOwnerPassword('');
        setNewAmountPaid('');
        setNewRefNumber('');
        setNewPaymentNotes('');
        setNewProofImage('');
        setNewProofFileName('');
        setNewSellerId('');
        setNewRequestId('');
      }
    });
  }

  function handleVerifyInvoice(inv: PlatformInvoiceQueueDto) {
    startTransition(async () => {
      const res = await verifyInvoiceAction(inv.id, {
        amountVerified: inv.amount,
        referenceNumber: inv.referenceNumber || undefined,
      });
      setLocalFeedback(res);
      if (res.ok) setInspectInvoice(null);
    });
  }

  function handleRejectInvoice(inv: PlatformInvoiceQueueDto) {
    if (!rejectReason.trim() || rejectReason.trim().length < 3) {
      setLocalFeedback({ error: 'Enter a clear reason before rejecting payment proof.' });
      return;
    }
    startTransition(async () => {
      const res = await rejectInvoiceAction(inv.id, rejectReason.trim());
      setLocalFeedback(res);
      if (res.ok) {
        setInspectInvoice(null);
        setRejectReason('');
      }
    });
  }

  function handleCreateSellerSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createSellerAction({
        fullName: sName.trim(),
        ...(sEmail.trim() ? { email: sEmail.trim() } : {}),
        ...(sPhone.trim() ? { phone: sPhone.trim() } : {}),
        accountMode: sMode,
        canAutoMarkPaid: sAutoPaid,
        commissionType: sCommType,
        commissionValue: Number(sCommVal) || 0,
        renewalCommissionPercent: Number(sRenewalPct) || 0,
        ...(sPassword.trim() ? { password: sPassword.trim() } : {}),
      });
      setLocalFeedback(res);
      if (res.ok) {
        setIsSellerModalOpen(false);
        setSName('');
        setSEmail('');
        setSPhone('');
        setSPassword('');
      }
    });
  }

  function handleMarkCommissionPaidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payoutComm) return;
    startTransition(async () => {
      const res = await markCommissionPaidAction(payoutComm.id, {
        payoutReference: payoutRef.trim(),
        ...(payoutNotes.trim() ? { payoutNotes: payoutNotes.trim() } : {}),
      });
      setLocalFeedback(res);
      if (res.ok) {
        setPayoutComm(null);
        setPayoutRef('');
        setPayoutNotes('');
      }
    });
  }

  function handleImportBankStatement(e: React.FormEvent) {
    e.preventDefault();
    if (!bankCsvText.trim()) return;
    startTransition(async () => {
      const res = await importBankStatementAction(bankCsvText, bankBatchLabel.trim() || undefined);
      setLocalFeedback(res);
      if (res.ok) {
        setBankCsvText('');
        setBankBatchLabel('');
      }
    });
  }

  function handleClaimBankEntrySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!claimEntry || !claimTenantId) return;
    startTransition(async () => {
      const res = await claimBankEntryAction(claimEntry.id, {
        tenantId: claimTenantId,
        billingCycle: claimBillingCycle,
        ...(claimSellerId ? { sellerId: claimSellerId } : {}),
      });
      setLocalFeedback(res);
      if (res.ok) {
        setClaimEntry(null);
        setClaimTenantId('');
        setClaimSellerId('');
      }
    });
  }

  function openProvisionFromRequest(req: OnboardingRequestDto) {
    setNewRequestId(req.id);
    setNewName(req.hotelName);
    setNewSlug(req.requestedSlug);
    setNewOwnerName(req.ownerName);
    setNewEmail(req.ownerEmail);
    setNewPhone(req.contactPhone);
    setNewPlan((req.planKey as any) || 'growth');
    setNewBillingCycle(req.billingCycle === 'annual' ? 'annual' : 'monthly');
    setNewBillingStatus('paid');
    setNewPaymentNotes(req.notes || '');
    setIsOnboardOpen(true);
  }

  function handleRejectRequest(reqId: string) {
    startTransition(async () => {
      const res = await rejectOnboardingRequestAction(reqId);
      setLocalFeedback(res);
    });
  }

  function openRecordPaymentModal(t: PlatformTenantDto) {
    const pk = (['starter', 'growth', 'enterprise'].includes(t.planKey) ? t.planKey : 'growth') as
      | 'starter'
      | 'growth'
      | 'enterprise';
    setPayTenant(t);
    setPayPlan(pk);
    setPayCycle('monthly');
    setPayMethod('offline_upi');
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    setPayProofImage('');
    setPayProofFileName('');
    setPaySellerId(t.onboardedBySellerId || '');
  }

  function handleSubmitOfflinePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTenant) return;
    startTransition(async () => {
      const res = await recordOfflinePaymentAction(payTenant.id, {
        planKey: payPlan,
        billingCycle: payCycle,
        ...(payAmount.trim() !== '' && !Number.isNaN(Number(payAmount)) ? { amount: Number(payAmount) } : {}),
        paymentMethod: payMethod,
        ...(payRef.trim() ? { referenceNumber: payRef.trim() } : {}),
        ...(payNotes.trim() ? { notes: payNotes.trim() } : {}),
        ...(payProofImage ? { proofImageData: payProofImage } : {}),
        ...(paySellerId ? { sellerId: paySellerId } : {}),
      });
      setLocalFeedback(res);
      if (res.ok) setPayTenant(null);
    });
  }

  return (
    <div className="space-y-8 pb-16">
      {/* 1. Header with Bundled Notes Signature Accent */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-slate-200/80 pb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-0.5 text-xs font-black text-white uppercase tracking-wider shadow-2xs">
              <span>⚡</span>
              <span>SaaS Founder Headquarters</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Multi-Tenant Cloud Operations</span>
            </span>
          </div>

          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight font-display">
            SaaS Platform Revenue &amp; Hotel Portfolio
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 font-medium">
            Monitor monthly recurring revenue (MRR), active client hotels, subscription retention, and portfolio churn across India.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/showcase"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-50 transition-all"
          >
            <span>👑 Client Showcase Hub</span>
          </Link>

          <button
            type="button"
            onClick={() => setIsOnboardOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-slate-800 transition-all active:scale-95 cursor-pointer"
          >
            <span>+ Onboard New Hotel</span>
          </button>
        </div>
      </div>

      <Banner
        error={localFeedback?.error ?? initialError}
        ok={localFeedback?.ok ?? initialOk}
      />

      {data.pendingMigrations && data.pendingMigrations.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 shadow-2xs">
          <div className="font-extrabold">
            ⚠️ Pending Database Migrations Detected on Live DB ({data.pendingMigrations.length})
          </div>
          <p className="mt-1">
            Platform HQ loaded in safe compatibility mode. Run <code className="font-mono font-bold">pnpm db:migrate</code> (or apply in Neon SQL Editor) for:{' '}
            <span className="font-mono font-semibold">{data.pendingMigrations.join(', ')}</span> so Seller Commissions, Onboarding Requests, and Bank CSV Auto-Matching work in full.
          </p>
        </div>
      )}

      {/* 2. SaaS Financial & Operational KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-4">
        {/* MRR */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#f4fbf7] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] relative overflow-hidden min-w-0">
          <span className="h-1.5 w-6 rounded-full bg-emerald-500 block mb-2.5" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 truncate">
            Monthly Recurring (MRR)
          </p>
          <div className="mt-1 flex items-baseline gap-1.5 truncate">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight font-mono tabular-nums">
              ₹{metrics.mrr.toLocaleString()}
            </span>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-emerald-800 truncate">
            Active monthly subscriptions
          </p>
        </div>

        {/* ARR */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#f4faff] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] relative overflow-hidden min-w-0">
          <span className="h-1.5 w-6 rounded-full bg-sky-500 block mb-2.5" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-900 truncate">
            Annual Run-Rate (ARR)
          </p>
          <div className="mt-1 flex items-baseline gap-1.5 truncate">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight font-mono tabular-nums">
              ₹{(metrics.arr / 100000).toFixed(2)}L
            </span>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-sky-800 truncate">
            ₹{metrics.arr.toLocaleString()} annualized
          </p>
        </div>

        {/* Active Hotels */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#faf8ff] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] relative overflow-hidden min-w-0">
          <span className="h-1.5 w-6 rounded-full bg-purple-500 block mb-2.5" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-purple-900 truncate">
            Active Hotel Clients
          </p>
          <div className="mt-1 flex items-baseline gap-1.5 truncate">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight">
              {metrics.activeTenantsCount} Groups
            </span>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-purple-800 truncate">
            {metrics.activePropertiesCount} physical properties
          </p>
        </div>

        {/* Total Rooms */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#fffcf4] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] relative overflow-hidden min-w-0">
          <span className="h-1.5 w-6 rounded-full bg-amber-500 block mb-2.5" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900 truncate">
            Total Keys Powered
          </p>
          <div className="mt-1 flex items-baseline gap-1.5 truncate">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight font-mono tabular-nums">
              {metrics.totalRoomsPowered}
            </span>
            <span className="text-xs font-bold text-amber-900">Rooms</span>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-amber-800 truncate">
            Live inventory under ERP
          </p>
        </div>

        {/* Lifetime Revenue */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#fdf4ff] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] relative overflow-hidden min-w-0">
          <span className="h-1.5 w-6 rounded-full bg-fuchsia-500 block mb-2.5" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-900 truncate">
            Lifetime Platform Income
          </p>
          <div className="mt-1 flex items-baseline gap-1.5 truncate">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight font-mono tabular-nums">
              ₹{(metrics.lifetimeRevenue / 100000).toFixed(2)}L
            </span>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-fuchsia-800 truncate">
            ₹{metrics.lifetimeRevenue.toLocaleString()} cumulative
          </p>
        </div>

        {/* Churn Rate */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#fff5f5] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] relative overflow-hidden min-w-0">
          <span className="h-1.5 w-6 rounded-full bg-rose-500 block mb-2.5" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-900 truncate">
            SaaS Net Churn
          </p>
          <div className="mt-1 flex items-baseline gap-1.5 truncate">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight font-mono tabular-nums">
              {metrics.churnRate}%
            </span>
          </div>
          <p className="mt-1 text-[10px] font-semibold text-rose-800 truncate">
            {metrics.churnedCount} canceled · {metrics.pastDueCount} past due
          </p>
        </div>
      </div>

      {/* 3. Monthly Recurring Revenue Timeline Graph */}
      {timeline.length > 0 && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <h2 className="text-base font-extrabold text-slate-950 font-display">
                  Platform Recurring Subscription Receipts (Past 12 Months)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 font-medium">
                Actual subscription payments collected from client hotels month-over-month.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded bg-emerald-500" />
                <span>Paid Monthly SaaS Receipts</span>
              </span>
            </div>
          </div>

          {/* Interactive Bar Chart */}
          <div className="relative pt-6">
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 h-44 items-end">
              {timeline.slice(-12).map((item, idx) => {
                const heightPct = Math.max(8, Math.round((item.totalAmount / maxTimelineRevenue) * 100));
                return (
                  <div key={idx} className="flex flex-col items-center gap-2 group relative">
                    {/* Tooltip on Hover */}
                    <div className="absolute -top-12 z-20 hidden group-hover:flex flex-col items-center bg-slate-900 text-white text-[10px] px-2.5 py-1 rounded-xl shadow-lg whitespace-nowrap pointer-events-none">
                      <span className="font-bold font-mono">₹{item.totalAmount.toLocaleString()}</span>
                      <span className="text-slate-400">{item.invoicesCount} hotel invoices</span>
                    </div>

                    <div className="w-full bg-slate-100 rounded-t-xl overflow-hidden flex items-end h-32">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className="w-full bg-gradient-to-t from-emerald-600 to-teal-400 rounded-t-xl group-hover:brightness-110 transition-all"
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 truncate w-full text-center">
                      {item.label.split(' ')[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Pending Self-Serve Hotel Onboarding Requests */}
      {onboardingRequests.length > 0 && (
        <div className="rounded-3xl border border-amber-200 bg-amber-50/70 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-black text-white uppercase">
                  {onboardingRequests.length} Pending Review
                </span>
                <h2 className="text-base font-extrabold text-slate-950 font-display">
                  Incoming Hotel Onboarding &amp; Subscription Requests
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Public /onboard submissions wait here with zero PMS access until you collect payment (Cash / UPI / NEFT) and click Approve &amp; Provision.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {onboardingRequests.map((req) => (
              <div key={req.id} className="rounded-2xl border border-amber-200/90 bg-white p-4 shadow-2xs space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-sm text-slate-950">{req.hotelName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      code: {req.requestedSlug} · <span className="uppercase font-bold text-slate-700">{req.planKey}</span> ({req.billingCycle})
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400">{req.createdAt.slice(0, 10)}</span>
                </div>
                <div className="text-xs text-slate-700">
                  <strong>{req.ownerName}</strong> · {req.ownerEmail} · <span className="font-mono">{req.contactPhone}</span>
                  {req.city ? ` · ${req.city}` : ''}
                </div>
                {req.notes && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                    {req.notes}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleRejectRequest(req.id)}
                    className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => openProvisionFromRequest(req)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    Approve, Mark Paid &amp; Provision →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Primary HQ Workspace Tabs + Actor Identity Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMainSection('hotels')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              mainSection === 'hotels' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            🏨 Client Hotels ({tenants.length})
          </button>
          <button
            type="button"
            onClick={() => setMainSection('proofs')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
              mainSection === 'proofs' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            <span>🔍 Payment Proofs Queue ({pendingInvoices.length})</span>
            {(metrics.pendingProofsCount ?? 0) > 0 && (
              <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                {metrics.pendingProofsCount} New
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMainSection('sellers')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              mainSection === 'sellers' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-900 border border-indigo-200 hover:bg-indigo-100'
            }`}
          >
            🤝 Sellers &amp; Commissions ({sellers.length})
          </button>
          <button
            type="button"
            onClick={() => setMainSection('receipts')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              mainSection === 'receipts' ? 'bg-emerald-700 text-white' : 'bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            🧾 Verified Paid Receipts ({recentPaidInvoices.length})
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          {actor.isMasterFounder ? (
            <span className="rounded-full bg-slate-900 text-white px-3 py-1 font-bold">
              👑 Master HQ Founder ({actor.userName})
            </span>
          ) : actor.isSharedLogin ? (
            <span className="rounded-full bg-amber-100 text-amber-950 border border-amber-300 px-3 py-1 font-bold">
              🏪 Shared Sales Login ({actor.userName}) — Seller Name Required Per Sale
            </span>
          ) : (
            <span className="rounded-full bg-indigo-100 text-indigo-950 border border-indigo-300 px-3 py-1 font-bold">
              🪪 Seller Rep: {actor.sellerName} {actor.canAutoMarkPaid ? '(Auto-Verify Enabled)' : '(Proof Goes to HQ Verify)'}
            </span>
          )}
        </div>
      </div>

      {/* SECTION B: PAYMENT PROOFS & PENDING INVOICES QUEUE */}
      {mainSection === 'proofs' && (
        <div className="space-y-6">
          {/* Anti-AI-Screenshot Warning + Bank Statement Auto-Matcher */}
          {actor.isMasterFounder && (
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-950 font-display">
                    🏦 Bank Statement Auto-Matcher (Tamper-Proof Verification)
                  </h2>
                  <p className="text-xs text-slate-700 mt-0.5">
                    <strong>Anti-Fraud Rule:</strong> Screenshots can be faked with AI. Upload your bank&apos;s CSV statement (or paste rows from HDFC / ICICI / SBI / Axis) to match exact UTRs &amp; ₹ amounts against your real bank credits. Duplicate UTRs are globally blocked.
                  </p>
                </div>
                <span className="rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-black text-white uppercase">
                  Source of Truth: Bank CSV + Signed Webhook
                </span>
              </div>

              <form onSubmit={handleImportBankStatement} className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-white px-3 py-2 font-bold text-emerald-900 cursor-pointer hover:bg-emerald-50">
                    <span>📄 Upload Bank CSV / Statement</span>
                    <input
                      type="file"
                      accept=".csv,.txt,.tsv"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        setBankCsvText(text);
                        setBankBatchLabel(file.name);
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="Optional batch label (e.g. HDFC 25-Dec)"
                    value={bankBatchLabel}
                    onChange={(e) => setBankBatchLabel(e.target.value)}
                    className={`${inputCls} w-64 h-9 text-xs`}
                  />
                </div>
                <textarea
                  rows={3}
                  value={bankCsvText}
                  onChange={(e) => setBankCsvText(e.target.value)}
                  placeholder={'Paste CSV rows or upload file — e.g.\nDate,Narration,Credit\n2026-12-25,UPI/CR/432109876543/ROYAL ORCHID,5999.00'}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-[11px] text-slate-900"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isPending || !bankCsvText.trim()}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    {isPending ? 'Matching Bank UTRs…' : 'Import Bank Credits & Auto-Match Invoices'}
                  </button>
                </div>
              </form>

              {unclaimedBankEntries.length > 0 && (
                <div className="pt-3 border-t border-emerald-200/80 space-y-2">
                  <h3 className="text-xs font-extrabold text-slate-900">
                    Unclaimed Bank Credits ({unclaimedBankEntries.length}) — Direct Bank Deposits Not Yet Linked to a Hotel
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {unclaimedBankEntries.map((be) => (
                      <div key={be.id} className="rounded-xl border border-emerald-200 bg-white p-3 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-mono font-extrabold text-emerald-800">
                            ₹{be.creditAmount.toLocaleString('en-IN')} · UTR: {be.utrNumber}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate" title={be.narration}>
                            {be.txnDate ? `${be.txnDate} · ` : ''}{be.narration}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setClaimEntry(be);
                            setClaimTenantId(tenants[0]?.id || '');
                            setClaimBillingCycle('monthly');
                            setClaimSellerId('');
                          }}
                          className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Assign to Hotel →
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-950 font-display">
                  🔍 Payment Proofs &amp; HQ Verification Queue
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Invoices matched via Bank CSV show <strong>🏦 BANK STATEMENT VERIFIED</strong>. Always verify unmatched UTR claims in your bank statement or physical cash register before marking Paid.
                </p>
              </div>
            </div>

          {pendingInvoices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No pending invoices or unverified payment proofs right now.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Hotel &amp; Invoice #</th>
                    <th className="px-3 py-3">Plan &amp; Amount</th>
                    <th className="px-3 py-3">Sold / Credited By</th>
                    <th className="px-3 py-3">Payment Method &amp; UTR Proof</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-950">{inv.tenantName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {inv.invoiceNumber} · {inv.tenantSlug}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono font-extrabold text-slate-950">₹{inv.amount.toLocaleString('en-IN')}</div>
                        <div className="text-[10px] uppercase font-bold text-indigo-700">{inv.planKey}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-800">{inv.soldByName || 'HQ Direct'}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-800">{inv.paymentMethod?.replace('offline_', '').replace(/_/g, ' ').toUpperCase() || 'PENDING'}</div>
                        {inv.referenceNumber && (
                          <div className="font-mono text-[11px] text-slate-700">Ref: {inv.referenceNumber}</div>
                        )}
                        {inv.payerNotes && <div className="text-[10px] text-slate-500">{inv.payerNotes}</div>}
                        {inv.proofImageData && (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectInvoice(inv);
                              setRejectReason('');
                            }}
                            className="mt-1 text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                          >
                            📎 View Uploaded Screenshot
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="space-y-1">
                          {inv.status === 'proof_submitted' ? (
                            <span className="rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-[10px] font-black text-sky-900 inline-block">
                              🔍 PROOF SUBMITTED
                            </span>
                          ) : inv.status === 'rejected' ? (
                            <div>
                              <span className="rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-[10px] font-black text-rose-900 inline-block">
                                ✕ REJECTED
                              </span>
                              {inv.rejectionReason && (
                                <div className="text-[10px] text-rose-700 mt-0.5">{inv.rejectionReason}</div>
                              )}
                            </div>
                          ) : (
                            <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-black text-amber-900 inline-block">
                              ⏳ AWAITING OWNER PAY
                            </span>
                          )}
                          {inv.verificationSource === 'bank_statement_csv' ? (
                            <div className="text-[10px] font-black text-emerald-800 bg-emerald-100 border border-emerald-300 rounded px-2 py-0.5 inline-block">
                              🏦 BANK STATEMENT MATCHED
                            </div>
                          ) : inv.cashHandoverStatus === 'with_seller' ? (
                            <div className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded px-2 py-0.5 inline-block">
                              💵 Cash With Seller (Verify Handover)
                            </div>
                          ) : inv.status === 'proof_submitted' ? (
                            <div className="text-[10px] font-semibold text-rose-700">
                              ⚠️ Unverified Claim — Check Bank UTR
                            </div>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {actor.isMasterFounder ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setInspectInvoice(inv);
                                setRejectReason('');
                              }}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Verify &amp; Mark Paid
                            </button>
                          </>
                        ) : (
                  <span className="text-[11px] text-slate-400">Founder review pending</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      )}

      {/* SECTION C: SELLERS & COMMISSION LEDGER */}
      {mainSection === 'sellers' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-950 font-display">
                  🤝 Sales Team, Shared Counter Reps &amp; Seller Directory
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create individual Google 1-Click Seller accounts, roster reps (selected on shared sales login), or shared counter logins. Track exact accountability &amp; commissions per hotel.
                </p>
              </div>
              {actor.isMasterFounder && (
                <button
                  type="button"
                  onClick={() => setIsSellerModalOpen(true)}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  + Add Seller / Sales Login
                </button>
              )}
            </div>

            {sellers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No sellers registered yet. Add your first sales rep or roster seller above to track deal attribution and commissions.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Seller Name &amp; Contact</th>
                      <th className="px-3 py-3">Login Mode</th>
                      <th className="px-3 py-3">Commission Rule</th>
                      <th className="px-3 py-3">Hotels Closed</th>
                      <th className="px-3 py-3">Paid Collected</th>
                      <th className="px-3 py-3">Earned / Paid Comm.</th>
                      <th className="px-4 py-3 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sellers.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-950">{s.fullName}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.email || 'Roster Name Only'} {s.phone ? `· ${s.phone}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-800 uppercase">
                            {s.accountMode === 'dedicated'
                              ? 'Individual Login'
                              : s.accountMode === 'shared_login'
                              ? 'General Shared Login'
                              : 'Shared Roster Rep'}
                          </span>
                          {s.canAutoMarkPaid && (
                            <div className="text-[10px] font-bold text-emerald-700 mt-0.5">⚡ Auto-Verify Paid</div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono font-bold text-slate-800">
                          {s.commissionType === 'flat'
                            ? `₹${s.commissionValue.toLocaleString('en-IN')} flat`
                            : `${s.commissionValue}% 1st sale`}
                          {s.renewalCommissionPercent > 0 && (
                            <div className="text-[10px] font-normal text-slate-500">
                              +{s.renewalCommissionPercent}% renewals
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono font-bold text-slate-900">{s.hotelsCount}</td>
                        <td className="px-3 py-3 font-mono font-bold text-emerald-700">
                          ₹{s.totalRevenueCollected.toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-3 font-mono">
                          <div className="font-bold text-indigo-900">
                            Earned: ₹{s.commissionEarned.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-emerald-700">
                            Paid Out: ₹{s.commissionPaid.toLocaleString('en-IN')}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          {actor.isMasterFounder && (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  startTransition(async () => {
                                    const res = await updateSellerAction(s.id, { canAutoMarkPaid: !s.canAutoMarkPaid });
                                    setLocalFeedback(res);
                                  })
                                }
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                {s.canAutoMarkPaid ? 'Require HQ Verify' : 'Allow Auto-Paid'}
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  startTransition(async () => {
                                    const res = await updateSellerAction(s.id, { isActive: !s.isActive });
                                    setLocalFeedback(res);
                                  })
                                }
                                className={`rounded-lg px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                                  s.isActive
                                    ? 'border border-rose-200 bg-rose-50 text-rose-700'
                                    : 'bg-emerald-600 text-white'
                                }`}
                              >
                                {s.isActive ? 'Disable' : 'Enable'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Commission Payout Ledger */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-950 font-display">
                  💸 Seller Commission Ledger
                </h3>
                <p className="text-xs text-slate-500">
                  Outstanding commission owed across verified sales: <strong className="font-mono text-slate-900">₹{(metrics.commissionOwedTotal ?? 0).toLocaleString('en-IN')}</strong>
                </p>
              </div>
            </div>

            {commissions.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Commissions are automatically created whenever an attributed hotel invoice is verified as Paid.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Seller</th>
                      <th className="px-3 py-3">Hotel &amp; Invoice #</th>
                      <th className="px-3 py-3">Collected (₹)</th>
                      <th className="px-3 py-3">Commission (₹)</th>
                      <th className="px-3 py-3">Payout Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {commissions.map((cRow) => (
                      <tr key={cRow.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-bold text-slate-950">{cRow.sellerName}</td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-slate-900">{cRow.tenantName}</div>
                          <div className="font-mono text-[10px] text-slate-500">{cRow.invoiceNumber}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-700">₹{cRow.collectedAmount.toLocaleString('en-IN')}</td>
                        <td className="px-3 py-3 font-mono font-extrabold text-indigo-800">
                          ₹{cRow.commissionAmount.toLocaleString('en-IN')}
                          <span className="text-[10px] font-normal text-slate-500 ml-1">
                            ({cRow.commissionType === 'flat' ? 'flat' : `${cRow.commissionRate}%`})
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          {cRow.status === 'paid' ? (
                            <div>
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                ✓ PAID OUT
                              </span>
                              {cRow.payoutReference && (
                                <div className="font-mono text-[10px] text-slate-500 mt-0.5">Ref: {cRow.payoutReference}</div>
                              )}
                            </div>
                          ) : (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              ⏳ EARNED (DUE)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {actor.isMasterFounder && cRow.status === 'earned' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayoutComm(cRow);
                                setPayoutRef('');
                                setPayoutNotes('');
                              }}
                              className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Mark Commission Paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION D: VERIFIED PAID RECEIPTS ARCHIVE */}
      {mainSection === 'receipts' && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-950 font-display">
              🧾 Verified Paid Subscription Receipts
            </h2>
            <p className="text-xs text-slate-500">
              Complete audit archive of confirmed payments from hotel owners, including UTRs, verifier names, and uploaded proof images.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Hotel &amp; Invoice #</th>
                  <th className="px-3 py-3">Amount Paid</th>
                  <th className="px-3 py-3">Method &amp; UTR / Ref</th>
                  <th className="px-3 py-3">Sold By</th>
                  <th className="px-3 py-3">Verified By</th>
                  <th className="px-4 py-3 text-right">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPaidInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-950">{inv.tenantName}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {inv.invoiceNumber} · {inv.paidAt ? inv.paidAt.slice(0, 10) : inv.createdAt.slice(0, 10)}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono font-extrabold text-emerald-700">
                      ₹{inv.amount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-800">{inv.paymentMethod?.replace('offline_', '').replace(/_/g, ' ').toUpperCase() || 'PAID'}</div>
                      {inv.referenceNumber && <div className="font-mono text-[10px] text-slate-500">Ref: {inv.referenceNumber}</div>}
                    </td>
                    <td className="px-3 py-3 text-slate-700">{inv.soldByName || 'HQ Direct'}</td>
                    <td className="px-3 py-3 text-slate-700">{inv.verifiedByName || 'Platform HQ'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectInvoice(inv)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        View Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Client Hotels Directory & Subscription Control */}
      {mainSection === 'hotels' && (
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-5">
          {/* Tab Filter Chips */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all shadow-2xs ${
                filterTab === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Client Hotels ({tenants.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('active')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all shadow-2xs ${
                filterTab === 'active'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Active Paid ({metrics.activeTenantsCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('past_due')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all shadow-2xs ${
                filterTab === 'past_due'
                  ? 'bg-amber-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Past Due ({metrics.pastDueCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('churned')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all shadow-2xs ${
                filterTab === 'churned'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Left Subscription / Churned ({metrics.churnedCount})
            </button>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="search"
              placeholder="Search hotel, slug, owner..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-64 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-950/5"
            />
          </div>
        </div>

        {/* Directory Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="min-w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="px-4 py-3.5">Hotel Organization &amp; Code</th>
                <th className="px-3 py-3.5">Properties &amp; Keys</th>
                <th className="px-3 py-3.5">Plan Tier &amp; MRR</th>
                <th className="px-3 py-3.5">Status</th>
                <th className="px-3 py-3.5">Lifetime LTV</th>
                <th className="px-3 py-3.5">Owner &amp; Sold By</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredTenants.map((t) => {
                const isTajOrItc = t.planKey === 'enterprise';
                const isChurned = t.status === 'suspended' || t.subStatus === 'canceled';
                const isPastDue = t.subStatus === 'past_due';

                return (
                  <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-extrabold text-slate-950 font-display text-sm">
                        {t.name}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {t.slug}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Since {t.createdAt.slice(0, 10)}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-3.5">
                      <div className="font-bold text-slate-900">
                        {t.propertiesCount} {t.propertiesCount > 1 ? 'Properties' : 'Property'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {t.totalRooms} Room Keys
                      </div>
                    </td>

                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                            isTajOrItc
                              ? 'bg-amber-100 text-amber-950 border-amber-300'
                              : t.planKey === 'growth'
                              ? 'bg-blue-100 text-blue-950 border-blue-300'
                              : 'bg-slate-100 text-slate-800 border-slate-300'
                          }`}
                        >
                          {t.planKey}
                        </span>
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1">
                        ₹{t.monthlyFee.toLocaleString()} / mo
                      </div>
                    </td>

                    <td className="px-3 py-3.5">
                      {isChurned ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            <span>✕</span>
                            <span>Left Subscription</span>
                          </span>
                          {t.churnReason && (
                            <p className="text-[10px] text-slate-500 italic max-w-xs truncate" title={t.churnReason}>
                              {t.churnReason}
                            </p>
                          )}
                        </div>
                      ) : isPastDue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <span>⚠️</span>
                          <span>Payment Overdue</span>
                        </span>
                      ) : t.subStatus === 'trialing' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                          <span>⏳</span>
                          <span>Free Trial</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span>Active (Paid)</span>
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-3.5 font-mono font-bold text-slate-900">
                      ₹{t.lifetimeRevenue.toLocaleString()}
                    </td>

                    <td className="px-3 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {t.ownerName || 'Hotel Owner'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[160px]" title={t.contactEmail || ''}>
                        {t.contactEmail || 'No email registered'}
                      </div>
                      {t.contactPhone && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          {t.contactPhone}
                        </div>
                      )}
                      <div className="mt-1 inline-flex items-center rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                        Sold by: {t.onboardedByName || 'HQ Direct'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {/* Record Offline / Face-to-Face Payment */}
                        <button
                          type="button"
                          onClick={() => openRecordPaymentModal(t)}
                          disabled={isPending}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition-all cursor-pointer whitespace-nowrap"
                          title="Record face-to-face Cash, UPI, Bank Transfer or Cheque subscription payment"
                        >
                          {actor.canAutoMarkPaid ? '₹ Mark Paid' : '📎 Submit Paid Proof'}
                        </button>

                        {actor.isMasterFounder && (
                          <>
                            {/* Plan Switcher */}
                            <div className="w-28 text-left">
                              <CustomDropdown
                                value={t.planKey}
                                onChange={(val) => handlePlanChange(t.id, val as any)}
                                disabled={isPending}
                                size="sm"
                                options={[
                                  { value: 'starter', label: 'Starter' },
                                  { value: 'growth', label: 'Growth' },
                                  { value: 'enterprise', label: 'Enterprise' },
                                ]}
                                aria-label="Switch plan"
                              />
                            </div>

                            {/* Status Toggle */}
                            <button
                              type="button"
                              onClick={() => handleStatusToggle(t.id, t.status)}
                              disabled={isPending}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                                t.status === 'active'
                                  ? 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              {t.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* 5. Churn & Retention Audit Ledger */}
      {mainSection === 'hotels' && data.metrics.churnedCount > 0 && (
        <div className="rounded-3xl border border-rose-200/80 bg-[#fff5f5]/50 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-lg">📉</span>
            <div>
              <h2 className="text-base font-extrabold text-slate-950 font-display">
                Churn &amp; Offboarded Hotels Retention Log
              </h2>
              <p className="text-xs text-slate-600 font-medium">
                Records of clients who canceled or left the platform subscription, including stated reason and lifetime revenue before exit.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tenants
              .filter((t) => t.status === 'suspended' || t.subStatus === 'canceled')
              .map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-rose-200 bg-white p-4 shadow-2xs space-y-2 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm text-slate-950 font-display">
                        {t.name}
                      </span>
                      <span className="rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                        Offboarded
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 font-medium">
                      <strong>Exit Reason:</strong> {t.churnReason || 'Subscription expired / cancelled by hotelier'}
                    </p>
                    <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-3">
                      <span>Onboarded: {t.createdAt.slice(0, 10)}</span>
                      <span>Left: {t.churnedAt ? t.churnedAt.slice(0, 10) : 'Recent'}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600">
                      Lifetime Revenue Paid: <strong className="font-mono text-slate-900 font-bold">₹{t.lifetimeRevenue.toLocaleString()}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStatusToggle(t.id, 'suspended')}
                      disabled={isPending}
                      className="rounded-lg bg-primary hover:opacity-90 text-primary-foreground px-3 py-1 text-[11px] font-bold transition-all cursor-pointer"
                    >
                      Reactivate Subscription
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 6. Onboard New Hotel Drawer / Modal */}
      {isOnboardOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-5 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-950 font-display">
                  + Onboard New Client Hotel Organization
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  Provision fresh tenant, subscription tier, and clean room rack. Zero dummy bookings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOnboardOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleOnboardSubmit} className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
              {newRequestId && <input type="hidden" name="requestId" value={newRequestId} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-slate-700">
                  Hotel / Brand Name:
                  <input
                    name="name"
                    required
                    value={newName}
                    onChange={(e) => handleAutoSlug(e.target.value)}
                    placeholder="e.g. Royal Orchid Resort"
                    className={`${inputCls} mt-1`}
                  />
                </label>

                <label className="block text-xs font-bold text-slate-700">
                  Unique Code / Slug:
                  <input
                    name="slug"
                    required
                    value={newSlug}
                    onChange={(e) => setNewSlug(e.target.value.toLowerCase())}
                    placeholder="e.g. royal-orchid"
                    className={`${inputCls} mt-1 font-mono`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-slate-700">
                  Owner Full Name:
                  <input
                    name="ownerName"
                    required
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    placeholder="e.g. Suresh Kumar"
                    className={`${inputCls} mt-1`}
                  />
                </label>

                <label className="block text-xs font-bold text-slate-700">
                  Owner Email (Login):
                  <input
                    name="contactEmail"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="name@hotel.com"
                    className={`${inputCls} mt-1`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-slate-700">
                  Contact Phone:
                  <input
                    name="contactPhone"
                    required
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className={`${inputCls} mt-1 font-mono`}
                  />
                </label>

                <label className="block text-xs font-bold text-slate-700">
                  Owner Password (Optional for Google 1-Click):
                  <input
                    name="ownerPassword"
                    type="text"
                    value={newOwnerPassword}
                    onChange={(e) => setNewOwnerPassword(e.target.value)}
                    placeholder="Leave blank for Google 1-Click Login"
                    className={`${inputCls} mt-1 font-mono`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Subscription Tier:</label>
                  <CustomDropdown
                    name="planKey"
                    value={newPlan}
                    onChange={(val) => setNewPlan(val as any)}
                    size="sm"
                    options={[
                      { value: 'starter', label: 'Starter (₹1,999/mo) — Boutique/Homestay' },
                      { value: 'growth', label: 'Growth (₹5,999/mo) — Mid-Scale & Resorts' },
                      { value: 'enterprise', label: 'Enterprise (₹19,999/mo) — Luxury & Chains' },
                    ]}
                    aria-label="Subscription Tier"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Billing Cycle:</label>
                  <CustomDropdown
                    name="billingCycle"
                    value={newBillingCycle}
                    onChange={(val) => setNewBillingCycle(val as any)}
                    size="sm"
                    options={[
                      { value: 'monthly', label: 'Monthly (30 Days)' },
                      { value: 'annual', label: 'Annual (1 Year · 2 Mo Free)' },
                    ]}
                    aria-label="Billing Cycle"
                  />
                </div>
              </div>

              {/* Face-to-Face / Offline Subscription Collection Controls */}
              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900">
                    💳 Subscription Payment &amp; Activation Status
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-800">
                    Supports face-to-face Cash, Direct UPI, Bank Transfer &amp; Trial
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Activation Mode:</label>
                    <CustomDropdown
                      name="billingStatus"
                      value={newBillingStatus}
                      onChange={(val) => setNewBillingStatus(val as any)}
                      size="sm"
                      options={[
                        { value: 'paid', label: 'Paid & Active Now (Face-to-Face / Offline)' },
                        { value: 'trialing', label: 'Free Trial Period' },
                        { value: 'pending_payment', label: 'Pending Payment (Read-Only Until Paid)' },
                      ]}
                      aria-label="Activation Mode"
                    />
                  </div>

                  {newBillingStatus === 'trialing' ? (
                    <label className="block text-[11px] font-bold text-slate-700">
                      Trial Days:
                      <input
                        name="trialDays"
                        type="number"
                        min={1}
                        max={90}
                        value={newTrialDays}
                        onChange={(e) => setNewTrialDays(parseInt(e.target.value, 10) || 14)}
                        className={`${inputCls} mt-1 h-9 text-xs`}
                      />
                    </label>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Payment Mode:</label>
                      <CustomDropdown
                        name="paymentMethod"
                        value={newPaymentMethod}
                        onChange={(val) => setNewPaymentMethod(val as any)}
                        size="sm"
                        options={[
                          { value: 'offline_upi', label: 'Direct UPI (GPay / PhonePe / QR)' },
                          { value: 'offline_cash', label: 'Cash Collected (Face-to-Face)' },
                          { value: 'offline_bank_transfer', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
                          { value: 'offline_cheque', label: 'Cheque / DD' },
                        ]}
                        aria-label="Payment Mode"
                      />
                    </div>
                  )}
                </div>

                {newBillingStatus !== 'trialing' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="block text-[11px] font-bold text-slate-700">
                      Amount (₹ Override, optional):
                      <input
                        name="amountPaid"
                        type="number"
                        min={0}
                        placeholder="Auto plan fee"
                        value={newAmountPaid}
                        onChange={(e) => setNewAmountPaid(e.target.value)}
                        className={`${inputCls} mt-1 h-8 text-xs font-mono`}
                      />
                    </label>
                    <label className="block text-[11px] font-bold text-slate-700">
                      UTR / Receipt Ref #:
                      <input
                        name="referenceNumber"
                        placeholder="e.g. UPI-432109"
                        value={newRefNumber}
                        onChange={(e) => setNewRefNumber(e.target.value)}
                        className={`${inputCls} mt-1 h-8 text-xs font-mono`}
                      />
                    </label>
                    <label className="block text-[11px] font-bold text-slate-700">
                      Deal Note:
                      <input
                        name="paymentNotes"
                        placeholder="e.g. Met owner in Jaipur"
                        value={newPaymentNotes}
                        onChange={(e) => setNewPaymentNotes(e.target.value)}
                        className={`${inputCls} mt-1 h-8 text-xs`}
                      />
                    </label>
                  </div>
                )}

                {newBillingStatus === 'paid' && (
                  <div className="pt-1">
                    {newProofImage && <input type="hidden" name="proofImageData" value={newProofImage} />}
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Upload Payment Screenshot / Receipt Proof (Optional):
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await readProofImageDataUrl(file);
                          setNewProofImage(dataUrl);
                          setNewProofFileName(file.name);
                        } catch (err: any) {
                          setLocalFeedback({ error: err?.message || 'Could not attach image' });
                        }
                      }}
                      className="block w-full text-[11px] text-slate-600"
                    />
                    {newProofFileName && (
                      <p className="text-[10px] font-bold text-emerald-700 mt-0.5">✓ Attached: {newProofFileName}</p>
                    )}
                  </div>
                )}

                {/* Accountable Seller Attribution */}
                <div className="pt-1 border-t border-emerald-200/70">
                  {!actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId ? (
                    <div className="text-[11px] font-bold text-indigo-900">
                      🪪 Sales Credit: <span className="underline">{actor.sellerName}</span>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Sold / Onboarded By (Seller Name){actor.isSharedLogin ? ' *' : ' (Optional for Commission)'}:
                      </label>
                      <CustomDropdown
                        name="sellerId"
                        value={newSellerId}
                        onChange={(v) => setNewSellerId(v)}
                        size="sm"
                        options={[
                          ...(!actor.isSharedLogin ? [{ value: '', label: `${actor.userName} (HQ Direct · No Commission)` }] : []),
                          ...activeRosterSellers.map((s) => ({
                            value: s.id,
                            label: `${s.fullName} (${s.commissionType === 'flat' ? `₹${s.commissionValue}` : `${s.commissionValue}%`})`,
                          })),
                        ]}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    name="seedInitialRooms"
                    value="true"
                    checked={seedRooms}
                    onChange={(e) => setSeedRooms(e.target.checked)}
                    className="rounded text-slate-900 focus:ring-slate-950"
                  />
                  <span>Provision clean room inventory template ({initialFloors * roomsPerFloor} rooms)</span>
                </label>

                {seedRooms && (
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Floors:
                      <input
                        name="initialFloors"
                        type="number"
                        min={1}
                        max={10}
                        value={initialFloors}
                        onChange={(e) => setInitialFloors(parseInt(e.target.value, 10))}
                        className={`${inputCls} mt-0.5 text-xs h-8`}
                      />
                    </label>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Rooms per Floor:
                      <input
                        name="roomsPerFloor"
                        type="number"
                        min={1}
                        max={20}
                        value={roomsPerFloor}
                        onChange={(e) => setRoomsPerFloor(parseInt(e.target.value, 10))}
                        className={`${inputCls} mt-0.5 text-xs h-8`}
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOnboardOpen(false)}
                  className={btnGhostCls}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={btnCls}
                >
                  {isPending ? 'Provisioning...' : 'Complete Onboarding & Activate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Record Face-to-Face / Offline Payment Modal */}
      {payTenant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-950 font-display">
                  ₹ Record Subscription Payment
                </h3>
                <p className="text-xs text-slate-500">
                  Mark <strong>{payTenant.name}</strong> ({payTenant.slug}) as Paid &amp; Active without online gateway.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTenant(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitOfflinePayment} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Plan Tier:</label>
                  <CustomDropdown
                    value={payPlan}
                    onChange={(v) => setPayPlan(v as any)}
                    size="sm"
                    options={[
                      { value: 'starter', label: 'Starter (₹1,999/mo)' },
                      { value: 'growth', label: 'Growth (₹5,999/mo)' },
                      { value: 'enterprise', label: 'Enterprise (₹19,999/mo)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Billing Period:</label>
                  <CustomDropdown
                    value={payCycle}
                    onChange={(v) => setPayCycle(v as any)}
                    size="sm"
                    options={[
                      { value: 'monthly', label: '1 Month (+30 Days)' },
                      { value: 'annual', label: '1 Year (+12 Months)' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Offline Payment Method:</label>
                <CustomDropdown
                  value={payMethod}
                  onChange={(v) => setPayMethod(v as any)}
                  size="sm"
                  options={[
                    { value: 'offline_upi', label: 'Direct UPI (GPay / PhonePe / QR)' },
                    { value: 'offline_cash', label: 'Cash Collected (Face-to-Face)' },
                    { value: 'offline_bank_transfer', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
                    { value: 'offline_cheque', label: 'Cheque / DD' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block font-bold text-slate-700">
                  Amount Collected (₹):
                  <input
                    type="number"
                    min={0}
                    placeholder="Auto plan amount"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className={`${inputCls} mt-1 font-mono`}
                  />
                </label>
                <label className="block font-bold text-slate-700">
                  UTR / Receipt Ref #:
                  <input
                    placeholder="Optional reference"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className={`${inputCls} mt-1 font-mono`}
                  />
                </label>
              </div>

              <label className="block font-bold text-slate-700">
                Collection Note:
                <input
                  placeholder="e.g. Face-to-face onboarding cheque #4021"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className={`${inputCls} mt-1`}
                />
              </label>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Upload Receipt / UPI Screenshot Proof:</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const dataUrl = await readProofImageDataUrl(file);
                      setPayProofImage(dataUrl);
                      setPayProofFileName(file.name);
                    } catch (err: any) {
                      setLocalFeedback({ error: err?.message || 'Could not attach image' });
                    }
                  }}
                  className="block w-full text-[11px] text-slate-600"
                />
                {payProofFileName && (
                  <p className="text-[10px] font-bold text-emerald-700 mt-0.5">✓ Attached: {payProofFileName}</p>
                )}
              </div>

              {(actor.isMasterFounder || actor.isSharedLogin) && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Collected / Sold By{actor.isSharedLogin ? ' *' : ''}:
                  </label>
                  <CustomDropdown
                    value={paySellerId}
                    onChange={(v) => setPaySellerId(v)}
                    size="sm"
                    options={[
                      ...(!actor.isSharedLogin ? [{ value: '', label: `${actor.userName} (HQ Direct)` }] : []),
                      ...activeRosterSellers.map((s) => ({
                        value: s.id,
                        label: s.fullName,
                      })),
                    ]}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setPayTenant(null)} className={btnGhostCls}>
                  Cancel
                </button>
                <button type="submit" disabled={isPending} className={btnCls}>
                  {isPending
                    ? 'Submitting…'
                    : actor.canAutoMarkPaid
                    ? 'Confirm Paid & Activate'
                    : 'Submit Proof to HQ Founder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. Payment Proof Inspect & Verify Modal */}
      {inspectInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-950 font-display">
                  🔍 Payment Proof Details · {inspectInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectInvoice.tenantName} ({inspectInvoice.tenantSlug}) · ₹{inspectInvoice.amount.toLocaleString('en-IN')}
                </p>
              </div>
              <button type="button" onClick={() => setInspectInvoice(null)} className="text-slate-400 hover:text-slate-800 font-bold">✕</button>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
              <div><strong>Plan:</strong> <span className="uppercase">{inspectInvoice.planKey}</span></div>
              <div><strong>Method:</strong> {inspectInvoice.paymentMethod?.replace('offline_', '').replace(/_/g, ' ').toUpperCase() || '—'}</div>
              <div><strong>Reference / UTR:</strong> <span className="font-mono font-bold">{inspectInvoice.referenceNumber || 'None provided'}</span></div>
              <div><strong>Sold By:</strong> {inspectInvoice.soldByName || 'HQ Direct'}</div>
              <div>
                <strong>Authenticity Check:</strong>{' '}
                {inspectInvoice.verificationSource === 'bank_statement_csv' ? (
                  <span className="font-bold text-emerald-700">🏦 Verified Against Imported Bank Statement</span>
                ) : inspectInvoice.verificationSource === 'razorpay_webhook' ? (
                  <span className="font-bold text-emerald-700">🔐 Verified via Signed Gateway Webhook</span>
                ) : inspectInvoice.cashHandoverStatus === 'with_seller' ? (
                  <span className="font-bold text-amber-700">💵 Cash Currently Held by Seller — Collect Cash Before Marking Paid</span>
                ) : (
                  <span className="font-bold text-rose-700">⚠️ Unverified Claim — Confirm ₹ &amp; UTR in Your Bank App / CSV First</span>
                )}
              </div>
              {inspectInvoice.payerNotes && <div><strong>Payer Note:</strong> {inspectInvoice.payerNotes}</div>}
              {inspectInvoice.verifiedByName && (
                <div className="text-emerald-700 font-bold">✓ Verified by {inspectInvoice.verifiedByName} on {inspectInvoice.verifiedAt?.slice(0, 10)}</div>
              )}
            </div>

            {inspectInvoice.proofImageData ? (
              <div className="rounded-2xl border border-slate-200 p-2 bg-slate-50">
                <img src={inspectInvoice.proofImageData} alt="Payment Proof" className="max-h-72 mx-auto rounded-xl object-contain" />
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">No screenshot image attached for this payment.</p>
            )}

            {actor.isMasterFounder && inspectInvoice.status !== 'paid' && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleVerifyInvoice(inspectInvoice)}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    ✓ Verify Proof &amp; Mark PAID
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Rejection reason (if UTR/proof is invalid)..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className={`${inputCls} text-xs h-9`}
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleRejectInvoice(inspectInvoice)}
                    className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 9. Create Seller / Shared Sales Account Modal */}
      {isSellerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-950 font-display">+ Add Platform Seller / Sales Rep</h3>
              <button type="button" onClick={() => setIsSellerModalOpen(false)} className="text-slate-400 hover:text-slate-800 font-bold">✕</button>
            </div>
            <form onSubmit={handleCreateSellerSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Account Mode:</label>
                <CustomDropdown
                  value={sMode}
                  onChange={(v) => setSMode(v as any)}
                  size="sm"
                  options={[
                    { value: 'dedicated', label: 'Individual Seller Login (Google 1-Click · Auto-Attributed)' },
                    { value: 'shared_roster', label: 'Seller Name Only (Selected inside HQ or Shared Sales Login)' },
                    { value: 'shared_login', label: 'General Shared Sales Login (Must pick Rep Name per sale)' },
                  ]}
                />
              </div>
              <label className="block font-bold text-slate-700">
                Full Name / Counter Label *:
                <input required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="e.g. Rahul Sharma" className={`${inputCls} mt-1`} />
              </label>
              {(sMode === 'dedicated' || sMode === 'shared_login') && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block font-bold text-slate-700">
                    Login Email (Google 1-Click) *:
                    <input type="email" required value={sEmail} onChange={(e) => setSEmail(e.target.value)} placeholder="rahul@company.com" className={`${inputCls} mt-1`} />
                  </label>
                  <label className="block font-bold text-slate-700">
                    Password (Optional):
                    <input type="text" value={sPassword} onChange={(e) => setSPassword(e.target.value)} placeholder="Blank = Google 1-Click" className={`${inputCls} mt-1`} />
                  </label>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Comm. Type:</label>
                  <CustomDropdown
                    value={sCommType}
                    onChange={(v) => setSCommType(v as any)}
                    size="sm"
                    options={[
                      { value: 'percent', label: '% of Payment' },
                      { value: 'flat', label: '₹ Flat / Hotel' },
                    ]}
                  />
                </div>
                <label className="block font-bold text-slate-700">
                  1st Sale ({sCommType === 'flat' ? '₹' : '%'}):
                  <input type="number" min={0} step="0.5" value={sCommVal} onChange={(e) => setSCommVal(e.target.value)} className={`${inputCls} mt-1 font-mono`} />
                </label>
                <label className="block font-bold text-slate-700">
                  Renewal %:
                  <input type="number" min={0} max={100} step="0.5" value={sRenewalPct} onChange={(e) => setSRenewalPct(e.target.value)} className={`${inputCls} mt-1 font-mono`} />
                </label>
              </div>
              <label className="flex items-center gap-2 font-semibold text-slate-700 pt-1">
                <input type="checkbox" checked={sAutoPaid} onChange={(e) => setSAutoPaid(e.target.checked)} />
                <span>Trusted rep: allow instant Paid activation without Saksham verification</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setIsSellerModalOpen(false)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={isPending} className={btnCls}>
                  {isPending ? 'Saving…' : 'Create Seller'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 10. Commission Payout Modal */}
      {payoutComm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-extrabold text-slate-950 font-display">
              💸 Pay Commission to {payoutComm.sellerName}
            </h3>
            <p className="text-xs text-slate-600">
              Hotel: <strong>{payoutComm.tenantName}</strong> · Commission Owed: <strong className="font-mono">₹{payoutComm.commissionAmount.toLocaleString('en-IN')}</strong>
            </p>
            <form onSubmit={handleMarkCommissionPaidSubmit} className="space-y-3 text-xs">
              <label className="block font-bold text-slate-700">
                Payout UPI / Bank UTR Reference *:
                <input required value={payoutRef} onChange={(e) => setPayoutRef(e.target.value)} placeholder="e.g. UPI-998877" className={`${inputCls} mt-1 font-mono`} />
              </label>
              <label className="block font-bold text-slate-700">
                Note (Optional):
                <input value={payoutNotes} onChange={(e) => setPayoutNotes(e.target.value)} placeholder="Paid via GPay" className={`${inputCls} mt-1`} />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayoutComm(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={isPending} className={btnCls}>Confirm Commission Paid</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 11. Claim Unmatched Bank Credit onto Hotel Modal */}
      {claimEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-950 font-display">
                  🏦 Assign Bank Credit to Hotel
                </h3>
                <p className="text-xs text-slate-600 font-mono">
                  ₹{claimEntry.creditAmount.toLocaleString('en-IN')} · UTR: {claimEntry.utrNumber}
                </p>
              </div>
              <button type="button" onClick={() => setClaimEntry(null)} className="text-slate-400 hover:text-slate-800 font-bold">✕</button>
            </div>
            <p className="text-[11px] bg-slate-50 rounded-xl p-2.5 border border-slate-200 text-slate-600">
              {claimEntry.narration}
            </p>
            <form onSubmit={handleClaimBankEntrySubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Client Hotel *:</label>
                <CustomDropdown
                  value={claimTenantId}
                  onChange={(v) => setClaimTenantId(v)}
                  size="sm"
                  options={tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.slug})` }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Billing Period:</label>
                  <CustomDropdown
                    value={claimBillingCycle}
                    onChange={(v) => setClaimBillingCycle(v as any)}
                    size="sm"
                    options={[
                      { value: 'monthly', label: '1 Month (+1 Mo)' },
                      { value: 'annual', label: '1 Year (+12 Mo)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Credit Seller:</label>
                  <CustomDropdown
                    value={claimSellerId}
                    onChange={(v) => setClaimSellerId(v)}
                    size="sm"
                    options={[
                      { value: '', label: 'Keep Hotel Original / HQ Direct' },
                      ...activeRosterSellers.map((s) => ({ value: s.id, label: s.fullName })),
                    ]}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setClaimEntry(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={isPending || !claimTenantId} className={btnCls}>
                  Verify Bank Credit &amp; Mark PAID
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
