import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { RoomStatus } from '@erp/shared';
import { FEATURES } from '@erp/shared';
import { Banner, btnCls, btnGhostCls, PageHeader, StatCard } from '@/components/ui';
import { ContingencySheetButton } from '@/components/contingency-sheet-button';
import { QuickStartChecklist } from '@/components/quick-start-checklist';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { RoomBoard } from './room-board';

interface Room {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  roomType: string;
}

interface Dash {
  totalRooms: number;
  byStatus: Record<string, number>;
  arrivalsToday: number;
  departuresToday: number;
}

export default async function Dashboard({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; ok?: string }>;
}) {
  const [me, ent, { error, ok } = {}, dash, rooms] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_ROOMS),
    searchParams ? searchParams : Promise.resolve({ error: undefined, ok: undefined }),
    api<Dash>('/hotel/dashboard').catch(() => ({ totalRooms: 0, byStatus: {}, arrivalsToday: 0, departuresToday: 0 })),
    api<Room[]>('/hotel/rooms').catch(() => []),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'frontdesk', 'night_auditor'])) {
    redirect(getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email));
  }

  const safeDash: Dash = dash ?? { totalRooms: 0, byStatus: {}, arrivalsToday: 0, departuresToday: 0 };
  const safeByStatus = safeDash.byStatus ?? {};
  const occupied = safeByStatus.occupied ?? 0;
  const ready = safeByStatus.available ?? 0;
  const cleaning = safeByStatus.cleaning ?? 0;
  const maintenance = safeByStatus.maintenance ?? 0;
  const totalRooms = safeDash.totalRooms ?? 0;
  const occupancy = totalRooms ? Math.round((occupied / totalRooms) * 100) : 0;

  const hotelDate = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: me?.property?.timezone ?? 'Asia/Kolkata',
  }).format(new Date());

  return (
    <div className="space-y-4 sm:space-y-7">
      {/* Search Param Alerts */}
      <Banner error={error} ok={ok} />

      {/* Day 1 Quick Start Checklist */}
      <QuickStartChecklist
        propertyId={me?.property?.id}
        roomCount={totalRooms}
        hasUpiConfigured={true}
        reservationCount={safeDash.arrivalsToday + occupied}
        kotCount={1}
      />

      {/* Header with Quick Actions */}
      <PageHeader
        title="Today's Front Desk"
        eyebrow="Live Operations"
        description={`${hotelDate} · ${me?.property?.name ?? 'Hotel Property'}`}
      >
        <div className="grid w-full grid-cols-2 gap-2 sm:contents">
          <Link
            href="/reservations#new-reservation"
            className={`${btnCls} min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-5 sm:py-2.5 sm:text-sm`}
          >
            <span aria-hidden className="text-sm font-bold">+</span>
            <span className="truncate">New Reservation</span>
          </Link>
          <Link
            href="/room-calendar"
            className={`${btnGhostCls} min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm`}
          >
            <span className="truncate">📅 Room Calendar</span>
          </Link>
          <Link
            href="/billing"
            className={`${btnGhostCls} min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm`}
          >
            <span className="truncate">💳 Bills &amp; Payments</span>
          </Link>
          <ContingencySheetButton className="min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm" />
        </div>
      </PageHeader>

      {/* KPI Overview Cards (2 per row on mobile, 4 on xl) */}
      <section aria-label="Today's hotel metrics" className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="relative min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900/90 p-3 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Occupancy
            </p>
            <span className="rounded-full border border-blue-200/80 bg-blue-50/80 dark:border-blue-500/30 dark:bg-blue-950/40 px-2 py-0.5 text-[10px] sm:text-xs font-semibold text-blue-800 dark:text-blue-300 shadow-2xs">
              {occupancy}% Full
            </span>
          </div>
          <p className="mt-1.5 sm:mt-2 font-display text-xl font-black tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            {occupied} <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">/ {safeDash.totalRooms} Rooms</span>
          </p>
          <div className="mt-2 sm:mt-3 h-1.5 sm:h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-slate-900 dark:bg-white transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(4, occupancy))}%` }}
            />
          </div>
        </div>

        <StatCard
          label="Expected Arrivals"
          value={safeDash.arrivalsToday}
          detail="Today's scheduled check-ins"
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
            </svg>
          }
        />

        <StatCard
          label="Expected Departures"
          value={safeDash.departuresToday}
          detail="Due-outs to settle &amp; inspect"
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          }
        />

        <StatCard
          label="Ready to Sell"
          value={ready}
          detail={`${cleaning} in cleaning · ${maintenance} down`}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
      </section>

      {/* Interactive Live Room Board with Status Filters */}
      <RoomBoard
        rooms={rooms ?? []}
        ready={ready}
        occupied={occupied}
        cleaning={cleaning}
        maintenance={maintenance}
      />
    </div>
  );
}
