import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { Banner, btnGhostCls, EmptyState, PageHeader } from '@/components/ui';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { GuestDirectory, type GuestProfile } from './guest-directory';
import { RegisterGuestForm } from './register-guest-form';

export default async function GuestsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const [me, resolvedParams, ent, rawGuests] = await Promise.all([
    getMe(),
    searchParams.catch(() => ({ error: undefined, ok: undefined })),
    requireFeature(FEATURES.HOTEL_RESERVATIONS),
    api<GuestProfile[]>('/hotel/guests').catch((err) => {
      console.warn('[GuestsPage] Failed to fetch guests from API:', err?.message || err);
      return [] as GuestProfile[];
    }),
  ]);

  const error = resolvedParams?.error;
  const ok = resolvedParams?.ok;
  const guests = Array.isArray(rawGuests) ? rawGuests : [];

  if (!userHasAnyRole(me, ['owner', 'manager', 'night_auditor', 'frontdesk', 'accountant'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Guests directory is reserved for Front Desk, Accounts, and Management.',
        ),
    );
  }

  return (
    <>
      <PageHeader
        title="Guest Directory"
        eyebrow="Guest Profiles & Compliance"
        description="Search guest records, register walk-ins, and export Govt Form C & Local Police Arrival Reports."
      >
        <Link href="/settings?tab=compliance" className={btnGhostCls}>
          📑 Govt Form C &amp; Police Reports &rarr;
        </Link>
      </PageHeader>
      <Banner error={error} ok={ok} />

      {!ent.readOnly ? (
        <RegisterGuestForm />
      ) : (
        <EmptyState title="Guest profiles are read-only" description="Your property’s subscription needs attention before changes can be made." />
      )}

      <GuestDirectory guests={guests} readOnly={ent.readOnly} currentUser={{ fullName: me.fullName, email: me.email, role: me.role }} />
    </>
  );
}
