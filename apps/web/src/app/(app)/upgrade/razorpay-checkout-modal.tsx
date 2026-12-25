'use client';

import React, { useState } from 'react';
import { btnCls, btnGhostCls } from '@/components/ui';
import type { SaasInvoiceRecord } from './saas-invoice-modal';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

interface RazorpayCheckoutModalProps {
  isOpen: boolean;
  planKey: string;
  planName: string;
  monthlyPrice: number;
  razorpayKeyId: string;
  isRazorpayLive?: boolean;
  assignedInvoice?: SaasInvoiceRecord | null;
  customerName?: string;
  customerEmail?: string;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

function readImageAsCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image (PNG, JPEG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1200;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Could not read the selected image.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

async function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function RazorpayCheckoutModal({
  isOpen,
  planKey,
  planName,
  monthlyPrice,
  isRazorpayLive = false,
  assignedInvoice = null,
  customerName,
  customerEmail,
  onClose,
  onSuccess,
}: RazorpayCheckoutModalProps) {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [payMode, setPayMode] = useState<'online' | 'offline_proof'>(
    assignedInvoice || !isRazorpayLive ? 'offline_proof' : 'online',
  );
  const [offlineMethod, setOfflineMethod] = useState<'offline_upi' | 'offline_bank_transfer' | 'offline_cash' | 'offline_cheque'>('offline_upi');
  const [amountPaid, setAmountPaid] = useState<string>(
    assignedInvoice ? String(assignedInvoice.amount) : '',
  );
  const [referenceNumber, setReferenceNumber] = useState('');
  const [payerNotes, setPayerNotes] = useState('');
  const [proofImageData, setProofImageData] = useState<string | undefined>(undefined);
  const [proofFileName, setProofFileName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const basePrice = billingCycle === 'annual' ? Math.round(monthlyPrice * 10) : monthlyPrice;
  const gstAmount = Math.round(basePrice * 0.18);
  const calculatedOnlineTotal = basePrice + gstAmount;
  const displayAmount = assignedInvoice ? Number(assignedInvoice.amount) : calculatedOnlineTotal;

  const handleOnlinePay = async () => {
    setIsProcessing(true);
    setError(null);
    try {
      const checkoutRes = await fetch('/api/subscription/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planKey, billingCycle }),
      });
      const checkoutData = await checkoutRes.json().catch(() => null);
      if (!checkoutRes.ok) {
        throw new Error(checkoutData?.message || 'Could not initialize payment checkout.');
      }
      if (!checkoutData?.gatewayConfigured || !checkoutData?.razorpayKeyId) {
        setPayMode('offline_proof');
        throw new Error(
          'Online Razorpay checkout is not active on this environment. Please submit your UPI / Bank payment proof below for HQ verification.',
        );
      }

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout SDK. Check your connection or submit UPI payment proof.');
      }

      const rzp = new window.Razorpay({
        key: checkoutData.razorpayKeyId,
        amount: checkoutData.amountInPaise,
        currency: 'INR',
        name: 'Antigravity Hospitality Cloud',
        description: `${planName} (${billingCycle})`,
        order_id: checkoutData.orderId,
        prefill: {
          name: customerName || checkoutData.customer?.name,
          email: customerEmail || checkoutData.customer?.email,
        },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch('/api/subscription/verify-payment', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                planKey,
                billingCycle,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpayOrderId: response.razorpay_order_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json().catch(() => null);
            if (!verifyRes.ok) {
              throw new Error(verifyData?.message || 'Signature verification failed.');
            }
            onSuccess(verifyData?.message);
          } catch (err: any) {
            setError(err?.message || 'Could not verify payment.');
            setIsProcessing(false);
          }
        },
        modal: {
          ondismiss: () => setIsProcessing(false),
        },
      });
      rzp.open();
    } catch (err: any) {
      setError(err?.message || 'Payment initiation failed.');
      setIsProcessing(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amountPaid || displayAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter the valid amount you paid in INR.');
      return;
    }
    if (!referenceNumber.trim() || referenceNumber.trim().length < 3) {
      setError('UTR / UPI Transaction ID / Receipt Reference # is required as payment proof.');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await fetch('/api/subscription/submit-proof', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(assignedInvoice?.id ? { invoiceId: assignedInvoice.id } : { planKey, billingCycle }),
          paymentMethod: offlineMethod,
          amountPaid: parsedAmount,
          referenceNumber: referenceNumber.trim(),
          ...(payerNotes.trim() ? { payerNotes: payerNotes.trim() } : {}),
          ...(proofImageData ? { proofImageData } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || 'Could not submit payment proof.');
      }
      onSuccess(data?.message || 'Payment proof submitted! Platform HQ will verify and mark Paid shortly.');
    } catch (err: any) {
      setError(err?.message || 'Failed to upload payment proof.');
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900 sm:p-7 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-100 text-blue-700 font-bold dark:bg-blue-950 dark:text-blue-400">
              {assignedInvoice ? '🧾' : '💳'}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {assignedInvoice
                  ? `Pay Invoice ${assignedInvoice.invoiceNumber}`
                  : `Subscribe to ${planName.split('(')[0].trim()}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {assignedInvoice
                  ? `Assigned by Platform HQ${assignedInvoice.soldByName ? ` (${assignedInvoice.soldByName})` : ''} · Submit UTR & Screenshot Proof`
                  : 'Verified Online Checkout or Offline UPI / Bank Transfer with Proof'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Mode Tabs (only show Online Checkout tab if live Razorpay gateway is configured) */}
        {isRazorpayLive && !assignedInvoice && (
          <div className="mt-4 flex rounded-xl bg-slate-100 p-1 dark:bg-white/5 text-xs">
            <button
              type="button"
              onClick={() => setPayMode('online')}
              className={`flex-1 rounded-lg py-2 font-bold transition cursor-pointer ${
                payMode === 'online'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              ⚡ Instant Online (Razorpay)
            </button>
            <button
              type="button"
              onClick={() => setPayMode('offline_proof')}
              className={`flex-1 rounded-lg py-2 font-bold transition cursor-pointer ${
                payMode === 'offline_proof'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              📎 Direct UPI / Bank + Proof
            </button>
          </div>
        )}

        {!assignedInvoice && (
          <div className="mt-4 flex rounded-xl bg-slate-100 p-1 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`flex-1 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`flex-1 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                billingCycle === 'annual'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Annual Billing <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400">2 Mo Free</span>
            </button>
          </div>
        )}

        {/* Amount Box */}
        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs dark:border-white/10 dark:bg-white/[0.03]">
          {assignedInvoice ? (
            <div className="flex justify-between items-center font-bold text-sm text-slate-900 dark:text-white">
              <span>Assigned Invoice Amount Due:</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-mono text-base">
                ₹{displayAmount.toLocaleString('en-IN')}
              </span>
            </div>
          ) : (
            <>
              <div className="flex justify-between py-0.5 text-slate-600 dark:text-slate-400">
                <span>Subscription Fee ({billingCycle === 'annual' ? '12 Months' : 'Monthly'}):</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">₹{basePrice.toLocaleString('en-IN')}</span>
              </div>
              {payMode === 'online' && (
                <div className="flex justify-between py-0.5 text-slate-600 dark:text-slate-400">
                  <span>IGST @ 18% (SAC 998314):</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">₹{gstAmount.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900 dark:border-white/10 dark:text-white">
                <span>Total Payable:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-mono text-base">
                  ₹{(payMode === 'online' ? calculatedOnlineTotal : basePrice).toLocaleString('en-IN')}
                </span>
              </div>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-800 dark:bg-rose-950/50 dark:border-rose-900/50 dark:text-rose-200">
            {error}
          </div>
        )}

        {payMode === 'online' && isRazorpayLive && !assignedInvoice ? (
          <div className="mt-5 space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              You will complete payment via verified Razorpay Checkout (UPI, Card, or Netbanking). Your hotel subscription activates automatically once signature verification succeeds.
            </p>
            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
              <button type="button" onClick={onClose} className={btnGhostCls}>
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleOnlinePay}
                className={`${btnCls} font-bold text-xs py-2 px-4 shadow-sm`}
              >
                {isProcessing ? 'Opening Checkout…' : `Pay ₹${calculatedOnlineTotal.toLocaleString('en-IN')} via Razorpay →`}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitProof} className="mt-4 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Payment Mode *</label>
                <select
                  value={offlineMethod}
                  onChange={(e) => setOfflineMethod(e.target.value as any)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                >
                  <option value="offline_upi">Direct UPI (GPay / PhonePe)</option>
                  <option value="offline_bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                  <option value="offline_cash">Cash Paid to Rep</option>
                  <option value="offline_cheque">Cheque / DD</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Amount Paid (₹) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={amountPaid || String(assignedInvoice ? assignedInvoice.amount : basePrice)}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono font-bold text-slate-900 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                UTR / Transaction Reference / Receipt # *
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. 432109876543 or Receipt #104"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-slate-900 dark:border-white/10 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Upload Payment Screenshot / Cash Receipt Proof (Recommended)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const dataUrl = await readImageAsCompressedDataUrl(file);
                    setProofImageData(dataUrl);
                    setProofFileName(file.name);
                  } catch (err: any) {
                    setError(err?.message || 'Could not attach image.');
                  }
                }}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-slate-800 hover:file:bg-slate-200 dark:text-slate-300"
              />
              {proofFileName && (
                <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  ✓ Attached proof: {proofFileName}
                </p>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Notes for Platform HQ (Optional)</label>
              <input
                type="text"
                value={payerNotes}
                onChange={(e) => setPayerNotes(e.target.value)}
                placeholder="e.g. Paid via PhonePe to Saksham's UPI"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-slate-900 dark:border-white/10 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
              <button type="button" onClick={onClose} className={btnGhostCls}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={isProcessing}
                className={`${btnCls} font-bold text-xs py-2 px-4 shadow-sm`}
              >
                {isProcessing ? 'Submitting Proof…' : 'Submit Payment Proof for HQ Approval →'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
