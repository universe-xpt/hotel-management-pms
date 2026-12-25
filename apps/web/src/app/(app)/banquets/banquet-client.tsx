'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getCompatibleRecipeUnits } from '@erp/shared';
import { CustomDatePicker, CustomDropdown, FieldError } from '@/components/ui';
import { validateEmail, validatePersonName, validatePhone } from '@/lib/validation';
import {
  createBanquetBookingAction,
  updateBanquetBookingAction,
  deleteBanquetBookingAction,
  getFunctionProspectusAction,
  getBanquetPackageRecipesAction,
  configureBanquetPackageRecipesAction,
} from './actions';
import { FunctionProspectusModal, type FunctionProspectusData } from './function-prospectus-modal';

export interface Venue {
  id: string;
  name: string;
  type: string;
  maxPax: number;
  baseRentalRate: number;
  amenities: string[];
  isActive: boolean;
}

export interface BanquetBooking {
  id: string;
  venueId: string;
  venueName: string;
  venueType: string;
  bookingNumber: string;
  eventName: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string | null;
  eventDate: string;
  slot: 'MORNING' | 'EVENING' | 'FULL_DAY';
  paxCount: number;
  menuPackage: string;
  ratePerPax: number;
  hallRental: number;
  decorAvCharges: number;
  totalAmount: number;
  advancePaid: number;
  advancePaymentMode?: string;
  balanceDue: number;
  status: string;
  specialInstructions: string | null;
  inventoryDeducted?: boolean;
  createdAt: string;
}

const VENUE_TYPE_LABELS: Record<string, { label: string; icon: string }> = {
  BANQUET_HALL: { label: 'Banquet Hall', icon: '🏛️' },
  LAWN: { label: 'Outdoor Lawn', icon: '🌳' },
  BOARDROOM: { label: 'Executive Boardroom', icon: '💼' },
  ROOFTOP_TERRACE: { label: 'Rooftop Terrace', icon: '✨' },
  CONFERENCE_CENTER: { label: 'Conference Center', icon: '🎙️' },
};

export interface BanquetPackageDto {
  id: string;
  name: string;
  defaultRate: number;
  description?: string | null;
  isActive: boolean;
}

const DEFAULT_MENU_PACKAGES = [
  { name: 'Standard Buffet', defaultRate: 850 },
  { name: 'Royal Awadhi Feast', defaultRate: 1150 },
  { name: 'Imperial Mughlai & Continental Spread', defaultRate: 1450 },
  { name: 'Pure Vegetarian Jain Delicacy', defaultRate: 950 },
  { name: 'High-Tea & Corporate Snacks', defaultRate: 450 },
];

export function BanquetClient({
  initialVenues,
  initialBookings,
  initialPackages = [],
  rawMaterials = [],
}: {
  initialVenues: Venue[];
  initialBookings: BanquetBooking[];
  initialPackages?: BanquetPackageDto[];
  rawMaterials?: { id: string; name: string; unit: string; currentStock: number }[];
}) {
  const menuPackages =
    initialPackages.length > 0
      ? initialPackages.map((p) => ({ name: p.name, defaultRate: Number(p.defaultRate) || 0 }))
      : DEFAULT_MENU_PACKAGES;
  const router = useRouter();
  const [venues] = useState<Venue[]>(initialVenues);
  const [bookings, setBookings] = useState<BanquetBooking[]>(initialBookings);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<BanquetBooking | null>(null);
  const [activeFp, setActiveFp] = useState<FunctionProspectusData | null>(null);
  const [isBomModalOpen, setIsBomModalOpen] = useState(false);
  const [bomPackageId, setBomPackageId] = useState(initialPackages[0]?.id || '');
  const [bomLines, setBomLines] = useState<
    Array<{ rawMaterialId: string; quantityPerPax: number; recipeUnit: string }>
  >([]);
  const [bomAddMatId, setBomAddMatId] = useState('');
  const [loadingBom, setLoadingBom] = useState(false);
  const [savingBom, setSavingBom] = useState(false);

  const loadPackageBom = async (pkgId: string) => {
    setBomPackageId(pkgId);
    setBomAddMatId('');
    if (!pkgId) {
      setBomLines([]);
      return;
    }
    setLoadingBom(true);
    const res = await getBanquetPackageRecipesAction(pkgId);
    setLoadingBom(false);
    if (res.ok && res.ingredients) {
      setBomLines(
        res.ingredients.map((i: any) => ({
          rawMaterialId: i.rawMaterialId,
          quantityPerPax: Number(i.quantityPerPax) || 0,
          recipeUnit: i.recipeUnit || i.storageUnit || 'grams',
        })),
      );
    } else {
      setBomLines([]);
    }
  };
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [venueId, setVenueId] = useState(venues[0]?.id || '');
  const [eventName, setEventName] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState<'MORNING' | 'EVENING' | 'FULL_DAY'>('EVENING');
  const [paxCount, setPaxCount] = useState('150');
  const [menuPackage, setMenuPackage] = useState(menuPackages[1]?.name || menuPackages[0]?.name || 'Standard Buffet');
  const [ratePerPax, setRatePerPax] = useState(String(menuPackages[1]?.defaultRate ?? menuPackages[0]?.defaultRate ?? 850));
  const [hallRental, setHallRental] = useState('35000');
  const [decorAvCharges, setDecorAvCharges] = useState('15000');
  const [advancePaid, setAdvancePaid] = useState('50000');
  const [advancePaymentMode, setAdvancePaymentMode] = useState('cash');
  const [specialInstructions, setSpecialInstructions] = useState('');

  // Edit Modal State
  const [editVenueId, setEditVenueId] = useState('');
  const [editEventName, setEditEventName] = useState('');
  const [editEventDate, setEditEventDate] = useState('');
  const [editSlot, setEditSlot] = useState<'MORNING' | 'EVENING' | 'FULL_DAY'>('EVENING');
  const [editPaxCount, setEditPaxCount] = useState('0');
  const [editMenuPackage, setEditMenuPackage] = useState(menuPackages[0]?.name || 'Standard Buffet');
  const [editRatePerPax, setEditRatePerPax] = useState('0');
  const [editHallRental, setEditHallRental] = useState('0');
  const [editDecorAv, setEditDecorAv] = useState('0');
  const [editAdvancePaid, setEditAdvancePaid] = useState('0');
  const [editAdvanceMode, setEditAdvanceMode] = useState('cash');
  const [editStatus, setEditStatus] = useState('CONFIRMED');
  const [editNotes, setEditNotes] = useState('');

  const openEditBooking = (b: BanquetBooking) => {
    setError(null);
    setEditingBooking(b);
    setEditVenueId(b.venueId);
    setEditEventName(b.eventName);
    setEditEventDate(String(b.eventDate).slice(0, 10));
    setEditSlot(b.slot);
    setEditPaxCount(String(b.paxCount));
    setEditMenuPackage(b.menuPackage);
    setEditRatePerPax(String(b.ratePerPax));
    setEditHallRental(String(b.hallRental));
    setEditDecorAv(String(b.decorAvCharges));
    setEditAdvancePaid(String(b.advancePaid));
    setEditAdvanceMode(b.advancePaymentMode || 'cash');
    setEditStatus(b.status);
    setEditNotes(b.specialInstructions || '');
  };

  const handleSaveBookingEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    setError(null);
    setLoading(true);
    try {
      const pax = parseInt(editPaxCount) || 0;
      const rate = parseFloat(editRatePerPax) || 0;
      const hall = parseFloat(editHallRental) || 0;
      const decor = parseFloat(editDecorAv) || 0;
      const adv = parseFloat(editAdvancePaid) || 0;
      const res = await updateBanquetBookingAction(editingBooking.id, {
        venueId: editVenueId,
        eventName: editEventName.trim(),
        eventDate: editEventDate,
        slot: editSlot,
        paxCount: pax,
        menuPackage: editMenuPackage,
        ratePerPax: rate,
        hallRental: hall,
        decorAvCharges: decor,
        advancePaid: adv,
        advancePaymentMode: editAdvanceMode,
        status: editStatus,
        specialInstructions: editNotes.trim(),
      });
      if (!res.ok) throw new Error(res.error || 'Failed to update banquet booking');
      const v = venues.find((x) => x.id === editVenueId);
      const nextTotal = res.booking?.totalAmount ?? (pax * rate + hall + decor);
      setBookings((prev) =>
        prev.map((item) =>
          item.id === editingBooking.id
            ? {
                ...item,
                venueId: editVenueId,
                venueName: v?.name || item.venueName,
                eventName: editEventName.trim(),
                eventDate: editEventDate,
                slot: editSlot,
                paxCount: pax,
                menuPackage: editMenuPackage,
                ratePerPax: rate,
                hallRental: hall,
                decorAvCharges: decor,
                totalAmount: nextTotal,
                advancePaid: adv,
                advancePaymentMode: editAdvanceMode,
                balanceDue: Math.max(0, nextTotal - adv),
                status: editStatus,
                specialInstructions: editNotes.trim() || null,
              }
            : item,
        ),
      );
      setEditingBooking(null);
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Could not update banquet booking');
    } finally {
      setLoading(false);
    }
  };

  // Auto-calculated totals
  const numPax = parseInt(paxCount) || 0;
  const numRate = parseFloat(ratePerPax) || 0;
  const numRental = parseFloat(hallRental) || 0;
  const numDecor = parseFloat(decorAvCharges) || 0;
  const totalContract = numPax * numRate + numRental + numDecor;

  const filteredBookings = bookings.filter((b) => {
    const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;
    const matchesSearch =
      b.bookingNumber.toLowerCase().includes(search.toLowerCase()) ||
      b.eventName.toLowerCase().includes(search.toLowerCase()) ||
      b.clientName.toLowerCase().includes(search.toLowerCase()) ||
      b.venueName.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const handleOpenFp = async (bookingId: string) => {
    setLoading(true);
    const res = await getFunctionProspectusAction(bookingId);
    setLoading(false);
    if (res.ok && res.data) {
      setActiveFp(res.data);
    } else {
      alert(res.error || 'Could not load Function Prospectus');
    }
  };

  const banquetClientNameErr = clientName.trim()
    ? validatePersonName(clientName, true, 'Host / Client name')
    : null;
  const banquetPhoneErr = clientPhone.trim() ? validatePhone(clientPhone, true) : null;
  const banquetEmailErr = clientEmail.trim() ? validateEmail(clientEmail, false) : null;
  const banquetPaxErr =
    paxCount.trim() && (!Number.isFinite(Number(paxCount)) || Number(paxCount) < 10)
      ? 'Minimum 10 guests required for a banquet booking.'
      : null;

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate) {
      setError('Please select an Event Date.');
      return;
    }
    if (banquetClientNameErr || banquetPhoneErr || banquetEmailErr || banquetPaxErr) {
      setError(banquetClientNameErr || banquetPhoneErr || banquetEmailErr || banquetPaxErr);
      return;
    }
    setError(null);
    setLoading(true);

    try {
      const res = await createBanquetBookingAction({
        venueId,
        eventName: eventName.trim(),
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        clientEmail: clientEmail.trim() || undefined,
        eventDate,
        slot,
        paxCount: numPax,
        menuPackage,
        ratePerPax: numRate,
        hallRental: numRental,
        decorAvCharges: numDecor,
        advancePaid: parseFloat(advancePaid) || 0,
        advancePaymentMode,
        specialInstructions: specialInstructions.trim() || undefined,
      });

      if (!res.ok) {
        throw new Error(res.error || 'Failed to create banquet booking.');
      }

      setIsBookModalOpen(false);
      setEventName('');
      setClientName('');
      setClientPhone('');
      setSpecialInstructions('');
      router.refresh();
      if (res.booking) {
        // Find venue name
        const v = venues.find((x) => x.id === venueId);
        const newBooking = {
          ...res.booking,
          venueName: v?.name || 'Main Hall',
          venueType: v?.type || 'BANQUET_HALL',
          menuPackage,
          ratePerPax: numRate,
          hallRental: numRental,
          decorAvCharges: numDecor,
          balanceDue: totalContract - (parseFloat(advancePaid) || 0),
          clientPhone,
          clientEmail,
          clientName,
          specialInstructions,
        };
        setBookings([newBooking, ...bookings]);
      }
    } catch (err: any) {
      setError(err.message || 'Error creating booking');
    } finally {
      setLoading(false);
    }
  };

  const totalAdvanceCollected = bookings.reduce((sum, b) => sum + b.advancePaid, 0);
  const totalBanquetReceivables = bookings.reduce((sum, b) => sum + b.balanceDue, 0);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🎉</span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Banquet, Event Lawns &amp; Conference Hub
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Book wedding receptions, corporate conferences, and lawn parties with Function Prospectus (BEO) generation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {initialPackages.length > 0 && rawMaterials.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setIsBomModalOpen(true);
                const firstPkg = bomPackageId || initialPackages[0]?.id || '';
                if (firstPkg) void loadPackageBom(firstPkg);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground shadow-2xs hover:bg-muted/50 cursor-pointer transition"
              title="Link raw store ingredients per guest (pax) for Banquet Catering packages"
            >
              <span>🥗 Catering BOM</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsBookModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer transition-all active:scale-[0.98]"
          >
            <span>+ Book Event / Banquet</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Configured Venues</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-black text-foreground">{venues.length} Spaces</p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">Ballrooms, Lawns &amp; Boardrooms</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Total Bookings</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-black text-indigo-600 dark:text-indigo-400">{bookings.length} Events</p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">Active &amp; confirmed schedules</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Advances Collected</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 truncate">
            ₹{totalAdvanceCollected.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">Deposited into hotel accounts</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Pending Event Balance</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-2xl font-black text-amber-600 dark:text-amber-400 truncate">
            ₹{totalBanquetReceivables.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">To be collected on event day</p>
        </div>
      </div>

      {/* Available Venues Overview Cards */}
      <div>
        <h2 className="text-sm font-bold text-foreground uppercase tracking-wider mb-3">
          Available Venues &amp; Facilities
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
          {venues.map((v) => {
            const meta = VENUE_TYPE_LABELS[v.type] || VENUE_TYPE_LABELS.BANQUET_HALL;
            return (
              <div
                key={v.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                      {meta.icon} {meta.label}
                    </span>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Active
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-foreground">
                    {v.name}
                  </h3>
                  <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                    <span>👥 Max: <strong className="text-foreground">{v.maxPax} Pax</strong></span>
                    <span>💰 Base: <strong className="text-foreground">₹{v.baseRentalRate.toLocaleString('en-IN')}</strong></span>
                  </div>
                  <p className="mt-2.5 text-xs text-muted-foreground leading-relaxed">
                    {v.amenities.join(' · ')}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => {
                      setVenueId(v.id);
                      setHallRental(String(v.baseRentalRate));
                      setIsBookModalOpen(true);
                    }}
                    className="w-full rounded-xl border border-border bg-card py-2 text-xs font-bold text-foreground hover:bg-muted/50 transition cursor-pointer"
                  >
                    Book This Space
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bookings Schedule Table */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border bg-card p-3.5 shadow-xs text-card-foreground">
          <input
            type="text"
            placeholder="Search event bookings by client, event name, or booking #…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          <div className="flex items-center gap-2 min-w-[170px]">
            <span className="text-xs font-semibold text-muted-foreground shrink-0">Status:</span>
            <div className="flex-1">
              <CustomDropdown
                size="sm"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: 'All Statuses' },
                  { value: 'CONFIRMED', label: 'Confirmed' },
                  { value: 'ENQUIRY', label: 'Enquiry' },
                  { value: 'COMPLETED', label: 'Completed' },
                  { value: 'CANCELLED', label: 'Cancelled' },
                ]}
              />
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs text-card-foreground">
          {/* Mobile Cards View */}
          <div className="divide-y divide-border md:hidden">
            {filteredBookings.map((b) => (
              <div key={b.id} className="p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-bold text-muted-foreground">{b.bookingNumber}</span>
                    <p className="font-bold text-sm text-foreground truncate">{b.eventName}</p>
                    <p className="text-[11px] text-muted-foreground">🏛️ {b.venueName} · {b.paxCount} Pax</p>
                  </div>
                  <span
                    className={`shrink-0 inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      b.status === 'CONFIRMED'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                        : b.status === 'COMPLETED'
                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-400'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>👤 <strong className="text-foreground">{b.clientName}</strong> ({b.clientPhone})</span>
                  <span>
                    {new Date(b.eventDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {b.slot}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2 text-center border border-border/60">
                  <div>
                    <p className="text-[10px] text-muted-foreground">Total</p>
                    <p className="font-mono font-bold text-foreground">₹{b.totalAmount.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Advance</p>
                    <p className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">₹{b.advancePaid.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Balance</p>
                    <p className="font-mono font-bold text-rose-600 dark:text-rose-400">₹{b.balanceDue.toLocaleString('en-IN')}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => openEditBooking(b)}
                    className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-border bg-card py-2 text-xs font-bold text-foreground hover:bg-muted/50 transition cursor-pointer shadow-2xs"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenFp(b.id)}
                    className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-border bg-card py-2 text-xs font-bold text-foreground hover:bg-muted/50 transition cursor-pointer shadow-2xs"
                  >
                    📋 BEO
                  </button>
                  {b.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        if (!confirm(`Delete event booking ${b.bookingNumber} (${b.eventName})?`)) return;
                        setLoading(true);
                        const res = await deleteBanquetBookingAction(b.id);
                        setLoading(false);
                        if (!res.ok) {
                          alert(res.error || 'Could not delete booking');
                          return;
                        }
                        setBookings((prev) => prev.filter((item) => item.id !== b.id));
                        router.refresh();
                      }}
                      className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition cursor-pointer shadow-2xs"
                    >
                      🗑️ Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
            {filteredBookings.length === 0 && (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No banquet event bookings match your search.
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">Booking #</th>
                  <th className="px-4 py-3">Event &amp; Venue</th>
                  <th className="px-4 py-3">Client Contact</th>
                  <th className="px-4 py-3">Date &amp; Slot</th>
                  <th className="px-4 py-3">Pax</th>
                  <th className="px-4 py-3 text-right">Contract Total</th>
                  <th className="px-4 py-3 text-right">Advance Paid</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {filteredBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-foreground">
                      {b.bookingNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">
                      <div>{b.eventName}</div>
                      <div className="text-[11px] text-muted-foreground font-normal">🏛️ {b.venueName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{b.clientName}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">{b.clientPhone}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-foreground">
                      <div>
                        {new Date(b.eventDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground border border-border">
                        {b.slot}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-foreground">
                      {b.paxCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-foreground">
                      ₹{b.totalAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                      ₹{b.advancePaid.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-rose-600 dark:text-rose-400 font-bold">
                      ₹{b.balanceDue.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          b.status === 'CONFIRMED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : b.status === 'COMPLETED'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-400'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                        }`}>
                          {b.status}
                        </span>
                        {b.inventoryDeducted && (
                          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-700 dark:text-indigo-300">
                            ✓ Store BOM Deducted
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditBooking(b)}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted/50 transition cursor-pointer shadow-2xs"
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenFp(b.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted/50 transition cursor-pointer shadow-2xs"
                      >
                        📋 Print BEO
                      </button>
                      {b.status !== 'COMPLETED' && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={async () => {
                            if (!confirm(`Delete event booking ${b.bookingNumber} (${b.eventName})?`)) return;
                            setLoading(true);
                            const res = await deleteBanquetBookingAction(b.id);
                            setLoading(false);
                            if (!res.ok) {
                              alert(res.error || 'Could not delete booking');
                              return;
                            }
                            setBookings((prev) => prev.filter((item) => item.id !== b.id));
                            router.refresh();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition cursor-pointer shadow-2xs"
                        >
                          🗑️
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredBookings.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-xs text-muted-foreground">
                      No banquet event bookings match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Book Event Modal */}
      {isBookModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <span>🎉</span> Book Banquet, Lawn or Conference Event
              </h2>
              <button
                type="button"
                onClick={() => setIsBookModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {error}
              </div>
            )}

            <form onSubmit={handleCreateBooking} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Select Venue Space *
                  </label>
                  <CustomDropdown
                    value={venueId}
                    onChange={(val) => {
                      setVenueId(val);
                      const v = venues.find((x) => x.id === val);
                      if (v) setHallRental(String(v.baseRentalRate));
                    }}
                    options={venues.map((v) => ({
                      value: v.id,
                      label: `${v.name} (Max ${v.maxPax} Pax)`,
                    }))}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Event Title / Occasion *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Verma Wedding Sangeet & Reception"
                    value={eventName}
                    onChange={(e) => setEventName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Host / Client Name *
                  </label>
                  <input
                    type="text"
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(banquetClientNameErr)}
                    placeholder="e.g. Sunil Verma"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={banquetClientNameErr} />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Client Mobile Phone *
                  </label>
                  <input
                    name="clientPhone"
                    type="tel"
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(banquetPhoneErr)}
                    placeholder="+91 98201 54321"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={banquetPhoneErr} />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Client Email
                  </label>
                  <input
                    name="clientEmail"
                    type="email"
                    data-error-managed="true"
                    aria-invalid={Boolean(banquetEmailErr)}
                    placeholder="name@email.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={banquetEmailErr} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Event Date *
                  </label>
                  <CustomDatePicker
                    size="sm"
                    value={eventDate}
                    onChange={setEventDate}
                    placeholder="Select event date…"
                    aria-label="Event Date"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Session Slot *
                  </label>
                  <CustomDropdown
                    value={slot}
                    onChange={(val) => setSlot(val as any)}
                    options={[
                      { value: 'MORNING', label: 'Morning (9:00 AM - 3:00 PM)' },
                      { value: 'EVENING', label: 'Evening (6:00 PM - 11:30 PM)' },
                      { value: 'FULL_DAY', label: 'Full Day (24 Hours)' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Pax Count *
                  </label>
                  <input
                    name="paxCount"
                    type="number"
                    min="10"
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(banquetPaxErr)}
                    value={paxCount}
                    onChange={(e) => setPaxCount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={banquetPaxErr} />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Menu Package
                  </label>
                  <CustomDropdown
                    value={menuPackage}
                    onChange={(val) => {
                      setMenuPackage(val);
                      const pkg = menuPackages.find((p) => p.name === val);
                      if (pkg) setRatePerPax(String(pkg.defaultRate));
                    }}
                    options={menuPackages.map((p) => ({
                      value: p.name,
                      label: `${p.name} (₹${p.defaultRate}/pax)`,
                    }))}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Plate Rate (₹/Pax)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={ratePerPax}
                    onChange={(e) => setRatePerPax(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Hall Rental (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={hallRental}
                    onChange={(e) => setHallRental(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Stage, Decor &amp; AV (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={decorAvCharges}
                    onChange={(e) => setDecorAvCharges(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Advance Deposit (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-emerald-600 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Advance Payment Mode
                </label>
                <CustomDropdown
                  value={advancePaymentMode}
                  onChange={setAdvancePaymentMode}
                  options={[
                    { value: 'cash', label: 'Cash Drawer (INR)' },
                    { value: 'upi', label: 'UPI / QR Transfer' },
                    { value: 'card', label: 'Card / POS Terminal' },
                    { value: 'bank_transfer', label: 'Bank Transfer / NEFT' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Special Kitchen / Stage Setup Instructions
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Jain counter for 40 guests, live chaat counter by 7:30 PM, stage floral pastel backdrop."
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {/* Live Contract Calculation Banner */}
              <div className="rounded-xl border border-primary/25 bg-primary/10 p-3 text-foreground flex items-center justify-between font-mono text-xs">
                <span>Calculated Total Contract:</span>
                <span className="text-base font-bold text-primary">
                  ₹{totalContract.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsBookModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-muted/50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Booking…' : 'Confirm Event & Issue BEO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Banquet Booking Modal */}
      {editingBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                ✏️ Edit Banquet Event — {editingBooking.bookingNumber}
              </h2>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="text-muted-foreground hover:text-foreground text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            {error && (
              <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {error}
              </div>
            )}
            <form onSubmit={handleSaveBookingEdit} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Venue Space</label>
                  <CustomDropdown
                    value={editVenueId}
                    onChange={setEditVenueId}
                    options={venues.map((v) => ({ value: v.id, label: `${v.name} (Max ${v.maxPax})` }))}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Status</label>
                  <CustomDropdown
                    value={editStatus}
                    onChange={setEditStatus}
                    options={[
                      { value: 'ENQUIRY', label: 'ENQUIRY' },
                      { value: 'CONFIRMED', label: 'CONFIRMED' },
                      { value: 'IN_PROGRESS', label: 'IN_PROGRESS' },
                      { value: 'COMPLETED', label: 'COMPLETED' },
                      { value: 'CANCELLED', label: 'CANCELLED' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1">Event Name</label>
                  <input
                    type="text"
                    required
                    value={editEventName}
                    onChange={(e) => setEditEventName(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Event Date</label>
                  <CustomDatePicker value={editEventDate} onChange={setEditEventDate} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Slot</label>
                  <CustomDropdown
                    value={editSlot}
                    onChange={(v) => setEditSlot(v as 'MORNING' | 'EVENING' | 'FULL_DAY')}
                    options={[
                      { value: 'MORNING', label: 'Morning' },
                      { value: 'EVENING', label: 'Evening' },
                      { value: 'FULL_DAY', label: 'Full Day' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold mb-1">Pax</label>
                  <input
                    type="number"
                    min="1"
                    value={editPaxCount}
                    onChange={(e) => setEditPaxCount(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Rate / Pax (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={editRatePerPax}
                    onChange={(e) => setEditRatePerPax(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Hall Rental (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={editHallRental}
                    onChange={(e) => setEditHallRental(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Decor &amp; AV (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={editDecorAv}
                    onChange={(e) => setEditDecorAv(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Total Received / Advance (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={editAdvancePaid}
                    onChange={(e) => setEditAdvancePaid(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold text-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Payment Mode</label>
                  <CustomDropdown
                    value={editAdvanceMode}
                    onChange={setEditAdvanceMode}
                    options={[
                      { value: 'cash', label: 'Cash Drawer' },
                      { value: 'upi', label: 'UPI / QR' },
                      { value: 'card', label: 'Card / POS' },
                      { value: 'bank_transfer', label: 'Bank / NEFT' },
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Catering Menu Package</label>
                <CustomDropdown
                  value={editMenuPackage}
                  onChange={(val) => {
                    setEditMenuPackage(val);
                    const pkg = menuPackages.find((p) => p.name === val);
                    if (pkg) setEditRatePerPax(String(pkg.defaultRate));
                  }}
                  options={menuPackages.map((p) => ({
                    value: p.name,
                    label: `${p.name} (₹${p.defaultRate}/pax)`,
                  }))}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Special Setup &amp; Kitchen Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 font-mono">
                <span>Updated Contract Total:</span>
                <span className="font-bold text-primary">
                  ₹{((parseInt(editPaxCount) || 0) * (parseFloat(editRatePerPax) || 0) + (parseFloat(editHallRental) || 0) + (parseFloat(editDecorAv) || 0)).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-primary px-5 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Saving…' : 'Save Banquet Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Function Prospectus Modal */}
      {activeFp && (
        <FunctionProspectusModal fp={activeFp} onClose={() => setActiveFp(null)} />
      )}

      {/* Banquet Package Per-Pax Catering BOM Modal */}
      {isBomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-6 shadow-2xl text-card-foreground space-y-4">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-black text-foreground">
                  🥗 Banquet Catering Package BOM (Per Pax)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Confirmed events feed tomorrow/weekly purchasing sheets and deduct store stock automatically when started/completed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBomModalOpen(false)}
                className="text-muted-foreground hover:text-foreground font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-muted-foreground mb-1">
                Catering Menu Package *
              </label>
              <CustomDropdown
                value={bomPackageId}
                onChange={(val) => void loadPackageBom(val)}
                options={initialPackages.map((p) => ({
                  value: p.id,
                  label: `${p.name} (₹${p.defaultRate}/pax)`,
                }))}
              />
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {loadingBom ? (
                <p className="text-center text-xs text-muted-foreground py-4">Loading package ingredients…</p>
              ) : bomLines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No ingredients mapped for this banquet package yet. Add ingredients per guest (pax) below.
                </div>
              ) : (
                bomLines.map((line) => {
                  const mat = rawMaterials.find((m) => m.id === line.rawMaterialId);
                  const storageUnit = mat?.unit || 'kg';
                  const unitOpts = getCompatibleRecipeUnits(storageUnit);
                  return (
                    <div
                      key={line.rawMaterialId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs"
                    >
                      <div className="min-w-[130px] flex-1">
                        <p className="font-bold text-foreground">{mat?.name || 'SKU'}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Store stock: {mat?.currentStock ?? 0} {storageUnit}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          min="0.001"
                          step="0.01"
                          value={line.quantityPerPax}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setBomLines((prev) =>
                              prev.map((x) =>
                                x.rawMaterialId === line.rawMaterialId ? { ...x, quantityPerPax: val } : x,
                              ),
                            );
                          }}
                          className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-xs font-mono font-bold text-foreground"
                        />
                        <div className="w-36">
                          <CustomDropdown
                            size="sm"
                            value={line.recipeUnit}
                            onChange={(u) =>
                              setBomLines((prev) =>
                                prev.map((x) =>
                                  x.rawMaterialId === line.rawMaterialId ? { ...x, recipeUnit: u } : x,
                                ),
                              )
                            }
                            options={unitOpts}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBomLines((prev) => prev.filter((x) => x.rawMaterialId !== line.rawMaterialId))
                          }
                          className="text-muted-foreground hover:text-rose-600 font-bold px-1.5 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-muted-foreground mb-1">
                + Add Raw Ingredient Per Pax (1 Guest)
              </label>
              <CustomDropdown
                value={bomAddMatId}
                onChange={(matId) => {
                  if (!matId) return;
                  const mat = rawMaterials.find((m) => m.id === matId);
                  if (!mat || bomLines.some((l) => l.rawMaterialId === matId)) return;
                  const defaultUnit = mat.unit.toLowerCase().startsWith('kg')
                    ? 'grams'
                    : mat.unit.toLowerCase().startsWith('l')
                      ? 'ml'
                      : mat.unit;
                  setBomLines((prev) => [
                    ...prev,
                    {
                      rawMaterialId: matId,
                      quantityPerPax: defaultUnit === 'grams' ? 100 : defaultUnit === 'ml' ? 150 : 1,
                      recipeUnit: defaultUnit,
                    },
                  ]);
                  setBomAddMatId('');
                }}
                placeholder="Select store ingredient…"
                options={rawMaterials
                  .filter((m) => !bomLines.some((l) => l.rawMaterialId === m.id))
                  .map((m) => ({
                    value: m.id,
                    label: `${m.name} (${m.currentStock} ${m.unit})`,
                  }))}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setIsBomModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBom || !bomPackageId}
                onClick={async () => {
                  setSavingBom(true);
                  const res = await configureBanquetPackageRecipesAction(
                    bomPackageId,
                    bomLines.filter((l) => l.quantityPerPax > 0),
                  );
                  setSavingBom(false);
                  if (res.ok) {
                    setIsBomModalOpen(false);
                    router.refresh();
                  } else {
                    alert(res.error || 'Failed to save banquet BOM');
                  }
                }}
                className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingBom ? 'Saving…' : 'Save Banquet Package BOM'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
