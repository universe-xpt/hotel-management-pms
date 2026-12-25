import { FEATURES } from '@erp/shared';
import { Banner, PageHeader } from '@/components/ui';
import { api, requireFeature } from '@/lib/api';
import {
  HousekeepingClient,
  type HousekeepingRoom,
  type HousekeepingLog,
  type HousekeepingAttendant,
  type MinibarItem,
  type LostAndFoundItem,
} from './housekeeping-client';

export default async function Housekeeping({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; tab?: string }> }) {
  const [{ error, ok, tab }, ent] = await Promise.all([searchParams, requireFeature(FEATURES.HOTEL_HOUSEKEEPING)]);

  let rooms: HousekeepingRoom[] = [];
  try {
    rooms = await api<HousekeepingRoom[]>('/hotel/rooms');
  } catch {
    rooms = [];
  }

  let logs: HousekeepingLog[] = [];
  try {
    logs = await api<HousekeepingLog[]>('/hotel/housekeeping/logs');
  } catch {
    logs = [];
  }

  let minibarCatalog: MinibarItem[] = [];
  try {
    minibarCatalog = await api<MinibarItem[]>('/hotel/minibar/catalog');
  } catch {
    minibarCatalog = [];
  }

  let lostAndFound: LostAndFoundItem[] = [];
  try {
    lostAndFound = await api<LostAndFoundItem[]>('/hotel/housekeeping/lost-and-found');
  } catch {
    lostAndFound = [];
  }

  let attendants: HousekeepingAttendant[] = [];
  try {
    attendants = await api<HousekeepingAttendant[]>('/hotel/housekeeping/attendants');
  } catch {
    attendants = [];
  }

  const [guestRequests, lostFoundLockers, rawMaterials, amenityStandards] = await Promise.all([
    api<any[]>('/hotel/config/guest-requests').catch(() => []),
    api<any[]>('/hotel/config/lookups?kind=lost_found_locker').catch(() => []),
    api<any[]>('/hotel/restaurant/inventory/raw-materials').catch(() => []),
    api<any[]>('/hotel/housekeeping/amenity-standards').catch(() => []),
  ]);

  return (
    <>
      <PageHeader
        title="Housekeeping & Room Turnaround"
        eyebrow="Operations Hub"
        description="Mobile-ready attendant workspace for 1-tap room turnaround, guest QR service requests, maintenance defect ticketing, DND status, and Lost & Found register."
      />
      <Banner error={error} ok={ok} />
      <HousekeepingClient
        rooms={rooms}
        logs={logs}
        minibarCatalog={minibarCatalog}
        lostAndFound={lostAndFound}
        attendants={attendants}
        guestRequests={guestRequests}
        lostFoundLockers={lostFoundLockers}
        rawMaterials={rawMaterials}
        amenityStandards={amenityStandards}
        initialTab={tab === 'lost_found' ? 'lost_found' : tab === 'requests' ? 'requests' : 'turnaround'}
        readOnly={ent.readOnly}
      />
    </>
  );
}
