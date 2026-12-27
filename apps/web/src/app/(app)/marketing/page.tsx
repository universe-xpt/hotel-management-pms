import { redirect } from 'next/navigation';
import { requireFeature, api, getMe } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { FEATURES } from '@erp/shared';
import { MarketingView } from './marketing-view';

export default async function MarketingPage() {
  const [me, ent, data] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_LOYALTY),
    api<any>('/hotel/marketing/overview'),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'banquet_sales'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Marketing & Loyalty Campaigns are reserved for Banquets & Sales, General Managers, and Property Owners.',
        ),
    );
  }

  return <MarketingView initialData={data} />;
}
