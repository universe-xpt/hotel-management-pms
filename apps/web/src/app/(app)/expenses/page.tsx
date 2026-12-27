import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
import { ExpenseClient } from './expense-client';

export const metadata = {
  title: 'Front Desk Petty Cash & Expenses | Hotel ERP',
  description: 'Track cash drawer payouts, shift cash drops, and expense vouchers.',
};

export default async function ExpensesPage() {
  const [me, , [expenses, cashSummary, categories, vendors, commonItems, cashDeposits, drawerMovements, drawerAudit]] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_EXPENSES),
    Promise.all([
      api<any[]>('/hotel/expenses').catch(() => []),
      api<any>('/hotel/expenses/cash-summary').catch(() => ({
        today: {
          openingFloat: 0,
          floatAddedToday: 0,
          pendingFloatAmount: 0,
          pendingFloatCount: 0,
          totalCashIn: 0,
          guestCashRefundsToday: 0,
          totalCashOut: 0,
          totalDepositedToday: 0,
          pendingDropsAmount: 0,
          pendingDropsCount: 0,
          netDrawerCash: 0,
          voucherCount: 0,
          drawerStatus: 'NOT_OPENED',
          drawer: null,
        },
        categoryBreakdownMonth: [],
      })),
      api<any[]>('/hotel/expenses/categories').catch(() => []),
      api<any[]>('/hotel/expenses/vendors').catch(() => []),
      api<any[]>('/hotel/expenses/common-items').catch(() => []),
      api<any[]>('/hotel/expenses/cash-deposits').catch(() => []),
      api<any[]>('/hotel/expenses/drawer-movements').catch(() => []),
      api<any[]>('/hotel/expenses/drawer-audit').catch(() => []),
    ]),
  ]);

  if (!userHasAnyRole(me, ['owner', 'manager', 'accountant', 'night_auditor', 'frontdesk', 'storekeeper'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent('Access Restricted: Expenses & Vendors is reserved for Accounts, Storekeepers, Front Desk, and Management.'),
    );
  }

  const effectiveExpenseRole = userHasAnyRole(me, ['owner'])
    ? 'owner'
    : userHasAnyRole(me, ['accountant'])
    ? 'accountant'
    : userHasAnyRole(me, ['manager'])
    ? 'manager'
    : me.role;

  return (
    <ExpenseClient
      initialExpenses={expenses}
      initialSummary={cashSummary}
      initialCategories={categories}
      initialVendors={vendors}
      initialCommonExpenses={commonItems}
      initialDeposits={cashDeposits}
      initialDrawerMovements={drawerMovements}
      initialDrawerAudit={drawerAudit}
      role={effectiveExpenseRole}
    />
  );
}
