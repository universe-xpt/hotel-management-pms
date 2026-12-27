import { redirect } from 'next/navigation';
import { getMe } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';

export default async function RoomsRedirectPage() {
  const me = await getMe().catch(() => null);
  if (me && userHasAnyRole(me, ['owner', 'manager'])) {
    redirect('/settings?tab=rooms');
  }
  redirect(getRoleHomePath(me?.roles ?? me?.role, me?.tenant?.slug, me?.email));
}
