'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CustomDropdown } from '@/components/ui';
import { createCorporateAccountAction } from './actions';

export interface CorporateAccount {
  id: string;
  companyName: string;
  gstin: string | null;
  panNumber: string | null;
  contactPerson: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  creditLimit: number;
  currentBalance: number;
  creditPeriodDays: number;
  isActive: boolean;
}

export function CorporateClient({ initialAccounts }: { initialAccounts: CorporateAccount[] }) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<CorporateAccount[]>(initialAccounts);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('200000');
  const [creditPeriodDays, setCreditPeriodDays] = useState('30');
  const [billingAddress, setBillingAddress] = useState('');

  const filtered = accounts.filter((a) => {
    return (
      a.companyName.toLowerCase().includes(search.toLowerCase()) ||
      (a.gstin && a.gstin.toLowerCase().includes(search.toLowerCase())) ||
      (a.contactPerson && a.contactPerson.toLowerCase().includes(search.toLowerCase()))
    );
  });

  const totalCreditExtended = accounts.reduce((sum, a) => sum + a.creditLimit, 0);
  const totalOutstandingBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await createCorporateAccountAction({
        companyName: companyName.trim(),
        gstin: gstin.trim().toUpperCase() || undefined,
        panNumber: panNumber.trim().toUpperCase() || undefined,
        contactPerson: contactPerson.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        creditLimit: parseFloat(creditLimit) || 0,
        creditPeriodDays: parseInt(creditPeriodDays) || 30,
        billingAddress: { address: billingAddress.trim() },
      });

      if (!res.ok) throw new Error(res.error || 'Failed to create corporate account');

      setIsModalOpen(false);
      setCompanyName('');
      setGstin('');
      setPanNumber('');
      setContactPerson('');
      setContactPhone('');
      setBillingAddress('');
      router.refresh();
      if (res.account) {
        setAccounts([...accounts, res.account]);
      }
    } catch (err: any) {
      setError(err.message || 'Error saving corporate account');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">💼</span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Corporate Accounts &amp; Travel Agent City Ledger
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Manage corporate B2B clients, travel agencies, Bill-to-Company (BTC) credit limits, and GST invoicing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-bold text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer transition-all active:scale-[0.98]"
          >
            <span>+ Add Corporate / Travel Agency</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Corporate Clients</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-black text-foreground">{accounts.length} Companies</p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-normal truncate">Corporate &amp; OTA agencies</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Total Credit Extended</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 truncate">
            ₹{totalCreditExtended.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-normal truncate">Sanctioned credit ceiling</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">City Ledger Outstanding</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-black text-amber-600 dark:text-amber-400 truncate">
            ₹{totalOutstandingBalance.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-normal truncate">Pending AR collection</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Available Headroom</span>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 truncate">
            ₹{(totalCreditExtended - totalOutstandingBalance).toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-muted-foreground font-normal truncate">Remaining credit</p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="rounded-2xl border border-border bg-card p-3.5 shadow-xs">
        <input
          type="text"
          placeholder="Search by company name, GSTIN, or contact person…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
      </div>

      {/* Accounts Table / Mobile Cards */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="divide-y divide-border md:hidden">
          {filtered.map((a) => {
            const available = a.creditLimit - a.currentBalance;
            return (
              <div key={a.id} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-foreground truncate">{a.companyName}</p>
                    <p className="text-[11px] font-mono text-muted-foreground">
                      GST: {a.gstin || 'Unregistered'}{a.panNumber ? ` · PAN: ${a.panNumber}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider">
                    Active
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>{a.contactPerson || '—'} {a.contactPhone ? `· ${a.contactPhone}` : ''}</span>
                  <span className="font-mono font-semibold text-foreground">{a.creditPeriodDays} Days Credit</span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2 text-center border border-border/60">
                  <div>
                    <p className="text-[10px] text-muted-foreground">Limit</p>
                    <p className="font-mono font-bold text-foreground">₹{a.creditLimit.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Balance</p>
                    <p className="font-mono font-black text-rose-600 dark:text-rose-400">₹{a.currentBalance.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Available</p>
                    <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400">₹{available.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No corporate accounts or travel agencies match your search.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3.5">Company / Travel Agency</th>
                <th className="px-4 py-3.5">GSTIN / PAN</th>
                <th className="px-4 py-3.5">Contact Person</th>
                <th className="px-4 py-3.5 text-right">Credit Limit (₹)</th>
                <th className="px-4 py-3.5 text-right">City Ledger Balance (₹)</th>
                <th className="px-4 py-3.5 text-right">Available Credit (₹)</th>
                <th className="px-4 py-3.5 text-center">Credit Days</th>
                <th className="px-4 py-3.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs sm:text-sm font-medium">
              {filtered.map((a) => {
                const available = a.creditLimit - a.currentBalance;
                return (
                  <tr key={a.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {a.companyName}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      <div>GST: {a.gstin || 'Unregistered'}</div>
                      {a.panNumber && <div>PAN: {a.panNumber}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{a.contactPerson || '—'}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{a.contactPhone}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                      ₹{a.creditLimit.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-rose-600 dark:text-rose-400">
                      ₹{a.currentBalance.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ₹{available.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-semibold">
                      {a.creditPeriodDays} Days
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider">
                        Active
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                    No corporate accounts or travel agencies match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Corporate Account Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>🏢</span> Add Corporate Client / Travel Agency
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
                ⚠️ {error}
              </div>
            )}

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Company / Agency Legal Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Infosys Ltd, Tata Consultancy Services, MakeMyTrip Corporate"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Corporate GSTIN (15 Digits)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="e.g. 27AABCT3518Q1ZV"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Company PAN (10 Digits)
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="e.g. AABCT3518Q"
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Rajiv Menon"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Work Email
                  </label>
                  <input
                    type="email"
                    placeholder="travel@company.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Phone / Mobile
                  </label>
                  <input
                    type="tel"
                    placeholder="+91 98450 12345"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Credit Limit (₹ INR) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    required
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Payment Terms / Credit Days *
                  </label>
                  <CustomDropdown
                    value={creditPeriodDays}
                    onChange={setCreditPeriodDays}
                    options={[
                      { value: '7', label: '7 Days' },
                      { value: '15', label: '15 Days' },
                      { value: '30', label: '30 Days (Net 30)' },
                      { value: '45', label: '45 Days' },
                      { value: '60', label: '60 Days (Net 60)' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Billing Registered Address
                </label>
                <textarea
                  rows={2}
                  placeholder="Official tax registered address for GST B2B tax invoice"
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-bold text-primary-foreground shadow-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Saving…' : 'Create Corporate Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
