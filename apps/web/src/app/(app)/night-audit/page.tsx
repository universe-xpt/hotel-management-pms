import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { Banner, btnCls, EmptyState, PageHeader, StatCard } from '@/components/ui';
import { ContingencySheetButton } from '@/components/contingency-sheet-button';
import { FormSubmit } from '@/components/form-submit';
import { formatDate, formatDateTime } from '@/lib/format';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { runNightAudit } from './actions';

interface NightAuditStatus {
  currentBusinessDate: string;
  isAuditInProgress: boolean;
  lastAuditedAt: string | null;
  totalRooms: number;
  inHouseRooms: number;
  pendingArrivals: number;
  pendingDepartures: number;
  occupancyRate: number;
  overdueNoShowsCount?: number;
  reorderPreview?: {
    criticalCount: number;
    orderTonightCount: number;
    itemsNeedingOrderCount: number;
    perishablesToOrderCount: number;
    totalEstimatedSpend: number;
  } | null;
}

interface NightAuditLog {
  id: string;
  businessDate: string;
  roomsTotal: number;
  roomsOccupied: number;
  occupancyRate: number;
  totalRoomRevenue: number;
  totalTaxCollected: number;
  adr: number;
  revpar: number;
  completedAt: string;
  auditorName: string | null;
}

export default async function NightAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const [me, { error, ok }, ent, status, history] = await Promise.all([
    getMe(),
    searchParams,
    requireFeature(FEATURES.HOTEL_NIGHT_AUDIT),
    api<NightAuditStatus>('/hotel/night-audit/status').catch((): NightAuditStatus => ({
      currentBusinessDate: new Date().toISOString().slice(0, 10),
      isAuditInProgress: false,
      lastAuditedAt: null,
      totalRooms: 0,
      inHouseRooms: 0,
      pendingArrivals: 0,
      pendingDepartures: 0,
      occupancyRate: 0,
      reorderPreview: null,
    })),
    api<NightAuditLog[]>('/hotel/night-audit/history').catch(() => []),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'night_auditor', 'frontdesk'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Night Audit & Day Close is restricted to Front Desk, Night Auditors, General Managers, and Property Owners.',
        ),
    );
  }

  const currency = me.property?.currency ?? 'INR';

  return (
    <>
      <PageHeader
        title="Daily Day-End Closing (Night Audit)"
        eyebrow="End of Day Operations"
        description="Close the hotel's day, post daily room charges to bills, and generate day-end revenue summaries."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/reservations" className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted/60">
            Reservations
          </Link>
          <Link href="/restaurant" className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted/60">
            Open KOTs
          </Link>
          <Link href="/income" className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted/60">
            Property Income
          </Link>
          <ContingencySheetButton />
        </div>
      </PageHeader>
      <Banner error={error} ok={ok} />

      {/* Operational Business Date Banner */}
      <section className="mb-6 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-card/90 px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hotel Working Date</p>
            <h2 className="text-xl font-bold font-display text-foreground mt-1">
              Current Working Date: <span className="text-foreground font-mono font-bold">{status.currentBusinessDate}</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {status.lastAuditedAt
                ? `Last closed: ${formatDateTime(status.lastAuditedAt)}`
                : 'Day-end closing has not been run today'}
            </p>
          </div>

          {!ent.readOnly && (
            <form action={runNightAudit}>
              <FormSubmit
                className={btnCls}
                pendingLabel="Closing Day &amp; Rolling Date…"
              >
                Close Day &amp; Advance to Tomorrow →
              </FormSubmit>
            </form>
          )}
        </div>

        {/* Room Lifecycle Guard & No-Show Auto-Release Banner */}
        <div className="mx-6 mt-4 flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground font-black text-sm shadow-xs">
              🛡️
            </span>
            <div>
              <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                Automated Room Lifecycle Guard: Active
              </p>
              <p className="text-xs text-muted-foreground">
                {status.pendingArrivals > 0
                  ? `${status.pendingArrivals} overdue unarrived reservation(s) will be automatically released as No-Show and returned to inventory.`
                  : 'All rooms reconciled. Zero inventory locks detected for the next business day.'}
              </p>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-card border border-border px-3 py-1 text-xs font-bold text-foreground shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Auto-Release Guard Active</span>
          </span>
        </div>

        {/* Nightly Kitchen & Stores Reorder Check for Tomorrow */}
        {status.reorderPreview && (
          <div className="mx-6 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-amber-500 text-slate-950 font-black text-sm shadow-xs">
                🛒
              </span>
              <div>
                <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Tonight → Tomorrow Market &amp; Stores Reorder Check
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {status.reorderPreview.itemsNeedingOrderCount > 0 ? (
                    <>
                      <strong className="text-foreground">
                        {status.reorderPreview.criticalCount + status.reorderPreview.orderTonightCount} critical/tonight items
                      </strong>{' '}
                      ({status.reorderPreview.perishablesToOrderCount} daily perishables, {status.reorderPreview.itemsNeedingOrderCount} total SKUs due) · Est. spend{' '}
                      <strong className="font-mono text-foreground">
                        ₹{status.reorderPreview.totalEstimatedSpend.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </strong>
                    </>
                  ) : (
                    'All kitchen groceries & housekeeping stores have sufficient stock for tomorrow.'
                  )}
                </p>
              </div>
            </div>
            <Link
              href="/inventory?tab=reorder"
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:opacity-90 transition"
            >
              Open Tomorrow Reorder Sheet →
            </Link>
          </div>
        )}

        {/* Audit Readiness Indicators */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4 p-3.5 sm:p-5">
          <StatCard
            label="In-House Rooms"
            value={status.inHouseRooms}
            detail={`of ${status.totalRooms} total rooms`}
          />
          <StatCard
            label="Current Occupancy"
            value={`${status.occupancyRate}%`}
            detail="Active guest stays"
          />
          <StatCard
            label="Pending Arrivals"
            value={status.pendingArrivals}
            detail={status.pendingArrivals > 0 ? 'Resolve or mark no-show' : 'All arrivals processed'}
          />
          <StatCard
            label="Pending Departures"
            value={status.pendingDepartures}
            detail={status.pendingDepartures > 0 ? 'Due-outs to check out' : 'All departures cleared'}
          />
        </div>
      </section>

      {/* Audit History & Manager Flash Reports */}
      <section aria-labelledby="night-audit-history-title" className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-6 sm:px-7 py-5 bg-card/60 flex items-center justify-between">
          <div>
            <h3 id="night-audit-history-title" className="font-display text-lg font-black text-foreground">
              Manager Flash Reports &amp; Daily Hospitality KPIs
            </h3>
            <p className="mt-0.5 text-sm text-muted-foreground font-medium">Historical ADR (Average Daily Rate) and RevPAR (Revenue Per Available Room)</p>
          </div>
          <span className="rounded-full bg-card border border-border px-4 py-1.5 text-xs sm:text-sm font-bold text-foreground shadow-xs">
            {history.length} records
          </span>
        </div>

        {history.length === 0 ? (
          <div className="p-10">
            <EmptyState
              title="No audit records yet"
              description="Executing your first night audit will record daily ADR, RevPAR, and tax breakdown."
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-border md:hidden">
              {history.map((h) => (
                <div key={h.id} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-foreground">{formatDate(h.businessDate)}</span>
                    <span className="font-mono font-bold text-primary">{h.occupancyRate}% Occ ({h.roomsOccupied}/{h.roomsTotal})</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2 text-center border border-border/60">
                    <div>
                      <p className="text-[10px] text-muted-foreground">Revenue</p>
                      <p className="font-mono font-bold text-foreground">{money(h.totalRoomRevenue, currency)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">ADR</p>
                      <p className="font-mono font-bold text-primary">{money(h.adr, currency)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">RevPAR</p>
                      <p className="font-mono font-bold text-foreground">{money(h.revpar, currency)}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>GST: {money(h.totalTaxCollected, currency)}</span>
                    <span>By {h.auditorName ?? 'System Cron'}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="border-b border-border bg-muted/40 font-black uppercase tracking-wider text-muted-foreground text-xs">
                <tr>
                  <th className="px-5 py-4">Business Date</th>
                  <th className="px-5 py-4">Rooms Occupied</th>
                  <th className="px-5 py-4">Occupancy %</th>
                  <th className="px-5 py-4">Room Revenue</th>
                  <th className="px-5 py-4">GST Tax Collected</th>
                  <th className="px-5 py-4">ADR</th>
                  <th className="px-5 py-4">RevPAR</th>
                  <th className="px-5 py-4">Auditor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm sm:text-[15px]">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-4 font-bold text-foreground whitespace-nowrap">{formatDate(h.businessDate)}</td>
                    <td className="px-5 py-4 font-mono font-semibold text-foreground">{h.roomsOccupied} / {h.roomsTotal}</td>
                    <td className="px-5 py-4 font-bold text-foreground">{h.occupancyRate}%</td>
                    <td className="px-5 py-4 font-black text-foreground">{money(h.totalRoomRevenue, currency)}</td>
                    <td className="px-5 py-4 text-muted-foreground font-medium">{money(h.totalTaxCollected, currency)}</td>
                    <td className="px-5 py-4 font-mono font-black text-primary">{money(h.adr, currency)}</td>
                    <td className="px-5 py-4 font-mono font-black text-foreground">{money(h.revpar, currency)}</td>
                    <td className="px-5 py-4 text-muted-foreground font-medium">{h.auditorName ?? 'System Cron'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </>
  );
}

function money(amount: number | null | undefined, currency = 'INR') {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(safe);
}
