'use client';

import { useEffect, useState } from 'react';
import { CustomDropdown } from '@/components/dropdown';
import { btnCls, btnGhostCls, inputCls } from '@/components/ui';
import { createPosTerminalAction, pingPosTerminalAction } from './actions';

interface PosTerminal {
  id: string;
  name: string;
  terminalId: string;
  merchantId?: string;
  provider: string;
  connectionType: string;
  ipAddress?: string;
  port?: number;
  isDefault?: boolean;
  liveMode?: boolean;
  status: string;
}

interface PosTerminalsModalProps {
  terminals: PosTerminal[];
  isOwnerOrManager: boolean;
  reservationId?: string;
  webhookUrl?: string | null;
  onClose: () => void;
}

export function PosTerminalsModal({
  terminals,
  isOwnerOrManager,
  reservationId,
  webhookUrl,
  onClose,
}: PosTerminalsModalProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [pingResults, setPingResults] = useState<Record<string, { online: boolean; message: string; latency?: number }>>({});
  const [pingingId, setPingingId] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handlePing = async (id: string) => {
    setPingingId(id);
    try {
      const res = await pingPosTerminalAction(id);
      if (res.success && res.data) {
        setPingResults((prev) => ({
          ...prev,
          [id]: { online: true, message: res.data.message || 'Connected', latency: res.data.latencyMs },
        }));
      } else {
        setPingResults((prev) => ({
          ...prev,
          [id]: { online: false, message: res.error || 'Unreachable' },
        }));
      }
    } catch {
      setPingResults((prev) => ({
        ...prev,
        [id]: { online: false, message: 'Ping failed' },
      }));
    } finally {
      setPingingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pos-terminals-dialog-title"
        className="relative w-full max-w-2xl rounded-2xl bg-card text-foreground shadow-2xl border border-border overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/40">
          <div className="flex items-center gap-2.5">
            <span className="text-xl" aria-hidden="true">💳</span>
            <div>
              <h3 id="pos-terminals-dialog-title" className="font-display text-base font-black text-foreground">
                POS Machines &amp; QR Boxes
              </h3>
              <p className="text-xs text-muted-foreground">
                Connect EDC machines (Pine Labs, Paytm, Razorpay, Mswipe, Innoviti) &amp; Counter QR / Soundboxes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer text-xs font-bold"
          >
            ✕
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {webhookUrl && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-foreground">Live Property Payment Webhook URL</p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(webhookUrl);
                    setCopiedWebhook(true);
                    setTimeout(() => setCopiedWebhook(false), 2000);
                  }}
                  className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                >
                  {copiedWebhook ? '✓ Copied' : 'Copy URL'}
                </button>
              </div>
              <p className="font-mono text-[11px] text-muted-foreground break-all">{webhookUrl}</p>
              <p className="text-[11px] text-muted-foreground">
                Paste into Razorpay, Paytm, PhonePe, BharatPe, or Pine Labs Cloud dashboard to auto-sync live payments.
              </p>
            </div>
          )}

          {terminals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center space-y-1">
              <p className="text-sm font-bold text-foreground">No POS machines or QR boxes registered yet</p>
              <p className="text-xs text-muted-foreground">Register your reception swipe machine or counter QR box below.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {terminals.map((t) => (
                <div key={t.id} className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-foreground">
                        {t.name}
                        {t.isDefault && (
                          <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                            Primary
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">
                        TID: {t.terminalId} · {t.provider} · {t.connectionType}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={pingingId === t.id}
                      onClick={() => void handlePing(t.id)}
                      className={`${btnGhostCls} min-h-[34px] px-3 py-1 text-xs`}
                    >
                      {pingingId === t.id ? 'Pinging…' : 'Test Connection'}
                    </button>
                  </div>
                  {pingResults[t.id] && (
                    <p
                      className={`text-xs font-semibold ${
                        pingResults[t.id].online ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {pingResults[t.id].message}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {isOwnerOrManager && !showAddForm && (
            <button type="button" onClick={() => setShowAddForm(true)} className={`${btnCls} w-full`}>
              + Register New POS Machine / QR Box
            </button>
          )}

          {showAddForm && (
            <form action={createPosTerminalAction} className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
              <input type="hidden" name="reservationId" value={reservationId ?? ''} />

              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                  Register Device / QR Box
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs text-muted-foreground hover:text-foreground font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-foreground">
                  Counter / Device Name *
                  <input name="name" required placeholder="e.g. Reception QR Box / Pine Labs" className={`${inputCls} mt-1`} />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Terminal ID (TID) *
                  <input name="terminalId" required placeholder="e.g. TID-FD-02" className={`${inputCls} mt-1 uppercase font-mono`} />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Merchant ID (MID)
                  <input name="merchantId" placeholder="e.g. MID-HDFC-9912" className={`${inputCls} mt-1 uppercase font-mono`} />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">Provider / Brand</label>
                  <CustomDropdown
                    name="provider"
                    defaultValue="pine_labs"
                    size="sm"
                    options={[
                      { value: 'pine_labs', label: 'Pine Labs Plutus' },
                      { value: 'paytm_edc', label: 'Paytm Smart EDC / QR' },
                      { value: 'razorpay_pos', label: 'Razorpay POS / Dynamic QR' },
                      { value: 'phonepe_qr', label: 'PhonePe Business QR / Soundbox' },
                      { value: 'bharatpe_qr', label: 'BharatPe QR Box' },
                      { value: 'cashfree_qr', label: 'Cashfree Dynamic QR' },
                      { value: 'mswipe', label: 'Mswipe EDC' },
                      { value: 'innoviti', label: 'Innoviti uniPAY' },
                      { value: 'ingenico_lan', label: 'Ingenico Lane IP' },
                      { value: 'static_qr_box', label: 'Standalone Counter QR Box' },
                      { value: 'generic_serial', label: 'USB Web Serial POS' },
                    ]}
                    aria-label="Hardware Provider"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">Integration Mode</label>
                  <CustomDropdown
                    name="connectionType"
                    defaultValue="cloud_lan"
                    size="sm"
                    options={[
                      { value: 'cloud_lan', label: 'Cloud / LAN Push API' },
                      { value: 'aggregator_qr', label: 'Payment Aggregator Dynamic QR' },
                      { value: 'webhook_only', label: 'Webhook-Only QR Box' },
                      { value: 'local_ip', label: 'Local Static IP' },
                      { value: 'web_serial', label: 'Direct USB Web Serial' },
                      { value: 'standalone', label: 'Standalone Manual Slip' },
                    ]}
                    aria-label="Connection Mode"
                  />
                </div>

                <label className="block text-xs font-semibold text-foreground">
                  API / Merchant Key (Optional, Encrypted)
                  <input name="apiKey" type="password" placeholder="Optional for Live Cloud Push" className={`${inputCls} mt-1`} />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer pt-1">
                <input name="isDefault" type="checkbox" className="h-4 w-4 accent-primary rounded" />
                <span>Set as default terminal for this property</span>
              </label>

              <button type="submit" className={`${btnCls} w-full`}>
                Save Machine / QR Box
              </button>
            </form>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-border bg-muted/30 px-5 py-3">
          <button type="button" onClick={onClose} className={btnGhostCls}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
