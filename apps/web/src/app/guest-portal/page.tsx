import { API_URL, api } from '@/lib/api';
import { GuestPortalClient } from './guest-portal-client';

export const metadata = {
  title: 'In-Room Smart Guest QR Portal',
  description: 'Order room service, request housekeeping services, copy Wi-Fi password, and contact hotel front desk.',
};

export default async function GuestPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; tenant?: string }>;
}) {
  const resolved = await searchParams;
  const roomNumber = (resolved.room || '101').trim();
  const tenantSlug = (resolved.tenant || '').trim();

  let livePortalData: any = null;
  let conciergeSettings: any = null;

  if (tenantSlug) {
    try {
      const res = await fetch(
        `${API_URL}/public/concierge/${encodeURIComponent(tenantSlug)}/${encodeURIComponent(roomNumber)}`,
        { cache: 'no-store' },
      );
      if (res.ok) {
        livePortalData = await res.json();
        conciergeSettings = livePortalData.conciergeSettings ?? null;
      }
    } catch {
      livePortalData = null;
    }
  }

  if (!livePortalData) {
    const [cs, preview] = await Promise.all([
      api<any>('/hotel/expenses/concierge-settings').catch(() => null),
      api<any>(`/hotel/config/concierge-preview/${encodeURIComponent(roomNumber)}`).catch(() => null),
    ]);
    conciergeSettings = cs;
    livePortalData = preview;
  }

  return (
    <GuestPortalClient
      initialRoom={roomNumber}
      initialSettings={conciergeSettings}
      livePortalData={livePortalData}
    />
  );
}
