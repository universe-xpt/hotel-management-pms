'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { CustomDropdown } from '@/components/ui';
import {
  getReorderForecastAction,
  createPurchaseOrdersAction,
  receivePurchaseOrderAction,
  cancelPurchaseOrderAction,
} from './actions';

export interface ReorderItemRow {
  rawMaterialId: string;
  name: string;
  category: string;
  unit: string;
  storageLocation: string;
  vendorName: string;
  isPerishable: boolean;
  shelfLifeDays: number | null;
  leadTimeDays: number;
  currentStock: number;
  minimumAlertStock: number;
  parLevel: number;
  reorderPoint: number;
  costPerUnit: number;
  consumedToday: number;
  consumed7d: number;
  consumed14d: number;
  avgDailyUsage: number;
  banquetDemandQty: number;
  banquetEventCount: number;
  housekeepingDemandQty: number;
  scheduledEventDemand: number;
  onOrderQty: number;
  horizonDemand: number;
  targetStockLevel: number;
  netAvailableAfterOrders: number;
  suggestedOrderQty: number;
  estimatedOrderCost: number;
  daysOfStockLeft: number | null;
  urgency: 'CRITICAL' | 'ORDER_TONIGHT' | 'REORDER_SOON' | 'OK';
}

export interface PurchaseOrderRow {
  id: string;
  poNumber: string;
  vendorName: string;
  horizon: string;
  status: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  expectedDeliveryDate: string;
  totalEstimatedCost: number;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    rawMaterialId: string;
    itemName: string;
    unit: string;
    currentStockSnapshot: number;
    suggestedQty: number;
    orderedQty: number;
    receivedQty: number;
    estimatedUnitCost: number;
    actualUnitCost: number | null;
  }>;
}

export function ReorderPurchasingView({
  initialForecast,
  initialPurchaseOrders,
}: {
  initialForecast: { summary: any; items: ReorderItemRow[] } | null;
  initialPurchaseOrders: PurchaseOrderRow[];
}) {
  const router = useRouter();
  const [horizonDays, setHorizonDays] = useState<1 | 7 | 30>(1);
  const [forecast, setForecast] = useState<{ summary: any; items: ReorderItemRow[] }>(
    initialForecast || { summary: {}, items: [] },
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRow[]>(
    initialPurchaseOrders || [],
  );
  const [loadingHorizon, setLoadingHorizon] = useState(false);

  // Filters & Selections
  const [filterMode, setFilterMode] = useState<'need_order' | 'perishable' | 'all'>('need_order');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupByVendor, setGroupByVendor] = useState(true);
  const [customQtys, setCustomQtys] = useState<Record<string, number>>({});
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [creatingPo, setCreatingPo] = useState(false);

  // GRN Receive Modal
  const [receivePo, setReceivePo] = useState<PurchaseOrderRow | null>(null);
  const [receiveLines, setReceiveLines] = useState<
    Record<string, { receiveQty: string; actualUnitCost: string }>
  >({});
  const [grnInvoiceRef, setGrnInvoiceRef] = useState('');
  const [grnNotes, setGrnNotes] = useState('');
  const [grnRecordExpense, setGrnRecordExpense] = useState(true);
  const [grnPayMode, setGrnPayMode] = useState<'BANK_TRANSFER' | 'CASH_DRAWER' | 'UPI' | 'COMPANY_CARD'>('BANK_TRANSFER');
  const [receivingGrn, setReceivingGrn] = useState(false);

  const handleSwitchHorizon = async (nextH: 1 | 7 | 30) => {
    setHorizonDays(nextH);
    setLoadingHorizon(true);
    setFeedback(null);
    const res = await getReorderForecastAction(nextH);
    setLoadingHorizon(false);
    if (res.ok && res.data) {
      setForecast(res.data);
      setCustomQtys({});
      setSelectedIds({});
    } else if (res.error) {
      setFeedback({ type: 'err', text: res.error });
    }
  };

  const getOrderQty = (row: ReorderItemRow) => {
    if (customQtys[row.rawMaterialId] !== undefined) {
      return Math.max(0, customQtys[row.rawMaterialId]);
    }
    return row.suggestedOrderQty;
  };

  const isRowSelected = (row: ReorderItemRow) => {
    if (selectedIds[row.rawMaterialId] !== undefined) return selectedIds[row.rawMaterialId];
    return row.suggestedOrderQty > 0;
  };

  const filteredItems = useMemo(() => {
    return (forecast.items || []).filter((item) => {
      if (filterMode === 'need_order' && item.suggestedOrderQty <= 0 && item.urgency === 'OK') {
        return false;
      }
      if (filterMode === 'perishable' && !item.isPerishable) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.vendorName.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [forecast.items, filterMode, searchQuery]);

  const selectedOrderLines = useMemo(() => {
    return filteredItems
      .filter((row) => isRowSelected(row) && getOrderQty(row) > 0)
      .map((row) => ({
        row,
        qty: getOrderQty(row),
        estCost: Math.round(getOrderQty(row) * row.costPerUnit * 100) / 100,
      }));
  }, [filteredItems, selectedIds, customQtys]);

  const groupedByVendorMap = useMemo(() => {
    const map = new Map<string, ReorderItemRow[]>();
    for (const r of filteredItems) {
      const key = r.vendorName || 'General Market / Open Purchase';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries());
  }, [filteredItems]);

  const handleGeneratePOs = async () => {
    if (selectedOrderLines.length === 0) {
      setFeedback({ type: 'err', text: 'Select at least one SKU with an order quantity > 0.' });
      return;
    }
    setCreatingPo(true);
    setFeedback(null);

    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const horizonTag = horizonDays === 1 ? 'TOMORROW' : horizonDays === 7 ? 'WEEKLY' : 'MONTHLY';

    const res = await createPurchaseOrdersAction({
      horizon: horizonTag,
      expectedDeliveryDate: tomorrow,
      groupByVendor: true,
      notes: `Auto-generated from ${horizonDays}-Day Deterministic Reorder Sheet`,
      items: selectedOrderLines.map(({ row, qty }) => ({
        rawMaterialId: row.rawMaterialId,
        orderedQty: qty,
        suggestedQty: row.suggestedOrderQty,
        estimatedUnitCost: row.costPerUnit,
        vendorName: row.vendorName,
      })),
    });

    setCreatingPo(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Failed to generate Purchase Orders' });
      return;
    }

    setFeedback({
      type: 'ok',
      text: res.message || `Generated ${res.orders?.length || 1} Purchase Order(s)!`,
    });
    // Refresh forecast & page data so Open PO Qty reflects immediately
    const fresh = await getReorderForecastAction(horizonDays);
    if (fresh.ok && fresh.data) setForecast(fresh.data);
    router.refresh();
  };

  const openReceiveModal = (po: PurchaseOrderRow) => {
    setReceivePo(po);
    const lines: Record<string, { receiveQty: string; actualUnitCost: string }> = {};
    for (const it of po.items) {
      const rem = Math.max(0, it.orderedQty - it.receivedQty);
      lines[it.id] = {
        receiveQty: String(rem),
        actualUnitCost: String(it.actualUnitCost ?? it.estimatedUnitCost ?? 0),
      };
    }
    setReceiveLines(lines);
    setGrnInvoiceRef('');
    setGrnNotes('');
  };

  const handleConfirmGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivePo) return;
    setReceivingGrn(true);
    setFeedback(null);

    const itemsPayload = Object.entries(receiveLines)
      .map(([itemId, val]) => ({
        itemId,
        receiveQty: Math.max(0, parseFloat(val.receiveQty) || 0),
        actualUnitCost: parseFloat(val.actualUnitCost) || undefined,
      }))
      .filter((x) => x.receiveQty > 0);

    const res = await receivePurchaseOrderAction(receivePo.id, {
      invoiceRef: grnInvoiceRef.trim() || undefined,
      notes: grnNotes.trim() || undefined,
      recordExpense: grnRecordExpense,
      paymentMode: grnPayMode,
      items: itemsPayload,
    });

    setReceivingGrn(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Failed to record GRN receipt' });
      return;
    }

    setReceivePo(null);
    setFeedback({ type: 'ok', text: res.message || 'Goods received into store stock!' });
    const fresh = await getReorderForecastAction(horizonDays);
    if (fresh.ok && fresh.data) setForecast(fresh.data);
    router.refresh();
  };

  const handleCancelPo = async (po: PurchaseOrderRow) => {
    if (!confirm(`Cancel Purchase Order ${po.poNumber} for ${po.vendorName}?`)) return;
    const res = await cancelPurchaseOrderAction(po.id);
    if (res.ok) {
      setPurchaseOrders((prev) =>
        prev.map((p) => (p.id === po.id ? { ...p, status: 'CANCELLED' } : p)),
      );
      setFeedback({ type: 'ok', text: res.message || 'Purchase Order cancelled.' });
      const fresh = await getReorderForecastAction(horizonDays);
      if (fresh.ok && fresh.data) setForecast(fresh.data);
      router.refresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Could not cancel PO' });
    }
  };

  const handlePrintOrderSheet = () => {
    const win = window.open('', '_blank', 'width=860,height=700');
    if (!win) return;
    const lines = selectedOrderLines.length > 0 ? selectedOrderLines : filteredItems.map((r) => ({ row: r, qty: getOrderQty(r), estCost: Math.round(getOrderQty(r) * r.costPerUnit * 100) / 100 })).filter((x) => x.qty > 0);
    const totalEst = lines.reduce((s, l) => s + l.estCost, 0);
    const title = horizonDays === 1 ? 'Tonight → Tomorrow Morning Market Order Sheet' : horizonDays === 7 ? '7-Day Weekly Replenishment Sheet' : '30-Day Monthly Purchase Plan';
    win.document.write(`
      <html><head><title>${title}</title>
      <style>
        body { font-family: system-ui, sans-serif; padding: 24px; color: #111; }
        h1 { font-size: 18px; margin: 0 0 4px; }
        p { font-size: 12px; color: #555; margin: 0 0 16px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background: #f5f5f5; font-size: 11px; text-transform: uppercase; }
        .num { text-align: right; font-family: monospace; }
      </style></head><body>
      <h1>${title}</h1>
      <p>Generated ${new Date().toLocaleString('en-IN')} · ${lines.length} items · Est. Spend: ₹${totalEst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
      <table>
        <thead><tr><th>SKU / Material</th><th>Vendor</th><th>In Stock</th><th>Avg/Day</th><th>Order Qty</th><th class="num">Est. Cost (₹)</th></tr></thead>
        <tbody>
          ${lines.map(({ row, qty, estCost }) => `<tr>
            <td><strong>${row.name}</strong>${row.isPerishable ? ' (Perishable)' : ''}</td>
            <td>${row.vendorName}</td>
            <td class="num">${row.currentStock} ${row.unit}</td>
            <td class="num">${row.avgDailyUsage} ${row.unit}</td>
            <td class="num"><strong>${qty} ${row.unit}</strong></td>
            <td class="num">₹${estCost.toFixed(2)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      </body></html>
    `);
    win.document.close();
    win.print();
  };

  const urgencyBadge = (u: ReorderItemRow['urgency']) => {
    if (u === 'CRITICAL') {
      return (
        <span className="inline-flex items-center rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
          🚨 CRITICAL
        </span>
      );
    }
    if (u === 'ORDER_TONIGHT') {
      return (
        <span className="inline-flex items-center rounded-md bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
          🌙 ORDER TONIGHT
        </span>
      );
    }
    if (u === 'REORDER_SOON') {
      return (
        <span className="inline-flex items-center rounded-md bg-sky-500/15 border border-sky-500/25 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
          📦 REORDER
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
        ✓ SUFFICIENT
      </span>
    );
  };

  const renderRows = (rows: ReorderItemRow[]) =>
    rows.map((row) => {
      const checked = isRowSelected(row);
      const qty = getOrderQty(row);
      const estCost = Math.round(qty * row.costPerUnit * 100) / 100;
      return (
        <tr key={row.rawMaterialId} className="hover:bg-muted/30 transition-colors">
          <td className="px-3 py-3 text-center">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) =>
                setSelectedIds((prev) => ({ ...prev, [row.rawMaterialId]: e.target.checked }))
              }
              aria-label={`Select ${row.name} for PO`}
              className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
            />
          </td>
          <td className="px-3 py-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-foreground">{row.name}</span>
              {row.isPerishable && (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:text-amber-300">
                  Fresh / Daily
                </span>
              )}
            </div>
            <p className="text-[10.5px] text-muted-foreground mt-0.5">
              {row.vendorName} · Lead {row.leadTimeDays}d · Par {row.parLevel} {row.unit}
            </p>
          </td>
          <td className="px-3 py-3 text-right font-mono">
            <span
              className={`font-bold ${
                row.currentStock <= 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : row.currentStock <= row.minimumAlertStock
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-foreground'
              }`}
            >
              {row.currentStock} {row.unit}
            </span>
            {row.onOrderQty > 0 && (
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                +{row.onOrderQty} on PO
              </p>
            )}
          </td>
          <td className="px-3 py-3 text-right font-mono text-muted-foreground">
            <div>
              {row.avgDailyUsage} {row.unit}/day
            </div>
            {row.scheduledEventDemand > 0 && (
              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                +{row.scheduledEventDemand} event/HK
              </div>
            )}
          </td>
          <td className="px-3 py-3 text-center">
            {row.daysOfStockLeft === null ? (
              <span className="text-[11px] text-muted-foreground">—</span>
            ) : (
              <span
                className={`font-mono font-bold ${
                  row.daysOfStockLeft <= 1.5
                    ? 'text-rose-600 dark:text-rose-400'
                    : row.daysOfStockLeft <= 3
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-foreground'
                }`}
              >
                {row.daysOfStockLeft}d
              </span>
            )}
          </td>
          <td className="px-3 py-3">{urgencyBadge(row.urgency)}</td>
          <td className="px-3 py-3 text-right">
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min="0"
                step="0.1"
                value={qty}
                onChange={(e) =>
                  setCustomQtys((prev) => ({
                    ...prev,
                    [row.rawMaterialId]: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                aria-label={`Order quantity for ${row.name}`}
                className="w-20 rounded-lg border border-border bg-background px-2 py-1 text-right text-xs font-mono font-bold text-foreground focus:border-primary focus:outline-hidden"
              />
              <span className="text-[11px] text-muted-foreground w-10 text-left">{row.unit}</span>
            </div>
          </td>
          <td className="px-3 py-3 text-right font-mono font-bold text-foreground">
            ₹{estCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </td>
        </tr>
      );
    });

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-xs font-bold ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? '✓ ' : '⚠️ '}
          {feedback.text}
        </div>
      )}

      {/* Horizon & Explanation Header */}
      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-black text-foreground flex items-center gap-2">
            <span>🌙</span> Nightly &amp; Weekly Deterministic Purchasing Sheet (No AI)
          </h2>
          <p className="text-xs text-muted-foreground mt-1 max-w-2xl">
            Calculated directly from trailing 14-day kitchen/store consumption (ADU), confirmed Banquet &amp; Housekeeping room turnaround demand, vendor lead times, safety par levels, and pending open Purchase Orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingHorizon}
            onClick={() => handleSwitchHorizon(1)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              horizonDays === 1
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-card border border-border text-foreground hover:bg-muted/50'
            }`}
          >
            🌙 Tonight → Tomorrow
          </button>
          <button
            type="button"
            disabled={loadingHorizon}
            onClick={() => handleSwitchHorizon(7)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              horizonDays === 7
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-card border border-border text-foreground hover:bg-muted/50'
            }`}
          >
            📅 Next 7 Days (Weekly)
          </button>
          <button
            type="button"
            disabled={loadingHorizon}
            onClick={() => handleSwitchHorizon(30)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              horizonDays === 30
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-card border border-border text-foreground hover:bg-muted/50'
            }`}
          >
            🗓️ 30-Day Monthly
          </button>
        </div>
      </div>

      {/* Forecast Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Critical / Order Tonight
          </p>
          <p className="mt-1 text-2xl font-black text-rose-600 dark:text-rose-400">
            {(forecast.summary?.criticalCount || 0) + (forecast.summary?.orderTonightCount || 0)} Items
          </p>
          <p className="text-[10.5px] text-muted-foreground mt-0.5">
            {forecast.summary?.perishablesToOrderCount || 0} daily perishables due
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Selected Order Lines
          </p>
          <p className="mt-1 text-2xl font-black text-foreground">
            {selectedOrderLines.length} SKUs
          </p>
          <p className="text-[10.5px] text-muted-foreground mt-0.5">
            For {horizonDays === 1 ? 'tomorrow morning' : `next ${horizonDays} days`}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Est. Purchase Spend
          </p>
          <p className="mt-1 text-2xl font-mono font-black text-emerald-600 dark:text-emerald-400">
            ₹
            {selectedOrderLines
              .reduce((s, l) => s + l.estCost, 0)
              .toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[10.5px] text-muted-foreground mt-0.5">Based on last unit rate</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Upcoming Turnarounds
          </p>
          <p className="mt-1 text-2xl font-black text-foreground">
            {forecast.summary?.expectedTurnarounds || 0} Rooms
          </p>
          <p className="text-[10.5px] text-muted-foreground mt-0.5">
            Factored into amenity &amp; kitchen demand
          </p>
        </div>
      </div>

      {/* Toolbar & Actions */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('need_order')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              filterMode === 'need_order'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            Need Ordering ({(forecast.items || []).filter((i) => i.suggestedOrderQty > 0 || i.urgency !== 'OK').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('perishable')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              filterMode === 'perishable'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            Daily Perishables
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              filterMode === 'all'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            All SKUs ({forecast.items?.length || 0})
          </button>
          <label className="ml-2 inline-flex items-center gap-1.5 text-xs font-semibold text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={groupByVendor}
              onChange={(e) => setGroupByVendor(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Group by Supplier
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            placeholder="Filter SKU or supplier…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
          />
          <button
            type="button"
            onClick={handlePrintOrderSheet}
            className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted/50 cursor-pointer"
          >
            🖨️ Print Order Slip
          </button>
          <button
            type="button"
            disabled={creatingPo || selectedOrderLines.length === 0}
            onClick={handleGeneratePOs}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {creatingPo
              ? 'Generating POs…'
              : `📦 Create Vendor PO (${selectedOrderLines.length})`}
          </button>
        </div>
      </div>

      {/* Reorder Sheet Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-3 text-center w-10">Order</th>
                <th className="px-3 py-3">Ingredient / Store SKU</th>
                <th className="px-3 py-3 text-right">Current Stock</th>
                <th className="px-3 py-3 text-right">Avg Usage + Demand</th>
                <th className="px-3 py-3 text-center">Runway</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Order Qty</th>
                <th className="px-3 py-3 text-right">Est. Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-muted-foreground">
                    Everything is well stocked for this horizon! Switch to &quot;All SKUs&quot; to inspect par levels.
                  </td>
                </tr>
              ) : groupByVendor ? (
                groupedByVendorMap.map(([vendor, rows]) => (
                  <>
                    <tr key={`grp-${vendor}`} className="bg-muted/30">
                      <td colSpan={8} className="px-3 py-2 text-[11px] font-extrabold text-foreground">
                        🚚 Supplier: {vendor} ({rows.length} item{rows.length > 1 ? 's' : ''})
                      </td>
                    </tr>
                    {renderRows(rows)}
                  </>
                ))
              ) : (
                renderRows(filteredItems)
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Purchase Orders & Goods Receipt (GRN) Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-foreground">
            📋 Purchase Orders &amp; Morning Goods Receipt (GRN)
          </h3>
          <span className="text-xs text-muted-foreground">
            {purchaseOrders.length} recent PO(s)
          </span>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
          {purchaseOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No Purchase Orders generated yet. Select items above and click &quot;Create Vendor PO&quot;.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {purchaseOrders.map((po) => {
                const isOpen = po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED' || po.status === 'DRAFT';
                return (
                  <div key={po.id} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-foreground">
                          {po.poNumber}
                        </span>
                        <span className="text-xs font-bold text-foreground">{po.vendorName}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            po.status === 'RECEIVED'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : po.status === 'CANCELLED'
                                ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {po.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Delivery by {po.expectedDeliveryDate} · {po.items.length} item(s) · Est.{' '}
                        <strong className="font-mono text-foreground">
                          ₹{po.totalEstimatedCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </strong>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {po.items
                          .map((i) => `${i.itemName} (${i.receivedQty}/${i.orderedQty} ${i.unit})`)
                          .join(' · ')}
                      </p>
                    </div>

                    {isOpen && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openReceiveModal(po)}
                          className="rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:opacity-90 cursor-pointer"
                        >
                          ✓ Receive Goods (GRN)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelPo(po)}
                          className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* GRN Receive Modal */}
      {receivePo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl text-card-foreground max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-black text-foreground">
                  📥 Receive Purchase Order (GRN): {receivePo.poNumber}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Supplier: {receivePo.vendorName} — Receiving automatically updates store stock &amp; unit costs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceivePo(null)}
                className="text-muted-foreground hover:text-foreground text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmGrn} className="mt-4 space-y-4">
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {receivePo.items.map((it) => {
                  const val = receiveLines[it.id] || { receiveQty: '0', actualUnitCost: '0' };
                  return (
                    <div
                      key={it.id}
                      className="grid grid-cols-12 items-center gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs"
                    >
                      <div className="col-span-5">
                        <p className="font-bold text-foreground">{it.itemName}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Ordered: {it.orderedQty} {it.unit} · Prev Recv: {it.receivedQty} {it.unit}
                        </p>
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[10px] font-bold text-muted-foreground">
                          Recv Qty ({it.unit})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={val.receiveQty}
                          onChange={(e) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [it.id]: { ...val, receiveQty: e.target.value },
                            }))
                          }
                          className="mt-0.5 w-full rounded-lg border border-border bg-card px-2 py-1 text-xs font-mono font-bold text-foreground"
                        />
                      </div>
                      <div className="col-span-3">
                        <label className="block text-[10px] font-bold text-muted-foreground">
                          Rate (₹/{it.unit})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={val.actualUnitCost}
                          onChange={(e) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [it.id]: { ...val, actualUnitCost: e.target.value },
                            }))
                          }
                          className="mt-0.5 w-full rounded-lg border border-border bg-card px-2 py-1 text-xs font-mono font-bold text-foreground"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-muted-foreground mb-1">
                    Vendor Invoice / Challan #
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. INV-2026-884"
                    value={grnInvoiceRef}
                    onChange={(e) => setGrnInvoiceRef(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-muted-foreground mb-1">
                    Receiving Note
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Quality checked at morning dock"
                    value={grnNotes}
                    onChange={(e) => setGrnNotes(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grnRecordExpense}
                    onChange={(e) => setGrnRecordExpense(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Also record Vendor Expense &amp; GL Accounting Entry (1050 Stores Stock)</span>
                </label>

                {grnRecordExpense && (
                  <div className="max-w-xs">
                    <CustomDropdown
                      size="sm"
                      value={grnPayMode}
                      onChange={(v) => setGrnPayMode(v as any)}
                      options={[
                        { value: 'BANK_TRANSFER', label: 'Bank Transfer / NEFT' },
                        { value: 'UPI', label: 'UPI Payment' },
                        { value: 'CASH_DRAWER', label: 'Front Desk Cash Drawer' },
                        { value: 'COMPANY_CARD', label: 'Company Card' },
                      ]}
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setReceivePo(null)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-muted/50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={receivingGrn}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {receivingGrn ? 'Posting GRN…' : 'Confirm Goods Receipt & Update Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
