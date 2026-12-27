import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { ReservationsView, type Room } from './reservations-view';
import { type ReservationRow } from './reservation-table';

export default async function ReservationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    ok?: string;
    roomId?: string;
    checkIn?: string;
    checkOut?: string;
  }>;
}) {
  const [me, { error, ok, roomId, checkIn, checkOut }, ent, reservations, rooms] = await Promise.all([
    getMe(),
    searchParams,
    requireFeature(FEATURES.HOTEL_RESERVATIONS),
    api<ReservationRow[]>('/hotel/reservations'),
    api<Room[]>('/hotel/rooms'),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'night_auditor', 'frontdesk'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Reservations management is reserved for Front Desk, Night Audit, and Management.',
        ),
    );
  }

  const currency = me.property.currency;

  return (
    <ReservationsView
      reservations={reservations}
      rooms={rooms}
      currency={currency}
      hotelName={me.property.name}
      defaultCheckInTime={me.property.defaultCheckInTime || '12:00'}
      defaultCheckOutTime={me.property.defaultCheckOutTime || '11:00'}
      readOnly={ent.readOnly}
      userRole={me.role}
      error={error}
      ok={ok}
      roomId={roomId}
      checkIn={checkIn}
      checkOut={checkOut}
    />
  );
}
