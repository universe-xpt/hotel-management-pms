import { redirect } from 'next/navigation';
import { ROLES } from '@erp/shared';
import { PageHeader } from '@/components/ui';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { api, getMe, getEntitlements } from '@/lib/api';
import {
  SettingsView,
  type RoomRecord,
  type RoomTypeRecord,
  type OutletDto,
  type TableDto,
  type MenuCategoryDto,
} from './settings-view';

export default async function SettingsHubPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; error?: string; ok?: string }>;
}) {
  const [
    me,
    { tab, error, ok },
    ent,
    propertyProfile,
    rooms,
    types,
    tables,
    outlets,
    menu,
    upiSettings,
    terminals,
    channelData,
    users,
    keycards,
    keySystemSettings,
    complianceSettings,
    marketingSettings,
    expenseCategories,
    expenseVouchers,
    vendors,
    venues,
    banquetBookings,
    rawMaterials,
    corporateAccounts,
    conciergeSettings,
    commonExpenses,
    inventoryCategories,
    nightAuditSchedule,
    chartOfAccounts,
    recipesOverview,
    minibarCatalog,
    dynamicPricingRules,
    housekeepingLogs,
    reservedBookings,
    kitchenStations,
    diningZones,
    banquetPackages,
    ancillaryServices,
    propertyLookups,
  ] = await Promise.all([
    getMe(),
    searchParams,
    getEntitlements(),
    api<any>('/properties/current').catch(() => null),
    api<RoomRecord[]>('/hotel/rooms').catch(() => []),
    api<RoomTypeRecord[]>('/hotel/room-types').catch(() => []),
    api<TableDto[]>('/hotel/restaurant/tables').catch(() => []),
    api<OutletDto[]>('/hotel/restaurant/outlets').catch(() => []),
    api<MenuCategoryDto[]>('/hotel/restaurant/menu').catch(() => []),
    api<{
      tenantId?: string;
      propertyId?: string;
      upiId: string;
      upiMerchantName: string;
      propertyName: string;
      paymentWebhookKey?: string | null;
      isOwner: boolean;
    }>('/hotel/upi-settings').catch(() => null),
    api<{ terminals?: any[] } | any[]>('/hotel/pos/terminals')
      .then((res) => (Array.isArray(res) ? res : (res?.terminals ?? [])))
      .catch(() => []),
    api<any>('/hotel/channels').catch(() => ({ channels: [], stats: { otaBookingsCount: 0 } })),
    api<any>('/users').catch(() => ({ staff: [] })),
    api<any[]>('/hotel/keycards/keys').catch(() => []),
    api<{ keySystemMode: 'brass_only' | 'rfid_only' | 'hybrid'; enableMobileQr: boolean }>(
      '/hotel/keycards/settings',
    ).catch(() => ({ keySystemMode: 'hybrid' as const, enableMobileQr: true })),
    api<{ boiHotelCode: string; policeJurisdiction: string; rule114bCashLimit: number }>(
      '/hotel/compliance/settings',
    ).catch(() => ({
      boiHotelCode: 'BOI-MH-MUM-4821',
      policeJurisdiction: 'Marine Drive Police Station, Zone 1',
      rule114bCashLimit: 50000,
    })),
    api<{
      loyaltySilverPct: number;
      loyaltyGoldPct: number;
      loyaltyPlatinumPct: number;
      loyaltyPointsPer100: number;
      reviewDelay: string;
      googleReviewUrl: string;
    }>('/hotel/marketing/settings').catch(() => ({
      loyaltySilverPct: 5,
      loyaltyGoldPct: 10,
      loyaltyPlatinumPct: 15,
      loyaltyPointsPer100: 10,
      reviewDelay: '2_hours',
      googleReviewUrl: 'https://g.page/r/grandazure/review',
    })),
    api<any[]>('/hotel/expenses/categories').catch(() => []),
    api<any[]>('/hotel/expenses').catch(() => []),
    api<any[]>('/hotel/expenses/vendors').catch(() => []),
    api<any[]>('/hotel/banquets/venues').catch(() => []),
    api<any[]>('/hotel/banquets/bookings').catch(() => []),
    api<any[]>('/hotel/restaurant/inventory/raw-materials').catch(() => []),
    api<any[]>('/hotel/corporate-accounts').catch(() => []),
    api<any>('/hotel/expenses/concierge-settings').catch(() => ({
      wifiSsid: 'GrandAzure_Guest_5G',
      wifiPassword: 'Welcome2026!',
      receptionPhone: '+91 98765 43210',
      receptionWhatsapp: '+91 98765 43210',
      breakfastTiming: '7:00 AM - 10:30 AM (Coral Cafe)',
      poolTiming: '6:00 AM - 8:00 PM',
      gymTiming: '24 Hours (Keycard Access)',
      googleReviewUrl: 'https://maps.google.com',
    })),
    api<any[]>('/hotel/expenses/common-items').catch(() => []),
    api<any[]>('/hotel/restaurant/inventory/categories').catch(() => []),
    api<{ autoAuditEnabled: boolean; autoAuditTime: string; autoAuditLastRunAt?: string | null }>(
      '/hotel/night-audit/schedule-settings',
    ).catch(() => ({ autoAuditEnabled: false, autoAuditTime: '02:00', autoAuditLastRunAt: null })),
    api<any[]>('/hotel/accounting/chart-of-accounts').catch(() => []),
    api<any[]>('/hotel/restaurant/inventory/recipes-overview').catch(() => []),
    api<any[]>('/hotel/minibar/catalog').catch(() => []),
    api<any[]>('/hotel/pricing-rules').catch(() => []),
    api<any[]>('/hotel/housekeeping/logs').catch(() => []),
    api<any[]>('/hotel/reservations?status=reserved').catch(() => []),
    api<any[]>('/hotel/restaurant/kitchen-stations').catch(() => []),
    api<any[]>('/hotel/restaurant/zones').catch(() => []),
    api<any[]>('/hotel/banquets/packages').catch(() => []),
    api<any[]>('/hotel/config/ancillary-services').catch(() => []),
    api<any[]>('/hotel/config/lookups').catch(() => []),
  ]);

  const staffList = Array.isArray(users) ? users : (users?.staff ?? []);
  const pendingStaffRequests = Array.isArray(users) ? [] : (users?.pendingRequests ?? []);
  const allowedStaffRoles = Array.isArray(users)
    ? []
    : (users?.allowedRoles ??
        (me.role === 'owner'
          ? [...ROLES]
          : ['night_auditor', 'frontdesk', 'fb_captain', 'kitchen', 'storekeeper', 'banquet_sales', 'housekeeping', 'maintenance']));

  // Role Gate: Settings & Management Hub is strictly restricted to Manager or Owner level
  if (!userHasAnyRole(me, ['owner', 'manager'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Property Management & Settings Hub is reserved for General Managers and Property Owners.',
        ),
    );
  }

  return (
    <>
      <PageHeader
        title="Settings &amp; Management Hub"
        eyebrow="Administrative Control Center"
        description="Unified configuration console to manage rooms, dining floor plans, bank UPI settlements, OTA channel distribution, and staff roles."
      />

      <SettingsView
        initialTab={tab || 'all'}
        initialOk={ok ?? null}
        initialError={error ?? null}
        role={userHasAnyRole(me, ['owner']) ? 'owner' : 'manager'}
        property={propertyProfile ? { ...me.property, ...propertyProfile } : me.property}
        rooms={rooms}
        types={types}
        tables={tables}
        outlets={outlets}
        menu={menu}
        upiSettings={upiSettings}
        terminals={terminals}
        channelData={channelData}
        users={staffList}
        pendingStaffRequests={pendingStaffRequests}
        allowedStaffRoles={allowedStaffRoles}
        keycards={keycards}
        keySystemSettings={keySystemSettings}
        complianceSettings={complianceSettings}
        marketingSettings={marketingSettings}
        expenseCategories={expenseCategories}
        expenseVouchers={expenseVouchers}
        vendors={vendors}
        venues={venues}
        banquetBookings={banquetBookings}
        rawMaterials={rawMaterials}
        corporateAccounts={corporateAccounts}
        conciergeSettings={conciergeSettings}
        commonExpenses={commonExpenses}
        inventoryCategories={inventoryCategories}
        nightAuditSchedule={nightAuditSchedule}
        chartOfAccounts={chartOfAccounts}
        recipesOverview={recipesOverview}
        minibarCatalog={minibarCatalog}
        dynamicPricingRules={dynamicPricingRules}
        housekeepingLogs={housekeepingLogs}
        reservedBookings={reservedBookings}
        kitchenStations={kitchenStations}
        diningZones={diningZones}
        banquetPackages={banquetPackages}
        ancillaryServices={ancillaryServices}
        propertyLookups={propertyLookups}
        readOnly={ent.readOnly}
      />
    </>
  );
}
