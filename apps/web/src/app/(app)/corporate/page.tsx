import { redirect } from 'next/navigation';
import { api, getMe } from '@/lib/api';
import { getRoleHomePath } from '@/lib/role-routing';
import { CorporateClient } from './corporate-client';

export const metadata = {
  title: 'Travel Agent & Corporate City Ledger | Hotel ERP',
  description: 'Manage B2B corporate credit limits, city ledger balances, travel agencies, and GST invoicing.',
};

export default async function CorporatePage() {
  const [me, accounts] = await Promise.all([
    getMe(),
    api<any[]>('/hotel/corporate-accounts').catch(() => []),
  ]);

  if (!['owner', 'manager', 'accountant', 'banquet_sales'].includes(me.role)) {
    redirect(
      getRoleHomePath(me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent('Access Restricted: Corporate City Ledger is reserved for Accounts, Banquets & Sales, and Management.'),
    );
  }

  return <CorporateClient initialAccounts={accounts} />;
}
