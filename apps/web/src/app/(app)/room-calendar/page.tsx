import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { Banner, btnCls, btnGhostCls, PageHeader } from '@/components/ui';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import {
  RoomCalendarView,
  type RoomCalendarReservation,
  type RoomCalendarRoom,
} from './room-calendar-view';

interface RoomCalendarData {
  startDate: string;
  days: number;
  rooms: RoomCalendarRoom[];
  reservations: RoomCalendarReservation[];
}

export default async function RoomCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ startDate?: string; days?: string; error?: string; ok?: string }>;
}) {
  const resolvedParams = await searchParams;
  const { startDate, days, error, ok } = resolvedParams;

  const query = new URLSearchParams();
  if (startDate) query.set('startDate', startDate);
  if (days) query.set('days', days);

  const [me, ent, data] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_TAPE_CHART),
    api<RoomCalendarData>(`/hotel/room-calendar?${query.toString()}`).catch(() => ({
      startDate: startDate ?? new Date().toISOString().slice(0, 10),
      days: 7,
      rooms: [],
      reservations: [],
    })),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'night_auditor', 'frontdesk', 'banquet_sales'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Room Calendar is reserved for Front Desk, Events Sales, and Management.',
        ),
    );
  }

  return (
    <>
      <PageHeader
        title="Room Booking Calendar"
        eyebrow="Daily Room Availability"
        description="Visual calendar to view room availability across dates, see active guest stays, and allocate rooms easily."
      >
        <div className="grid w-full grid-cols-2 gap-2 sm:contents">
          <Link
            href="/reservations#new-reservation"
            className={`${btnCls} min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-5 sm:py-2.5 sm:text-sm`}
          >
            <span aria-hidden className="text-sm font-bold">+</span>
            <span className="truncate">New Booking</span>
          </Link>
          <Link
            href="/billing"
            className={`${btnGhostCls} min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm`}
          >
            <span className="truncate">💳 Bills &amp; Payments</span>
          </Link>
          <Link
            href="/dashboard"
            className={`${btnGhostCls} col-span-2 min-h-[38px] sm:min-h-[44px] px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm`}
          >
            <span className="truncate">📋 Front Desk Today</span>
          </Link>
        </div>
      </PageHeader>
      <Banner error={error} ok={ok} />

      <RoomCalendarView
        initialStartDate={data.startDate}
        initialDays={data.days ?? (days ? parseInt(days, 10) : 7)}
        rooms={data.rooms ?? []}
        reservations={data.reservations ?? []}
        currency={me.property?.currency ?? 'INR'}
        readOnly={ent.readOnly}
        userRole={me.role}
      />
    </>
  );
}
