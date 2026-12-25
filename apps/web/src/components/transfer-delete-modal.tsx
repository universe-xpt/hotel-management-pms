'use client';

import { useEffect, useState } from 'react';
import { btnGhostCls, CustomDropdown } from './ui';

export interface TransferItemPreview {
  id: string;
  label: string;
  sub?: string;
}

export interface TransferTargetOption {
  value: string;
  label: string;
}

export function TransferDeleteModal({
  isOpen,
  onClose,
  title,
  entityName,
  itemLabel,
  currentItems,
  targetOptions,
  targetLabel = 'Transfer all items to',
  emptyMessage,
  confirmLabel,
  busy = false,
  error = null,
  onConfirm,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  entityName: string;
  itemLabel: string;
  currentItems: TransferItemPreview[];
  targetOptions: TransferTargetOption[];
  targetLabel?: string;
  emptyMessage?: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (targetValue: string) => Promise<void> | void;
}) {
  const [selectedTarget, setSelectedTarget] = useState(targetOptions[0]?.value ?? '');

  useEffect(() => {
    if (isOpen) {
      setSelectedTarget(targetOptions[0]?.value ?? '');
    }
  }, [isOpen, entityName, targetOptions]);

  if (!isOpen) return null;

  const hasItems = currentItems.length > 0;
  const mustPickTarget = hasItems && targetOptions.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-delete-title"
        className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl text-card-foreground space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 id="transfer-delete-title" className="text-base font-bold text-foreground">{title}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {hasItems
                ? `Found ${currentItems.length} ${itemLabel}${currentItems.length === 1 ? '' : 's'} currently inside "${entityName}". Move them safely before removing.`
                : emptyMessage || `No ${itemLabel}s are linked to "${entityName}". Safe to remove immediately.`}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground font-bold text-base cursor-pointer"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
            ⚠️ {error}
          </div>
        )}

        {hasItems ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-200">
                Current {itemLabel}s in &ldquo;{entityName}&rdquo; ({currentItems.length})
              </p>
              <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5">
                {currentItems.slice(0, 24).map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground"
                    title={item.sub || item.label}
                  >
                    <span>{item.label}</span>
                    {item.sub && <span className="text-[10px] text-muted-foreground">({item.sub})</span>}
                  </span>
                ))}
                {currentItems.length > 24 && (
                  <span className="inline-flex items-center rounded-lg bg-muted px-2 py-1 text-[11px] font-bold text-muted-foreground">
                    +{currentItems.length - 24} more
                  </span>
                )}
              </div>
            </div>

            {targetOptions.length > 0 ? (
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">{targetLabel} *</label>
                <CustomDropdown
                  size="sm"
                  value={selectedTarget}
                  onChange={setSelectedTarget}
                  options={targetOptions}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
                No alternate target exists to move these {itemLabel}s into. Create another one first before deleting &ldquo;{entityName}&rdquo;.
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            {emptyMessage || `0 ${itemLabel}s assigned. Deleting "${entityName}" will not affect any active records.`}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <button type="button" onClick={onClose} className={`${btnGhostCls} px-4 py-2 text-xs`}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || (hasItems && (!mustPickTarget || !selectedTarget))}
            onClick={() => void onConfirm(selectedTarget)}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
          >
            {busy
              ? 'Processing…'
              : confirmLabel ||
                (hasItems ? `Transfer ${currentItems.length} & Delete` : `Delete "${entityName}"`)}
          </button>
        </div>
      </div>
    </div>
  );
}
