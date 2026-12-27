import { redirect } from 'next/navigation';
import { api, getMe } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { SuperAdminView, type SuperAdminOverviewDto } from './super-admin-view';

export default async function SuperAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const [{ error, ok }, me, overview] = await Promise.all([
    searchParams,
    getMe(),
    api<SuperAdminOverviewDto>('/super-admin/overview'),
  ]);

  if (!userHasAnyRole(me, ['owner'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent('Access denied: Super Admin console is restricted to organization owners and directors.'),
    );
  }

  return <SuperAdminView data={overview} error={error} ok={ok} />;
}
