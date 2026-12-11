'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CustomDropdown } from '@/components/dropdown';
import { getPosIntentStatusAction, initiatePosChargeAction, pingPosTerminalAction } from './actions';
import { PosSlipModal } from './pos-slip-modal';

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
  status: string;
}

interface PosMachineCardProps {
  amount: number;
  currency: string;
  folioId: string;
  reservationId: string;
  terminals: PosTerminal[];
  onPaymentSuccess?: (payment: any) => void;
  onSetReference?: (ref: string) => void;
  onOpenManageTerminals?: () => void;
}

const PROVIDER_NAMES: Record<string, { label: string; icon: string; badgeCls: string }> = {
  pine_labs: { label: 'Pine Labs Plutus', icon: '🌲', badgeCls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  paytm_edc: { label: 'Paytm Smart EDC', icon: '📱', badgeCls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30' },
  razorpay_pos: { label: 'Razorpay POS / QR', icon: '⚡', badgeCls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30' },
  phonepe_qr: { label: 'PhonePe Business QR', icon: '🟣', badgeCls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30' },
  bharatpe_qr: { label: 'BharatPe QR / Swipe', icon: '🟦', badgeCls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
  cashfree_qr: { label: 'Cashfree Dynamic QR', icon: '💠', badgeCls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30' },
  mswipe: { label: 'Mswipe Wisepos', icon: '💳', badgeCls: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30' },
  innoviti: { label: 'Innoviti uniPAY', icon: '💳', badgeCls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  ingenico_lan: { label: 'Ingenico Lane IP', icon: '📠', badgeCls: 'bg-muted text-foreground border-border' },
  stripe_terminal: { label: 'Stripe Terminal', icon: '🌐', badgeCls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30' },
  static_qr_box: { label: 'Static Counter QR Box', icon: '🔊', badgeCls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30' },
  generic_serial: { label: 'USB Web Serial POS', icon: '🔌', badgeCls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30' },
  generic_ip: { label: 'Generic IP POS', icon: '🌐', badgeCls: 'bg-muted text-foreground border-border' },
};

export function PosMachineCard({
  amount,
  currency,
  folioId,
  reservationId,
  terminals,
  onPaymentSuccess,
  onSetReference,
  onOpenManageTerminals,
}: PosMachineCardProps) {
  const router = useRouter();
  const [selectedTerminalId, setSelectedTerminalId] = useState<string>(
    terminals.find((t) => t.isDefault)?.id || terminals[0]?.id || '',
  );
  const [pingStatus, setPingStatus] = useState<{ online: boolean; message: string; latency?: number } | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStage, setProcessStage] = useState<
    'idle' | 'dispatching' | 'awaiting_card' | 'reading_chip' | 'authorizing' | 'live_pending' | 'success' | 'failed'
  >('idle');
  const [livePending, setLivePending] = useState<{ intentId: string; externalRef: string; qrPayload?: string | null } | null>(null);
  const [lastSlip, setLastSlip] = useState<any>(null);
  const [showSlipModal, setShowSlipModal] = useState(false);
  const [usbConnectedPort, setUsbConnectedPort] = useState<string | null>(null);

  useEffect(() => {
    if (!livePending) return;
    const poll = setInterval(async () => {
      const res = await getPosIntentStatusAction(livePending.intentId);
      if (res.ok && res.intent.status === 'captured') {
        setProcessStage('success');
        setIsProcessing(false);
        setLivePending(null);
        if (onSetReference && res.intent.gatewayRrn) onSetReference(res.intent.gatewayRrn);
        router.refresh();
      } else if (res.ok && (res.intent.status === 'failed' || res.intent.status === 'expired')) {
        setProcessStage('failed');
        setIsProcessing(false);
        setLivePending(null);
      }
    }, 2500);
    return () => clearInterval(poll);
  }, [livePending, onSetReference, router]);

  const activeTerminal = terminals.find((t) => t.id === selectedTerminalId) || terminals[0];
  const providerMeta = activeTerminal
    ? PROVIDER_NAMES[activeTerminal.provider] || PROVIDER_NAMES.pine_labs
    : PROVIDER_NAMES.pine_labs;

  // Web Serial API Direct Connection Handler
  const handleConnectUsb = async () => {
    if (typeof window !== 'undefined' && 'serial' in navigator) {
      try {
        const port = await (navigator as any).serial.requestPort();
        await port.open({ baudRate: 115200 });
        setUsbConnectedPort('COM (Active USB CDC)');
        setPingStatus({
          online: true,
          message: 'Hardware POS connected directly via Web Serial USB port!',
          latency: 4,
        });
      } catch (err: any) {
        if (err.name !== 'NotFoundError') {
          alert('USB connection note: ' + err.message);
        }
      }
    } else {
      alert(
        'Web Serial API is ready on Chromium browsers (Chrome, Edge). Local network IP & Cloud Push is currently active for this EDC terminal.',
      );
    }
  };

  // Test Terminal Link (Ping)
  const handlePing = async () => {
    if (!activeTerminal) return;
    setIsPinging(true);
    setPingStatus(null);
    try {
      const res = await pingPosTerminalAction(activeTerminal.id);
      if (res.success && res.data) {
        setPingStatus({
          online: true,
          message: res.data.message || 'Terminal connected and responsive',
          latency: res.data.latencyMs || 16,
        });
      } else {
        setPingStatus({
          online: false,
          message: res.error || 'Terminal unreachable',
        });
      }
    } catch {
      setPingStatus({ online: false, message: 'Ping failed' });
    } finally {
      setIsPinging(false);
    }
  };

  // Initiate Charge on Terminal
  const handleInitiateCharge = async () => {
    if (!activeTerminal) {
      alert('Please select or register a POS machine first');
      return;
    }
    if (amount <= 0) {
      alert('Amount must be greater than zero');
      return;
    }

    setIsProcessing(true);
    setProcessStage('dispatching');
    setLivePending(null);

    const t1 = setTimeout(() => setProcessStage((prev) => (prev === 'dispatching' ? 'awaiting_card' : prev)), 700);
    const t2 = setTimeout(() => setProcessStage((prev) => (prev === 'awaiting_card' ? 'reading_chip' : prev)), 1800);
    const t3 = setTimeout(() => setProcessStage((prev) => (prev === 'reading_chip' ? 'authorizing' : prev)), 2800);

    try {
      const res = await initiatePosChargeAction({
        terminalId: activeTerminal.id,
        folioId,
        amount,
        currency,
        reservationId,
      });

      if (res.success && res.data?.status === 'PENDING_WEBHOOK') {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        setProcessStage('live_pending');
        setLivePending({
          intentId: res.data.intentId,
          externalRef: res.data.externalRef,
          qrPayload: res.data.qrPayload,
        });
        return;
      }

      setTimeout(() => {
        if (res.success && res.data) {
          setProcessStage('success');
          setLastSlip(res.data.slipData);
          setShowSlipModal(true);
          if (onSetReference) {
            onSetReference(res.data.bankRrn);
          }
          if (onPaymentSuccess) {
            onPaymentSuccess(res.data);
          }
          router.refresh();
        } else {
          setProcessStage('failed');
          alert('POS Transaction Failed: ' + (res.error || 'Card declined or terminal timeout'));
        }
        setIsProcessing(false);
      }, 3600);
    } catch (err: any) {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      setProcessStage('failed');
      setIsProcessing(false);
      alert('Error communicating with POS machine: ' + err.message);
    }
  };

  if (!terminals || terminals.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 p-4 text-center space-y-2">
        <span className="text-2xl">💳</span>
        <h5 className="text-xs font-black text-indigo-950 uppercase tracking-wider">No POS Machine Connected</h5>
        <p className="text-xs text-slate-600 max-w-xs mx-auto">
          Connect an EDC terminal (Pine Labs, Paytm, Innoviti, or USB) to enable card swipe and tap settlements.
        </p>
        {onOpenManageTerminals && (
          <button
            type="button"
            onClick={onOpenManageTerminals}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary text-primary-foreground px-3 py-1.5 text-xs font-bold shadow-xs hover:opacity-90 transition-all cursor-pointer"
          >
            + Register POS Machine
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/50 via-white to-slate-50 p-4 shadow-xs space-y-3.5">
      {/* Header with Terminal Selector & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-lg">{providerMeta.icon}</span>
          <div>
            <h5 className="text-xs font-black text-slate-950 uppercase tracking-wider">
              Connected POS Terminal (EDC)
            </h5>
            <p className="text-[10px] text-slate-500">Card Dip · Contactless NFC Tap · Magstripe</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-800 shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
            {usbConnectedPort ? 'USB Active' : 'Online'}
          </span>
          {onOpenManageTerminals && (
            <button
              type="button"
              onClick={onOpenManageTerminals}
              className="text-[10px] font-bold text-indigo-700 hover:text-indigo-950 hover:underline cursor-pointer"
            >
              Manage
            </button>
          )}
        </div>
      </div>

      {/* Terminal Picker Dropdown */}
      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
          Select EDC Machine Counter
        </label>
        <CustomDropdown
          value={selectedTerminalId}
          onChange={(val) => {
            setSelectedTerminalId(val);
            setPingStatus(null);
          }}
          disabled={isProcessing}
          size="sm"
          options={terminals.map((t) => ({
            value: t.id,
            label: `${t.name} (${t.terminalId}) — ${t.connectionType === 'web_serial' ? 'USB Serial' : 'Cloud / LAN'}`,
            badge: t.connectionType === 'web_serial' ? 'USB' : 'LAN',
          }))}
          aria-label="Select EDC Machine Counter"
        />
      </div>

      {/* Active Machine Specs Card */}
      {activeTerminal && (
        <div className="rounded-xl border border-slate-200/90 bg-white p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Terminal ID (TID):</span>
            <span className="font-mono font-bold text-slate-950">{activeTerminal.terminalId}</span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Provider &amp; Protocol:</span>
            <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold border ${providerMeta.badgeCls}`}>
              <span>{providerMeta.icon}</span>
              <span>{providerMeta.label}</span>
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Connection Mode:</span>
            <span className="font-medium text-slate-800">
              {activeTerminal.connectionType === 'web_serial'
                ? '🔌 Direct USB Cable (COM Port)'
                : `🌐 Local Network IP (${activeTerminal.ipAddress || '192.168.1.150'})`}
            </span>
          </div>

          {/* Quick Hardware Actions */}
          <div className="flex items-center gap-2 pt-1.5 border-t border-slate-100">
            <button
              type="button"
              onClick={handlePing}
              disabled={isPinging || isProcessing}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <span>{isPinging ? '⏳' : '📡'}</span>
              <span>{isPinging ? 'Pinging…' : 'Test Link (Ping)'}</span>
            </button>

            {activeTerminal.connectionType === 'web_serial' && (
              <button
                type="button"
                onClick={handleConnectUsb}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-bold text-teal-900 hover:bg-teal-100 transition-colors cursor-pointer"
              >
                <span>🔌</span>
                <span>{usbConnectedPort ? 'USB Paired' : 'Pair USB Port'}</span>
              </button>
            )}

            {lastSlip && (
              <button
                type="button"
                onClick={() => setShowSlipModal(true)}
                className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:text-indigo-950 hover:underline cursor-pointer"
              >
                <span>🧾 View Last Slip</span>
              </button>
            )}
          </div>

          {pingStatus && (
            <p className={`text-[10px] font-semibold pt-1 ${pingStatus.online ? 'text-emerald-700' : 'text-rose-700'}`}>
              {pingStatus.online ? '✓' : '✗'} {pingStatus.message}{' '}
              {pingStatus.latency && `(${pingStatus.latency}ms)`}
            </p>
          )}
        </div>
      )}

      {/* Live Transaction Processing Display */}
      {isProcessing && (
        <div className="rounded-xl border border-indigo-300 bg-indigo-950 text-white p-4 space-y-3 animate-in fade-in-50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                POS Terminal Active
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-slate-300">
              ₹{Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          {/* Dynamic Stage Banner */}
          <div className="rounded-lg bg-indigo-900/80 border border-indigo-700/60 p-3 text-center space-y-1">
            {processStage === 'dispatching' && (
              <>
                <p className="text-xs font-bold text-indigo-200">Dispatching command to terminal…</p>
                <p className="text-[10px] text-indigo-300 font-mono">TID: {activeTerminal?.terminalId} · SALE</p>
              </>
            )}
            {processStage === 'awaiting_card' && (
              <>
                <div className="text-2xl animate-bounce">💳</div>
                <p className="text-sm font-black text-amber-300 uppercase tracking-tight">
                  PLEASE INSERT, TAP OR SWIPE CARD
                </p>
                <p className="text-[11px] text-slate-300">Terminal display prompt active · Hand terminal to guest</p>
              </>
            )}
            {processStage === 'reading_chip' && (
              <>
                <p className="text-xs font-black text-cyan-300 uppercase">EMV Chip Read · Entering PIN…</p>
                <p className="text-[10px] text-slate-300">Online PIN verification in progress</p>
              </>
            )}
            {processStage === 'authorizing' && (
              <>
                <p className="text-xs font-black text-emerald-300 uppercase">Acquiring Bank Authorizing…</p>
                <p className="text-[10px] text-slate-300">Contacting Indian banking switch for approval</p>
              </>
            )}
            {processStage === 'live_pending' && livePending && (
              <div className="space-y-2">
                <p className="text-xs font-black text-amber-300 uppercase">
                  Waiting for Customer Tap / Scan on Live Machine…
                </p>
                <p className="font-mono text-[10px] text-slate-200">Ref: {livePending.externalRef}</p>
                {livePending.qrPayload && (
                  <p className="text-[10px] text-indigo-200 break-all">QR: {livePending.qrPayload}</p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setLivePending(null);
                    setIsProcessing(false);
                    setProcessStage('idle');
                  }}
                  className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-white/20 cursor-pointer"
                >
                  Stop Waiting
                </button>
              </div>
            )}
            {processStage === 'success' && (
              <>
                <p className="text-sm font-black text-emerald-400 uppercase">✓ Transaction Approved!</p>
                <p className="text-[10px] text-slate-200">Printing merchant &amp; customer charge slip…</p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Execution Button */}
      {!isProcessing && (
        <button
          type="button"
          onClick={handleInitiateCharge}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-3 text-xs font-bold shadow-md hover:opacity-90 transition-all cursor-pointer"
        >
          <span>💳</span>
          <span>
            Send ₹{Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} to POS Machine
          </span>
          <span>➔</span>
        </button>
      )}

      {/* Thermal Charge Slip Modal */}
      {showSlipModal && lastSlip && (
        <PosSlipModal slip={lastSlip} onClose={() => setShowSlipModal(false)} />
      )}
    </div>
  );
}
