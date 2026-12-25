'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CustomDatePicker, CustomDropdown, FieldError } from '@/components/ui';
import { validateCode } from '@/lib/validation';
import { formatMoney } from '@/lib/format';
import {
  createChartAccountAction,
  deleteChartAccountAction,
  exportGstr1Action,
  exportTallyXmlAction,
  postJournalEntryAction,
  updateChartAccountAction,
} from './actions';
import {
  createCashDepositAction,
  verifyCashDepositAction,
  verifyDrawerMovementAction,
} from '../expenses/actions';
import type { CashDepositItem, CashSummary, DrawerAuditItem, DrawerMovementItem, ExpenseVoucher } from '../expenses/expense-client';

export interface ChartAccount {
  id: string;
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  subCategory: string | null;
  isSystem: boolean;
  isActive: boolean;
  currentBalance: number;
}

export interface JournalEntryItem {
  id: string;
  voucherNumber: string;
  voucherDate: string;
  sourceModule: string;
  sourceReferenceId: string | null;
  narration: string;
  totalDebit: number;
  totalCredit: number;
  createdAt: string;
  lines: {
    id: string;
    accountId: string;
    accountCode: string;
    accountName: string;
    accountType: string;
    debitAmount: number;
    creditAmount: number;
    lineNarration: string | null;
  }[];
}

const SOURCE_LABELS: Record<string, { label: string; tone: string }> = {
  ALL: { label: 'All Modules', tone: 'bg-muted text-foreground' },
  FOLIO_PAYMENT: { label: 'Guest Billing', tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  FOLIO_REFUND: { label: 'Guest Cash / Bank Refund', tone: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
  NIGHT_AUDIT: { label: 'Night Audit', tone: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' },
  RESTAURANT_POS: { label: 'Restaurant POS', tone: 'bg-orange-500/10 text-orange-700 dark:text-orange-300' },
  PETTY_CASH: { label: 'Petty Cash Payout', tone: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
  PETTY_CASH_REVERSAL: { label: 'Expense Cancelled', tone: 'bg-slate-500/10 text-slate-600 dark:text-slate-300' },
  CASH_DEPOSIT: { label: 'Cash → Bank Drop', tone: 'bg-blue-500/10 text-blue-700 dark:text-blue-300' },
  CASH_FLOAT_TOPUP: { label: 'Drawer Float Top-Up', tone: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300' },
  CORPORATE_SETTLEMENT: { label: 'City Ledger Receipt', tone: 'bg-purple-500/10 text-purple-700 dark:text-purple-300' },
  BANQUET_ADVANCE: { label: 'Banquet Advance', tone: 'bg-pink-500/10 text-pink-700 dark:text-pink-300' },
  BANQUET_COMPLETED: { label: 'Banquet Event', tone: 'bg-teal-500/10 text-teal-700 dark:text-teal-300' },
  MANUAL_JOURNAL: { label: 'Manual Voucher', tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' },
};

type QuickTemplateKey = 'bank_deposit' | 'salary' | 'utility_bill' | 'owner_capital' | 'gst_challan' | 'custom';

export function BookkeepingDaybookTab({
  accounts,
  entries,
  currency,
}: {
  accounts: ChartAccount[];
  entries: JournalEntryItem[];
  currency: string;
}) {
  const router = useRouter();
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [journalList, setJournalList] = useState<JournalEntryItem[]>(entries);
  useEffect(() => {
    setJournalList(entries);
  }, [entries]);

  // Guided / Manual Voucher Modal
  const [voucherModal, setVoucherModal] = useState<QuickTemplateKey | null>(null);
  const [voucherDate, setVoucherDate] = useState(new Date().toISOString().slice(0, 10));
  const [quickAmount, setQuickAmount] = useState('');
  const [quickNarration, setQuickNarration] = useState('');
  const [quickRef, setQuickRef] = useState('');
  const [quickPaidFrom, setQuickPaidFrom] = useState<'1010' | '1020'>('1020');
  const [customLines, setCustomLines] = useState<{ accountId: string; debitAmount: string; creditAmount: string; lineNarration: string }[]>([
    { accountId: accounts[0]?.id || '', debitAmount: '', creditAmount: '', lineNarration: '' },
    { accountId: accounts[1]?.id || accounts[0]?.id || '', debitAmount: '', creditAmount: '', lineNarration: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byCode = useMemo(() => new Map(accounts.map((a) => [a.accountCode, a])), [accounts]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return journalList.filter((e) => {
      if (sourceFilter !== 'ALL' && e.sourceModule !== sourceFilter) return false;
      if (!q) return true;
      return (
        e.voucherNumber.toLowerCase().includes(q) ||
        e.narration.toLowerCase().includes(q) ||
        e.lines.some((l) => l.accountName.toLowerCase().includes(q) || l.accountCode.includes(q))
      );
    });
  }, [journalList, sourceFilter, search]);

  const openGuided = (key: QuickTemplateKey) => {
    setError(null);
    setVoucherDate(new Date().toISOString().slice(0, 10));
    setQuickAmount('');
    setQuickRef('');
    setQuickPaidFrom('1020');
    const defaults: Record<QuickTemplateKey, string> = {
      bank_deposit: 'Front Desk Cash Deposit to Hotel Bank Account',
      salary: 'Monthly Hotel Staff Salaries & Payroll Payout',
      utility_bill: 'Electricity / Internet / Vendor Invoice Payment',
      owner_capital: 'Owner Working Capital Infusion to Bank',
      gst_challan: 'Monthly Output GST Liability Remittance (PMT-06)',
      custom: '',
    };
    setQuickNarration(defaults[key]);
    setVoucherModal(key);
  };

  const handleSubmitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voucherModal) return;
    setError(null);

    if (voucherModal === 'bank_deposit') {
      const amt = parseFloat(quickAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setError('Enter a valid amount greater than zero.');
        return;
      }
      setSaving(true);
      const res = await createCashDepositAction({
        amount: amt,
        destination: 'BANK_ACCOUNT',
        reference: quickRef.trim() || undefined,
        notes: quickNarration.trim() || undefined,
      });
      setSaving(false);
      if (!res.ok) {
        setError(res.error || 'Failed to deposit cash');
        return;
      }
      setVoucherModal(null);
      router.refresh();
      return;
    }

    let linesToPost: { accountId: string; debitAmount: number; creditAmount: number; lineNarration?: string }[] = [];

    if (voucherModal === 'custom') {
      linesToPost = customLines
        .map((l) => ({
          accountId: l.accountId,
          debitAmount: parseFloat(l.debitAmount) || 0,
          creditAmount: parseFloat(l.creditAmount) || 0,
          lineNarration: l.lineNarration.trim() || undefined,
        }))
        .filter((l) => l.accountId && (l.debitAmount > 0 || l.creditAmount > 0));
    } else {
      const amt = parseFloat(quickAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setError('Enter a valid amount greater than zero.');
        return;
      }
      const cashAcc = byCode.get('1010');
      const bankAcc = byCode.get('1020');
      const sourceAcc = quickPaidFrom === '1010' ? cashAcc : bankAcc;

      if (voucherModal === 'salary') {
        const expAcc = byCode.get('5040') || accounts.find((a) => a.accountType === 'EXPENSE');
        if (!expAcc || !sourceAcc) {
          setError('Staff expense (5040) or Bank/Cash account is missing in Chart of Accounts.');
          return;
        }
        linesToPost = [
          { accountId: expAcc.id, debitAmount: amt, creditAmount: 0, lineNarration: 'Payroll / Staff Expense' },
          { accountId: sourceAcc.id, debitAmount: 0, creditAmount: amt, lineNarration: `Paid from ${sourceAcc.accountName}` },
        ];
      } else if (voucherModal === 'utility_bill') {
        const expAcc = byCode.get('5020') || byCode.get('5030') || accounts.find((a) => a.accountType === 'EXPENSE');
        if (!expAcc || !sourceAcc) {
          setError('Utility expense (5020) or Bank/Cash account is missing.');
          return;
        }
        linesToPost = [
          { accountId: expAcc.id, debitAmount: amt, creditAmount: 0, lineNarration: quickRef.trim() || 'Utility / Vendor Bill' },
          { accountId: sourceAcc.id, debitAmount: 0, creditAmount: amt, lineNarration: `Paid from ${sourceAcc.accountName}` },
        ];
      } else if (voucherModal === 'owner_capital') {
        const eqAcc = byCode.get('3010') || accounts.find((a) => a.accountType === 'EQUITY');
        if (!eqAcc || !bankAcc) {
          setError('Equity (3010) or Bank (1020) account is missing.');
          return;
        }
        linesToPost = [
          { accountId: bankAcc.id, debitAmount: amt, creditAmount: 0, lineNarration: 'Capital Received in Bank' },
          { accountId: eqAcc.id, debitAmount: 0, creditAmount: amt, lineNarration: 'Owner Capital Introduced' },
        ];
      } else if (voucherModal === 'gst_challan') {
        const cgstAcc = byCode.get('2010');
        const sgstAcc = byCode.get('2020');
        if (!cgstAcc || !sgstAcc || !bankAcc) {
          setError('GST Output accounts (2010/2020) or Bank (1020) missing.');
          return;
        }
        const half = Math.round((amt / 2) * 100) / 100;
        const rem = Math.round((amt - half) * 100) / 100;
        linesToPost = [
          { accountId: cgstAcc.id, debitAmount: half, creditAmount: 0, lineNarration: 'CGST Challan Payment' },
          { accountId: sgstAcc.id, debitAmount: rem, creditAmount: 0, lineNarration: 'SGST Challan Payment' },
          { accountId: bankAcc.id, debitAmount: 0, creditAmount: amt, lineNarration: 'Bank GST Payment' },
        ];
      }
    }

    if (linesToPost.length < 2) {
      setError('Add at least 2 valid debit and credit lines.');
      return;
    }

    setSaving(true);
    const res = await postJournalEntryAction({
      voucherDate,
      narration: quickNarration.trim() || 'Manual Journal Voucher',
      lines: linesToPost,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not post journal voucher');
      return;
    }

    const totalAmt = linesToPost.reduce((s, l) => s + l.debitAmount, 0);
    setJournalList((prev) => [
      {
        id: String(Date.now()),
        voucherNumber: res.voucherNumber || 'JV-NEW',
        voucherDate,
        sourceModule: 'MANUAL_JOURNAL',
        sourceReferenceId: null,
        narration: quickNarration.trim() || 'Manual Journal Voucher',
        totalDebit: totalAmt,
        totalCredit: totalAmt,
        createdAt: new Date().toISOString(),
        lines: linesToPost.map((l, idx) => {
          const acc = accounts.find((a) => a.id === l.accountId);
          return {
            id: String(idx),
            accountId: l.accountId,
            accountCode: acc?.accountCode || '',
            accountName: acc?.accountName || '',
            accountType: acc?.accountType || '',
            debitAmount: l.debitAmount,
            creditAmount: l.creditAmount,
            lineNarration: l.lineNarration || null,
          };
        }),
      },
      ...prev,
    ]);
    setVoucherModal(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Guided Accounting Quick Vouchers */}
      <div className="rounded-3xl border border-border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground">Quick Bookkeeping &amp; Accounting Vouchers</h2>
            <p className="text-xs text-muted-foreground">
              Choose a plain-English action—the PMS automatically handles Debit &amp; Credit double-entry bookkeeping behind the scenes.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { key: 'bank_deposit' as const, icon: '🏦', title: 'Cash → Bank', sub: 'Deposit drawer cash' },
            { key: 'salary' as const, icon: '👨‍🍳', title: 'Pay Salaries', sub: 'Staff payroll payout' },
            { key: 'utility_bill' as const, icon: '⚡', title: 'Pay Utility / Bill', sub: 'Power, WiFi, vendor' },
            { key: 'owner_capital' as const, icon: '💰', title: 'Add Capital', sub: 'Owner funds to bank' },
            { key: 'gst_challan' as const, icon: '🏛️', title: 'Pay GST Tax', sub: 'Clear CGST/SGST due' },
            { key: 'custom' as const, icon: '✍️', title: 'Custom JV', sub: 'Manual Debit/Credit' },
          ].map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => openGuided(btn.key)}
              className="rounded-2xl border border-border bg-muted/30 hover:bg-primary/10 hover:border-primary/40 p-3 text-left transition cursor-pointer group"
            >
              <span className="text-lg block">{btn.icon}</span>
              <span className="mt-1 block text-xs font-bold text-foreground group-hover:text-primary">{btn.title}</span>
              <span className="block text-[10px] text-muted-foreground">{btn.sub}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Live Daybook / Journal Register */}
      <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-foreground">Live General Ledger Daybook ({filteredEntries.length} Vouchers)</h3>
            <p className="text-xs text-muted-foreground">
              Every Folio receipt, POS bill, Petty Cash payout, Night Audit close, and Bank Deposit synced in real time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voucher #, narration, account…"
              className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs text-foreground w-full sm:w-56"
            />
            <div className="w-full sm:w-44">
              <CustomDropdown
                size="sm"
                value={sourceFilter}
                onChange={setSourceFilter}
                options={Object.entries(SOURCE_LABELS).map(([value, meta]) => ({ value, label: meta.label }))}
              />
            </div>
          </div>
        </div>

        <div className="divide-y divide-border">
          {filteredEntries.map((entry) => {
            const badge = SOURCE_LABELS[entry.sourceModule] || { label: entry.sourceModule, tone: 'bg-muted text-foreground' };
            return (
              <div key={entry.id} className="p-4 hover:bg-muted/20 transition space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono font-black text-foreground">{entry.voucherNumber}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge.tone}`}>{badge.label}</span>
                    <span className="text-muted-foreground font-mono text-[11px]">{entry.voucherDate}</span>
                    <span className="font-semibold text-foreground">{entry.narration}</span>
                  </div>
                  <span className="font-mono font-bold text-foreground shrink-0">
                    {formatMoney(entry.totalDebit, currency)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-2 border-l-2 border-border">
                  {entry.lines.map((line) => (
                    <div key={line.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/30 px-2.5 py-1 text-[11px]">
                      <span className="truncate text-foreground/90">
                        <strong className="font-mono text-muted-foreground mr-1.5">{line.accountCode}</strong>
                        {line.accountName}
                      </span>
                      <span className="font-mono font-bold shrink-0">
                        {line.debitAmount > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Dr {formatMoney(line.debitAmount, currency)}</span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400">Cr {formatMoney(line.creditAmount, currency)}</span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {filteredEntries.length === 0 && (
            <div className="p-10 text-center text-xs text-muted-foreground">
              No journal entries recorded yet. Collections, Night Audit closes, Petty Cash payouts, and Manual Vouchers appear here automatically.
            </div>
          )}
        </div>
      </div>

      {/* Voucher Posting Modal */}
      {voucherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">
                {voucherModal === 'bank_deposit' && '🏦 Deposit Cash to Hotel Bank Account'}
                {voucherModal === 'salary' && '👨‍🍳 Record Staff Salary / Payroll Payout'}
                {voucherModal === 'utility_bill' && '⚡ Pay Utility / Vendor Bill'}
                {voucherModal === 'owner_capital' && '💰 Record Owner Capital Infusion'}
                {voucherModal === 'gst_challan' && '🏛️ Record GST Tax Payment'}
                {voucherModal === 'custom' && '✍️ Post Custom Double-Entry Journal Voucher'}
              </h3>
              <button type="button" onClick={() => setVoucherModal(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">
                ✕
              </button>
            </div>
            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {error}
              </div>
            )}
            <form onSubmit={handleSubmitVoucher} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Voucher Date</label>
                  <CustomDatePicker value={voucherDate} onChange={setVoucherDate} />
                </div>
                {voucherModal !== 'custom' && (
                  <div>
                    <label className="block font-bold mb-1">Amount (₹ INR) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={quickAmount}
                      onChange={(e) => setQuickAmount(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold text-foreground"
                    />
                  </div>
                )}
              </div>

              {(voucherModal === 'salary' || voucherModal === 'utility_bill') && (
                <div>
                  <label className="block font-bold mb-1">Paid From Account</label>
                  <CustomDropdown
                    value={quickPaidFrom}
                    onChange={(v) => setQuickPaidFrom(v as '1010' | '1020')}
                    options={[
                      { value: '1020', label: 'Bank / UPI Clearing Account (1020)' },
                      { value: '1010', label: 'Front Desk Cash Drawer (1010)' },
                    ]}
                  />
                </div>
              )}

              <div>
                <label className="block font-bold mb-1">Narration / Purpose *</label>
                <input
                  type="text"
                  required
                  value={quickNarration}
                  onChange={(e) => setQuickNarration(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>

              {(voucherModal === 'bank_deposit' || voucherModal === 'utility_bill') && (
                <div>
                  <label className="block font-bold mb-1">Slip / Invoice / UTR Reference</label>
                  <input
                    type="text"
                    value={quickRef}
                    onChange={(e) => setQuickRef(e.target.value)}
                    placeholder="Optional deposit slip or bill number"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
              )}

              {voucherModal === 'custom' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">Debit &amp; Credit Lines (Must Balance)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomLines((prev) => [
                          ...prev,
                          { accountId: accounts[0]?.id || '', debitAmount: '', creditAmount: '', lineNarration: '' },
                        ])
                      }
                      className="text-primary font-bold hover:underline cursor-pointer"
                    >
                      + Add Line
                    </button>
                  </div>
                  {customLines.map((line, i) => (
                    <div key={i} className="grid grid-cols-12 gap-2 items-center rounded-xl border border-border bg-muted/20 p-2">
                      <div className="col-span-6">
                        <CustomDropdown
                          size="sm"
                          value={line.accountId}
                          onChange={(val) =>
                            setCustomLines((prev) => prev.map((r, idx) => (idx === i ? { ...r, accountId: val } : r)))
                          }
                          options={accounts.map((a) => ({ value: a.id, label: `${a.accountCode} · ${a.accountName}` }))}
                        />
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Debit"
                        value={line.debitAmount}
                        onChange={(e) =>
                          setCustomLines((prev) => prev.map((r, idx) => (idx === i ? { ...r, debitAmount: e.target.value } : r)))
                        }
                        className="col-span-3 rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-foreground"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Credit"
                        value={line.creditAmount}
                        onChange={(e) =>
                          setCustomLines((prev) => prev.map((r, idx) => (idx === i ? { ...r, creditAmount: e.target.value } : r)))
                        }
                        className="col-span-3 rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-foreground"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setVoucherModal(null)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-xl bg-primary px-5 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {saving ? 'Posting…' : 'Post to General Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function CashAndPettyCashTab({
  accounts,
  cashSummary,
  deposits,
  expenses,
  drawerMovements = [],
  drawerAudit = [],
  currency,
}: {
  accounts: ChartAccount[];
  cashSummary: CashSummary;
  deposits: CashDepositItem[];
  expenses: ExpenseVoucher[];
  drawerMovements?: DrawerMovementItem[];
  drawerAudit?: DrawerAuditItem[];
  currency: string;
}) {
  const router = useRouter();
  const [dropList, setDropList] = useState<CashDepositItem[]>(deposits);
  const [movementList, setMovementList] = useState<DrawerMovementItem[]>(drawerMovements);
  useEffect(() => {
    setDropList(deposits);
  }, [deposits]);
  useEffect(() => {
    setMovementList(drawerMovements);
  }, [drawerMovements]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const cashAccount = accounts.find((a) => a.accountCode === '1010');
  const bankAccount = accounts.find((a) => a.accountCode === '1020');
  const guestLedger = accounts.find((a) => a.accountCode === '1030');
  const corpLedger = accounts.find((a) => a.accountCode === '1040');

  const handleVerify = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    const res = await verifyCashDepositAction(id, action);
    setBusyId(null);
    if (!res.ok) {
      alert(res.error || 'Could not update cash drop');
      return;
    }
    setDropList((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              status: action === 'approve' ? 'DEPOSITED' : 'REJECTED',
              approvedByName: res.deposit?.approvedByName ?? 'Verified',
            }
          : d,
      ),
    );
    router.refresh();
  };

  const handleVerifyMovement = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    const res = await verifyDrawerMovementAction(id, action);
    setBusyId(null);
    if (!res.ok) {
      alert(res.error || 'Could not update float request');
      return;
    }
    setMovementList((prev) =>
      prev.map((m) => (m.id === id ? { ...m, status: action === 'approve' ? 'APPROVED' : 'REJECTED' } : m)),
    );
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Live Asset Balances */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Front Desk Cash Drawer (1010)',
            val: cashAccount?.currentBalance ?? cashSummary.today.netDrawerCash,
            sub: `Open ₹${(cashSummary.today.openingFloat ?? 0).toLocaleString('en-IN')} + Float ₹${(cashSummary.today.floatAddedToday ?? 0).toLocaleString('en-IN')} · Exp today: ${formatMoney(cashSummary.today.netDrawerCash, currency)}`,
            color: 'text-emerald-600 dark:text-emerald-400',
          },
          { label: 'Bank & UPI Clearing (1020)', val: bankAccount?.currentBalance ?? 0, sub: 'UPI, POS Cards & Verified Drops', color: 'text-blue-600 dark:text-blue-400' },
          { label: 'Guest Ledger Due (1030)', val: guestLedger?.currentBalance ?? 0, sub: 'In-house / unsettled room folios', color: 'text-amber-600 dark:text-amber-400' },
          { label: 'Corporate City Ledger (1040)', val: corpLedger?.currentBalance ?? 0, sub: 'B2B receivables', color: 'text-purple-600 dark:text-purple-400' },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-border bg-card p-4 shadow-xs min-w-0">
            <span className="text-[11px] font-bold text-muted-foreground block truncate">{card.label}</span>
            <p className={`mt-1.5 text-xl font-black font-mono truncate ${card.color}`}>{formatMoney(card.val, currency)}</p>
            <span className="mt-1 text-[10px] text-muted-foreground block truncate">{card.sub}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending & Recent Cash Drops */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Shift Cash Drops &amp; Bank Remittances</h3>
              <p className="text-[11px] text-muted-foreground">Verify Front Desk shift envelopes before crediting Cash Drawer (1010).</p>
            </div>
            <Link href="/expenses" className="text-xs font-bold text-primary hover:underline shrink-0">
              Open Petty Cash →
            </Link>
          </div>
          <div className="divide-y divide-border text-xs max-h-80 overflow-y-auto">
            {dropList.map((d) => (
              <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-foreground">{formatMoney(d.amount, currency)}</span>
                    <span className="text-[10px] rounded bg-muted px-2 py-0.5 font-bold">{d.destination === 'OWNER_SAFE' ? 'Owner Safe' : 'Bank'}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      d.status === 'DEPOSITED' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' :
                      d.status === 'REJECTED' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300' :
                      'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}>{d.status === 'PENDING_APPROVAL' ? 'Pending Verification' : d.status}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {d.submittedByName} · {d.depositDate}{d.reference ? ` · ${d.reference}` : ''}
                  </p>
                </div>
                {d.status === 'PENDING_APPROVAL' && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => handleVerify(d.id, 'approve')}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      ✓ Verify
                    </button>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => handleVerify(d.id, 'reject')}
                      className="rounded-lg border border-rose-300 px-2 py-1 text-[11px] font-bold text-rose-700 cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
            {dropList.length === 0 && <p className="py-6 text-center text-muted-foreground">No cash drops submitted yet.</p>}
          </div>
        </div>

        {/* Recent Petty Cash Expense Vouchers */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Recent Petty Cash &amp; Operational Expenses</h3>
              <p className="text-[11px] text-muted-foreground">Automatically mapped to 5010–5060 Expense Ledger codes.</p>
            </div>
            <Link href="/expenses" className="text-xs font-bold text-primary hover:underline shrink-0">
              + Log Voucher →
            </Link>
          </div>
          <div className="divide-y divide-border text-xs max-h-80 overflow-y-auto">
            {expenses.slice(0, 15).map((ex) => (
              <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    <span className="font-mono text-muted-foreground mr-1.5">{ex.voucherNumber}</span>
                    {ex.paidTo}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{ex.category} · {ex.paymentMode.replace('_', ' ')} · {String(ex.expenseDate).slice(0, 10)}</p>
                </div>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                  −{formatMoney(ex.amount, currency)}
                </span>
              </div>
            ))}
            {expenses.length === 0 && <p className="py-6 text-center text-muted-foreground">No expense vouchers logged yet.</p>}
          </div>
        </div>
      </div>

      {/* Opening Float Requests & Daily Blind Closeout Variance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Opening Cash Float &amp; Top-Up Approvals</h3>
              <p className="text-[11px] text-muted-foreground">Verify cash added into Front Desk Cash Drawer (1010).</p>
            </div>
            <Link href="/expenses" className="text-xs font-bold text-primary hover:underline shrink-0">
              Manage Drawer →
            </Link>
          </div>
          <div className="divide-y divide-border text-xs max-h-72 overflow-y-auto">
            {movementList.map((m) => (
              <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-foreground">+{formatMoney(m.amount, currency)}</span>
                    <span className="text-[10px] rounded bg-muted px-2 py-0.5 font-bold">
                      {m.movementType === 'OPENING_FLOAT' ? 'Opening Float' : 'Float Top-Up'}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      m.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' :
                      m.status === 'REJECTED' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300' :
                      'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}>{m.status === 'PENDING_APPROVAL' ? 'Pending Verification' : m.status}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {m.submittedByName} · {m.drawerDate} · {m.source.replace('_', ' ')}
                  </p>
                </div>
                {m.status === 'PENDING_APPROVAL' && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => handleVerifyMovement(m.id, 'approve')}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      ✓ Verify Float
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => handleVerifyMovement(m.id, 'reject')}
                      className="rounded-lg border border-rose-300 px-2 py-1 text-[11px] font-bold text-rose-700 cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
            {movementList.length === 0 && <p className="py-6 text-center text-muted-foreground">No drawer float additions recorded yet.</p>}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3">
          <div className="border-b border-border pb-3">
            <h3 className="text-sm font-bold text-foreground">Blind Shift Closeout Audit Log</h3>
            <p className="text-[11px] text-muted-foreground">Daily variance: Physical Cash Counted vs System Expected Cash.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[10px] font-bold uppercase text-muted-foreground">
                <tr>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Open</th>
                  <th className="px-2 py-2">Expected</th>
                  <th className="px-2 py-2">Counted</th>
                  <th className="px-2 py-2">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {drawerAudit.slice(0, 7).map((da) => (
                  <tr key={da.id}>
                    <td className="px-2 py-2 font-mono">{da.drawerDate}</td>
                    <td className="px-2 py-2 font-mono">{formatMoney(da.openingFloat, currency)}</td>
                    <td className="px-2 py-2 font-mono">{da.expectedClosingCash != null ? formatMoney(da.expectedClosingCash, currency) : '—'}</td>
                    <td className="px-2 py-2 font-mono">{da.closingCountedCash != null ? formatMoney(da.closingCountedCash, currency) : 'Open'}</td>
                    <td className={`px-2 py-2 font-mono font-bold ${
                      da.varianceAmount == null ? 'text-muted-foreground' : Math.abs(da.varianceAmount) < 1 ? 'text-emerald-600' : 'text-rose-600'
                    }`}>
                      {da.varianceAmount == null ? '—' : `${da.varianceAmount >= 0 ? '+' : ''}${formatMoney(da.varianceAmount, currency)}`}
                    </td>
                  </tr>
                ))}
                {drawerAudit.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-muted-foreground">No shift drawer sessions opened yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChartOfAccountsManager({
  initialAccounts,
  currency,
}: {
  initialAccounts: ChartAccount[];
  currency: string;
}) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<ChartAccount[]>(initialAccounts);
  useEffect(() => {
    setAccounts(initialAccounts);
  }, [initialAccounts]);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE'>('EXPENSE');
  const [subCategory, setSubCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingAccount, setEditingAccount] = useState<{
    id: string;
    accountCode: string;
    accountName: string;
    subCategory: string;
  } | null>(null);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setSaving(true);
    setError(null);
    const res = await updateChartAccountAction(editingAccount.id, {
      accountName: editingAccount.accountName.trim(),
      subCategory: editingAccount.subCategory.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not update GL account');
      return;
    }
    if (res.account) {
      setAccounts((prev) =>
        prev.map((a) =>
          a.id === editingAccount.id
            ? { ...a, accountName: res.account.accountName, subCategory: res.account.subCategory }
            : a,
        ),
      );
    }
    setEditingAccount(null);
    router.refresh();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createChartAccountAction({
      accountCode: code.trim(),
      accountName: name.trim(),
      accountType: type,
      subCategory: subCategory.trim() || undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not create GL account');
      return;
    }
    if (res.account) {
      setAccounts((prev) => [...prev, { ...res.account, isActive: true }].sort((a, b) => a.accountCode.localeCompare(b.accountCode)));
    }
    setIsAddOpen(false);
    setCode('');
    setName('');
    setSubCategory('');
    router.refresh();
  };

  const handleToggleActive = async (acc: ChartAccount) => {
    const res = await updateChartAccountAction(acc.id, { isActive: !acc.isActive });
    if (res.ok && res.account) {
      setAccounts((prev) => prev.map((a) => (a.id === acc.id ? { ...a, isActive: res.account.isActive } : a)));
      router.refresh();
    }
  };

  const handleDelete = async (acc: ChartAccount) => {
    if (!confirm(`Delete custom account ${acc.accountCode} - ${acc.accountName}?`)) return;
    const res = await deleteChartAccountAction(acc.id);
    if (!res.ok) {
      alert(res.error || 'Could not delete account');
      return;
    }
    setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
    router.refresh();
  };

  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h3 className="text-base font-bold text-foreground">Chart of Accounts (COA) Manager</h3>
          <p className="text-xs text-muted-foreground">System 10xx–50xx accounts plus custom property ledger accounts.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setIsAddOpen(true);
          }}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:opacity-90 cursor-pointer"
        >
          + Add GL Account
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5">Code</th>
              <th className="px-3 py-2.5">Account Name</th>
              <th className="px-3 py-2.5">Type</th>
              <th className="px-3 py-2.5">Sub-Category</th>
              <th className="px-3 py-2.5 text-right">Current Balance</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {accounts.map((acc) => (
              <tr key={acc.id} className="hover:bg-muted/20">
                <td className="px-3 py-2 font-mono font-bold text-foreground">{acc.accountCode}</td>
                <td className="px-3 py-2 font-medium text-foreground">
                  {acc.accountName}
                  {acc.isSystem && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">SYSTEM</span>}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{acc.accountType}</td>
                <td className="px-3 py-2 text-muted-foreground">{acc.subCategory || '—'}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-foreground">{formatMoney(acc.currentBalance, currency)}</td>
                <td className="px-3 py-2 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setEditingAccount({
                        id: acc.id,
                        accountCode: acc.accountCode,
                        accountName: acc.accountName,
                        subCategory: acc.subCategory || '',
                      });
                    }}
                    className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(acc)}
                    className="text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {acc.isActive ? 'Disable' : 'Enable'}
                  </button>
                  {!acc.isSystem && Math.abs(acc.currentBalance) < 0.01 && (
                    <button
                      type="button"
                      onClick={() => handleDelete(acc)}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h4 className="text-sm font-bold text-foreground">+ Add Chart of Accounts Entry</h4>
              <button type="button" onClick={() => setIsAddOpen(false)} className="text-muted-foreground font-bold cursor-pointer">✕</button>
            </div>
            {error && <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800">{error}</div>}
            <form onSubmit={handleAdd} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Account Code *</label>
                  <input
                    type="text"
                    name="accountCode"
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(code.trim() && validateCode(code, true, 'Account code'))}
                    placeholder="e.g. 5070"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                  <FieldError message={code.trim() ? validateCode(code, true, 'Account code') : null} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Account Type *</label>
                  <CustomDropdown
                    value={type}
                    onChange={(v) => setType(v as any)}
                    options={[
                      { value: 'ASSET', label: 'ASSET' },
                      { value: 'LIABILITY', label: 'LIABILITY' },
                      { value: 'EQUITY', label: 'EQUITY' },
                      { value: 'REVENUE', label: 'REVENUE' },
                      { value: 'EXPENSE', label: 'EXPENSE' },
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Account Name *</label>
                <input type="text" required placeholder="e.g. Spa & Wellness Supplies" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground" />
              </div>
              <div>
                <label className="block font-bold mb-1">Sub-Category</label>
                <input type="text" placeholder="e.g. Operating Expenses" value={subCategory} onChange={(e) => setSubCategory(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setIsAddOpen(false)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground cursor-pointer">{saving ? 'Saving…' : 'Create Account'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h4 className="text-sm font-bold text-foreground">
                ✏️ Edit GL Account · <span className="font-mono">{editingAccount.accountCode}</span>
              </h4>
              <button type="button" onClick={() => setEditingAccount(null)} className="text-muted-foreground font-bold cursor-pointer">✕</button>
            </div>
            {error && <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800">{error}</div>}
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Account Name *</label>
                <input
                  type="text"
                  required
                  value={editingAccount.accountName}
                  onChange={(e) => setEditingAccount({ ...editingAccount, accountName: e.target.value })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Sub-Category</label>
                <input
                  type="text"
                  value={editingAccount.subCategory}
                  onChange={(e) => setEditingAccount({ ...editingAccount, subCategory: e.target.value })}
                  placeholder="e.g. Operating Expenses"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingAccount(null)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground cursor-pointer">{saving ? 'Saving…' : 'Save Account'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function TaxAndExportsTab({
  defaultFrom,
  defaultTo,
}: {
  defaultFrom: string;
  defaultTo: string;
}) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [busy, setBusy] = useState<string | null>(null);
  const rangeError =
    from && to && to < from ? 'To Date cannot be earlier than From Date.' : null;

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleGstr1 = async () => {
    if (rangeError) return;
    setBusy('gstr1');
    const res = await exportGstr1Action(from, to);
    setBusy(null);
    if (!res.ok) {
      alert(res.error || 'Could not export GSTR-1');
      return;
    }
    downloadFile(JSON.stringify(res.data, null, 2), `gstr1_${from}_to_${to}.json`, 'application/json');
  };

  const handleTally = async () => {
    if (rangeError) return;
    setBusy('tally');
    const res = await exportTallyXmlAction(from, to);
    setBusy(null);
    if (!res.ok || !res.xml) {
      alert(res.error || 'Could not export Tally XML');
      return;
    }
    downloadFile(res.xml, `tally_vouchers_${from}_to_${to}.xml`, 'application/xml');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-4">
        <div>
          <h3 className="text-base font-bold text-foreground">Statutory GST Returns &amp; Accounting Exports</h3>
          <p className="text-xs text-muted-foreground">
            Export GST-portal-ready GSTR-1 JSON (B2B/B2CS/HSN summaries) or Tally Prime XML vouchers for your Chartered Accountant.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="block font-bold mb-1">From Date</label>
            <CustomDatePicker value={from} onChange={setFrom} />
          </div>
          <div>
            <label className="block font-bold mb-1">To Date</label>
            <CustomDatePicker value={to} onChange={setTo} aria-invalid={Boolean(rangeError)} />
          </div>
        </div>
        <FieldError message={rangeError} />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="rounded-2xl border border-border bg-muted/20 p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-foreground">🇮🇳 GSTR-1 Statutory Return (JSON)</h4>
              <p className="text-xs text-muted-foreground mt-1">B2B GSTIN invoices, B2CS state-wise slabs, and HSN 996311/996331 summary.</p>
            </div>
            <button
              type="button"
              disabled={busy === 'gstr1'}
              onClick={handleGstr1}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              {busy === 'gstr1' ? 'Generating…' : '📥 Download GSTR-1 JSON'}
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-muted/20 p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-foreground">📊 Tally Prime / ERP 9 Export (XML)</h4>
              <p className="text-xs text-muted-foreground mt-1">Import sales &amp; GST vouchers straight into external Tally books if needed by your CA.</p>
            </div>
            <button
              type="button"
              disabled={busy === 'tally'}
              onClick={handleTally}
              className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-foreground hover:bg-muted/50 cursor-pointer"
            >
              {busy === 'tally' ? 'Generating…' : '📥 Download Tally XML'}
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-muted/20 p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-foreground">🏢 Corporate City Ledger (BTC)</h4>
              <p className="text-xs text-muted-foreground mt-1">Track company credit limits, billed room folios, and NEFT/Cheque receivables.</p>
            </div>
            <Link
              href="/corporate"
              className="text-center rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-foreground hover:bg-muted/50"
            >
              Open City Ledger →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
