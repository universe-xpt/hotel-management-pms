'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  btnCls,
  btnDangerCls,
  btnGhostCls,
  CustomDatePicker,
  CustomDropdown,
  CustomTimePicker,
  FieldError,
  inputCls,
  StatusBadge,
} from '@/components/ui';
import {
  validateEmail,
  validateIdentityNumber,
  validateNationality,
  validatePersonName,
  validatePhone,
} from '@/lib/validation';
import { formatStayDates } from '@/lib/format';
import {
  addCompanionInlineAction,
  fetchReservationStayDetailsAction,
  markNoShowInlineAction,
  postPolicyChargeInlineAction,
  removeCompanionInlineAction,
  searchGuestProfiles,
  shiftReservationRoomInlineAction,
  transitionReservationStatusAction,
  updateReservationStayAction,
  updateStayGuestProfileAction,
  type ReservationStayDetail,
  type StayRoomOption,
} from './actions';
import { WhatsAppVoucherModal } from './whatsapp-voucher-modal';

interface StayManageModalProps {
  reservationId: string | null;
  isOpen: boolean;
  onClose: () => void;
  currency: string;
  hotelName?: string;
  defaultCheckInTime?: string;
  defaultCheckOutTime?: string;
  readOnly?: boolean;
  userRole?: string;
  initialTab?: 'stay' | 'guest' | 'room';
  onChanged?: () => void;
}

function addDaysIso(isoDate: string, delta: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function diffNightsIso(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86_400_000));
}

function calcEstimatedHours(checkIn: string, checkInTime: string, checkOut: string, checkOutTime: string): number {
  const start = new Date(`${checkIn}T${checkInTime}:00`).getTime();
  const end = new Date(`${checkOut}T${checkOutTime}:00`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 2;
  const mins = (end - start) / 60_000;
  return Math.max(2, Math.ceil((mins - 30) / 60));
}

function fmtMoney(amount: number, currency: string) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function StayManageModal({
  reservationId,
  isOpen,
  onClose,
  currency,
  hotelName = 'Hotel Desk',
  defaultCheckInTime = '12:00',
  defaultCheckOutTime = '11:00',
  readOnly = false,
  userRole = 'front_desk',
  initialTab = 'stay',
  onChanged,
}: StayManageModalProps) {
  const [activeTab, setActiveTab] = useState<'stay' | 'guest' | 'room'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReservationStayDetail | null>(null);
  const [rooms, setRooms] = useState<StayRoomOption[]>([]);
  const [showWhatsApp, setShowWhatsApp] = useState(false);
  const [showCheckoutBalanceConfirm, setShowCheckoutBalanceConfirm] = useState(false);
  const activeReqRef = useRef(0);

  // Stay form state
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [checkInTime, setCheckInTime] = useState(defaultCheckInTime);
  const [checkOutTime, setCheckOutTime] = useState(defaultCheckOutTime);
  const [rateMode, setRateMode] = useState<'nightly' | 'hourly'>('nightly');
  const [bookingSource, setBookingSource] = useState('direct');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [specialRequests, setSpecialRequests] = useState('');
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [unitRateOverride, setUnitRateOverride] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  // Guest edit state
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestNationality, setGuestNationality] = useState('');
  const [guestVip, setGuestVip] = useState(false);
  const [guestNotes, setGuestNotes] = useState('');

  const checkOutDateError =
    checkIn && checkOut
      ? rateMode === 'hourly'
        ? checkOut < checkIn
          ? 'Check-out date cannot be before check-in date.'
          : null
        : checkOut <= checkIn
          ? 'Check-out date must be after check-in date.'
          : null
      : null;

  const checkOutTimeError =
    checkIn && checkOut && checkIn === checkOut && checkInTime && checkOutTime && checkOutTime <= checkInTime
      ? 'Check-out time must be later than check-in time.'
      : null;

  const unitRateError =
    overrideEnabled && unitRateOverride.trim() !== '' && (!Number.isFinite(Number(unitRateOverride)) || Number(unitRateOverride) < 0)
      ? 'Enter a valid rate (₹0 or greater).'
      : null;

  const overrideReasonError =
    overrideEnabled && unitRateOverride.trim() !== '' && !overrideReason.trim()
      ? 'Enter a reason for the manual rate override.'
      : null;

  const guestNameError = validatePersonName(guestName, true, 'Primary guest full name');
  const guestPhoneError = guestPhone.trim() ? validatePhone(guestPhone, false) : null;
  const guestEmailError = guestEmail.trim() ? validateEmail(guestEmail, false) : null;
  const guestNationalityError = guestNationality.trim()
    ? validateNationality(guestNationality, false)
    : null;

  // Companion quick add state
  const [companionMode, setCompanionMode] = useState<'none' | 'search' | 'new'>('none');
  const [companionQuery, setCompanionQuery] = useState('');
  const [companionResults, setCompanionResults] = useState<
    { id: string; fullName: string; phone: string | null; email: string | null; vip: boolean }[]
  >([]);
  const [companionActiveIdx, setCompanionActiveIdx] = useState(-1);
  const [searchingCompanions, setSearchingCompanions] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompPhone, setNewCompPhone] = useState('');
  const [newCompIdType, setNewCompIdType] = useState('aadhaar');
  const [newCompIdNumber, setNewCompIdNumber] = useState('');
  const [compTouched, setCompTouched] = useState(false);

  const compNameError =
    compTouched || newCompName.trim() !== ''
      ? validatePersonName(newCompName, true, 'Companion full name')
      : null;
  const compPhoneError =
    compTouched || newCompPhone.trim() !== '' ? validatePhone(newCompPhone, true) : null;
  const compIdError =
    compTouched || newCompIdNumber.trim() !== ''
      ? validateIdentityNumber(newCompIdType, newCompIdNumber, true)
      : null;

  // Room shift + Policy charge state
  const [targetRoomId, setTargetRoomId] = useState('');
  const [tariffAdjustment, setTariffAdjustment] = useState('0');
  const [shiftReason, setShiftReason] = useState('');
  const [policyType, setPolicyType] = useState<'early_checkin' | 'late_checkout'>('late_checkout');
  const [policyAmount, setPolicyAmount] = useState('');
  const [policyNotes, setPolicyNotes] = useState('');

  const tariffAdjustmentError =
    tariffAdjustment.trim() !== '' &&
    (!Number.isFinite(Number(tariffAdjustment)) || Number(tariffAdjustment) < 0)
      ? 'Enter a valid adjustment (₹0 or greater).'
      : null;
  const policyAmountError =
    policyAmount.trim() !== '' &&
    (!Number.isFinite(Number(policyAmount)) || Number(policyAmount) <= 0)
      ? 'Enter a positive surcharge amount greater than ₹0.'
      : null;

  const hydrateForms = useCallback((d: ReservationStayDetail, allRooms: StayRoomOption[]) => {
    setCheckIn(d.checkIn);
    setCheckOut(d.checkOut);
    setCheckInTime(d.checkInTime || defaultCheckInTime);
    setCheckOutTime(d.checkOutTime || defaultCheckOutTime);
    setRateMode(d.rateMode);
    setBookingSource((d.bookingSource || 'direct').toLowerCase());
    setAdults(d.adults ?? 1);
    setChildren(d.children ?? 0);
    setSpecialRequests(d.specialRequests ?? '');

    const hasOverride = d.overrideReason !== null || d.priceOverride !== null;
    setOverrideEnabled(hasOverride);
    setUnitRateOverride(hasOverride ? String(d.unitRate ?? '') : '');
    setOverrideReason(d.overrideReason ?? '');

    setGuestName(d.guestName || '');
    setGuestPhone(d.guestPhone || '');
    setGuestEmail(d.guestEmail || '');
    setGuestNationality(d.guestNationality || '');
    setGuestVip(Boolean(d.guestVip));
    setGuestNotes(d.guestNotes || '');

    const altRoom = allRooms.find((r) => r.id !== d.roomId && r.status !== 'maintenance');
    setTargetRoomId(altRoom?.id ?? '');
    setTariffAdjustment('0');
    setShiftReason('');
    setShowCheckoutBalanceConfirm(false);
  }, []);

  const loadDetails = useCallback(async () => {
    if (!reservationId) return;
    const reqId = ++activeReqRef.current;
    setLoading(true);
    setError(null);
    const res = await fetchReservationStayDetailsAction(reservationId);
    if (reqId !== activeReqRef.current) return;
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDetail(res.reservation);
    setRooms(res.rooms);
    hydrateForms(res.reservation, res.rooms);
  }, [reservationId, hydrateForms]);

  useEffect(() => {
    if (!isOpen || !reservationId) return;
    setActiveTab(initialTab);
    setSaving(false);
    setDetail(null);
    setNotice(null);
    setError(null);
    setCompanionMode('none');
    void loadDetails();
  }, [isOpen, reservationId, initialTab, loadDetails]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showWhatsApp) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showWhatsApp, onClose]);

  const canOverrideRate = userRole === 'owner' || userRole === 'manager';
  const stayClosed = detail?.status === 'checked_out' || detail?.status === 'cancelled';
  const invoiceLocked = Boolean(detail?.folio?.hasIssuedInvoice);
  const financialLocked = readOnly || stayClosed || invoiceLocked;

  const estimatedPreview = useMemo(() => {
    if (!detail) return { units: 1, label: 'night', unitRate: 0, total: 0, diff: 0 };
    const defaultRate = rateMode === 'hourly' ? detail.roomHourlyRate : detail.roomBaseRate;
    const parsedOverride =
      overrideEnabled && unitRateOverride.trim() !== '' && Number.isFinite(Number(unitRateOverride))
        ? Number(unitRateOverride)
        : null;
    const unitRate =
      parsedOverride !== null
        ? parsedOverride
        : rateMode !== detail.rateMode
        ? defaultRate
        : detail.unitRate || defaultRate;

    const units =
      rateMode === 'hourly'
        ? calcEstimatedHours(checkIn, checkInTime, checkOut, checkOutTime)
        : diffNightsIso(checkIn, checkOut);
    const total = Math.round(unitRate * units * 100) / 100;
    const diff = Math.round((total - detail.totalAmount) * 100) / 100;
    return {
      units,
      label: rateMode === 'hourly' ? (units === 1 ? 'hr' : 'hrs') : units === 1 ? 'night' : 'nights',
      unitRate,
      total,
      diff,
    };
  }, [detail, rateMode, overrideEnabled, unitRateOverride, checkIn, checkInTime, checkOut, checkOutTime]);

  if (!isOpen || !reservationId) return null;

  async function submitStay(closeAfter = false) {
    if (!detail || readOnly) return;
    setError(null);
    setNotice(null);

    const allowedSources = new Set(['direct', 'walk_in', 'makemytrip', 'booking_com', 'agoda', 'expedia', 'airbnb', 'corporate']);
    const payload: Record<string, unknown> = {
      adults,
      children,
      specialRequests: specialRequests.trim() || null,
      ...(allowedSources.has(bookingSource) ? { bookingSource } : {}),
    };

    if (!financialLocked) {
      if (checkOutDateError || checkOutTimeError || unitRateError || overrideReasonError) {
        setError(checkOutDateError || checkOutTimeError || unitRateError || overrideReasonError);
        return;
      }
      payload.checkIn = checkIn;
      payload.checkOut = checkOut;
      payload.checkInTime = checkInTime;
      payload.checkOutTime = checkOutTime;
      payload.rateMode = rateMode;

      if (canOverrideRate) {
        if (overrideEnabled) {
          const val = Number(unitRateOverride);
          payload.unitRateOverride = val;
          payload.overrideReason = overrideReason.trim();
        } else if (detail.overrideReason || detail.priceOverride !== null) {
          payload.unitRateOverride = null;
          payload.overrideReason = null;
        }
      }
    }

    setSaving(true);
    const res = await updateReservationStayAction(detail.id, payload as any);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onChanged?.();
    if (closeAfter) {
      onClose();
      return;
    }
    setNotice('Stay details and folio tariff updated.');
    await loadDetails();
  }

  async function handleSaveStay(e: React.FormEvent) {
    e.preventDefault();
    await submitStay(false);
  }

  async function handleSaveGuest(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || readOnly) return;
    if (guestNameError || guestPhoneError || guestEmailError || guestNationalityError) {
      setError(guestNameError || guestPhoneError || guestEmailError || guestNationalityError);
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    const res = await updateStayGuestProfileAction(detail.guestId, {
      fullName: guestName.trim(),
      phone: guestPhone.trim() || undefined,
      email: guestEmail.trim(),
      nationality: guestNationality.trim() || undefined,
      vip: guestVip,
      notes: guestNotes.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Guest profile updated across stay and CRM.');
    await loadDetails();
    onChanged?.();
  }

  async function handleSearchCompanions(q: string) {
    setCompanionQuery(q);
    if (q.trim().length < 2) {
      setCompanionResults([]);
      return;
    }
    setSearchingCompanions(true);
    try {
      const list = await searchGuestProfiles(q);
      const linked = new Set((detail?.guests ?? []).map((g) => g.id));
      const filtered = list.filter((g) => !linked.has(g.id));
      setCompanionResults(filtered);
      setCompanionActiveIdx(filtered.length > 0 ? 0 : -1);
    } catch {
      setCompanionResults([]);
      setCompanionActiveIdx(-1);
    } finally {
      setSearchingCompanions(false);
    }
  }

  async function handleAttachExistingCompanion(guestId: string) {
    if (!detail) return;
    setError(null);
    setSaving(true);
    const res = await addCompanionInlineAction(detail.id, { guestId });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Companion added to reservation.');
    setCompanionMode('none');
    setCompanionQuery('');
    setCompanionResults([]);
    await loadDetails();
    onChanged?.();
  }

  async function handleCreateCompanion(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setCompTouched(true);
    const nErr = validatePersonName(newCompName, true, 'Companion full name');
    const pErr = validatePhone(newCompPhone, true);
    const idErr = validateIdentityNumber(newCompIdType, newCompIdNumber, true);
    if (nErr || pErr || idErr) {
      setError(nErr || pErr || idErr);
      return;
    }
    setError(null);
    setSaving(true);
    const res = await addCompanionInlineAction(detail.id, {
      newGuest: {
        fullName: newCompName.trim(),
        phone: newCompPhone.trim(),
        idType: newCompIdType,
        idNumber: newCompIdNumber.trim(),
      },
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('New companion registered and added to stay.');
    setCompanionMode('none');
    setNewCompName('');
    setNewCompPhone('');
    setNewCompIdNumber('');
    await loadDetails();
    onChanged?.();
  }

  async function handleRemoveCompanion(guestId: string) {
    if (!detail) return;
    setError(null);
    setSaving(true);
    const res = await removeCompanionInlineAction(detail.id, guestId);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Companion removed from reservation.');
    await loadDetails();
    onChanged?.();
  }

  async function handleShiftRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !targetRoomId || readOnly) return;
    if (tariffAdjustmentError) {
      setError(tariffAdjustmentError);
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    const adj = Number(tariffAdjustment) || 0;
    const res = await shiftReservationRoomInlineAction(detail.id, targetRoomId, adj, shiftReason.trim());
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(`Guest shifted to Room ${res.shiftedToRoom}.`);
    await loadDetails();
    onChanged?.();
  }

  async function handlePolicyCharge(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || readOnly) return;
    const amt = Number(policyAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a positive surcharge amount.');
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    const res = await postPolicyChargeInlineAction(detail.id, policyType, amt, policyNotes.trim());
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice(`Surcharge of ${fmtMoney(res.chargeAdded, currency)} (incl. GST) posted to folio.`);
    setPolicyAmount('');
    setPolicyNotes('');
    await loadDetails();
    onChanged?.();
  }

  async function handleStatusAction(action: 'check-in' | 'check-out' | 'cancel') {
    if (!detail || readOnly) return;
    if (action === 'check-out' && detail.folio && detail.folio.balance > 0 && !showCheckoutBalanceConfirm) {
      setShowCheckoutBalanceConfirm(true);
      return;
    }
    if (action === 'cancel' && !window.confirm(`Cancel reservation for ${detail.guestName}?`)) return;

    setError(null);
    setNotice(null);
    setSaving(true);
    const res = await transitionReservationStatusAction(
      detail.id,
      action,
      action === 'check-out' && showCheckoutBalanceConfirm,
    );
    setSaving(false);
    if (!res.ok) {
      if (action === 'check-out' && !showCheckoutBalanceConfirm && /unsettled|KOT|check-out/i.test(res.error)) {
        setShowCheckoutBalanceConfirm(true);
      }
      setError(res.error);
      return;
    }
    setShowCheckoutBalanceConfirm(false);
    const labels = { 'check-in': 'Guest checked in.', 'check-out': 'Guest checked out.', cancel: 'Reservation cancelled.' };
    setNotice(labels[action]);
    await loadDetails();
    onChanged?.();
  }

  async function handleNoShow() {
    if (!detail || readOnly) return;
    if (!window.confirm(`Mark ${detail.guestName} as No-Show and release Room ${detail.roomNumber}?`)) return;
    setError(null);
    setSaving(true);
    const res = await markNoShowInlineAction(detail.id);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice('Marked as No-Show and room released.');
    await loadDetails();
    onChanged?.();
  }

  const eligibleShiftRooms = rooms.filter((r) => detail && r.id !== detail.roomId && r.status !== 'maintenance');

  function applyTargetRoomDiff(roomId: string) {
    setTargetRoomId(roomId);
    if (!detail) return;
    const room = rooms.find((r) => r.id === roomId);
    if (!room) return;
    const nights = detail.rateMode === 'hourly' ? 1 : diffNightsIso(detail.checkIn, detail.checkOut);
    const diff = Math.max(0, Math.round((Number(room.baseRate ?? 0) - Number(detail.roomBaseRate ?? 0)) * nights));
    if (diff > 0) setTariffAdjustment(String(diff));
    else setTariffAdjustment('0');
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manage reservation stay and guest details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/40 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-border bg-card px-2.5 py-0.5 font-mono text-xs font-extrabold text-foreground">
                Room {detail?.roomNumber ?? '…'}
              </span>
              {detail?.roomTypeName && (
                <span className="text-xs font-semibold text-muted-foreground">{detail.roomTypeName}</span>
              )}
              {detail && <StatusBadge status={detail.status} />}
              {detail?.guestVip && (
                <span className="rounded-full border border-amber-300 dark:border-amber-700 bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                  VIP
                </span>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-lg sm:text-xl font-black text-foreground truncate">
              {detail ? detail.guestName : 'Loading reservation…'}
            </h2>
            {detail && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatStayDates(detail.checkIn, detail.checkOut)} · {detail.adults} Adult{detail.adults === 1 ? '' : 's'}
                {detail.children > 0 ? `, ${detail.children} Child` : ''}
                {detail.folio ? ` · Folio Total ${fmtMoney(detail.folio.total, currency)}` : ''}
                {detail.folio && detail.folio.balance > 0 ? (
                  <span className="ml-1.5 font-bold text-rose-600 dark:text-rose-400">
                    (Due: {fmtMoney(detail.folio.balance, currency)})
                  </span>
                ) : detail.folio ? (
                  <span className="ml-1.5 font-bold text-emerald-600 dark:text-emerald-400">(Settled)</span>
                ) : null}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stay drawer"
            className="rounded-xl border border-border bg-card p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer shrink-0"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 border-b border-border bg-muted/20 px-4 py-2 sm:px-6 overflow-x-auto">
          {(
            [
              { key: 'stay', label: 'Stay Dates & Rate' },
              { key: 'guest', label: `Guest & Companions (${detail?.guests?.length ?? 1})` },
              { key: 'room', label: 'Room Shift & Fees' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setError(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === tab.key
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Pinned Feedback Banner (always visible without scrolling) */}
        {(error || notice) && (
          <div className="border-b border-border bg-card px-4 py-2.5 sm:px-6">
            {error && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                {notice}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">

          {showCheckoutBalanceConfirm && detail?.folio && detail.folio.balance > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5">
              <p className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
                Guest still has an unpaid folio balance of {fmtMoney(detail.folio.balance, currency)}.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/billing?reservationId=${detail.id}`} className={`${btnCls} min-h-[36px] px-3 py-1.5 text-xs`}>
                  Collect Payment in Folio
                </Link>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleStatusAction('check-out')}
                  className={`${btnDangerCls} min-h-[36px] px-3 py-1.5 text-xs`}
                >
                  {saving ? 'Checking out…' : 'Check Out Anyway'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCheckoutBalanceConfirm(false)}
                  className={`${btnGhostCls} min-h-[36px] px-3 py-1.5 text-xs`}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {loading || !detail ? (
            <div className="py-12 text-center text-sm font-medium text-muted-foreground">
              Loading live reservation details…
            </div>
          ) : (
            <>
              {/* TAB 1: STAY DATES & RATE */}
              {activeTab === 'stay' && (
                <form onSubmit={handleSaveStay} className="space-y-4">
                  {(stayClosed || invoiceLocked) && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      {stayClosed
                        ? `This booking is ${detail.status.replace('_', ' ')}. Dates and room tariff are locked.`
                        : 'A statutory tax invoice has already been issued. Dates and room tariff are locked — you can still update occupancy and special requests.'}
                    </div>
                  )}

                  {!financialLocked && rateMode === 'nightly' && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 p-2.5">
                      <span className="text-xs font-bold text-muted-foreground mr-1">Quick Adjust Stay:</span>
                      <button
                        type="button"
                        onClick={() => setCheckOut(addDaysIso(checkOut, 1))}
                        className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        +1 Night
                      </button>
                      <button
                        type="button"
                        onClick={() => setCheckOut(addDaysIso(checkOut, 2))}
                        className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        +2 Nights
                      </button>
                      {diffNightsIso(checkIn, checkOut) > 1 && (
                        <button
                          type="button"
                          onClick={() => setCheckOut(addDaysIso(checkOut, -1))}
                          className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
                        >
                          -1 Night
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Check-In Date</label>
                      <CustomDatePicker
                        name="checkIn"
                        value={checkIn}
                        onChange={(val) => {
                          setCheckIn(val);
                          if (rateMode === 'nightly' && checkOut <= val) {
                            setCheckOut(addDaysIso(val, 1));
                          }
                        }}
                        disabled={financialLocked}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Check-Out Date</label>
                      <CustomDatePicker
                        name="checkOut"
                        value={checkOut}
                        onChange={setCheckOut}
                        aria-invalid={Boolean(checkOutDateError)}
                        min={rateMode === 'nightly' ? addDaysIso(checkIn, 1) : checkIn}
                        disabled={financialLocked}
                      />
                      <FieldError message={checkOutDateError} />
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Check-In Time</label>
                      <CustomTimePicker name="checkInTime" value={checkInTime} onChange={setCheckInTime} disabled={financialLocked} />
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Check-Out Time</label>
                      <CustomTimePicker
                        name="checkOutTime"
                        value={checkOutTime}
                        onChange={setCheckOutTime}
                        aria-invalid={Boolean(checkOutTimeError)}
                        disabled={financialLocked}
                      />
                      <FieldError message={checkOutTimeError} />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Rate Mode</label>
                      <CustomDropdown
                        value={rateMode}
                        onChange={(v) => setRateMode(v as 'nightly' | 'hourly')}
                        disabled={financialLocked}
                        options={[
                          { value: 'nightly', label: `Nightly (${fmtMoney(detail.roomBaseRate, currency)}/night)` },
                          { value: 'hourly', label: `Hourly (${fmtMoney(detail.roomHourlyRate, currency)}/hr)` },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Adults</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={adults}
                        onChange={(e) => setAdults(Math.max(1, Number(e.target.value) || 1))}
                        disabled={readOnly}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Children</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={children}
                        onChange={(e) => setChildren(Math.max(0, Number(e.target.value) || 0))}
                        disabled={readOnly}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Booking Source / Channel</label>
                      <CustomDropdown
                        value={bookingSource}
                        onChange={setBookingSource}
                        disabled={readOnly}
                        options={[
                          { value: 'direct', label: 'Direct / Front Desk' },
                          { value: 'walk_in', label: 'Walk-In' },
                          { value: 'makemytrip', label: 'MakeMyTrip / Goibibo' },
                          { value: 'booking_com', label: 'Booking.com' },
                          { value: 'agoda', label: 'Agoda' },
                          { value: 'expedia', label: 'Expedia' },
                          { value: 'airbnb', label: 'Airbnb' },
                          { value: 'corporate', label: 'Corporate / BTC' },
                        ]}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">
                        Manual Rate Override ({rateMode === 'hourly' ? '/hr' : '/night'})
                      </label>
                      {canOverrideRate && !financialLocked ? (
                        <>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              step="1"
                              data-error-managed="true"
                              aria-invalid={Boolean(unitRateError)}
                              placeholder={`Std: ${rateMode === 'hourly' ? detail.roomHourlyRate : detail.roomBaseRate}`}
                              value={overrideEnabled ? unitRateOverride : ''}
                              onChange={(e) => {
                                setOverrideEnabled(e.target.value !== '');
                                setUnitRateOverride(e.target.value);
                              }}
                              className={inputCls}
                            />
                            {overrideEnabled && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideEnabled(false);
                                  setUnitRateOverride('');
                                  setOverrideReason('');
                                }}
                                className="shrink-0 rounded-xl border border-border bg-muted px-3 py-2.5 text-xs font-bold text-foreground hover:bg-muted/80 cursor-pointer"
                                title="Reset to standard room tariff"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          <FieldError message={unitRateError} />
                        </>
                      ) : (
                        <input
                          type="text"
                          disabled
                          value={fmtMoney(detail.unitRate, currency)}
                          className={inputCls}
                        />
                      )}
                    </div>
                  </div>

                  {overrideEnabled && canOverrideRate && !financialLocked && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-foreground">Rate Override Reason *</label>
                      <input
                        type="text"
                        required
                        data-error-managed="true"
                        aria-invalid={Boolean(overrideReasonError)}
                        placeholder="e.g. Corporate negotiated tariff, repeat VIP discount"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        className={inputCls}
                      />
                      <FieldError message={overrideReasonError} />
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-foreground">Special Requests &amp; Desk Notes</label>
                    <textarea
                      rows={2}
                      placeholder="Airport pickup, extra mattress, early breakfast, quiet high floor…"
                      value={specialRequests}
                      onChange={(e) => setSpecialRequests(e.target.value)}
                      disabled={readOnly}
                      className={`${inputCls} min-h-[72px]`}
                    />
                  </div>

                  {/* Live Tariff Comparison */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3.5">
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold text-foreground">
                        Recalculated Room Tariff ({estimatedPreview.units} {estimatedPreview.label} ×{' '}
                        {fmtMoney(estimatedPreview.unitRate, currency)})
                      </p>
                      <p className="text-muted-foreground">
                        Current stay amount: <span className="font-mono font-bold text-foreground">{fmtMoney(detail.totalAmount, currency)}</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-lg font-black text-foreground">
                        {fmtMoney(estimatedPreview.total, currency)}
                      </p>
                      {estimatedPreview.diff !== 0 && (
                        <p
                          className={`text-xs font-bold ${
                            estimatedPreview.diff > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {estimatedPreview.diff > 0 ? '+' : ''}
                          {fmtMoney(estimatedPreview.diff, currency)} difference
                        </p>
                      )}
                    </div>
                  </div>

                  {!readOnly && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {notice && (
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mr-auto">
                          ✓ Changes saved
                        </span>
                      )}
                      <button type="submit" disabled={saving} className={btnGhostCls}>
                        {saving ? 'Saving…' : 'Save Stay Changes'}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void submitStay(true)}
                        className={btnCls}
                      >
                        {saving ? 'Saving…' : 'Save & Close'}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {/* TAB 2: GUEST & COMPANIONS */}
              {activeTab === 'guest' && (
                <div className="space-y-5">
                  <form onSubmit={handleSaveGuest} className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-foreground">Primary Guest Information</h3>
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={guestVip}
                          onChange={(e) => setGuestVip(e.target.checked)}
                          disabled={readOnly}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                        <span>VIP Guest</span>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-foreground">Full Name *</label>
                        <input
                          name="guestName"
                          type="text"
                          required
                          data-error-managed="true"
                          aria-invalid={Boolean(guestNameError)}
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          disabled={readOnly}
                          className={inputCls}
                        />
                        <FieldError message={guestNameError} />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-foreground">Phone Number</label>
                        <input
                          name="guestPhone"
                          type="tel"
                          data-error-managed="true"
                          aria-invalid={Boolean(guestPhoneError)}
                          value={guestPhone}
                          onChange={(e) => setGuestPhone(e.target.value)}
                          disabled={readOnly}
                          className={inputCls}
                        />
                        <FieldError message={guestPhoneError} />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-foreground">Email Address</label>
                        <input
                          name="guestEmail"
                          type="email"
                          data-error-managed="true"
                          aria-invalid={Boolean(guestEmailError)}
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          disabled={readOnly}
                          className={inputCls}
                        />
                        <FieldError message={guestEmailError} />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-foreground">Nationality</label>
                        <input
                          type="text"
                          data-error-managed="true"
                          aria-invalid={Boolean(guestNationalityError)}
                          placeholder="e.g. Indian"
                          value={guestNationality}
                          onChange={(e) => setGuestNationality(e.target.value)}
                          disabled={readOnly}
                          className={inputCls}
                        />
                        <FieldError message={guestNationalityError} />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">Permanent Guest Preferences / Notes</label>
                      <textarea
                        rows={2}
                        placeholder="Allergies, pillow preference, billing instructions…"
                        value={guestNotes}
                        onChange={(e) => setGuestNotes(e.target.value)}
                        disabled={readOnly}
                        className={`${inputCls} min-h-[68px]`}
                      />
                    </div>

                    {!readOnly && (
                      <div className="flex justify-end">
                        <button type="submit" disabled={saving} className={btnCls}>
                          {saving ? 'Updating Guest…' : 'Save Guest Info'}
                        </button>
                      </div>
                    )}
                  </form>

                  {/* Accompanying Guests */}
                  <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-foreground">Stay Occupants &amp; Companions</h3>
                        <p className="text-xs text-muted-foreground">Add or remove co-guests staying in this room.</p>
                      </div>
                      {!readOnly && !stayClosed && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setCompanionMode(companionMode === 'search' ? 'none' : 'search')}
                            className={`${btnGhostCls} min-h-[34px] px-3 py-1 text-xs`}
                          >
                            + Add Existing Guest
                          </button>
                          <button
                            type="button"
                            onClick={() => setCompanionMode(companionMode === 'new' ? 'none' : 'new')}
                            className={`${btnCls} min-h-[34px] px-3 py-1 text-xs`}
                          >
                            + Register Companion
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="divide-y divide-border rounded-xl border border-border bg-card">
                      {detail.guests.map((g) => (
                        <div key={g.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm">
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">
                              {g.name}{' '}
                              {g.isPrimary && (
                                <span className="ml-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-extrabold text-primary uppercase">
                                  Primary
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {g.phone || 'No phone'} {g.idType ? `· ID: ${g.idType.toUpperCase()}` : ''}
                            </p>
                          </div>
                          {!g.isPrimary && !readOnly && !stayClosed && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleRemoveCompanion(g.id)}
                              className="rounded-lg border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {companionMode === 'search' && (
                      <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                        <input
                          type="search"
                          name="__pms_companion_search"
                          autoComplete="one-time-code"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          data-lpignore="true"
                          data-1p-ignore="true"
                          data-form-type="other"
                          role="combobox"
                          aria-autocomplete="list"
                          aria-expanded={companionResults.length > 0}
                          aria-controls="inline-companion-results"
                          aria-activedescendant={
                            companionActiveIdx >= 0 && companionResults[companionActiveIdx]
                              ? `inline-companion-opt-${companionResults[companionActiveIdx].id}`
                              : undefined
                          }
                          aria-label="Search existing guest to add as companion"
                          placeholder="Search existing guest by phone, name, or email…"
                          value={companionQuery}
                          onChange={(e) => void handleSearchCompanions(e.target.value)}
                          onKeyDown={(e) => {
                            if (companionResults.length === 0) return;
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setCompanionActiveIdx((prev) => (prev + 1) % companionResults.length);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setCompanionActiveIdx(
                                (prev) => (prev - 1 + companionResults.length) % companionResults.length,
                              );
                            } else if (e.key === 'Enter' && companionActiveIdx >= 0) {
                              const picked = companionResults[companionActiveIdx];
                              if (picked) {
                                e.preventDefault();
                                void handleAttachExistingCompanion(picked.id);
                              }
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setCompanionResults([]);
                              setCompanionActiveIdx(-1);
                            }
                          }}
                          className={inputCls}
                        />
                        {searchingCompanions && <p className="text-xs text-muted-foreground">Searching…</p>}
                        {companionResults.length > 0 && (
                          <div
                            id="inline-companion-results"
                            role="listbox"
                            aria-label="Matching guest profiles"
                            className="divide-y divide-border rounded-lg border border-border"
                          >
                            {companionResults.map((g, idx) => (
                              <div
                                key={g.id}
                                id={`inline-companion-opt-${g.id}`}
                                role="option"
                                aria-selected={idx === companionActiveIdx}
                                className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                                  idx === companionActiveIdx ? 'bg-muted/70' : ''
                                }`}
                              >
                                <span className="font-bold text-foreground">
                                  {g.fullName} {g.phone ? `(${g.phone})` : ''}
                                </span>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleAttachExistingCompanion(g.id)}
                                  className={`${btnCls} min-h-[30px] px-2.5 py-1 text-xs`}
                                >
                                  Attach
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {companionMode === 'new' && (
                      <form onSubmit={handleCreateCompanion} className="grid gap-2.5 rounded-xl border border-border bg-card p-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <input
                            type="text"
                            required
                            data-error-managed="true"
                            aria-invalid={Boolean(compNameError)}
                            placeholder="Companion Full Name *"
                            value={newCompName}
                            onChange={(e) => setNewCompName(e.target.value)}
                            onBlur={() => setCompTouched(true)}
                            className={inputCls}
                          />
                          <FieldError message={compNameError} />
                        </div>
                        <div className="min-w-0">
                          <input
                            type="tel"
                            required
                            data-error-managed="true"
                            aria-invalid={Boolean(compPhoneError)}
                            placeholder="Mobile Number *"
                            value={newCompPhone}
                            onChange={(e) => setNewCompPhone(e.target.value)}
                            onBlur={() => setCompTouched(true)}
                            className={inputCls}
                          />
                          <FieldError message={compPhoneError} />
                        </div>
                        <CustomDropdown
                          value={newCompIdType}
                          onChange={setNewCompIdType}
                          options={[
                            { value: 'aadhaar', label: 'Aadhaar (Last 4 Digits)' },
                            { value: 'passport', label: 'Passport' },
                            { value: 'driving_license', label: 'Driving License' },
                            { value: 'voter_id', label: 'Voter ID' },
                            { value: 'other', label: 'Other ID' },
                          ]}
                        />
                        <div className="min-w-0">
                          <input
                            type="text"
                            required
                            data-error-managed="true"
                            aria-invalid={Boolean(compIdError)}
                            placeholder={newCompIdType === 'aadhaar' ? 'Last 4 digits (e.g. 4821) *' : 'ID Number *'}
                            maxLength={newCompIdType === 'aadhaar' ? 4 : 60}
                            value={newCompIdNumber}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setNewCompIdNumber(
                                newCompIdType === 'aadhaar' ? raw.replace(/\D/g, '').slice(0, 4) : raw,
                              );
                            }}
                            onBlur={() => setCompTouched(true)}
                            className={inputCls}
                          />
                          <FieldError message={compIdError} />
                        </div>
                        <div className="sm:col-span-2 flex justify-end gap-2">
                          <button type="button" onClick={() => setCompanionMode('none')} className={btnGhostCls}>
                            Cancel
                          </button>
                          <button type="submit" disabled={saving} className={btnCls}>
                            {saving ? 'Adding…' : 'Save & Add Companion'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: ROOM SHIFT & POLICY CHARGES */}
              {activeTab === 'room' && (
                <div className="space-y-5">
                  <form onSubmit={handleShiftRoom} className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                    <div>
                      <h3 className="text-sm font-extrabold text-foreground">Shift or Upgrade Room</h3>
                      <p className="text-xs text-muted-foreground">
                        Move guest from Room {detail.roomNumber} to another available room. Checked-in room status &amp; key custody update automatically.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-foreground">Target Room</label>
                        <CustomDropdown
                          value={targetRoomId}
                          onChange={applyTargetRoomDiff}
                          disabled={readOnly || stayClosed}
                          placeholder="Select target room…"
                          options={eligibleShiftRooms.map((r) => ({
                            value: r.id,
                            label: `Room ${r.number} · ${r.roomType} (${fmtMoney(r.baseRate, currency)}/n)`,
                            badge: r.status,
                          }))}
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-foreground">Tariff Upgrade Adjustment (Pre-Tax)</label>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          data-error-managed="true"
                          aria-invalid={Boolean(tariffAdjustmentError)}
                          value={tariffAdjustment}
                          onChange={(e) => setTariffAdjustment(e.target.value)}
                          disabled={readOnly || stayClosed}
                          className={inputCls}
                        />
                        <FieldError message={tariffAdjustmentError} />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-foreground">Shift / Upgrade Reason</label>
                      <input
                        type="text"
                        placeholder="e.g. Guest requested higher floor, complimentary upgrade, AC maintenance"
                        value={shiftReason}
                        onChange={(e) => setShiftReason(e.target.value)}
                        disabled={readOnly || stayClosed}
                        className={inputCls}
                      />
                    </div>

                    {!readOnly && !stayClosed && (
                      <div className="flex justify-end">
                        <button type="submit" disabled={saving || !targetRoomId} className={btnCls}>
                          {saving ? 'Shifting Room…' : 'Confirm Room Shift'}
                        </button>
                      </div>
                    )}
                  </form>

                  <form onSubmit={handlePolicyCharge} className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                    <div>
                      <h3 className="text-sm font-extrabold text-foreground">Early Check-In / Late Check-Out Surcharge</h3>
                      <p className="text-xs text-muted-foreground">
                        Post an immediate policy fee directly to the guest folio with statutory GST calculation.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-foreground">Fee Type</label>
                        <CustomDropdown
                          value={policyType}
                          onChange={(v) => setPolicyType(v as 'early_checkin' | 'late_checkout')}
                          disabled={readOnly || stayClosed}
                          options={[
                            { value: 'early_checkin', label: 'Early Check-In Fee' },
                            { value: 'late_checkout', label: 'Late Check-Out Extension' },
                          ]}
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-foreground">Amount (Pre-Tax)</label>
                        <input
                          type="number"
                          min={1}
                          step="1"
                          data-error-managed="true"
                          aria-invalid={Boolean(policyAmountError)}
                          placeholder="e.g. 1000"
                          value={policyAmount}
                          onChange={(e) => setPolicyAmount(e.target.value)}
                          disabled={readOnly || stayClosed}
                          className={inputCls}
                        />
                        <FieldError message={policyAmountError} />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-foreground">Note (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. Until 4:00 PM"
                          value={policyNotes}
                          onChange={(e) => setPolicyNotes(e.target.value)}
                          disabled={readOnly || stayClosed}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    {!readOnly && !stayClosed && (
                      <div className="flex justify-end">
                        <button type="submit" disabled={saving || !policyAmount} className={btnCls}>
                          {saving ? 'Posting Fee…' : 'Post Surcharge to Folio'}
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Front-Desk Operations Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-muted/40 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {detail && (
              <>
                <Link
                  href={`/billing?reservationId=${detail.id}`}
                  className={`${btnCls} min-h-[38px] px-3.5 py-2 text-xs`}
                >
                  Open Live Folio
                </Link>
                <button
                  type="button"
                  onClick={() => setShowWhatsApp(true)}
                  className={`${btnGhostCls} min-h-[38px] px-3 py-2 text-xs`}
                >
                  WhatsApp
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {detail && !readOnly && detail.status === 'reserved' && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleStatusAction('check-in')}
                  className={`${btnCls} min-h-[38px] px-3.5 py-2 text-xs`}
                >
                  Check In Guest
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleNoShow()}
                  className={`${btnGhostCls} min-h-[38px] px-3 py-2 text-xs`}
                >
                  No-Show
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleStatusAction('cancel')}
                  className={`${btnDangerCls} min-h-[38px] px-3 py-2 text-xs`}
                >
                  Cancel Stay
                </button>
              </>
            )}

            {detail && !readOnly && detail.status === 'checked_in' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleStatusAction('check-out')}
                className={`${btnCls} min-h-[38px] px-3.5 py-2 text-xs`}
              >
                Check Out Guest
              </button>
            )}
          </div>
        </div>
      </div>

      {showWhatsApp && detail && (
        <WhatsAppVoucherModal
          isOpen={true}
          onClose={() => setShowWhatsApp(false)}
          reservation={{
            id: detail.id,
            status: detail.status,
            checkIn: detail.checkIn,
            checkOut: detail.checkOut,
            totalAmount: detail.totalAmount,
            roomNumber: detail.roomNumber,
            guestName: detail.guestName,
            guestPhone: detail.guestPhone,
            guests: detail.guests.map((g) => ({ id: g.id, name: g.name })),
          }}
          hotelName={hotelName}
          currency={currency}
        />
      )}
    </div>
  );
}
