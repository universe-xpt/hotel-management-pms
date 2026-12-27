import { redirect } from 'next/navigation';
import { requireFeature, api, getMe } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { FEATURES } from '@erp/shared';
import { StaffView } from './staff-view';

export default async function StaffPage() {
  const [me, ent, data, lookups] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.CORE_USERS),
    api<any>('/users'),
    api<any[]>('/hotel/config/lookups').catch(() => []),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Staff Directory and permissions are restricted to General Managers and Property Owners.',
        ),
    );
  }

  return <StaffView initialData={data} lookups={lookups} />;
}
