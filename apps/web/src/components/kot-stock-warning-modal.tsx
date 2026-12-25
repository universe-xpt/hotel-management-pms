'use client';

import { useEffect } from 'react';

export interface KotStockWarningItem {
  rawMaterialId: string;
  materialName: string;
  unit: string;
  availableStock: number;
  requiredQty: number;
  shortfallQty: number;
  dishesAffected: string[];
  status: 'OUT_OF_STOCK' | 'INSUFFICIENT' | 'LOW_AFTER_ORDER';
}

export function KotStockWarningModal({
  open,
  warnings,
  pendingActionLabel = 'Order & Fire KOT Anyway',
  isSubmitting = false,
  onCancel,
  onProceed,
}: {
  open: boolean;
  warnings: KotStockWarningItem[];
  pendingActionLabel?: string;
  isSubmitting?: boolean;
  onCancel: () => void;
  onProceed: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open || warnings.length === 0) return null;

  const hasHardShortage = warnings.some(
    (w) => w.status === 'OUT_OF_STOCK' || w.status === 'INSUFFICIENT',
  );

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kot-stock-warning-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/30 bg-card p-6 shadow-2xl text-card-foreground">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl ${
                hasHardShortage
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              ⚠️
            </span>
            <div>
              <h2
                id="kot-stock-warning-title"
                className="text-base font-black text-foreground"
              >
                {hasHardShortage
                  ? 'Ingredient Shortage Warning Before Ordering'
                  : 'Low Stock Alert After This Order'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Confirm with the kitchen chef whether physical stock is available before punching.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-muted-foreground hover:text-foreground text-lg font-bold p-1 cursor-pointer"
            aria-label="Close warning dialog"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 max-h-64 overflow-y-auto space-y-2.5 pr-1">
          {warnings.map((w) => {
            const isOut = w.status === 'OUT_OF_STOCK';
            const isShort = w.status === 'INSUFFICIENT';
            return (
              <div
                key={w.rawMaterialId}
                className={`rounded-xl border p-3 text-xs ${
                  isOut || isShort
                    ? 'border-rose-500/30 bg-rose-500/10'
                    : 'border-amber-500/30 bg-amber-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">{w.materialName}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                      isOut
                        ? 'bg-rose-600 text-white'
                        : isShort
                          ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {isOut
                      ? 'Out of Stock in Store'
                      : isShort
                        ? `Short by ${w.shortfallQty} ${w.unit}`
                        : 'Low After Order'}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                  <span>
                    Store Stock:{' '}
                    <strong className="font-mono text-foreground">
                      {w.availableStock} {w.unit}
                    </strong>
                  </span>
                  <span>
                    Order Needs:{' '}
                    <strong className="font-mono text-foreground">
                      {w.requiredQty} {w.unit}
                    </strong>
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-muted-foreground">
                  Used in: <span className="font-semibold text-foreground">{w.dishesAffected.join(', ')}</span>
                </p>
              </div>
            );
          })}
        </div>

        <p className="mt-3 rounded-xl bg-muted/50 border border-border px-3 py-2 text-[11px] text-muted-foreground">
          If you proceed, the KOT will still be punched and the store ledger will record the exact
          usage/shortage so the manager can log the supplier GRN at day close.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-foreground hover:bg-muted/50 cursor-pointer"
          >
            Go Back &amp; Edit Order
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onProceed}
            className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? 'Punching KOT…' : pendingActionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
