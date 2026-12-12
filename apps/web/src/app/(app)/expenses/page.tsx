import { FEATURES } from '@erp/shared';
import { api, getMe, requireFeature } from '@/lib/api';
import { ExpenseClient } from './expense-client';

export const metadata = {
  title: 'Front Desk Petty Cash & Expenses | Hotel ERP',
  description: 'Track cash drawer payouts, shift cash drops, and expense vouchers.',
};

export default async function ExpensesPage() {
  const [me, , [expenses, cashSummary, categories, vendors, commonItems, cashDeposits]] = await Promise.all([
    getMe(),
    requireFeature(FEATURES.HOTEL_EXPENSES),
    Promise.all([
      api<any[]>('/hotel/expenses').catch(() => []),
      api<any>('/hotel/expenses/cash-summary').catch(() => ({
        today: { totalCashIn: 0, totalCashOut: 0, totalDepositedToday: 0, pendingDropsAmount: 0, pendingDropsCount: 0, netDrawerCash: 0, voucherCount: 0 },
        categoryBreakdownMonth: [],
      })),
      api<any[]>('/hotel/expenses/categories').catch(() => []),
      api<any[]>('/hotel/expenses/vendors').catch(() => []),
      api<any[]>('/hotel/expenses/common-items').catch(() => []),
      api<any[]>('/hotel/expenses/cash-deposits').catch(() => []),
    ]),
  ]);

  return (
    <ExpenseClient
      initialExpenses={expenses}
      initialSummary={cashSummary}
      initialCategories={categories}
      initialVendors={vendors}
      initialCommonExpenses={commonItems}
      initialDeposits={cashDeposits}
      role={me.role}
    />
  );
}
