import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { TOKEN_COOKIE, getMe } from '@/lib/api';
import { readPendingHotelChoices, resolvePostLoginRedirect } from '../api/auth/_helpers';
import { SelectHotelClient, type HotelChoiceCard } from './select-hotel-client';

export const metadata = {
  title: 'Select Hotel Dashboard · Aura PMS',
};

export default async function SelectHotelPage() {
  const pending = await readPendingHotelChoices();

  if (pending && pending.hotels.length > 0) {
    if (pending.hotels.length === 1) {
      // Single hotel edge-case shouldn't normally land here, fall through to client auto-select or display
    }
    const choices: HotelChoiceCard[] = pending.hotels.map((h) => ({
      tenantId: h.tenantId,
      tenantSlug: h.tenantSlug,
      tenantName: h.tenantName,
      propertyId: h.propertyId,
      propertyName: h.propertyName,
      role: h.role,
      roles: h.roles,
    }));

    return (
      <SelectHotelClient
        mode="pending"
        email={pending.email}
        fullName={pending.fullName}
        hotels={choices}
      />
    );
  }

  // Otherwise check if the user already has a valid session and wants to switch hotels
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) {
    redirect('/login');
  }

  const me = await getMe();
  const workspaces = me.workspaces ?? [];

  if (workspaces.length <= 1) {
    redirect(resolvePostLoginRedirect(me.tenant.slug, me.email, me.roles ?? me.role));
  }

  const choices: HotelChoiceCard[] = workspaces.map((w) => ({
    tenantId: w.tenantId,
    tenantSlug: w.tenantSlug,
    tenantName: w.tenantName,
    propertyId: w.propertyId,
    propertyName: w.propertyName,
    role: w.role,
    roles: w.roles,
    isCurrent: w.tenantId === me.tenant.id && w.propertyId === me.property.id,
  }));

  return (
    <SelectHotelClient
      mode="switch"
      email={me.email}
      fullName={me.fullName}
      hotels={choices}
    />
  );
}
