import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { api, getMe, getEntitlements } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { IncomeDashboardView } from './income-dashboard-view';
import type { IncomeReportDto } from '@/app/(app)/income/types';

export default async function IncomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [me, sp, financialStatements, chartOfAccounts, journalEntries, cashSummary, cashDeposits, expensesList, drawerMovements, drawerAudit, ent] = await Promise.all([
    getMe(),
    searchParams,
    api<any>('/hotel/accounting/financial-statements').catch(() => null),
    api<any[]>('/hotel/accounting/chart-of-accounts').catch(() => []),
    api<any[]>('/hotel/accounting/journal-entries?limit=50').catch(() => []),
    api<any>('/hotel/expenses/cash-summary').catch(() => ({
      today: { openingFloat: 0, floatAddedToday: 0, totalCashIn: 0, guestCashRefundsToday: 0, totalCashOut: 0, totalDepositedToday: 0, pendingDropsAmount: 0, pendingDropsCount: 0, netDrawerCash: 0, voucherCount: 0 },
      categoryBreakdownMonth: [],
    })),
    api<any[]>('/hotel/expenses/cash-deposits').catch(() => []),
    api<any[]>('/hotel/expenses').catch(() => []),
    api<any[]>('/hotel/expenses/drawer-movements').catch(() => []),
    api<any[]>('/hotel/expenses/drawer-audit').catch(() => []),
    getEntitlements().catch(() => null),
  ]);

  // Strict Role-Based Access Control: Restricted to Property Owners & Accountants
  if (!userHasAnyRole(me, ['owner', 'accountant'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Finance, Income & Bookkeeping is strictly confidential and reserved for Property Owners and Accounts Officers.',
        ),
    );
  }

  const period = typeof sp.period === 'string' ? sp.period : 'monthly';
  const startDate = typeof sp.startDate === 'string' ? sp.startDate : '';
  const endDate = typeof sp.endDate === 'string' ? sp.endDate : '';
  const date = typeof sp.date === 'string' ? sp.date : '';
  const initialTab = typeof sp.tab === 'string' ? sp.tab : undefined;

  const queryParams = new URLSearchParams();
  queryParams.set('period', period);
  if (startDate) queryParams.set('startDate', startDate);
  if (endDate) queryParams.set('endDate', endDate);
  if (date) queryParams.set('date', date);

  let initialData: IncomeReportDto;
  try {
    initialData = await api<IncomeReportDto>(`/hotel/income?${queryParams.toString()}`);
  } catch {
    initialData = {
      period: 'monthly',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date().toISOString().slice(0, 10),
      currency: 'INR',
      summary: {
        grossRevenue: 0,
        netRevenue: 0,
        totalGst: 0,
        totalPayments: 0,
        outstandingBalance: 0,
        roomsSold: 0,
        totalAvailableRooms: 18,
        occupancyRate: 0,
        adr: 0,
        revpar: 0,
        trevpar: 0,
      },
      departments: {
        rooms: { gross: 0, net: 0, gst: 0, pct: 70 },
        fnb: { gross: 0, net: 0, gst: 0, pct: 24 },
        other: { gross: 0, net: 0, gst: 0, pct: 6 },
      },
      channels: [],
      tenders: [],
      roomTypes: [],
      timeline: [],
      ledgerRows: [],
    };
  }

  return (
    <IncomeDashboardView
      initialData={initialData}
      financialStatements={financialStatements}
      chartOfAccounts={chartOfAccounts}
      journalEntries={journalEntries}
      cashSummary={cashSummary}
      cashDeposits={cashDeposits}
      expensesList={expensesList}
      drawerMovements={drawerMovements}
      drawerAudit={drawerAudit}
      initialTab={initialTab}
      propertyName={me.property?.name ?? 'Grand Azure Hotel'}
      role={userHasAnyRole(me, ['owner']) ? 'owner' : 'accountant'}
      hasAccountingGl={Boolean(ent?.features?.[FEATURES.HOTEL_ACCOUNTING_GL])}
    />
  );
}
