import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { BanquetClient } from './banquet-client';

export const metadata = {
  title: 'Banquets, Events & Lawns Management | Hotel ERP',
  description: 'Manage wedding lawns, banquet halls, conference bookings, and Function Prospectus (BEO).',
};

export default async function BanquetsPage() {
  const [me, , [venues, bookings, packages, rawMaterials]] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_BANQUETS),
    Promise.all([
      api<any[]>('/hotel/banquets/venues').catch(() => []),
      api<any[]>('/hotel/banquets/bookings').catch(() => []),
      api<any[]>('/hotel/banquets/packages').catch(() => []),
      api<any[]>('/hotel/restaurant/inventory/raw-materials').catch(() => []),
    ]),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'banquet_sales', 'frontdesk', 'night_auditor', 'accountant'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent('Access Restricted: Banquets & Events is reserved for Banquets & Sales, Front Desk, and Management.'),
    );
  }

  return (
    <BanquetClient
      initialVenues={venues}
      initialBookings={bookings}
      initialPackages={packages}
      rawMaterials={rawMaterials}
    />
  );
}
