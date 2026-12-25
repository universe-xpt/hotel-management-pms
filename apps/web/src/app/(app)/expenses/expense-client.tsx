'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CustomDropdown, FieldError, type DropdownOption } from '@/components/ui';
import { validateGstin, validatePhone } from '@/lib/validation';
import {
  createExpenseAction,
  updateExpenseAction,
  deleteExpenseAction,
  createVendorAction,
  createCommonExpenseAction,
  createCashDepositAction,
  verifyCashDepositAction,
  openCashDrawerAction,
  addDrawerFloatAction,
  verifyDrawerMovementAction,
  closeCashDrawerAction,
} from './actions';

export interface DrawerMovementItem {
  id: string;
  drawerDate: string;
  movementType: 'OPENING_FLOAT' | 'FLOAT_TOP_UP';
  amount: number;
  source: 'CARRY_FORWARD' | 'BANK_WITHDRAWAL' | 'OWNER_SAFE';
  reference: string | null;
  notes: string | null;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  submittedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface DrawerAuditItem {
  id: string;
  drawerDate: string;
  openingFloat: number;
  closingCountedCash: number | null;
  expectedClosingCash: number | null;
  varianceAmount: number | null;
  status: 'OPEN' | 'CLOSED';
  openedByName: string;
  closedByName: string | null;
  closingNotes: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface CashDepositItem {
  id: string;
  amount: number;
  destination: 'BANK_ACCOUNT' | 'OWNER_SAFE';
  reference: string | null;
  notes: string | null;
  status: 'PENDING_APPROVAL' | 'DEPOSITED' | 'REJECTED';
  submittedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  depositDate: string;
  createdAt: string;
}

export interface ExpenseVoucher {
  id: string;
  voucherNumber: string;
  category: string;
  amount: number;
  paymentMode: string;
  paidTo: string;
  invoiceRef: string | null;
  receiptUrl: string | null;
  notes: string | null;
  loggedBy: string;
  expenseDate: string;
  createdAt: string;
}

export interface ExpenseCategory {
  id: string;
  code: string;
  name: string;
  icon: string;
  badgeColor: string;
  description: string | null;
  isSystem: boolean;
}

export interface HotelVendor {
  id: string;
  name: string;
  category: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  paymentTerms: string;
  isActive: boolean;
}

export interface CommonExpenseItem {
  id: string;
  name: string;
  categoryCode: string;
  defaultAmount: number;
  defaultVendorName: string | null;
  defaultPaymentMode: string;
  description: string | null;
  isActive: boolean;
}

export interface CashSummary {
  today: {
    openingFloat?: number;
    floatAddedToday?: number;
    pendingFloatAmount?: number;
    pendingFloatCount?: number;
    totalCashIn: number;
    guestCashRefundsToday?: number;
    totalCashOut: number;
    totalDepositedToday?: number;
    pendingDropsAmount?: number;
    pendingDropsCount?: number;
    netDrawerCash: number;
    voucherCount: number;
    drawerStatus?: 'NOT_OPENED' | 'OPEN' | 'CLOSED';
    drawer?: {
      id: string;
      drawerDate: string;
      openingFloat: number;
      openedByName: string;
      openedAt: string;
      status: 'OPEN' | 'CLOSED';
      closingCountedCash: number | null;
      expectedClosingCash: number | null;
      varianceAmount: number | null;
      closingNotes: string | null;
      closedByName: string | null;
      closedAt: string | null;
    } | null;
    isRestrictedShiftView?: boolean;
  };
  categoryBreakdownMonth: {
    category: string;
    total: number;
    count: number;
  }[];
}

const DEFAULT_CATEGORIES: ExpenseCategory[] = [
  { id: '1', code: 'DIESEL_GENSET', name: 'GenSet Diesel & Fuel', icon: '⛽', badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300', description: null, isSystem: true },
  { id: '2', code: 'KITCHEN_PERISHABLES', name: 'Milk, Bread & Perishables', icon: '🥛', badgeColor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300', description: null, isSystem: true },
  { id: '3', code: 'GUEST_LAUNDRY', name: 'Outsourced Guest Laundry', icon: '🧺', badgeColor: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300', description: null, isSystem: true },
  { id: '4', code: 'PROPERTY_REPAIRS', name: 'Plumbing & Electrical Spares', icon: '🔧', badgeColor: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300', description: null, isSystem: true },
  { id: '5', code: 'STAFF_WELFARE', name: 'Staff Tea & Welfare', icon: '☕', badgeColor: 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300', description: null, isSystem: true },
  { id: '6', code: 'FRONT_DESK_SUPPLIES', name: 'Stationery & Key Sleeves', icon: '📝', badgeColor: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300', description: null, isSystem: true },
  { id: '7', code: 'MUNICIPAL_UTILITIES', name: 'Water Tanker & Municipal', icon: '💧', badgeColor: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300', description: null, isSystem: true },
  { id: '8', code: 'OTHER', name: 'General Petty Cash Sundry', icon: '📦', badgeColor: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300', description: null, isSystem: true },
];

export function ExpenseClient({
  initialExpenses,
  initialSummary,
  initialCategories = [],
  initialVendors = [],
  initialCommonExpenses = [],
  initialDeposits = [],
  initialDrawerMovements = [],
  initialDrawerAudit = [],
  role = 'owner',
}: {
  initialExpenses: ExpenseVoucher[];
  initialSummary: CashSummary;
  initialCategories?: ExpenseCategory[];
  initialVendors?: HotelVendor[];
  initialCommonExpenses?: CommonExpenseItem[];
  initialDeposits?: CashDepositItem[];
  initialDrawerMovements?: DrawerMovementItem[];
  initialDrawerAudit?: DrawerAuditItem[];
  role?: string;
}) {
  const router = useRouter();
  const isFrontDesk = role === 'frontdesk';
  const canApproveDrops = role === 'owner' || role === 'accountant' || role === 'manager';
  const canSeeBookkeepingHub = role === 'owner' || role === 'accountant';
  const [expenses, setExpenses] = useState<ExpenseVoucher[]>(initialExpenses);
  const [deposits, setDeposits] = useState<CashDepositItem[]>(initialDeposits);
  const [drawerMovements, setDrawerMovements] = useState<DrawerMovementItem[]>(initialDrawerMovements);
  const [drawerAudit, setDrawerAudit] = useState<DrawerAuditItem[]>(initialDrawerAudit);
  const [summary, setSummary] = useState<CashSummary>(initialSummary);
  useEffect(() => {
    setExpenses(initialExpenses);
  }, [initialExpenses]);
  useEffect(() => {
    setDeposits(initialDeposits);
  }, [initialDeposits]);
  useEffect(() => {
    setDrawerMovements(initialDrawerMovements);
  }, [initialDrawerMovements]);
  useEffect(() => {
    setDrawerAudit(initialDrawerAudit);
  }, [initialDrawerAudit]);
  useEffect(() => {
    setSummary(initialSummary);
  }, [initialSummary]);
  const [categories, setCategories] = useState<ExpenseCategory[]>(
    initialCategories.length > 0 ? initialCategories : DEFAULT_CATEGORIES,
  );
  const [vendors, setVendors] = useState<HotelVendor[]>(initialVendors);
  const [commonExpenses, setCommonExpenses] = useState<CommonExpenseItem[]>(initialCommonExpenses);
  useEffect(() => {
    if (initialCategories.length > 0) setCategories(initialCategories);
  }, [initialCategories]);
  useEffect(() => {
    setVendors(initialVendors);
  }, [initialVendors]);
  useEffect(() => {
    setCommonExpenses(initialCommonExpenses);
  }, [initialCommonExpenses]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCashDropOpen, setIsCashDropOpen] = useState(false);
  const [isShiftHandoverOpen, setIsShiftHandoverOpen] = useState(false);
  const [isQuickAddVendor, setIsQuickAddVendor] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cash Drop State
  const [dropAmount, setDropAmount] = useState('');
  const [dropDestination, setDropDestination] = useState<'BANK_ACCOUNT' | 'OWNER_SAFE'>('BANK_ACCOUNT');
  const [dropRef, setDropRef] = useState('');
  const [dropNotes, setDropNotes] = useState('');
  const [dropSaving, setDropSaving] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  // Daily Opening Float, Float Top-Up & Blind Closeout State
  const [isOpenDrawerModal, setIsOpenDrawerModal] = useState(false);
  const [openFloatAmt, setOpenFloatAmt] = useState('5000');
  const [openFloatSource, setOpenFloatSource] = useState<'CARRY_FORWARD' | 'OWNER_SAFE' | 'BANK_WITHDRAWAL'>('CARRY_FORWARD');
  const [openFloatRef, setOpenFloatRef] = useState('');
  const [openFloatNotes, setOpenFloatNotes] = useState('');

  const [isTopUpModal, setIsTopUpModal] = useState(false);
  const [topUpAmt, setTopUpAmt] = useState('');
  const [topUpSource, setTopUpSource] = useState<'OWNER_SAFE' | 'BANK_WITHDRAWAL'>('OWNER_SAFE');
  const [topUpRef, setTopUpRef] = useState('');
  const [topUpNotes, setTopUpNotes] = useState('');

  const [isCloseDrawerModal, setIsCloseDrawerModal] = useState(false);
  const [countedClosingCash, setCountedClosingCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerToast, setDrawerToast] = useState<string | null>(null);

  const [editingVoucher, setEditingVoucher] = useState<{
    id: string;
    voucherNumber: string;
    category: string;
    amount: string;
    paymentMode: string;
    paidTo: string;
    invoiceRef: string;
    notes: string;
    expenseDate: string;
  } | null>(null);
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherErr, setVoucherErr] = useState<string | null>(null);

  async function handleSaveEditVoucher(ev: React.FormEvent) {
    ev.preventDefault();
    if (!editingVoucher) return;
    const amt = Number(editingVoucher.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setVoucherErr('Amount must be greater than zero.');
      return;
    }
    setVoucherBusy(true);
    setVoucherErr(null);
    const res = await updateExpenseAction(editingVoucher.id, {
      category: editingVoucher.category,
      amount: amt,
      paymentMode: editingVoucher.paymentMode,
      paidTo: editingVoucher.paidTo,
      invoiceRef: editingVoucher.invoiceRef,
      notes: editingVoucher.notes,
      expenseDate: editingVoucher.expenseDate,
    });
    setVoucherBusy(false);
    if (!res.ok) {
      setVoucherErr(res.error || 'Could not update expense voucher.');
      return;
    }
    if (res.voucher) {
      setExpenses((prev) => prev.map((v) => (v.id === editingVoucher.id ? { ...v, ...res.voucher } : v)));
    }
    setDrawerToast(res.message || `Voucher ${editingVoucher.voucherNumber} updated & synced to GL.`);
    setEditingVoucher(null);
    router.refresh();
  }

  async function handleDeleteVoucher(v: ExpenseVoucher) {
    if (!confirm(`Cancel voucher ${v.voucherNumber} (₹${v.amount.toLocaleString('en-IN')}) and post reversal entry to GL?`)) {
      return;
    }
    setVoucherBusy(true);
    const res = await deleteExpenseAction(v.id);
    setVoucherBusy(false);
    if (!res.ok) {
      alert(res.error || 'Could not cancel voucher.');
      return;
    }
    setExpenses((prev) => prev.filter((row) => row.id !== v.id));
    setDrawerToast(res.message || `Voucher ${v.voucherNumber} reversed.`);
    router.refresh();
  }

  // Form State
  const [selectedCommonItemId, setSelectedCommonItemId] = useState('');
  const [formCategory, setFormCategory] = useState(categories[0]?.code || 'DIESEL_GENSET');
  const [formAmount, setFormAmount] = useState('');
  const [formPaymentMode, setFormPaymentMode] = useState('CASH_DRAWER');
  const [formPaidTo, setFormPaidTo] = useState('');
  const [formInvoiceRef, setFormInvoiceRef] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [saveAsCommonItem, setSaveAsCommonItem] = useState(false);
  const [commonItemName, setCommonItemName] = useState('');

  // Quick Add Vendor State
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [newVendorGstin, setNewVendorGstin] = useState('');

  // Dropdown options
  const categoryFilterOptions: DropdownOption[] = [
    { value: 'ALL', label: 'All Categories' },
    ...categories.map((c) => ({
      value: c.code,
      label: c.name,
      icon: <span>{c.icon || '🏷️'}</span>,
    })),
  ];

  const categorySelectOptions: DropdownOption[] = categories.map((c) => ({
    value: c.code,
    label: c.name,
    icon: <span>{c.icon || '🏷️'}</span>,
  }));

  const paymentModeOptions: DropdownOption[] = [
    { value: 'CASH_DRAWER', label: 'Front Desk Cash Drawer', icon: <span>💵</span>, badge: 'Drawer' },
    { value: 'UPI', label: 'Hotel Manager UPI', icon: <span>📱</span>, badge: 'UPI' },
    { value: 'BANK_TRANSFER', label: 'Direct Net Banking', icon: <span>🏦</span>, badge: 'NEFT/IMPS' },
    { value: 'COMPANY_CARD', label: 'Company Credit Card', icon: <span>💳</span>, badge: 'Card' },
  ];

  const commonExpenseOptions: DropdownOption[] = [
    { value: '', label: '⚡ Custom One-Off Expense (Manual Entry)' },
    ...commonExpenses.map((item) => {
      const cat = categories.find((c) => c.code === item.categoryCode);
      return {
        value: item.id,
        label: `${item.name} — ₹${item.defaultAmount}`,
        icon: <span>{cat?.icon || '🏷️'}</span>,
        badge: cat?.name || item.categoryCode,
      };
    }),
  ];

  const handleSelectCommonExpense = (itemId: string) => {
    setSelectedCommonItemId(itemId);
    if (!itemId) return;
    const match = commonExpenses.find((ci) => ci.id === itemId);
    if (match) {
      setFormCategory(match.categoryCode);
      if (match.defaultAmount > 0) setFormAmount(String(match.defaultAmount));
      if (match.defaultVendorName) setFormPaidTo(match.defaultVendorName);
      if (match.defaultPaymentMode) setFormPaymentMode(match.defaultPaymentMode);
      if (match.description) setFormNotes(match.description);
    }
  };

  const getCategoryMeta = (code: string) => {
    const found = categories.find((c) => c.code === code);
    if (found) {
      return {
        label: found.name,
        icon: found.icon || '📦',
        badge: found.badgeColor || 'bg-slate-100 text-slate-800',
      };
    }
    return { label: code, icon: '📦', badge: 'bg-slate-100 text-slate-800' };
  };

  const filteredExpenses = expenses.filter((e) => {
    const matchesCategory = selectedCategory === 'ALL' || e.category === selectedCategory;
    const matchesSearch =
      e.voucherNumber.toLowerCase().includes(search.toLowerCase()) ||
      e.paidTo.toLowerCase().includes(search.toLowerCase()) ||
      (e.notes && e.notes.toLowerCase().includes(search.toLowerCase())) ||
      (e.invoiceRef && e.invoiceRef.toLowerCase().includes(search.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await createExpenseAction({
        category: formCategory,
        amount: parseFloat(formAmount),
        paymentMode: formPaymentMode,
        paidTo: formPaidTo.trim(),
        invoiceRef: formInvoiceRef.trim() || undefined,
        notes: formNotes.trim() || undefined,
      });

      if (!res.ok) {
        throw new Error(res.error || 'Failed to log expense voucher.');
      }

      // If user opted to save this recurring expense into common expenses catalog
      if (saveAsCommonItem) {
        const itemName = commonItemName.trim() || formPaidTo.trim();
        if (itemName) {
          createCommonExpenseAction({
            name: itemName,
            categoryCode: formCategory,
            defaultAmount: parseFloat(formAmount) || 0,
            defaultVendorName: formPaidTo.trim() || undefined,
            defaultPaymentMode: formPaymentMode,
            description: formNotes.trim() || undefined,
          }).then((r) => {
            if (r.ok && r.item) {
              setCommonExpenses((prev) => [...prev, r.item]);
            }
          });
        }
      }

      setIsModalOpen(false);
      setSelectedCommonItemId('');
      setFormAmount('');
      setFormPaidTo('');
      setFormInvoiceRef('');
      setFormNotes('');
      setSaveAsCommonItem(false);
      setCommonItemName('');
      router.refresh();
      if (res.voucher) {
        setExpenses((prev) => [res.voucher, ...prev]);
        if (res.voucher.paymentMode === 'CASH_DRAWER') {
          const amt = Number(res.voucher.amount) || 0;
          setSummary((prev) => ({
            ...prev,
            today: {
              ...prev.today,
              totalCashOut: Math.round((prev.today.totalCashOut + amt) * 100) / 100,
              voucherCount: prev.today.voucherCount + 1,
              netDrawerCash: prev.today.isRestrictedShiftView
                ? prev.today.netDrawerCash
                : Math.round((prev.today.netDrawerCash - amt) * 100) / 100,
            },
          }));
        }
      }
    } catch (err: any) {
      setError(err.message || 'Error logging voucher');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAddVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVendorName.trim()) return;
    setLoading(true);
    try {
      const res = await createVendorAction({
        name: newVendorName.trim(),
        phone: newVendorPhone.trim() || undefined,
        gstin: newVendorGstin.trim().toUpperCase() || undefined,
        category: categories.find((c) => c.code === formCategory)?.name || 'General Supplier',
      });
      if (res.ok && res.vendor) {
        setVendors([res.vendor, ...vendors]);
        setFormPaidTo(res.vendor.name);
        setIsQuickAddVendor(false);
        setNewVendorName('');
        setNewVendorPhone('');
        setNewVendorGstin('');
      } else {
        alert(res.error || 'Failed to add vendor');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitCashDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(dropAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setDropError('Enter a valid amount greater than zero.');
      return;
    }
    setDropSaving(true);
    setDropError(null);
    const res = await createCashDepositAction({
      amount: amt,
      destination: dropDestination,
      reference: dropRef.trim() || undefined,
      notes: dropNotes.trim() || undefined,
    });
    setDropSaving(false);
    if (!res.ok) {
      setDropError(res.error || 'Failed to record cash drop');
      return;
    }
    if (res.deposit) {
      setDeposits((prev) => [res.deposit, ...prev]);
      setSummary((prev) => ({
        ...prev,
        today: {
          ...prev.today,
          totalDepositedToday:
            res.deposit.status === 'DEPOSITED'
              ? (prev.today.totalDepositedToday ?? 0) + amt
              : prev.today.totalDepositedToday,
          pendingDropsAmount:
            res.deposit.status === 'PENDING_APPROVAL'
              ? (prev.today.pendingDropsAmount ?? 0) + amt
              : prev.today.pendingDropsAmount,
          pendingDropsCount:
            res.deposit.status === 'PENDING_APPROVAL'
              ? (prev.today.pendingDropsCount ?? 0) + 1
              : prev.today.pendingDropsCount,
          netDrawerCash:
            res.deposit.status === 'DEPOSITED'
              ? Math.round((prev.today.netDrawerCash - amt) * 100) / 100
              : prev.today.netDrawerCash,
        },
      }));
    }
    setIsCashDropOpen(false);
    setDropAmount('');
    setDropRef('');
    setDropNotes('');
    router.refresh();
  };

  const handleVerifyDrop = async (id: string, action: 'approve' | 'reject') => {
    setDropSaving(true);
    const res = await verifyCashDepositAction(id, action);
    setDropSaving(false);
    if (!res.ok) {
      alert(res.error || 'Could not verify cash drop');
      return;
    }
    const target = deposits.find((d) => d.id === id);
    setDeposits((prev) =>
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
    if (target) {
      setSummary((prev) => ({
        ...prev,
        today: {
          ...prev.today,
          pendingDropsAmount: Math.max(0, (prev.today.pendingDropsAmount ?? 0) - target.amount),
          pendingDropsCount: Math.max(0, (prev.today.pendingDropsCount ?? 0) - 1),
          totalDepositedToday:
            action === 'approve'
              ? (prev.today.totalDepositedToday ?? 0) + target.amount
              : prev.today.totalDepositedToday,
          netDrawerCash:
            action === 'approve'
              ? Math.round((prev.today.netDrawerCash - target.amount) * 100) / 100
              : prev.today.netDrawerCash,
        },
      }));
    }
    router.refresh();
  };

  const handleOpenDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(openFloatAmt);
    if (!Number.isFinite(amt) || amt < 0) {
      setDrawerError('Enter zero or a positive opening cash amount.');
      return;
    }
    setDrawerBusy(true);
    setDrawerError(null);
    const res = await openCashDrawerAction({
      openingFloat: amt,
      source: openFloatSource,
      reference: openFloatRef.trim() || undefined,
      notes: openFloatNotes.trim() || undefined,
    });
    setDrawerBusy(false);
    if (!res.ok) {
      setDrawerError(res.error || 'Could not open cash drawer');
      return;
    }
    setIsOpenDrawerModal(false);
    setOpenFloatRef('');
    setOpenFloatNotes('');
    setDrawerToast(res.message || 'Cash drawer opened.');
    router.refresh();
  };

  const handleAddFloatTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(topUpAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setDrawerError('Enter a valid amount greater than zero.');
      return;
    }
    setDrawerBusy(true);
    setDrawerError(null);
    const res = await addDrawerFloatAction({
      amount: amt,
      source: topUpSource,
      reference: topUpRef.trim() || undefined,
      notes: topUpNotes.trim() || undefined,
    });
    setDrawerBusy(false);
    if (!res.ok) {
      setDrawerError(res.error || 'Failed to add drawer float');
      return;
    }
    setIsTopUpModal(false);
    setTopUpAmt('');
    setTopUpRef('');
    setTopUpNotes('');
    setDrawerToast(res.message || 'Float top-up submitted.');
    router.refresh();
  };

  const handleVerifyMovement = async (id: string, action: 'approve' | 'reject') => {
    setDrawerBusy(true);
    const res = await verifyDrawerMovementAction(id, action);
    setDrawerBusy(false);
    if (!res.ok) {
      alert(res.error || 'Could not verify float movement');
      return;
    }
    setDrawerToast(res.message || 'Drawer movement updated.');
    router.refresh();
  };

  const handleCloseDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    const counted = parseFloat(countedClosingCash);
    if (!Number.isFinite(counted) || counted < 0) {
      setDrawerError('Enter counted physical cash (zero or more).');
      return;
    }
    setDrawerBusy(true);
    setDrawerError(null);
    const res = await closeCashDrawerAction({
      countedCash: counted,
      notes: closeNotes.trim() || undefined,
    });
    setDrawerBusy(false);
    if (!res.ok) {
      setDrawerError(res.error || 'Failed to close cash drawer');
      return;
    }
    setIsCloseDrawerModal(false);
    setCountedClosingCash('');
    setCloseNotes('');
    setDrawerToast(res.message || 'Cash drawer closed.');
    router.refresh();
  };

  const exportCSV = () => {
    const headers = ['Voucher Number', 'Date', 'Category', 'Amount (INR)', 'Payment Mode', 'Paid To', 'Invoice Ref', 'Logged By', 'Notes'];
    const rows = filteredExpenses.map((e) => [
      e.voucherNumber,
      e.expenseDate,
      getCategoryMeta(e.category).label,
      e.amount,
      e.paymentMode,
      `"${e.paidTo.replace(/"/g, '""')}"`,
      `"${(e.invoiceRef || '').replace(/"/g, '""')}"`,
      `"${e.loggedBy.replace(/"/g, '""')}"`,
      `"${(e.notes || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `hotel_petty_cash_expenses_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">💵</span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {isFrontDesk ? 'Front Desk Petty Cash & Shift Drop' : 'Petty Cash Drawer & Expense Ledger'}
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {isFrontDesk
              ? 'Log shift petty cash payouts and submit cash drops for Manager / Accounts verification.'
              : 'Track cash drawer payouts, verify shift cash drops to Bank, and sync expenses with your General Ledger.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center">
          {canSeeBookkeepingHub && (
            <Link
              href="/income?tab=daybook"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-2.5 py-2 sm:px-3.5 text-[11px] sm:text-xs font-bold text-primary shadow-xs hover:bg-primary/15 cursor-pointer truncate"
            >
              <span>📒 Bookkeeping Hub →</span>
            </Link>
          )}
          {!isFrontDesk && (
            <Link
              href="/settings?tab=expenses"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground shadow-xs hover:bg-muted/40 cursor-pointer truncate"
            >
              <span>⚙️ Categories &amp; Vendors</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setDropError(null);
              setIsCashDropOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground shadow-xs hover:bg-muted/40 cursor-pointer"
          >
            <span>🏦 {isFrontDesk ? 'Submit Cash Drop' : 'Cash → Bank Deposit'}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsShiftHandoverOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground shadow-xs hover:bg-muted/40 cursor-pointer"
          >
            <span>🖨️ Shift Handover</span>
          </button>
          {!isFrontDesk && (
            <button
              type="button"
              onClick={exportCSV}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground shadow-xs hover:bg-muted/40 cursor-pointer"
            >
              <span>📥 Export CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 sm:px-4 text-[11px] sm:text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer transition-all active:scale-[0.98]"
          >
            <span>+ Log Voucher</span>
          </button>
        </div>
      </div>

      {/* Shift Status & Daily Opening Float Banner (Option A Strict Blind Mode for Front Desk) */}
      {drawerToast && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>✅ {drawerToast}</span>
          <button type="button" onClick={() => setDrawerToast(null)} className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-foreground">
              {summary.today.drawerStatus === 'OPEN'
                ? '🟢 Cash Drawer Open Today'
                : summary.today.drawerStatus === 'CLOSED'
                ? '🔒 Cash Drawer Closed (Handover Submitted)'
                : '🟡 Daily Cash Drawer Not Opened Yet'}
            </span>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground">
              Opening Float: ₹{(summary.today.openingFloat ?? 0).toLocaleString('en-IN')}
              {(summary.today.floatAddedToday ?? 0) > 0
                ? ` + Added Float: ₹${(summary.today.floatAddedToday ?? 0).toLocaleString('en-IN')}`
                : ''}
            </span>
            {(summary.today.guestCashRefundsToday ?? 0) > 0 && (
              <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                Guest Refunds Paid Out: −₹{(summary.today.guestCashRefundsToday ?? 0).toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {summary.today.drawerStatus === 'NOT_OPENED'
              ? 'Count the opening cash float in the drawer and open today’s shift before collecting or disbursing cash.'
              : summary.today.drawerStatus === 'CLOSED'
              ? canApproveDrops && summary.today.drawer?.varianceAmount != null
                ? `Counted ₹${(summary.today.drawer.closingCountedCash ?? 0).toLocaleString('en-IN')} vs Expected ₹${(summary.today.drawer.expectedClosingCash ?? 0).toLocaleString('en-IN')} · Variance: ${summary.today.drawer.varianceAmount >= 0 ? '+' : ''}₹${summary.today.drawer.varianceAmount.toLocaleString('en-IN')}`
                : `Blind shift closeout submitted (Counted: ₹${(summary.today.drawer?.closingCountedCash ?? 0).toLocaleString('en-IN')}). Variance is audited by Manager / Accounts.`
              : isFrontDesk
              ? 'Blind Drawer Active: Cash in, float top-ups, guest refunds & payouts are audited at shift closeout without exposing room revenue.'
              : `Opened by ${summary.today.drawer?.openedByName || 'Staff'} · Add change float anytime or close & verify count at day end.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {summary.today.drawerStatus !== 'OPEN' && (
            <button
              type="button"
              onClick={() => {
                setDrawerError(null);
                setOpenFloatAmt(summary.today.openingFloat ? String(summary.today.openingFloat) : '5000');
                setIsOpenDrawerModal(true);
              }}
              className="rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:opacity-90 cursor-pointer"
            >
              {summary.today.drawerStatus === 'CLOSED' ? '🔓 Re-Open Drawer' : '🔓 Open Cash Drawer'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDrawerError(null);
              setIsTopUpModal(true);
            }}
            className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
          >
            ➕ Add Cash / Float Top-Up
          </button>
          {summary.today.drawerStatus !== 'CLOSED' && (
            <button
              type="button"
              onClick={() => {
                setDrawerError(null);
                setIsCloseDrawerModal(true);
              }}
              className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 cursor-pointer"
            >
              🔒 {isFrontDesk ? 'Blind Close Shift' : 'Close & Audit Drawer'}
            </button>
          )}
        </div>
      </div>

      {/* Cash Drawer Summary Cards (Option A Strict Blind Mode for Receptionists) */}
      {isFrontDesk ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground">
            <span className="text-xs font-semibold text-muted-foreground">Opening + Approved Float Today</span>
            <p className="mt-1.5 text-2xl font-black text-primary">
              ₹{((summary.today.openingFloat ?? 0) + (summary.today.floatAddedToday ?? 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Open: ₹{(summary.today.openingFloat ?? 0).toLocaleString('en-IN')} · Top-ups: ₹{(summary.today.floatAddedToday ?? 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground">
            <span className="text-xs font-semibold text-muted-foreground">Petty Cash &amp; Guest Refunds Out</span>
            <p className="mt-1.5 text-2xl font-black text-rose-600 dark:text-rose-400">
              ₹{(summary.today.totalCashOut + (summary.today.guestCashRefundsToday ?? 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {summary.today.voucherCount} vouchers · Refunds: ₹{(summary.today.guestCashRefundsToday ?? 0).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-300/60 dark:border-amber-800/50 bg-card p-4 shadow-xs text-card-foreground">
            <span className="text-xs font-semibold text-muted-foreground">Pending Verifications (Manager)</span>
            <p className="mt-1.5 text-2xl font-black text-amber-600 dark:text-amber-400">
              ₹{((summary.today.pendingDropsAmount ?? 0) + (summary.today.pendingFloatAmount ?? 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {summary.today.pendingDropsCount ?? 0} drops · {summary.today.pendingFloatCount ?? 0} float requests
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-300/60 dark:border-emerald-800/50 bg-card p-4 shadow-xs text-card-foreground">
            <span className="text-xs font-semibold text-muted-foreground">Verified Bank / Safe Drops Today</span>
            <p className="mt-1.5 text-2xl font-black text-emerald-600 dark:text-emerald-400">
              ₹{(summary.today.totalDepositedToday ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Blind mode: total sales hidden</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground truncate">Opening + Float + Cash In</span>
              <span className="grid h-6 w-6 sm:h-7 sm:w-7 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                📥
              </span>
            </div>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 truncate">
              ₹{((summary.today.openingFloat ?? 0) + (summary.today.floatAddedToday ?? 0) + summary.today.totalCashIn).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">
              Open: ₹{(summary.today.openingFloat ?? 0).toLocaleString('en-IN')} · Sales: ₹{summary.today.totalCashIn.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground truncate">Refunds, Payouts &amp; Drops</span>
              <span className="grid h-6 w-6 sm:h-7 sm:w-7 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-[11px] sm:text-xs text-rose-600 dark:text-rose-400 font-bold">
                📤
              </span>
            </div>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-black text-rose-600 dark:text-rose-400 truncate">
              ₹{(summary.today.totalCashOut + (summary.today.guestCashRefundsToday ?? 0) + (summary.today.totalDepositedToday ?? 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">
              Vouchers: ₹{summary.today.totalCashOut.toLocaleString('en-IN')} · Refunds: ₹{(summary.today.guestCashRefundsToday ?? 0).toLocaleString('en-IN')}
            </p>
          </div>

          <div className="rounded-2xl border border-primary/25 bg-card p-3 sm:p-4 shadow-xs min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-semibold text-foreground truncate">Expected Drawer Cash</span>
              <span className="grid h-6 w-6 sm:h-7 sm:w-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-[11px] sm:text-xs text-primary font-bold">
                💵
              </span>
            </div>
            <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-black tracking-tight text-primary truncate">
              ₹{summary.today.netDrawerCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-muted-foreground truncate">Open + Float + In − Refunds − Payouts − Banked</p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-xs text-card-foreground min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground block truncate">Pending Verifications</span>
            <div className="mt-1.5 sm:mt-2 flex flex-wrap items-center justify-between gap-1">
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-bold text-amber-600 dark:text-amber-400 truncate">
                  ₹{((summary.today.pendingDropsAmount ?? 0) + (summary.today.pendingFloatAmount ?? 0)).toLocaleString('en-IN')}
                </p>
                <p className="text-[10px] sm:text-[11px] text-muted-foreground truncate">
                  {summary.today.pendingDropsCount ?? 0} drops · {summary.today.pendingFloatCount ?? 0} float · {vendors.length} vendors
                </p>
              </div>
              <Link
                href="/settings?tab=expenses"
                className="text-[11px] sm:text-xs font-bold text-primary hover:underline shrink-0"
              >
                Configure ›
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Float Top-Ups & Opening Float Audit Queue */}
      {drawerMovements.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <span>➕</span> Opening Float &amp; Mid-Day Change Additions
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Carry-forward counts open immediately; fresh Safe / Bank cash additions sync GL (1010 Cash Drawer) once verified.
              </p>
            </div>
          </div>
          <div className="divide-y divide-border text-xs">
            {drawerMovements.slice(0, 8).map((m) => (
              <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-foreground">+₹{m.amount.toLocaleString('en-IN')}</span>
                    <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-bold text-foreground">
                      {m.movementType === 'OPENING_FLOAT' ? 'Opening Float' : 'Float Top-Up'} · {m.source === 'CARRY_FORWARD' ? 'Carry-Forward' : m.source === 'BANK_WITHDRAWAL' ? 'Bank Withdrawal' : 'Owner Safe'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        m.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : m.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {m.status === 'PENDING_APPROVAL' ? 'Pending Verification' : m.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {m.submittedByName} · {m.drawerDate}
                    {m.reference ? ` · Ref: ${m.reference}` : ''}
                    {m.approvedByName ? ` · Verified by ${m.approvedByName}` : ''}
                  </p>
                </div>
                {m.status === 'PENDING_APPROVAL' && canApproveDrops && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={drawerBusy}
                      onClick={() => handleVerifyMovement(m.id, 'approve')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      ✓ Verify Float
                    </button>
                    <button
                      type="button"
                      disabled={drawerBusy}
                      onClick={() => handleVerifyMovement(m.id, 'reject')}
                      className="rounded-lg border border-rose-300 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Privileged-Only Blind Closeout Variance Audit */}
      {canApproveDrops && drawerAudit.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground space-y-2.5">
          <div>
            <h2 className="text-sm font-bold text-foreground">🔍 Daily Blind Closeout Variance Audit (Manager / Accounts)</h2>
            <p className="text-[11px] text-muted-foreground">
              Compares Front Desk blind cash count against expected system drawer cash.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[10px] font-bold uppercase text-muted-foreground">
                <tr>
                  <th className="px-2.5 py-2">Date</th>
                  <th className="px-2.5 py-2">Opening Float</th>
                  <th className="px-2.5 py-2">Expected Close</th>
                  <th className="px-2.5 py-2">Blind Count</th>
                  <th className="px-2.5 py-2">Variance</th>
                  <th className="px-2.5 py-2">Closed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {drawerAudit.slice(0, 7).map((da) => (
                  <tr key={da.id} className="hover:bg-muted/20">
                    <td className="px-2.5 py-2 font-mono">{da.drawerDate}</td>
                    <td className="px-2.5 py-2 font-mono">₹{da.openingFloat.toLocaleString('en-IN')}</td>
                    <td className="px-2.5 py-2 font-mono">{da.expectedClosingCash != null ? `₹${da.expectedClosingCash.toLocaleString('en-IN')}` : '—'}</td>
                    <td className="px-2.5 py-2 font-mono">{da.closingCountedCash != null ? `₹${da.closingCountedCash.toLocaleString('en-IN')}` : 'Open'}</td>
                    <td className={`px-2.5 py-2 font-mono font-bold ${
                      da.varianceAmount == null ? 'text-muted-foreground' : Math.abs(da.varianceAmount) < 1 ? 'text-emerald-600' : 'text-rose-600'
                    }`}>
                      {da.varianceAmount == null ? '—' : `${da.varianceAmount >= 0 ? '+' : ''}₹${da.varianceAmount.toLocaleString('en-IN')}`}
                    </td>
                    <td className="px-2.5 py-2 text-muted-foreground">{da.closedByName || da.openedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2-Step Shift Cash Drop & Bank Remittance Queue */}
      {deposits.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs text-card-foreground space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <span>🏦</span> Cash Drops &amp; Bank Remittances
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Front desk submits shift cash drops; Manager / Accounts verifies before deducting Cash Drawer and posting to Bank GL.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDropError(null);
                setIsCashDropOpen(true);
              }}
              className="rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
            >
              + New Cash Drop
            </button>
          </div>
          <div className="divide-y divide-border text-xs">
            {deposits.slice(0, 8).map((d) => (
              <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-foreground">₹{d.amount.toLocaleString('en-IN')}</span>
                    <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-bold text-foreground">
                      {d.destination === 'OWNER_SAFE' ? 'Owner Safe' : 'Hotel Bank Account'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        d.status === 'DEPOSITED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : d.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {d.status === 'PENDING_APPROVAL' ? 'Pending Verification' : d.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Submitted by {d.submittedByName} · {d.depositDate}
                    {d.reference ? ` · Ref: ${d.reference}` : ''}
                    {d.approvedByName ? ` · Verified by ${d.approvedByName}` : ''}
                  </p>
                </div>
                {d.status === 'PENDING_APPROVAL' && canApproveDrops && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={dropSaving}
                      onClick={() => handleVerifyDrop(d.id, 'approve')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      ✓ Verify &amp; Bank
                    </button>
                    <button
                      type="button"
                      disabled={dropSaving}
                      onClick={() => handleVerifyDrop(d.id, 'reject')}
                      className="rounded-lg border border-rose-300 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border bg-card p-3.5 shadow-xs text-card-foreground">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            placeholder="Search by voucher #, payee vendor, invoice ref or notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[280px]">
          <span className="text-xs font-semibold text-muted-foreground shrink-0">Category:</span>
          <div className="flex-1 min-w-0">
            <CustomDropdown
              size="sm"
              options={categoryFilterOptions}
              value={selectedCategory}
              onChange={setSelectedCategory}
            />
          </div>
        </div>
      </div>

      {/* Expenses Table / Mobile Cards */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs text-card-foreground">
        {/* Mobile Cards View */}
        <div className="divide-y divide-border md:hidden">
          {filteredExpenses.map((e) => {
            const meta = getCategoryMeta(e.category);
            return (
              <div key={e.id} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-foreground">{e.voucherNumber}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(e.expenseDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-foreground">{e.paidTo}</p>
                    {e.notes && <p className="text-[11px] text-muted-foreground italic">{e.notes}</p>}
                  </div>
                  <span className="shrink-0 font-mono text-sm font-black text-foreground">
                    ₹{e.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${meta.badge}`}>
                    <span>{meta.icon}</span>
                    <span>{meta.label}</span>
                  </span>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    <span className="rounded bg-muted px-2 py-0.5 font-bold text-foreground">
                      {e.paymentMode.replace('_', ' ')}
                    </span>
                    <span>by {e.loggedBy}</span>
                  </div>
                </div>
                {canApproveDrops && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
                    <button
                      type="button"
                      onClick={() => {
                        setVoucherErr(null);
                        setEditingVoucher({
                          id: e.id,
                          voucherNumber: e.voucherNumber,
                          category: e.category,
                          amount: String(e.amount),
                          paymentMode: e.paymentMode,
                          paidTo: e.paidTo,
                          invoiceRef: e.invoiceRef || '',
                          notes: e.notes || '',
                          expenseDate: String(e.expenseDate).slice(0, 10),
                        });
                      }}
                      className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                    >
                      ✏️ Edit
                    </button>
                    <button
                      type="button"
                      disabled={voucherBusy}
                      onClick={() => handleDeleteVoucher(e)}
                      className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                    >
                      🗑️ Reverse
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {filteredExpenses.length === 0 && (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No petty cash expense vouchers match your search or filters.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Voucher #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Payee / Vendor</th>
                <th className="px-4 py-3">Invoice Ref</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3 text-right">Amount (₹)</th>
                <th className="px-4 py-3">Logged By</th>
                {canApproveDrops && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filteredExpenses.map((e) => {
                const meta = getCategoryMeta(e.category);
                return (
                  <tr key={e.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-white">
                      {e.voucherNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {new Date(e.expenseDate).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badge}`}>
                        <span>{meta.icon}</span>
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {e.paidTo}
                      {e.notes && <p className="text-[11px] text-slate-500 mt-0.5 italic">{e.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-500 font-mono">
                      {e.invoiceRef || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {e.paymentMode.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-950 dark:text-white">
                      ₹{e.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-[11px]">
                      {e.loggedBy}
                    </td>
                    {canApproveDrops && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setVoucherErr(null);
                              setEditingVoucher({
                                id: e.id,
                                voucherNumber: e.voucherNumber,
                                category: e.category,
                                amount: String(e.amount),
                                paymentMode: e.paymentMode,
                                paidTo: e.paidTo,
                                invoiceRef: e.invoiceRef || '',
                                notes: e.notes || '',
                                expenseDate: String(e.expenseDate).slice(0, 10),
                              });
                            }}
                            className="rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                            title={`Edit voucher ${e.voucherNumber}`}
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            disabled={voucherBusy}
                            onClick={() => handleDeleteVoucher(e)}
                            className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                            title={`Cancel & reverse voucher ${e.voucherNumber}`}
                          >
                            🗑️ Reverse
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredExpenses.length === 0 && (
                <tr>
                  <td colSpan={canApproveDrops ? 9 : 8} className="py-12 text-center text-xs text-slate-500">
                    No petty cash expense vouchers match your search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Expense Voucher Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <span>🧾</span> Log Front Desk Expense Voucher
              </h2>
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setIsQuickAddVendor(false);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {error}
              </div>
            )}

            <form onSubmit={handleCreateExpense} className="mt-4 space-y-4">
              {/* Quick-Fill Recurring Expense Item */}
              <div className="rounded-xl border border-teal-500/20 bg-teal-50/40 p-3 dark:bg-teal-950/20">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-extrabold text-teal-900 dark:text-teal-300">
                    ⚡ Quick-Fill Recurring Expense Item
                  </label>
                  {selectedCommonItemId && (
                    <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 bg-teal-100 dark:bg-teal-900/60 px-2 py-0.5 rounded-full">
                      ✓ Auto-Filled
                    </span>
                  )}
                </div>
                <CustomDropdown
                  placeholder="Choose common expense (Diesel, Milk, Paper rolls...)"
                  options={commonExpenseOptions}
                  value={selectedCommonItemId}
                  onChange={handleSelectCommonExpense}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Expense Category *
                </label>
                <CustomDropdown
                  options={categorySelectOptions}
                  value={formCategory}
                  onChange={setFormCategory}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Amount (₹ INR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    data-validate="gt0"
                    placeholder="e.g. 2400"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Disbursed From *
                  </label>
                  <CustomDropdown
                    options={paymentModeOptions}
                    value={formPaymentMode}
                    onChange={setFormPaymentMode}
                  />
                </div>
              </div>

              {/* Vendor Selector with Quick Add */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Paid To / Vendor Name *
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsQuickAddVendor(!isQuickAddVendor)}
                    className="text-[11px] font-bold text-teal-600 hover:text-teal-700 dark:text-teal-400 cursor-pointer"
                  >
                    {isQuickAddVendor ? '✕ Select from list' : '+ Quick Add New Vendor'}
                  </button>
                </div>

                {isQuickAddVendor ? (
                  <div className="mt-2 p-3 rounded-xl border border-teal-500/30 bg-teal-50/50 dark:bg-slate-950 space-y-2">
                    <p className="text-[11px] font-bold text-teal-800 dark:text-teal-300">
                      Register Vendor to Approved List:
                    </p>
                    <input
                      type="text"
                      placeholder="Vendor Legal / Trade Name (e.g. Bharat Petroleum)"
                      value={newVendorName}
                      onChange={(e) => setNewVendorName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="min-w-0">
                        <input
                          type="tel"
                          data-error-managed="true"
                          aria-invalid={Boolean(newVendorPhone.trim() && validatePhone(newVendorPhone, false))}
                          placeholder="Phone (e.g. +91 98210 11223)"
                          value={newVendorPhone}
                          onChange={(e) => setNewVendorPhone(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                        <FieldError message={newVendorPhone.trim() ? validatePhone(newVendorPhone, false) : null} />
                      </div>
                      <div className="min-w-0">
                        <input
                          type="text"
                          maxLength={15}
                          data-error-managed="true"
                          aria-invalid={Boolean(newVendorGstin.trim() && validateGstin(newVendorGstin, false))}
                          placeholder="GSTIN (Optional)"
                          value={newVendorGstin}
                          onChange={(e) => setNewVendorGstin(e.target.value.toUpperCase())}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                        <FieldError message={newVendorGstin.trim() ? validateGstin(newVendorGstin, false) : null} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickAddVendor}
                      className="w-full rounded-lg bg-primary py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
                    >
                      Save &amp; Select Vendor
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5 mt-1.5">
                    <input
                      type="text"
                      list="approved-vendors-list"
                      required
                      placeholder="Type vendor or select from approved list…"
                      value={formPaidTo}
                      onChange={(e) => setFormPaidTo(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                    />
                    <datalist id="approved-vendors-list">
                      {vendors.map((v) => (
                        <option key={v.id} value={v.name}>
                          {v.category} {v.phone ? `(${v.phone})` : ''}
                        </option>
                      ))}
                    </datalist>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Vendor Bill / Memo # (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. BPCL-94821 or MEMO-04"
                  value={formInvoiceRef}
                  onChange={(e) => setFormInvoiceRef(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Notes / Item Description (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. 30L Diesel for backup GenSet during evening load shedding"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {/* Option to save as recurring expense item */}
              <div className="rounded-xl border border-dashed border-teal-300 dark:border-teal-800/60 p-3 bg-teal-50/30 dark:bg-teal-950/20 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={saveAsCommonItem}
                    onChange={(e) => setSaveAsCommonItem(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Save this as a Common Recurring Expense template</span>
                </label>
                {saveAsCommonItem && (
                  <input
                    type="text"
                    placeholder="Template Item Name (e.g. GenSet Diesel 40L, Morning Bread Tray)"
                    value={commonItemName}
                    onChange={(e) => setCommonItemName(e.target.value)}
                    className="w-full rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-teal-700 dark:bg-slate-950 dark:text-white"
                  />
                )}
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
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Logging…' : 'Save & Deduct Cash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Shift Handover Cash Sheet Modal */}
      {isShiftHandoverOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                🖨️ Daily Shift Cash Drawer Handover Sheet
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  Print Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setIsShiftHandoverOpen(false)}
                  className="text-slate-400 hover:text-slate-600 text-lg font-bold"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Print Area */}
            <div className="mt-4 p-4 border border-slate-200 rounded-xl space-y-4 text-xs font-mono">
              <div className="text-center border-b pb-2">
                <h3 className="font-bold text-sm uppercase">Hotel Front Desk Cash Reconciliation</h3>
                <p className="text-slate-500">Date: {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
              </div>

              {!isFrontDesk && (
                <div className="space-y-1.5">
                  <div className="flex justify-between font-semibold">
                    <span>Opening Cash Float + Approved Top-Ups:</span>
                    <span>+ ₹{((summary.today.openingFloat ?? 0) + (summary.today.floatAddedToday ?? 0)).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Total Cash Collected from Guests:</span>
                    <span>+ ₹{summary.today.totalCashIn.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-rose-600">
                    <span>Less Guest Cash Refunds Returned Today:</span>
                    <span>- ₹{(summary.today.guestCashRefundsToday ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-rose-600">
                    <span>Less Petty Cash Drawer Payouts Today:</span>
                    <span>- ₹{summary.today.totalCashOut.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-indigo-600">
                    <span>Less Verified Bank / Safe Deposits Today:</span>
                    <span>- ₹{(summary.today.totalDepositedToday ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="border-t pt-1 flex justify-between font-black text-sm">
                    <span>NET PHYSICAL CASH IN DRAWER:</span>
                    <span className="text-emerald-600">₹{summary.today.netDrawerCash.toFixed(2)}</span>
                  </div>
                </div>
              )}
              {isFrontDesk && (
                <div className="space-y-1.5">
                  <div className="flex justify-between font-semibold">
                    <span>Declared Opening Cash Float + Top-Ups:</span>
                    <span>₹{((summary.today.openingFloat ?? 0) + (summary.today.floatAddedToday ?? 0)).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-rose-600">
                    <span>Guest Cash Refunds Returned Today:</span>
                    <span>₹{(summary.today.guestCashRefundsToday ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-rose-600">
                    <span>Shift Petty Cash Payouts Today:</span>
                    <span>₹{summary.today.totalCashOut.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-600">
                    <span>Pending Cash Drops (Awaiting Manager):</span>
                    <span>₹{(summary.today.pendingDropsAmount ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-emerald-600">
                    <span>Verified Bank / Safe Drops Today:</span>
                    <span>₹{(summary.today.totalDepositedToday ?? 0).toFixed(2)}</span>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t">
                <h4 className="font-bold mb-2">Today&apos;s Disbursed Vouchers:</h4>
                <div className="space-y-1">
                  {expenses.filter(e => e.paymentMode === 'CASH_DRAWER' && e.expenseDate === new Date().toISOString().slice(0, 10)).map(e => (
                    <div key={e.id} className="flex justify-between text-[11px]">
                      <span>{e.voucherNumber} ({e.paidTo} - {getCategoryMeta(e.category).label})</span>
                      <span>₹{e.amount.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-8 grid grid-cols-2 gap-8 text-center text-[11px] border-t">
                <div>
                  <p className="border-b border-slate-300 pb-8"></p>
                  <p className="mt-1 font-bold">Relieving Staff Signature</p>
                </div>
                <div>
                  <p className="border-b border-slate-300 pb-8"></p>
                  <p className="mt-1 font-bold">Incoming Staff Signature (Cash Received)</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* 2-Step Shift Cash Drop / Bank Deposit Modal */}
      {isCashDropOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                🏦 {isFrontDesk ? 'Submit Shift Cash Drop' : 'Deposit Counter Cash to Bank'}
              </h2>
              <button
                type="button"
                onClick={() => setIsCashDropOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {isFrontDesk
                ? 'Seal shift cash in a remittance envelope. Your drawer and General Ledger update once Manager or Accounts verifies receipt.'
                : 'Moves physical cash out of Front Desk Cash Drawer (1010) into Bank Account (1020) or Owner Safe (3010).'}
            </p>
            {dropError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {dropError}
              </div>
            )}
            <form onSubmit={handleSubmitCashDrop} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Cash Amount (₹ INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  data-validate="gt0"
                  required
                  placeholder="e.g. 25000"
                  value={dropAmount}
                  onChange={(e) => setDropAmount(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 font-mono font-bold text-foreground"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Destination</label>
                <CustomDropdown
                  value={dropDestination}
                  onChange={(v) => setDropDestination(v as 'BANK_ACCOUNT' | 'OWNER_SAFE')}
                  options={[
                    { value: 'BANK_ACCOUNT', label: 'Hotel Bank Account (1020)' },
                    { value: 'OWNER_SAFE', label: 'Owner Safe / Cash Vault (3010)' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Deposit Slip / Envelope Ref</label>
                <input
                  type="text"
                  placeholder="e.g. ENV-NIGHT-12 or HDFC-SLIP-401"
                  value={dropRef}
                  onChange={(e) => setDropRef(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Notes</label>
                <input
                  type="text"
                  placeholder="Optional remarks"
                  value={dropNotes}
                  onChange={(e) => setDropNotes(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsCashDropOpen(false)}
                  className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dropSaving}
                  className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {dropSaving
                    ? 'Submitting…'
                    : isFrontDesk
                    ? 'Submit Cash Drop'
                    : 'Verify & Deposit to Bank'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 1: Open Daily Cash Drawer / Set Opening Float */}
      {isOpenDrawerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">🔓 Open Today&apos;s Front Desk Cash Drawer</h2>
              <button type="button" onClick={() => setIsOpenDrawerModal(false)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">
                ✕
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Count physical cash inside the reception drawer at shift start. Fresh Safe / Bank cash added by Front Desk is queued for Manager verification.
            </p>
            {drawerError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {drawerError}
              </div>
            )}
            <form onSubmit={handleOpenDrawer} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Opening Cash Count (₹ INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={openFloatAmt}
                  onChange={(e) => setOpenFloatAmt(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 font-mono font-bold text-foreground"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Source of Opening Cash</label>
                <CustomDropdown
                  value={openFloatSource}
                  onChange={(v) => setOpenFloatSource(v as 'CARRY_FORWARD' | 'OWNER_SAFE' | 'BANK_WITHDRAWAL')}
                  options={[
                    { value: 'CARRY_FORWARD', label: 'Carry-Forward Cash Already in Drawer' },
                    { value: 'OWNER_SAFE', label: 'Fresh Cash from Owner Safe (3010)' },
                    { value: 'BANK_WITHDRAWAL', label: 'Fresh Bank Cash Withdrawal (1020)' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Reference / Notes</label>
                <input
                  type="text"
                  value={openFloatRef}
                  onChange={(e) => setOpenFloatRef(e.target.value)}
                  placeholder="Optional morning shift note"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setIsOpenDrawerModal(false)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={drawerBusy} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {drawerBusy ? 'Opening…' : 'Open Drawer Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Increase Cash in Drawer (Float Top-Up / Change Added) */}
      {isTopUpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">➕ Increase Cash in Drawer (Float Top-Up)</h2>
              <button type="button" onClick={() => setIsTopUpModal(false)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">
                ✕
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Add change notes or petty cash top-up to the reception drawer without inflating Room Revenue.
            </p>
            {drawerError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {drawerError}
              </div>
            )}
            <form onSubmit={handleAddFloatTopUp} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Amount to Add (₹ INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  data-validate="gt0"
                  required
                  placeholder="e.g. 3000"
                  value={topUpAmt}
                  onChange={(e) => setTopUpAmt(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 font-mono font-bold text-foreground"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Cash Source</label>
                <CustomDropdown
                  value={topUpSource}
                  onChange={(v) => setTopUpSource(v as 'OWNER_SAFE' | 'BANK_WITHDRAWAL')}
                  options={[
                    { value: 'OWNER_SAFE', label: 'Owner Safe / Cash Vault (3010)' },
                    { value: 'BANK_WITHDRAWAL', label: 'Hotel Bank Account (1020)' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Slip / Reference</label>
                <input
                  type="text"
                  value={topUpRef}
                  onChange={(e) => setTopUpRef(e.target.value)}
                  placeholder="Optional ATM / safe slip ref"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setIsTopUpModal(false)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={drawerBusy} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {drawerBusy ? 'Submitting…' : isFrontDesk ? 'Request Float Increase' : 'Add Float & Post GL'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Strict Blind Shift Closeout */}
      {isCloseDrawerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                🔒 {isFrontDesk ? 'Blind Shift Cash Closeout' : 'Close & Audit Cash Drawer'}
              </h2>
              <button type="button" onClick={() => setIsCloseDrawerModal(false)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">
                ✕
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {isFrontDesk
                ? 'Count all physical currency remaining in the drawer (after change given back, payouts, and drops). System compares your blind count with sales privately for Manager / Accounts.'
                : `Expected system cash in drawer: ₹${summary.today.netDrawerCash.toLocaleString('en-IN')}. Enter physical cash counted to finalize audit variance.`}
            </p>
            {drawerError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                ⚠️ {drawerError}
              </div>
            )}
            <form onSubmit={handleCloseDrawer} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Physical Cash Counted in Drawer (₹ INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="e.g. 12450"
                  value={countedClosingCash}
                  onChange={(e) => setCountedClosingCash(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 font-mono font-bold text-foreground"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Handover / Closing Notes</label>
                <input
                  type="text"
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Optional denomination or handover notes"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setIsCloseDrawerModal(false)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={drawerBusy} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {drawerBusy ? 'Submitting…' : isFrontDesk ? 'Submit Blind Count' : 'Finalize & Audit Closeout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Voucher Modal */}
      {editingVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">
                ✏️ Edit Expense Voucher · <span className="font-mono">{editingVoucher.voucherNumber}</span>
              </h3>
              <button type="button" onClick={() => setEditingVoucher(null)} className="text-muted-foreground font-bold cursor-pointer">✕</button>
            </div>
            {voucherErr && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                {voucherErr}
              </div>
            )}
            <form onSubmit={handleSaveEditVoucher} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Expense Category *</label>
                  <CustomDropdown
                    value={editingVoucher.category}
                    onChange={(v) => setEditingVoucher({ ...editingVoucher, category: v })}
                    options={categories.map((c) => ({ value: c.code, label: `${c.icon} ${c.name}` }))}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editingVoucher.amount}
                    onChange={(e) => setEditingVoucher({ ...editingVoucher, amount: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold text-foreground"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Payee / Vendor Name *</label>
                  <input
                    required
                    value={editingVoucher.paidTo}
                    onChange={(e) => setEditingVoucher({ ...editingVoucher, paidTo: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Disbursed Mode</label>
                  <CustomDropdown
                    value={editingVoucher.paymentMode}
                    onChange={(v) => setEditingVoucher({ ...editingVoucher, paymentMode: v })}
                    options={[
                      { value: 'CASH_DRAWER', label: '💵 Cash Drawer' },
                      { value: 'UPI', label: '📲 Business UPI' },
                      { value: 'BANK_TRANSFER', label: '🏦 Bank Transfer' },
                      { value: 'PETTY_CARD', label: '💳 Petty Card' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Voucher Date *</label>
                  <input
                    type="date"
                    required
                    value={editingVoucher.expenseDate}
                    onChange={(e) => setEditingVoucher({ ...editingVoucher, expenseDate: e.target.value })}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Invoice Ref</label>
                  <input
                    value={editingVoucher.invoiceRef}
                    onChange={(e) => setEditingVoucher({ ...editingVoucher, invoiceRef: e.target.value })}
                    placeholder="Bill / receipt number"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Notes</label>
                <input
                  value={editingVoucher.notes}
                  onChange={(e) => setEditingVoucher({ ...editingVoucher, notes: e.target.value })}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                />
              </div>
              <p className="text-[11px] text-muted-foreground bg-muted/40 rounded-xl px-3 py-2 border border-border">
                Changing the amount, category, date, or payment mode automatically posts a reversal journal entry and records the updated GL posting.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingVoucher(null)} className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={voucherBusy} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer">
                  {voucherBusy ? 'Saving…' : 'Save Voucher Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
