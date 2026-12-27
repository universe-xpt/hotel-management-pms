import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { btnCls, EmptyState, PageHeader } from '@/components/ui';
import { Banner } from '@/components/banner';
import { CustomDropdown } from '@/components/dropdown';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { FolioView, type FolioData } from './folio-view';
import {
  GroupBillingView,
  type BillingGroupSummary,
  type UnclaimedReceiptItem,
} from './group-billing-view';
import { UpiReceiverBanner } from './upi-receiver-banner';
import { StatutoryExportButtons } from './statutory-export-buttons';

interface ReservationQuickPick {
  id: string;
  roomNumber: string;
  guestName: string;
  status: string;
  checkIn: string;
  checkOut: string;
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ reservationId?: string; mode?: string; groupId?: string; error?: string; ok?: string }>;
}) {
  const resolvedParams = await searchParams;
  const { reservationId, mode, groupId, error, ok } = resolvedParams;
  const isGroupMode = mode === 'group' || Boolean(groupId);

  const [me, ent, upiSettings, allReservations, groups, unclaimedReceipts, ancillaryServices, folioData] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_BILLING),
    api<{ upiId: string; upiMerchantName: string; propertyName: string; isOwner: boolean }>('/hotel/upi-settings').catch(() => null),
    api<ReservationQuickPick[]>('/hotel/reservations').catch(() => []),
    api<BillingGroupSummary[]>('/hotel/billing-groups').catch(() => []),
    api<UnclaimedReceiptItem[]>('/hotel/payments/unclaimed').catch(() => []),
    api<any[]>('/hotel/config/ancillary-services').catch(() => []),
    !isGroupMode && reservationId
      ? api<FolioData>(`/hotel/folios/reservation/${reservationId}`).catch(() => null)
      : Promise.resolve(null),
  ]);

  const effectiveGroupId = isGroupMode ? (groupId || groups[0]?.id) : undefined;
  const selectedGroupDetail = effectiveGroupId
    ? await api<any>(`/hotel/billing-groups/${effectiveGroupId}`).catch(() => null)
    : null;

  const statusOrder: Record<string, number> = { checked_in: 0, reserved: 1, checked_out: 2, cancelled: 3 };
  const reservations = [...allReservations]
    .filter((r) => r.status !== 'cancelled' || r.id === reservationId)
    .sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));

  if (!userHasAnyRole(me, ['owner', 'manager', 'accountant', 'night_auditor', 'frontdesk'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Billing & Folio Cashiering is restricted to Front Desk, Accounts, and Management.',
        ),
    );
  }

  const currency = me.property?.currency ?? 'INR';

  return (
    <>
      <PageHeader
        title="Guest Bills &amp; Payments"
        eyebrow="Front Desk Billing"
        description="Indian GST invoices, multi-mode QR/POS/Cash split settlement, and wedding/event multi-room group billing."
      >
        <StatutoryExportButtons />
      </PageHeader>
      <Banner error={error} ok={ok} />

      {/* Receiver UPI Configuration Bar */}
      <UpiReceiverBanner
        upiSettings={upiSettings}
        isOwner={userHasAnyRole(me, ['owner'])}
        propertyName={me.property?.name ?? 'Hotel'}
        reservationId={reservationId}
      />

      {/* Billing Mode Tabs: Single Room vs Multi-Room Event/Wedding Group */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link
          href={reservationId ? `/billing?reservationId=${reservationId}` : '/billing'}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-extrabold transition-all ${
            !isGroupMode
              ? 'border-primary bg-primary text-primary-foreground shadow-xs'
              : 'border-border bg-card text-foreground hover:bg-muted'
          }`}
        >
          <span>🏨 Single Room Folio</span>
        </Link>
        <Link
          href={effectiveGroupId ? `/billing?mode=group&groupId=${effectiveGroupId}` : '/billing?mode=group'}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-extrabold transition-all ${
            isGroupMode
              ? 'border-primary bg-primary text-primary-foreground shadow-xs'
              : 'border-border bg-card text-foreground hover:bg-muted'
          }`}
        >
          <span>💍 Wedding / Event Group Billing (Multi-Room)</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
              isGroupMode ? 'bg-white/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
            }`}
          >
            {groups.length}
          </span>
        </Link>
      </div>

      {isGroupMode ? (
        <GroupBillingView
          groups={groups}
          selectedGroupDetail={selectedGroupDetail}
          allReservations={reservations}
          unclaimedReceipts={unclaimedReceipts}
          currency={currency}
          readOnly={ent.readOnly}
        />
      ) : (
        <>
          {/* Reservation Picker Bar */}
          <section className="mb-6 rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Cashiering Workflow
              </p>
              <p className="text-xs text-muted-foreground">
                <span className="font-bold text-foreground">Select Stay</span> →{' '}
                <span className="font-bold text-foreground">1. Post Extras</span> →{' '}
                <span className="font-bold text-foreground">2. Collect Payment (QR / POS / Cash)</span> →{' '}
                <span className="font-bold text-foreground">3. Issue GST Invoice</span> →{' '}
                <span className="font-bold text-foreground">4. Print &amp; Check Out</span>
              </p>
            </div>
            <form method="get" className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
              <label htmlFor="res-selector" className="text-xs font-semibold text-foreground shrink-0">
                Select Guest / Room:
              </label>
              <div className="w-full min-w-0 sm:max-w-md sm:flex-1">
                <CustomDropdown
                  id="res-selector"
                  name="reservationId"
                  defaultValue={reservationId ?? ''}
                  placeholder="Select a booking or active stay to open folio…"
                  size="sm"
                  options={reservations.map((r) => ({
                    value: r.id,
                    label: `Room ${r.roomNumber} · ${r.guestName} (${r.checkIn} → ${r.checkOut})`,
                    badge:
                      r.status === 'checked_in'
                        ? 'In House'
                        : r.status === 'reserved'
                        ? 'Booked'
                        : r.status === 'checked_out'
                        ? 'Checked Out'
                        : 'Cancelled',
                    badgeColor:
                      r.status === 'checked_in'
                        ? 'bg-blue-50 text-blue-900 border border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-600/40'
                        : r.status === 'reserved'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-600/40'
                        : 'bg-slate-100 text-slate-800 border border-slate-300 dark:bg-white/10 dark:text-slate-300 dark:border-white/20',
                  }))}
                  aria-label="Select Reservation"
                />
              </div>
              <button type="submit" className={`${btnCls} w-full sm:w-auto`}>
                Open Folio
              </button>
            </form>
          </section>

          {folioData ? (
            <FolioView
              folioData={folioData}
              currency={currency}
              readOnly={ent.readOnly}
              userRole={
                userHasAnyRole(me, ['owner'])
                  ? 'owner'
                  : userHasAnyRole(me, ['manager'])
                  ? 'manager'
                  : userHasAnyRole(me, ['accountant'])
                  ? 'accountant'
                  : me.role
              }
              ancillaryServices={ancillaryServices}
              propertyUpi={
                upiSettings
                  ? {
                      upiId: upiSettings.upiId,
                      upiMerchantName: upiSettings.upiMerchantName,
                      propertyName: me.property?.name ?? 'Hotel',
                    }
                  : undefined
              }
            />
          ) : (
            <EmptyState
              title="Select a guest reservation to start cashiering"
              description="Choose a booking or in-house room above and click Open Folio — or switch to Wedding / Event Group Billing to settle multiple rooms together."
            />
          )}
        </>
      )}
    </>
  );
}
