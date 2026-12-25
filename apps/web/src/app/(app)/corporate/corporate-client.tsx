'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CustomDropdown, FieldError } from '@/components/ui';
import { validateEmail, validateGstin, validatePan, validatePersonName, validatePhone } from '@/lib/validation';
import {
  createCorporateAccountAction,
  updateCorporateAccountAction,
  deleteCorporateAccountAction,
  fetchCorporateLedgerAction,
  recordCorporatePaymentAction,
} from './actions';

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

  // Ledger & Settlement Modal State
  const [activeLedgerAccount, setActiveLedgerAccount] = useState<CorporateAccount | null>(null);
  const [ledgerData, setLedgerData] = useState<{ charges: any[]; payments: any[] } | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState('bank_transfer');
  const [settleRef, setSettleRef] = useState('');
  const [settleNotes, setSettleNotes] = useState('');
  const [settleSaving, setSettleSaving] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);

  const openLedgerModal = async (account: CorporateAccount) => {
    setActiveLedgerAccount(account);
    setLedgerData(null);
    setSettleError(null);
    setSettleAmount(account.currentBalance > 0 ? String(account.currentBalance) : '');
    setSettleRef('');
    setSettleNotes('');
    setLedgerLoading(true);
    const res = await fetchCorporateLedgerAction(account.id);
    setLedgerLoading(false);
    if (res.ok && res.data) {
      setLedgerData({ charges: res.data.charges || [], payments: res.data.payments || [] });
    } else {
      setSettleError(res.error || 'Could not load corporate ledger');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLedgerAccount) return;
    const amt = parseFloat(settleAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSettleError('Enter a valid settlement amount greater than zero.');
      return;
    }
    setSettleSaving(true);
    setSettleError(null);
    const res = await recordCorporatePaymentAction(activeLedgerAccount.id, {
      amount: amt,
      method: settleMethod,
      reference: settleRef.trim() || undefined,
      notes: settleNotes.trim() || undefined,
    });
    setSettleSaving(false);
    if (!res.ok) {
      setSettleError(res.error || 'Failed to record corporate payment');
      return;
    }
    const nextBalance = res.account?.currentBalance ?? Math.max(0, activeLedgerAccount.currentBalance - amt);
    setAccounts((prev) =>
      prev.map((a) => (a.id === activeLedgerAccount.id ? { ...a, currentBalance: nextBalance } : a)),
    );
    setActiveLedgerAccount((prev) => (prev ? { ...prev, currentBalance: nextBalance } : null));
    const refreshLedger = await fetchCorporateLedgerAction(activeLedgerAccount.id);
    if (refreshLedger.ok && refreshLedger.data) {
      setLedgerData({ charges: refreshLedger.data.charges || [], payments: refreshLedger.data.payments || [] });
    }
    setSettleAmount(nextBalance > 0 ? String(nextBalance) : '');
    setSettleRef('');
    setSettleNotes('');
    router.refresh();
  };

  const [editingAccount, setEditingAccount] = useState<{
    id: string;
    companyName: string;
    gstin: string;
    panNumber: string;
    contactPerson: string;
    contactEmail: string;
    contactPhone: string;
    creditLimit: string;
    creditPeriodDays: string;
  } | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const editGstinErr = editingAccount?.gstin.trim() ? validateGstin(editingAccount.gstin, false) : null;
  const editPanErr = editingAccount?.panNumber.trim() ? validatePan(editingAccount.panNumber, false) : null;
  const editEmailErr = editingAccount?.contactEmail.trim()
    ? validateEmail(editingAccount.contactEmail, false)
    : null;
  const editPhoneErr = editingAccount?.contactPhone.trim()
    ? validatePhone(editingAccount.contactPhone, false)
    : null;
  const editContactErr = editingAccount?.contactPerson.trim()
    ? validatePersonName(editingAccount.contactPerson, false, 'Contact person')
    : null;

  const handleSaveEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    if (!editingAccount.companyName.trim()) {
      setEditError('Company / Travel Agency Name is required.');
      return;
    }
    if (editGstinErr || editPanErr || editEmailErr || editPhoneErr || editContactErr) {
      setEditError(editGstinErr || editPanErr || editEmailErr || editPhoneErr || editContactErr);
      return;
    }
    setEditBusy(true);
    setEditError(null);
    const res = await updateCorporateAccountAction(editingAccount.id, {
      companyName: editingAccount.companyName.trim(),
      gstin: editingAccount.gstin.trim().toUpperCase(),
      panNumber: editingAccount.panNumber.trim().toUpperCase(),
      contactPerson: editingAccount.contactPerson.trim(),
      contactEmail: editingAccount.contactEmail.trim(),
      contactPhone: editingAccount.contactPhone.trim(),
      creditLimit: Number(editingAccount.creditLimit) || 0,
      creditPeriodDays: Number(editingAccount.creditPeriodDays) || 30,
    });
    setEditBusy(false);
    if (!res.ok) {
      setEditError(res.error || 'Could not update corporate account');
      return;
    }
    if (res.account) {
      setAccounts((prev) => prev.map((row) => (row.id === editingAccount.id ? { ...row, ...res.account } : row)));
    }
    setEditingAccount(null);
    router.refresh();
  };

  const handleDeleteCorporate = async (account: CorporateAccount) => {
    if (!confirm(`Remove or deactivate corporate account "${account.companyName}"?`)) return;
    setEditBusy(true);
    const res = await deleteCorporateAccountAction(account.id);
    setEditBusy(false);
    if (!res.ok) {
      alert(res.error || 'Could not remove corporate account');
      return;
    }
    if (res.archived) {
      setAccounts((prev) => prev.map((row) => (row.id === account.id ? { ...row, isActive: false } : row)));
    } else {
      setAccounts((prev) => prev.filter((row) => row.id !== account.id));
    }
    router.refresh();
  };

  const filtered = accounts.filter((a) => {
    return (
      a.companyName.toLowerCase().includes(search.toLowerCase()) ||
      (a.gstin && a.gstin.toLowerCase().includes(search.toLowerCase())) ||
      (a.contactPerson && a.contactPerson.toLowerCase().includes(search.toLowerCase()))
    );
  });

  const totalCreditExtended = accounts.reduce((sum, a) => sum + a.creditLimit, 0);
  const totalOutstandingBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);

  const createGstinErr = gstin.trim() ? validateGstin(gstin, false) : null;
  const createPanErr = panNumber.trim() ? validatePan(panNumber, false) : null;
  const createEmailErr = contactEmail.trim() ? validateEmail(contactEmail, false) : null;
  const createPhoneErr = contactPhone.trim() ? validatePhone(contactPhone, false) : null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      setError('Company / Agency Legal Name is required.');
      return;
    }
    if (createGstinErr || createPanErr || createEmailErr || createPhoneErr) {
      setError(createGstinErr || createPanErr || createEmailErr || createPhoneErr);
      return;
    }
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
                  <span
                    className={`shrink-0 inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      a.isActive === false
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400'
                    }`}
                  >
                    {a.isActive === false ? 'Inactive' : 'Active'}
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
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openLedgerModal(a)}
                    className="flex-1 rounded-xl border border-border bg-card py-2 text-xs font-bold text-foreground hover:bg-muted/50 cursor-pointer"
                  >
                    💳 Ledger &amp; Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditError(null);
                      setEditingAccount({
                        id: a.id,
                        companyName: a.companyName,
                        gstin: a.gstin || '',
                        panNumber: a.panNumber || '',
                        contactPerson: a.contactPerson || '',
                        contactEmail: a.contactEmail || '',
                        contactPhone: a.contactPhone || '',
                        creditLimit: String(a.creditLimit),
                        creditPeriodDays: String(a.creditPeriodDays),
                      });
                    }}
                    className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted/50 cursor-pointer"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    type="button"
                    disabled={editBusy}
                    onClick={() => handleDeleteCorporate(a)}
                    className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                  >
                    🗑️
                  </button>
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
                <th className="px-4 py-3.5 text-right">Actions</th>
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
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          a.isActive === false
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400'
                        }`}
                      >
                        {a.isActive === false ? 'Inactive' : 'Active'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openLedgerModal(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-muted/60 cursor-pointer transition"
                        >
                          💳 Ledger &amp; Settle
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditError(null);
                            setEditingAccount({
                              id: a.id,
                              companyName: a.companyName,
                              gstin: a.gstin || '',
                              panNumber: a.panNumber || '',
                              contactPerson: a.contactPerson || '',
                              contactEmail: a.contactEmail || '',
                              contactPhone: a.contactPhone || '',
                              creditLimit: String(a.creditLimit),
                              creditPeriodDays: String(a.creditPeriodDays),
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-muted/60 cursor-pointer transition"
                          title={`Edit ${a.companyName}`}
                        >
                          ✏️ Edit
                        </button>
                        <button
                          type="button"
                          disabled={editBusy}
                          onClick={() => handleDeleteCorporate(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer transition"
                          title={`Remove or deactivate ${a.companyName}`}
                        >
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-xs text-slate-500">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Corporate GSTIN (15 Digits)
                  </label>
                  <input
                    name="gstin"
                    type="text"
                    maxLength={15}
                    data-error-managed="true"
                    aria-invalid={Boolean(createGstinErr)}
                    placeholder="e.g. 27AABCT3518Q1ZV"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={createGstinErr} />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Company PAN (10 Digits)
                  </label>
                  <input
                    name="panNumber"
                    type="text"
                    maxLength={10}
                    data-error-managed="true"
                    aria-invalid={Boolean(createPanErr)}
                    placeholder="e.g. AABCT3518Q"
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={createPanErr} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Contact Person
                  </label>
                  <input
                    name="contactPerson"
                    type="text"
                    placeholder="e.g. Rajiv Menon"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Work Email
                  </label>
                  <input
                    name="contactEmail"
                    type="email"
                    data-error-managed="true"
                    aria-invalid={Boolean(createEmailErr)}
                    placeholder="travel@company.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={createEmailErr} />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Phone / Mobile
                  </label>
                  <input
                    name="contactPhone"
                    type="tel"
                    data-error-managed="true"
                    aria-invalid={Boolean(createPhoneErr)}
                    placeholder="+91 98450 12345"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <FieldError message={createPhoneErr} />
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
      {/* City Ledger Statement & Corporate Repayment Modal */}
      {activeLedgerAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-foreground">
                  {activeLedgerAccount.companyName} — City Ledger &amp; Settlement
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Outstanding Receivables:{' '}
                  <strong className="font-mono text-rose-600 dark:text-rose-400">
                    ₹{activeLedgerAccount.currentBalance.toLocaleString('en-IN')}
                  </strong>
                  {' · '}Credit Limit: ₹{activeLedgerAccount.creditLimit.toLocaleString('en-IN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveLedgerAccount(null)}
                className="text-muted-foreground hover:text-foreground text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {settleError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {settleError}
              </div>
            )}

            <form onSubmit={handleRecordPayment} className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-foreground">
                Record Corporate Payment / NEFT Settlement
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">Amount Received (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-mono font-bold text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">Payment Mode</label>
                  <CustomDropdown
                    value={settleMethod}
                    onChange={setSettleMethod}
                    options={[
                      { value: 'bank_transfer', label: 'NEFT / RTGS / IMPS' },
                      { value: 'cheque', label: 'Cheque / DD' },
                      { value: 'upi', label: 'Corporate UPI' },
                      { value: 'card', label: 'Corporate Card' },
                      { value: 'cash', label: 'Cash' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">UTR / Cheque Ref</label>
                  <input
                    type="text"
                    placeholder="UTR or Cheque #"
                    value={settleRef}
                    onChange={(e) => setSettleRef(e.target.value)}
                    className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-mono text-foreground"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between pt-1">
                <input
                  type="text"
                  placeholder="Optional settlement remarks (e.g. Q3 corporate batch)"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="flex-1 rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground"
                />
                <button
                  type="submit"
                  disabled={settleSaving}
                  className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {settleSaving ? 'Recording…' : 'Record Settlement'}
                </button>
              </div>
            </form>

            {ledgerLoading ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Loading company statement…</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-border p-3 space-y-2">
                  <p className="text-xs font-bold text-foreground">Billed Room Folios ({ledgerData?.charges.length ?? 0})</p>
                  <div className="max-h-56 overflow-y-auto divide-y divide-border text-xs">
                    {ledgerData?.charges.map((ch) => (
                      <div key={ch.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            Room {ch.roomNumber} · {ch.guestName}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {ch.checkIn} → {ch.checkOut}
                            {ch.invoiceNumber ? ` · ${ch.invoiceNumber}` : ''}
                          </p>
                          <Link
                            href={`/billing?reservationId=${ch.reservationId}`}
                            className="text-[11px] font-bold text-primary hover:underline"
                          >
                            Open Folio →
                          </Link>
                        </div>
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                          ₹{Number(ch.amount).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                    {(ledgerData?.charges.length ?? 0) === 0 && (
                      <p className="py-4 text-center text-muted-foreground">No BTC charges posted yet.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-border p-3 space-y-2">
                  <p className="text-xs font-bold text-foreground">Settlement Receipts ({ledgerData?.payments.length ?? 0})</p>
                  <div className="max-h-56 overflow-y-auto divide-y divide-border text-xs">
                    {ledgerData?.payments.map((pm) => (
                      <div key={pm.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground uppercase">{pm.method.replace('_', ' ')}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {new Date(pm.paidAt).toLocaleDateString('en-IN')}
                            {pm.reference ? ` · Ref: ${pm.reference}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                          −₹{Number(pm.amount).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                    {(ledgerData?.payments.length ?? 0) === 0 && (
                      <p className="py-4 text-center text-muted-foreground">No corporate settlements recorded yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Corporate Account Modal */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Corporate / Agency Account</h3>
              <button type="button" onClick={() => setEditingAccount(null)} className="text-muted-foreground font-bold cursor-pointer">✕</button>
            </div>
            {editError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {editError}
              </div>
            )}
            <form onSubmit={handleSaveEditAccount} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Company / Travel Agency Name *</label>
                <input
                  required
                  value={editingAccount.companyName}
                  onChange={(e) => setEditingAccount({ ...editingAccount, companyName: e.target.value })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-bold mb-1">GSTIN</label>
                  <input
                    maxLength={15}
                    data-error-managed="true"
                    aria-invalid={Boolean(editGstinErr)}
                    value={editingAccount.gstin}
                    onChange={(e) => setEditingAccount({ ...editingAccount, gstin: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono uppercase text-foreground"
                  />
                  <FieldError message={editGstinErr} />
                </div>
                <div className="min-w-0">
                  <label className="block font-bold mb-1">PAN Number</label>
                  <input
                    maxLength={10}
                    data-error-managed="true"
                    aria-invalid={Boolean(editPanErr)}
                    value={editingAccount.panNumber}
                    onChange={(e) => setEditingAccount({ ...editingAccount, panNumber: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono uppercase text-foreground"
                  />
                  <FieldError message={editPanErr} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block font-bold mb-1">Contact Person</label>
                  <input
                    data-error-managed="true"
                    aria-invalid={Boolean(editContactErr)}
                    value={editingAccount.contactPerson}
                    onChange={(e) => setEditingAccount({ ...editingAccount, contactPerson: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                  <FieldError message={editContactErr} />
                </div>
                <div className="min-w-0">
                  <label className="block font-bold mb-1">Phone</label>
                  <input
                    type="tel"
                    data-error-managed="true"
                    aria-invalid={Boolean(editPhoneErr)}
                    value={editingAccount.contactPhone}
                    onChange={(e) => setEditingAccount({ ...editingAccount, contactPhone: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                  <FieldError message={editPhoneErr} />
                </div>
                <div className="min-w-0">
                  <label className="block font-bold mb-1">Email</label>
                  <input
                    type="email"
                    data-error-managed="true"
                    aria-invalid={Boolean(editEmailErr)}
                    value={editingAccount.contactEmail}
                    onChange={(e) => setEditingAccount({ ...editingAccount, contactEmail: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                  <FieldError message={editEmailErr} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Credit Limit (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={editingAccount.creditLimit}
                    onChange={(e) => setEditingAccount({ ...editingAccount, creditLimit: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Credit Period (Days)</label>
                  <input
                    type="number"
                    min="0"
                    value={editingAccount.creditPeriodDays}
                    onChange={(e) => setEditingAccount({ ...editingAccount, creditPeriodDays: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingAccount(null)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={editBusy} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {editBusy ? 'Saving…' : 'Save Corporate Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
