'use client';

import Link from 'next/link';
import React, { useState } from 'react';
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
import { validateCashCompliance, validateGstin, validatePhone } from '@/lib/validation';
import { formatDateTime, formatStayDates } from '@/lib/format';
import {
  claimReceiptToGroupAction,
  createBillingGroupAction,
  fetchBillingGroupDetailAction,
  linkGroupReservationsAction,
  settleGroupBillingAction,
  simulateUnclaimedReceiptAction,
  unlinkGroupReservationAction,
  type SplitTenderInput,
} from './actions';

export interface BillingGroupSummary {
  id: string;
  name: string;
  groupType: 'wedding' | 'event' | 'corporate' | 'family' | 'group';
  hostName: string;
  hostPhone: string | null;
  billingScope: 'all' | 'room_only';
  status: string;
  roomCount: number;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
}

export interface GroupReservationOption {
  id: string;
  roomNumber: string;
  guestName: string;
  status: string;
  checkIn: string;
  checkOut: string;
}

export interface UnclaimedReceiptItem {
  id: string;
  provider: string;
  terminalIdCode?: string | null;
  method: string;
  amount: number;
  utrOrRrn?: string | null;
  payerVpa?: string | null;
  payerName?: string | null;
  receivedAt: string;
}

interface GroupBillingViewProps {
  groups: BillingGroupSummary[];
  selectedGroupDetail: any | null;
  allReservations: GroupReservationOption[];
  unclaimedReceipts: UnclaimedReceiptItem[];
  currency: string;
  readOnly: boolean;
}

function money(amount: number | null | undefined, currency = 'INR') {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    maximumFractionDigits: 2,
  }).format(safe);
}

export function GroupBillingView({
  groups,
  selectedGroupDetail: initialDetail,
  allReservations,
  unclaimedReceipts: initialReceipts,
  currency,
  readOnly,
}: GroupBillingViewProps) {
  const router = useRouter();
  const [detail, setDetail] = useState<any | null>(initialDetail);
  const [unclaimedReceipts, setUnclaimedReceipts] = useState<UnclaimedReceiptItem[]>(initialReceipts);
  const [showCreateForm, setShowCreateForm] = useState(groups.length === 0);
  const [showLinkRooms, setShowLinkRooms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Group form
  const [groupName, setGroupName] = useState('');
  const [groupType, setGroupType] = useState<'wedding' | 'event' | 'corporate' | 'family' | 'group'>('wedding');
  const [hostName, setHostName] = useState('');
  const [hostPhone, setHostPhone] = useState('');
  const [hostGstin, setHostGstin] = useState('');
  const [billingScope, setBillingScope] = useState<'all' | 'room_only'>('all');
  const [selectedRoomResIds, setSelectedRoomResIds] = useState<string[]>([]);
  const [linkExtraResIds, setLinkExtraResIds] = useState<string[]>([]);

  // Multi-Payer Split Tenders
  const remainingDue = Number(detail?.summary?.balanceDue ?? 0);
  const [tenders, setTenders] = useState<SplitTenderInput[]>([
    {
      method: 'qr_box',
      amount: remainingDue > 0 ? remainingDue : 0,
      payerName: detail?.group?.hostName || '',
      reference: '',
    },
  ]);

  async function refreshGroup(groupId: string) {
    const res = await fetchBillingGroupDetailAction(groupId);
    if (res.ok && res.detail) {
      setDetail(res.detail);
      const nextDue = Number(res.detail.summary?.balanceDue ?? 0);
      setTenders([
        {
          method: 'qr_box',
          amount: nextDue > 0 ? nextDue : 0,
          payerName: res.detail.group?.hostName || '',
          reference: '',
        },
      ]);
    }
    router.refresh();
  }

  async function handleSelectGroup(groupId: string) {
    setError(null);
    setNotice(null);
    router.push(`/billing?mode=group&groupId=${groupId}`);
    await refreshGroup(groupId);
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupName.trim() || !hostName.trim()) {
      setError('Enter an Event/Group Name and Primary Host Payer Name.');
      return;
    }
    const phoneErr = hostPhone.trim() ? validatePhone(hostPhone, false) : null;
    const gstErr = hostGstin.trim() ? validateGstin(hostGstin, false) : null;
    if (phoneErr || gstErr) {
      setError(phoneErr || gstErr);
      return;
    }
    setError(null);
    setSaving(true);
    const res = await createBillingGroupAction({
      name: groupName.trim(),
      groupType,
      hostName: hostName.trim(),
      hostPhone: hostPhone.trim() || undefined,
      hostGstin: hostGstin.trim() || undefined,
      billingScope,
      reservationIds: selectedRoomResIds,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setShowCreateForm(false);
    setGroupName('');
    setHostName('');
    setHostPhone('');
    setSelectedRoomResIds([]);
    setNotice(`Billing Group "${res.group.name}" created with ${selectedRoomResIds.length} room(s).`);
    router.push(`/billing?mode=group&groupId=${res.group.id}`);
    await refreshGroup(res.group.id);
  }

  async function handleLinkMoreRooms() {
    if (!detail?.group?.id || linkExtraResIds.length === 0) return;
    setError(null);
    setSaving(true);
    const res = await linkGroupReservationsAction(detail.group.id, linkExtraResIds);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setLinkExtraResIds([]);
    setShowLinkRooms(false);
    setNotice('Rooms added to Wedding / Event Group.');
    await refreshGroup(detail.group.id);
  }

  async function handleUnlinkRoom(reservationId: string) {
    if (!detail?.group?.id) return;
    setSaving(true);
    const res = await unlinkGroupReservationAction(detail.group.id, reservationId);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Room removed from group.');
    await refreshGroup(detail.group.id);
  }

  function addTenderRow() {
    const alreadyAllocated = tenders.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const left = Math.max(0, Math.round((remainingDue - alreadyAllocated) * 100) / 100);
    setTenders((prev) => [
      ...prev,
      { method: 'cash', amount: left, payerName: '', reference: '' },
    ]);
  }

  function splitTwoPayers() {
    if (remainingDue <= 0) return;
    const half1 = Math.round((remainingDue / 2) * 100) / 100;
    const half2 = Math.round((remainingDue - half1) * 100) / 100;
    setTenders([
      {
        method: 'qr_box',
        amount: half1,
        payerName: detail?.group?.hostName || 'Payer 1 (Host)',
        reference: '',
      },
      {
        method: 'pos_machine',
        amount: half2,
        payerName: 'Payer 2 (Family / Co-Host)',
        reference: '',
      },
    ]);
  }

  async function handleSettleGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!detail?.group?.id) return;
    const validTenders = tenders.filter((t) => Number(t.amount) > 0);
    if (validTenders.length === 0) {
      setError('Enter at least one positive payment amount.');
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    const res = await settleGroupBillingAction(detail.group.id, validTenders);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(
      `Recorded ${res.paymentsCount} room allocation payment(s). Remaining Group Balance: ${money(res.groupRemainingBalance, currency)}.`,
    );
    await refreshGroup(detail.group.id);
  }

  async function handleClaimReceiptToGroup(receiptId: string) {
    if (!detail?.group?.id) return;
    setError(null);
    setSaving(true);
    const res = await claimReceiptToGroupAction(detail.group.id, receiptId);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setUnclaimedReceipts((prev) => prev.filter((r) => r.id !== receiptId));
    setNotice(
      `QR / Machine receipt applied to ${detail.group.name}. Remaining Group Balance: ${money(res.groupRemainingBalance, currency)}.`,
    );
    await refreshGroup(detail.group.id);
  }

  async function handleSimulateQrBoxDrop() {
    const sampleAmt = remainingDue > 5000 ? 5000 : Math.max(500, Math.round(remainingDue / 2) || 2500);
    const res = await simulateUnclaimedReceiptAction(sampleAmt, 'paytm_edc', detail?.group?.hostName || 'Wedding Host');
    if (res.ok && res.receipt) {
      setUnclaimedReceipts((prev) => [res.receipt, ...prev]);
      setNotice(`Simulated incoming QR Box receipt of ${money(sampleAmt, currency)} ready to apply.`);
    }
  }

  const totalTenderedNow = tenders.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const afterSettlementBalance = Math.max(0, Math.round((remainingDue - totalTenderedNow) * 100) / 100);
  const linkedSet = new Set<string>((detail?.rooms ?? []).map((r: any) => r.reservationId));
  const unlinkedReservations = allReservations.filter((r) => r.status !== 'cancelled' && !linkedSet.has(r.id));

  return (
    <div className="space-y-5">
      {/* Feedback Banners */}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Group Selector + Create New Group Bar */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-foreground">
              Wedding / Event Master Billing (Multi-Room &amp; Multi-Payer)
            </h3>
            <p className="text-xs text-muted-foreground">
              Combine multiple guest rooms under 1 event block so 1, 2, or more payers can settle across all rooms together via QR, POS, or Cash.
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className={btnCls}
            >
              {showCreateForm ? 'Close Group Form' : '+ New Wedding / Event Group'}
            </button>
          )}
        </div>

        {groups.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
            <span className="text-xs font-bold text-muted-foreground mr-1">Active Groups:</span>
            {groups.map((g) => {
              const active = detail?.group?.id === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => void handleSelectGroup(g.id)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : 'border-border bg-muted/40 text-foreground hover:bg-muted'
                  }`}
                >
                  <span>{g.name}</span>
                  <span className="ml-1.5 opacity-80 font-mono">
                    ({g.roomCount}R · {g.balanceDue > 0 ? `Due ${money(g.balanceDue, currency)}` : 'Paid'})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Create New Billing Group Form */}
        {showCreateForm && !readOnly && (
          <form onSubmit={handleCreateGroup} className="mt-3 space-y-4 rounded-2xl border border-border bg-muted/20 p-4 sm:p-5">
            <h4 className="text-sm font-extrabold text-foreground">Create Wedding / Event Billing Group</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Event / Group Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sharma Wedding Block"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Primary Host / Payer *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rajesh Sharma"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Host Phone (WhatsApp)</label>
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={hostPhone}
                  onChange={(e) => setHostPhone(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Group Type</label>
                <CustomDropdown
                  value={groupType}
                  onChange={(v) => setGroupType(v as any)}
                  options={[
                    { value: 'wedding', label: 'Wedding / Marriage Block' },
                    { value: 'event', label: 'Conference / Event' },
                    { value: 'family', label: 'Family Gathering' },
                    { value: 'corporate', label: 'Corporate Delegation' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Sponsor Charge Scope</label>
                <CustomDropdown
                  value={billingScope}
                  onChange={(v) => setBillingScope(v as any)}
                  options={[
                    { value: 'all', label: 'All Room & Extra Charges Covered' },
                    { value: 'room_only', label: 'Room Tariff Only (Guests Pay Extras)' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Host / Event GSTIN (Optional)</label>
                <input
                  type="text"
                  maxLength={15}
                  placeholder="15-char GSTIN if B2B"
                  value={hostGstin}
                  onChange={(e) => setHostGstin(e.target.value.toUpperCase())}
                  className={`${inputCls} font-mono uppercase`}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-foreground">
                Select Rooms to Include ({selectedRoomResIds.length} selected)
              </label>
              <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3">
                {allReservations
                  .filter((r) => r.status !== 'cancelled')
                  .map((r) => {
                    const checked = selectedRoomResIds.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className={`flex items-center gap-2 rounded-lg border p-2 text-xs cursor-pointer transition-colors ${
                          checked ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedRoomResIds((prev) => [...prev, r.id]);
                            else setSelectedRoomResIds((prev) => prev.filter((id) => id !== r.id));
                          }}
                          className="h-4 w-4 accent-primary rounded"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">
                            Room {r.roomNumber} · {r.guestName}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatStayDates(r.checkIn, r.checkOut)}
                          </p>
                        </div>
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateForm(false)} className={btnGhostCls}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={btnCls}>
                {saving ? 'Creating Group…' : 'Create Wedding / Event Group'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Active Selected Group View */}
      {detail?.group && (
        <>
          {/* KPI Summary */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              label="Linked Rooms"
              value={String(detail.summary.roomCount)}
              detail={`${detail.group.billingScope === 'room_only' ? 'Room Tariff Only' : 'All Charges Included'}`}
            />
            <StatCard
              label="Combined Group Bill"
              value={money(detail.summary.totalBilled, currency)}
              detail={`Host: ${detail.group.hostName}`}
            />
            <StatCard
              label="Collected So Far"
              value={money(detail.summary.totalPaid, currency)}
              detail={`${detail.payments?.length ?? 0} allocated payment(s)`}
            />
            <div
              className={`rounded-2xl border p-4 sm:p-5 shadow-2xs ${
                detail.summary.balanceDue <= 0.01
                  ? 'border-emerald-500/30 bg-emerald-500/5'
                  : 'border-rose-500/30 bg-rose-500/5'
              }`}
            >
              <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Group Balance Due
              </p>
              <p
                className={`mt-2 font-display text-2xl sm:text-3xl font-black tabular-nums ${
                  detail.summary.balanceDue <= 0.01
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {money(detail.summary.balanceDue, currency)}
              </p>
              <p className="mt-1 text-xs font-semibold text-muted-foreground">
                {detail.summary.balanceDue <= 0.01 ? '✓ All linked rooms settled' : 'Ready for 1 or Multi-Payer Settlement'}
              </p>
            </div>
          </div>

          {/* Live Incoming Counter QR / Machine Receipts Inbox */}
          {!readOnly && (
            <section className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-foreground">
                    Live Standalone QR Box / Machine Receipts ({unclaimedReceipts.length})
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    When a family payer scans the counter QR box directly without specifying a room, the receipt lands here to apply in 1 click.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSimulateQrBoxDrop()}
                  className={`${btnGhostCls} min-h-[34px] px-3 py-1 text-xs`}
                >
                  + Simulate QR Box Payment
                </button>
              </div>
              {unclaimedReceipts.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {unclaimedReceipts.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-foreground">
                          {money(rec.amount, currency)} · <span className="uppercase">{rec.provider}</span>
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {rec.payerName || 'Walk-in Payer'} · UTR {rec.utrOrRrn || 'Pending'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleClaimReceiptToGroup(rec.id)}
                        className={`${btnCls} min-h-[34px] px-3 py-1 text-xs shrink-0`}
                      >
                        Apply to Group
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Linked Rooms Breakdown */}
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3.5 sm:px-6">
              <div>
                <h4 className="font-display text-base font-extrabold text-foreground">
                  Rooms Included in {detail.group.name}
                </h4>
                <p className="text-xs text-muted-foreground">
                  Group payments automatically clear balances across these rooms while keeping individual GST folios intact.
                </p>
              </div>
              {!readOnly && unlinkedReservations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowLinkRooms((v) => !v)}
                  className={`${btnGhostCls} min-h-[36px] px-3 py-1.5 text-xs`}
                >
                  {showLinkRooms ? 'Hide Room Picker' : `+ Link More Rooms (${unlinkedReservations.length})`}
                </button>
              )}
            </div>

            {showLinkRooms && unlinkedReservations.length > 0 && (
              <div className="border-b border-border bg-muted/20 p-4 space-y-3">
                <p className="text-xs font-bold text-foreground">Check rooms to add into {detail.group.name}:</p>
                <div className="grid max-h-40 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                  {unlinkedReservations.map((r) => (
                    <label key={r.id} className="flex items-center gap-2 rounded-lg border border-border bg-card p-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={linkExtraResIds.includes(r.id)}
                        onChange={(e) => {
                          if (e.target.checked) setLinkExtraResIds((p) => [...p, r.id]);
                          else setLinkExtraResIds((p) => p.filter((x) => x !== r.id));
                        }}
                        className="h-4 w-4 accent-primary rounded"
                      />
                      <span className="font-bold text-foreground truncate">
                        Room {r.roomNumber} · {r.guestName}
                      </span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving || linkExtraResIds.length === 0}
                    onClick={() => void handleLinkMoreRooms()}
                    className={`${btnCls} min-h-[36px] px-4 py-1.5 text-xs`}
                  >
                    Attach Selected Rooms
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                <thead className="border-b border-border bg-muted/50 text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Staying Guest</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Billed</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Due</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(detail.rooms ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-xs text-muted-foreground">
                        No rooms linked yet. Use &quot;Link More Rooms&quot; above to add rooms to this event block.
                      </td>
                    </tr>
                  ) : (
                    detail.rooms.map((rm: any) => (
                      <tr key={rm.reservationId} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-mono font-extrabold text-foreground">Room {rm.roomNumber}</td>
                        <td className="px-4 py-3 font-semibold text-foreground">{rm.guestName}</td>
                        <td className="px-4 py-3 text-muted-foreground">{formatStayDates(rm.checkIn, rm.checkOut)}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={rm.reservationStatus} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-foreground">
                          {money(rm.total, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          {money(rm.paidTotal, currency)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-black ${
                            rm.balanceDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {money(rm.balanceDue, currency)}
                        </td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <Link
                            href={`/billing?reservationId=${rm.reservationId}`}
                            className="text-xs font-bold text-primary hover:underline"
                          >
                            Open Folio
                          </Link>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => void handleUnlinkRoom(rm.reservationId)}
                              className="text-xs font-semibold text-muted-foreground hover:text-rose-600 cursor-pointer"
                            >
                              Detach
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Multi-Payer Split Settlement Engine */}
          {!readOnly && (
            <form onSubmit={handleSettleGroup} className="rounded-2xl border border-primary/40 bg-card p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <span className="inline-flex rounded-md bg-primary px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary-foreground">
                    Multi-Payer Split Settlement
                  </span>
                  <h4 className="mt-1 text-base font-extrabold text-foreground">
                    Accept Payment from 1, 2, or Any Number of Payers
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Example: Father pays ₹25,000 on QR Box, Uncle pays ₹20,000 on Card EDC, and remaining ₹15,000 in Cash.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {remainingDue > 0 && (
                    <button
                      type="button"
                      onClick={splitTwoPayers}
                      className={`${btnGhostCls} min-h-[34px] px-3 py-1 text-xs`}
                    >
                      Split 50/50 Across 2 Payers
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={addTenderRow}
                    className={`${btnGhostCls} min-h-[34px] px-3 py-1 text-xs`}
                  >
                    + Add Another Payer / Mode
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {tenders.map((t, idx) => {
                  const rowCheck = validateCashCompliance(t.method, Number(t.amount), t.panNumber);
                  return (
                  <div
                    key={idx}
                    className="grid gap-2.5 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-12 items-start"
                  >
                    <div className="sm:col-span-3 min-w-0">
                      <label className="mb-1 block text-[11px] font-bold text-foreground">
                        Payer {idx + 1} Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Rajesh Sharma / Co-Host"
                        value={t.payerName ?? ''}
                        onChange={(e) =>
                          setTenders((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, payerName: e.target.value } : row)),
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-3 min-w-0">
                      <label className="mb-1 block text-[11px] font-bold text-foreground">Payment Mode</label>
                      <CustomDropdown
                        value={t.method}
                        onChange={(val) =>
                          setTenders((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, method: val as any } : row)),
                          )
                        }
                        options={[
                          { value: 'qr_box', label: 'Counter QR Box / Soundbox' },
                          { value: 'upi', label: 'Dynamic UPI QR / VPA' },
                          { value: 'pos_machine', label: 'POS EDC Machine (Card/Tap)' },
                          { value: 'cash', label: 'Cash (INR)' },
                          { value: 'card', label: 'Card (Manual Slip)' },
                          { value: 'bank_transfer', label: 'NEFT / RTGS Transfer' },
                        ]}
                      />
                    </div>
                    <div className="sm:col-span-2 min-w-0">
                      <label className="mb-1 block text-[11px] font-bold text-foreground">Amount (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        data-error-managed="true"
                        aria-invalid={Boolean(rowCheck.amountError)}
                        value={t.amount}
                        onChange={(e) =>
                          setTenders((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, amount: parseFloat(e.target.value) || 0 } : row)),
                          )
                        }
                        className={inputCls}
                      />
                      <FieldError message={rowCheck.amountError} />
                    </div>
                    <div className="sm:col-span-3 min-w-0">
                      <label className="mb-1 block text-[11px] font-bold text-foreground">
                        {t.method === 'cash' && t.amount > 50000 ? 'PAN Number *' : 'UTR / Card Ref (Optional)'}
                      </label>
                      {t.method === 'cash' && t.amount > 50000 ? (
                        <>
                          <input
                            type="text"
                            required
                            maxLength={10}
                            data-error-managed="true"
                            aria-invalid={Boolean(rowCheck.panError)}
                            placeholder="ABCDE1234F"
                            value={t.panNumber ?? ''}
                            onChange={(e) =>
                              setTenders((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, panNumber: e.target.value.toUpperCase() } : row)),
                              )
                            }
                            className={`${inputCls} uppercase font-mono`}
                          />
                          <FieldError message={rowCheck.panError} />
                        </>
                      ) : (
                        <input
                          type="text"
                          placeholder="UTR / RRN / Note"
                          value={t.reference ?? ''}
                          onChange={(e) =>
                            setTenders((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, reference: e.target.value } : row)),
                            )
                          }
                          className={inputCls}
                        />
                      )}
                    </div>
                    <div className="sm:col-span-1 flex justify-end pt-5">
                      {tenders.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setTenders((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-300 cursor-pointer"
                          title="Remove payment line"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3.5">
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-foreground">
                    Paying Now: <span className="font-mono text-sm">{money(totalTenderedNow, currency)}</span> across{' '}
                    {tenders.filter((t) => t.amount > 0).length} tender(s)
                  </p>
                  <p className="text-muted-foreground">
                    Remaining Group Balance After Settlement:{' '}
                    <span className="font-mono font-bold text-foreground">{money(afterSettlementBalance, currency)}</span>
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={saving || totalTenderedNow <= 0}
                  className={btnCls}
                >
                  {saving ? 'Allocating Payments…' : `Settle ${money(totalTenderedNow, currency)} Across Group`}
                </button>
              </div>
            </form>
          )}

          {/* Group Payment History */}
          <section className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <h4 className="text-sm font-extrabold text-foreground">
                Group Payer Ledger ({detail.payments?.length ?? 0} entries)
              </h4>
              <button
                type="button"
                onClick={() => window.print()}
                className={`${btnGhostCls} min-h-[34px] px-3 py-1 text-xs`}
              >
                🖨️ Print Group Statement
              </button>
            </div>
            {(detail.payments ?? []).length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">No payments collected on this group yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {detail.payments.map((p: any) => (
                  <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-foreground">
                        <span className="uppercase">{p.method.replace('_', ' ')}</span> · Room {p.roomNumber}
                        {p.payerName && (
                          <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                            Paid by: {p.payerName}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDateTime(p.createdAt)}
                        {p.reference ? ` · Ref: ${p.reference}` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-extrabold text-sm text-emerald-600 dark:text-emerald-400">
                      {money(p.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
