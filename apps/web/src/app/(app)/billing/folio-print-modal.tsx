'use client';

import React, { useState, useEffect } from 'react';
import type { FolioData } from './folio-view';
import { formatStayDates, formatDateTime } from '@/lib/format';
import { sendEscPosToPrinter } from '@/lib/escpos-printer';
import { PrintModalPortal } from '@/components/print-modal-portal';

interface FolioPrintModalProps {
  folioData: FolioData;
  currency: string;
  onClose: () => void;
  selectedInvoice?: FolioData['folio']['invoices'][number] | null;
}

export function FolioPrintModal({
  folioData,
  currency,
  onClose,
  selectedInvoice,
}: FolioPrintModalProps) {
  // Default to industry-standard A4 Tax Invoice / Folio with 1-click toggle to 80mm / 58mm thermal rolls
  const [printFormat, setPrintFormat] = useState<'a4' | '80mm' | '58mm'>('a4');
  const [isStreamingEscPos, setIsStreamingEscPos] = useState(false);
  const [directPrintMsg, setDirectPrintMsg] = useState<string | null>(null);

  const { property, reservation, folio } = folioData;
  const hotelName = property?.name || 'Hotel Property';
  const hotelGstin = selectedInvoice?.hotelGstin || property?.gstin || null;
  const invoiceNumber = selectedInvoice?.invoiceNumber || `FOL-${folio.id.slice(0, 8).toUpperCase()}`;
  const isTaxInvoice = Boolean(selectedInvoice);

  const cgstTotal =
    selectedInvoice?.cgstAmount ??
    folio.items.reduce((sum, item) => sum + Number(item.cgstAmount || 0), 0);
  const sgstTotal =
    selectedInvoice?.sgstAmount ??
    folio.items.reduce((sum, item) => sum + Number(item.sgstAmount || 0), 0);
  const igstTotal =
    selectedInvoice?.igstAmount ??
    folio.items.reduce((sum, item) => sum + Number(item.igstAmount || 0), 0);
  const capturedPayments = folio.payments.filter((p) => p.status === 'captured');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const money = (val: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(val || 0);

  const num = (val: number) =>
    new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(val || 0);

  const handleBrowserPrint = () => {
    window.print();
  };

  // Raw ESC/POS byte generator for high-speed direct thermal printing without dialog
  const handleDirectThermalPrint = async () => {
    setIsStreamingEscPos(true);
    setDirectPrintMsg(null);

    try {
      const encoder = new TextEncoder();
      const esc = '\x1b';
      const gs = '\x1d';

      const init = `${esc}@`;
      const center = `${esc}a\x01`;
      const left = `${esc}a\x00`;
      const right = `${esc}a\x02`;
      const boldOn = `${esc}E\x01`;
      const boldOff = `${esc}E\x00`;
      const doubleHeight = `${esc}!\x10`;
      const normalText = `${esc}!\x00`;
      const cut = `${gs}V\x41\x03`;

      let receipt = init;
      receipt += center + doubleHeight + boldOn + `${hotelName.toUpperCase()}\n` + normalText + boldOff;
      if (hotelGstin) {
        receipt += center + `GSTIN: ${hotelGstin}\n`;
      }
      receipt += center + (isTaxInvoice ? 'TAX INVOICE\n' : 'GUEST FOLIO RECEIPT\n');
      receipt += left + '------------------------------------------------\n';
      receipt += `Invoice #: ${invoiceNumber}\n`;
      receipt += `Guest:     ${reservation.guestName}\n`;
      receipt += `Room #:    ${reservation.roomNumber}\n`;
      receipt += `Stay:      ${formatStayDates(reservation.checkIn, reservation.checkOut)}\n`;
      receipt += `Date:      ${formatDateTime(new Date().toISOString())}\n`;
      receipt += left + '------------------------------------------------\n';
      receipt += left + 'Description                 Qty     Total (INR)\n';
      receipt += left + '------------------------------------------------\n';

      for (const item of folio.items) {
        const desc = item.description.slice(0, 24).padEnd(26, ' ');
        const qty = String(item.quantity).padEnd(6, ' ');
        const total = item.lineTotal.toFixed(2).padStart(12, ' ');
        receipt += `${desc}${qty}${total}\n`;
      }

      receipt += left + '------------------------------------------------\n';
      receipt += right + `Subtotal (Taxable): ${folio.subtotal.toFixed(2)}\n`;
      receipt += right + `GST Total: ${folio.taxTotal.toFixed(2)}\n`;
      receipt += right + boldOn + `GRAND TOTAL: ${folio.total.toFixed(2)}\n` + boldOff;
      receipt += right + `Total Paid: ${folio.paidTotal.toFixed(2)}\n`;
      receipt += right + boldOn + `BALANCE DUE: ${folio.balanceDue.toFixed(2)}\n` + boldOff;
      receipt += left + '------------------------------------------------\n';
      receipt += center + (folio.balanceDue <= 0 ? '*** PAID IN FULL ***\n' : '*** PAYMENT PENDING ***\n');
      receipt += center + 'Thank you for staying with us!\n';
      receipt += center + 'Computer-generated folio statement\n';
      receipt += '\n\n\n' + cut;

      const rawBytes = encoder.encode(receipt);
      const res = await sendEscPosToPrinter(rawBytes);
      setDirectPrintMsg(res.message);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Thermal printer streaming failed';
      setDirectPrintMsg(msg);
    } finally {
      setIsStreamingEscPos(false);
    }
  };

  const sheetClass =
    printFormat === '58mm'
      ? 'pms-print-sheet-58mm w-[220px] p-3.5 font-mono text-[10px] leading-tight'
      : printFormat === '80mm'
      ? 'pms-print-sheet-80mm w-[310px] p-4 font-mono text-[11px] leading-snug'
      : 'pms-print-sheet-a4 w-full max-w-[780px] p-6 sm:p-8 font-sans text-xs';

  return (
    <PrintModalPortal format={printFormat} onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="folio-print-dialog-title"
        className={`pms-print-dialog-shell relative my-auto w-full rounded-3xl border border-line bg-surface p-4 sm:p-6 shadow-2xl flex flex-col max-h-[92vh] ${
          printFormat === 'a4' ? 'max-w-4xl' : 'max-w-xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar (Hidden when printed) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <span className="text-xl" aria-hidden="true">🧾</span>
            <div>
              <h3 id="folio-print-dialog-title" className="text-sm sm:text-base font-bold text-ink">
                {isTaxInvoice ? 'Print Tax Invoice' : 'Print Guest Folio / Receipt'}
              </h3>
              <p className="text-[11px] text-muted">
                Room {reservation.roomNumber} · {reservation.guestName} · {invoiceNumber}
              </p>
            </div>
          </div>

          {/* Paper Size Selector */}
          <div className="flex items-center gap-1 rounded-xl bg-ground p-1 border border-line text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPrintFormat('a4')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                printFormat === 'a4' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
              }`}
            >
              A4 Folio
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('80mm')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                printFormat === '80mm' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
              }`}
            >
              80mm Roll
            </button>
            <button
              type="button"
              onClick={() => setPrintFormat('58mm')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                printFormat === '58mm' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
              }`}
            >
              58mm Roll
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close print preview"
            className="grid h-8 w-8 place-items-center rounded-xl hover:bg-ground text-slate-400 hover:text-ink transition cursor-pointer"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>

        {/* Action Status Banner */}
        {directPrintMsg && (
          <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2.5 text-xs text-cyan-800 dark:text-cyan-200 print:hidden">
            ℹ️ {directPrintMsg}
          </div>
        )}

        {/* Printable Document Viewport */}
        <div className="pms-print-viewport flex-1 overflow-y-auto py-4 px-2 sm:px-4 flex justify-center items-start bg-slate-900/5 dark:bg-black/25 rounded-2xl my-3">
          <div
            id="printable-receipt"
            className={`bg-white text-slate-900 shadow-lg rounded-xl border border-slate-200 transition-all ${sheetClass}`}
          >
            {printFormat === 'a4' ? (
              /* ===================== OPERA PMS A4 GUEST FOLIO / TAX INVOICE ===================== */
              <div className="space-y-5">
                {/* Letterhead & Tax Document Title */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-black tracking-tight uppercase text-slate-950">
                      {hotelName}
                    </h2>
                    <p className="text-[11px] font-semibold text-slate-600">
                      {isTaxInvoice
                        ? 'Hospitality Accommodation & Guest Services Tax Invoice'
                        : 'Front Desk Guest Folio & Settlement Statement'}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-700 pt-0.5">
                      {hotelGstin && (
                        <span>
                          GSTIN: <strong className="font-mono text-slate-950">{hotelGstin}</strong>
                        </span>
                      )}
                      <span>SAC: <strong className="font-mono">996311</strong></span>
                      {selectedInvoice?.irnStatus && (
                        <span className="uppercase">
                          IRN Status: <strong>{selectedInvoice.irnStatus}</strong>
                        </span>
                      )}
                    </div>
                    {selectedInvoice?.irnHash && (
                      <p className="font-mono text-[10px] text-slate-500 break-all max-w-md">
                        IRN: {selectedInvoice.irnHash}
                      </p>
                    )}
                  </div>

                  <div className="text-right space-y-1">
                    <span className="inline-block border-2 border-slate-900 px-3 py-1 text-xs font-black uppercase tracking-widest text-slate-950">
                      {isTaxInvoice ? 'TAX INVOICE' : 'GUEST FOLIO'}
                    </span>
                    <p className="text-sm font-black font-mono text-slate-950 pt-1">
                      {invoiceNumber}
                    </p>
                    <p
                      className={`text-[11px] font-bold uppercase ${
                        folio.balanceDue <= 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {folio.balanceDue <= 0 ? 'Settled · Paid in Full' : `Balance Due: ${money(folio.balanceDue)}`}
                    </p>
                  </div>
                </div>

                {/* Guest & Stay Metadata Box (2-column OPERA Grid) */}
                <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-300 bg-slate-50/60 p-3.5 text-[11px]">
                  <div className="space-y-1">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Guest &amp; Billing Details
                    </p>
                    <p className="text-sm font-extrabold text-slate-950">{reservation.guestName}</p>
                    {selectedInvoice?.guestCompanyName && (
                      <p className="font-semibold text-slate-800">{selectedInvoice.guestCompanyName}</p>
                    )}
                    {selectedInvoice?.guestGstin && (
                      <p className="font-mono text-[11px] text-slate-700">
                        Guest GSTIN: <strong>{selectedInvoice.guestGstin}</strong>
                      </p>
                    )}
                    {reservation.guestPhone && (
                      <p className="text-slate-600">Tel: {reservation.guestPhone}</p>
                    )}
                    {reservation.guestEmail && (
                      <p className="text-slate-600">{reservation.guestEmail}</p>
                    )}
                  </div>

                  <div className="space-y-1 text-right">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Stay &amp; Folio Information
                    </p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-0.5">
                      <span className="text-slate-500">Room Number:</span>
                      <span className="font-bold text-slate-950">Room {reservation.roomNumber}</span>
                      <span className="text-slate-500">Stay Dates:</span>
                      <span className="font-semibold text-slate-900">
                        {formatStayDates(reservation.checkIn, reservation.checkOut)}
                      </span>
                      <span className="text-slate-500">Invoice / Folio Date:</span>
                      <span className="text-slate-800">
                        {formatDateTime(selectedInvoice?.issuedAt || new Date().toISOString())}
                      </span>
                      {selectedInvoice?.invoiceType && (
                        <>
                          <span className="text-slate-500">Invoice Category:</span>
                          <span className="font-bold uppercase text-slate-900">
                            {selectedInvoice.invoiceType}
                            {selectedInvoice.placeOfSupplyStateCode
                              ? ` (POS ${selectedInvoice.placeOfSupplyStateCode})`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Itemized Folio Ledger Table */}
                <div>
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="border-y-2 border-slate-900 bg-slate-100 text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                        <th className="py-2 px-2 text-left w-7">#</th>
                        <th className="py-2 px-2 text-left">Description / Particulars</th>
                        <th className="py-2 px-2 text-center w-20">SAC / HSN</th>
                        <th className="py-2 px-2 text-right w-12">Qty</th>
                        <th className="py-2 px-2 text-right w-24">Rate ({currency})</th>
                        <th className="py-2 px-2 text-right w-24">GST ({currency})</th>
                        <th className="py-2 px-2 text-right w-24">Total ({currency})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {folio.items.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-500">
                            No itemized folio postings recorded yet.
                          </td>
                        </tr>
                      ) : (
                        folio.items.map((item, idx) => {
                          const itemTax =
                            Number(item.cgstAmount || 0) +
                            Number(item.sgstAmount || 0) +
                            Number(item.igstAmount || 0);
                          return (
                            <tr key={item.id} className="break-inside-avoid">
                              <td className="py-2 px-2 text-slate-500 tabular-nums align-top">
                                {idx + 1}
                              </td>
                              <td className="py-2 px-2 align-top">
                                <p className="font-bold text-slate-950">{item.description}</p>
                                <p className="text-[10px] text-slate-500">
                                  {item.createdAt ? formatDateTime(item.createdAt) : ''}
                                  {item.taxRate ? ` · GST @ ${item.taxRate}%` : ''}
                                </p>
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-slate-600 align-top">
                                {item.hsnSac || '996311'}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-slate-700 align-top">
                                {item.quantity}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-slate-700 align-top">
                                {num(item.unitPrice)}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums text-slate-700 align-top">
                                {num(itemTax)}
                              </td>
                              <td className="py-2 px-2 text-right font-bold tabular-nums text-slate-950 align-top">
                                {num(item.lineTotal)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Settlement Tenders + Financial Summary Split */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-2 border-t-2 border-slate-900 break-inside-avoid">
                  {/* Payment Tenders History */}
                  <div className="sm:col-span-7 space-y-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Settlement &amp; Payment Receipts
                    </p>
                    {capturedPayments.length === 0 ? (
                      <p className="text-[11px] text-slate-500 italic">No payments recorded yet.</p>
                    ) : (
                      <div className="rounded-lg border border-slate-200 divide-y divide-slate-200 text-[11px]">
                        {capturedPayments.map((p) => (
                          <div key={p.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold uppercase text-slate-900">
                                {p.method.replace('_', ' ')}
                              </span>
                              {p.bankRrn || p.reference ? (
                                <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                                  Ref: {p.bankRrn || p.reference}
                                </span>
                              ) : null}
                              {p.payerName && (
                                <span className="ml-1.5 text-[10px] text-slate-600">
                                  ({p.payerName})
                                </span>
                              )}
                            </div>
                            <span className="font-bold tabular-nums text-slate-950 shrink-0">
                              {money(p.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Statutory Summary Box */}
                  <div className="sm:col-span-5 rounded-lg border border-slate-300 bg-slate-50/70 p-3.5 space-y-1.5 text-[11px]">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Subtotal</span>
                      <span className="font-semibold tabular-nums">{money(folio.subtotal)}</span>
                    </div>
                    {folio.discountTotal > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Discount</span>
                        <span className="font-semibold tabular-nums">-{money(folio.discountTotal)}</span>
                      </div>
                    )}
                    {igstTotal > 0 ? (
                      <div className="flex justify-between text-slate-600">
                        <span>IGST</span>
                        <span className="tabular-nums">{money(igstTotal)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST</span>
                          <span className="tabular-nums">{money(cgstTotal)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST</span>
                          <span className="tabular-nums">{money(sgstTotal)}</span>
                        </div>
                      </>
                    )}
                    {folio.taxTotal > 0 && cgstTotal === 0 && sgstTotal === 0 && igstTotal === 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>GST Total</span>
                        <span className="tabular-nums">{money(folio.taxTotal)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-300 pt-1.5 text-xs font-black text-slate-950">
                      <span>GRAND TOTAL</span>
                      <span className="tabular-nums">{money(folio.total)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-700">
                      <span>Less: Total Paid</span>
                      <span className="tabular-nums">{money(folio.paidTotal)}</span>
                    </div>
                    <div className="flex justify-between border-t-2 border-slate-900 pt-1.5 text-sm font-black text-slate-950">
                      <span>BALANCE DUE</span>
                      <span className={`tabular-nums ${folio.balanceDue <= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {money(folio.balanceDue)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Signatures & Statutory Footer */}
                <div className="grid grid-cols-2 gap-8 pt-6 border-t border-dashed border-slate-300 text-[10px] text-slate-600 break-inside-avoid">
                  <div>
                    <div className="h-8 border-b border-slate-400 w-44" />
                    <p className="mt-1 font-semibold uppercase tracking-wider">Guest Signature</p>
                  </div>
                  <div className="text-right flex flex-col items-end">
                    <div className="h-8 border-b border-slate-400 w-44" />
                    <p className="mt-1 font-semibold uppercase tracking-wider">
                      Authorized Front Desk / Cashier
                    </p>
                  </div>
                </div>

                <div className="text-center text-[10px] text-slate-500 pt-2 border-t border-slate-200">
                  <p className="font-semibold text-slate-700">Thank you for staying with {hotelName}!</p>
                  <p>Subject to local jurisdiction · Printed {formatDateTime(new Date().toISOString())}</p>
                </div>
              </div>
            ) : (
              /* ===================== 80mm / 58mm THERMAL POS ROLL RECEIPT ===================== */
              <div>
                {/* Header */}
                <div className="text-center space-y-0.5 border-b-2 border-dashed border-black pb-2.5">
                  <h2 className="text-sm font-black tracking-tight uppercase text-black">
                    {hotelName}
                  </h2>
                  <p className="text-[10px] text-slate-700">
                    {isTaxInvoice ? 'Accommodation Tax Invoice' : 'Front Desk Folio Receipt'}
                  </p>
                  {hotelGstin && (
                    <p className="text-[10px] font-bold text-black">GSTIN: {hotelGstin}</p>
                  )}
                  <p className="text-[9px] font-semibold text-slate-700">SAC: 996311</p>
                  {selectedInvoice?.irnHash && (
                    <p className="text-[8px] truncate text-slate-600" title={selectedInvoice.irnHash}>
                      IRN: {selectedInvoice.irnHash}
                    </p>
                  )}
                </div>

                {/* Stay & Guest Meta */}
                <div className="py-2 border-b border-dashed border-black space-y-1 text-[10px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Invoice #:</span>
                    <span className="font-bold text-black text-right">{invoiceNumber}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Guest:</span>
                    <span className="font-bold text-black text-right truncate max-w-[140px]">
                      {reservation.guestName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Room #:</span>
                    <span className="font-bold text-black">{reservation.roomNumber}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Stay:</span>
                    <span className="text-black text-right">
                      {formatStayDates(reservation.checkIn, reservation.checkOut)}
                    </span>
                  </div>
                </div>

                {/* Itemized Table */}
                <div className="py-2 border-b-2 border-dashed border-black">
                  <div className="flex justify-between font-bold text-[9px] text-black uppercase border-b border-black pb-1 mb-1.5">
                    <span>Description</span>
                    <span>Amount</span>
                  </div>

                  <div className="space-y-1.5">
                    {folio.items.map((item) => (
                      <div key={item.id} className="flex justify-between items-start text-[10px] gap-1">
                        <div className="min-w-0">
                          <p className="font-bold text-black leading-tight">{item.description}</p>
                          <p className="text-[9px] text-slate-600">
                            {item.quantity} × {item.unitPrice.toFixed(2)} · SAC {item.hsnSac || '996311'}
                          </p>
                        </div>
                        <span className="font-semibold text-black shrink-0 tabular-nums">
                          {money(item.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tax & Total Calculations */}
                <div className="py-2 border-b border-dashed border-black space-y-1 text-[10px]">
                  <div className="flex justify-between text-slate-700">
                    <span>Subtotal (Taxable):</span>
                    <span className="tabular-nums">{money(folio.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>GST Total:</span>
                    <span className="tabular-nums">{money(folio.taxTotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-black text-black pt-1 border-t border-black">
                    <span>TOTAL BILLED:</span>
                    <span className="tabular-nums">{money(folio.total)}</span>
                  </div>
                </div>

                {/* Payments & Settlement Breakdown */}
                <div className="py-2 border-b border-dashed border-black space-y-1 text-[10px]">
                  <div className="flex justify-between text-emerald-800 font-bold">
                    <span>Total Paid:</span>
                    <span className="tabular-nums">{money(folio.paidTotal)}</span>
                  </div>

                  {capturedPayments.length > 0 && (
                    <div className="pt-0.5 space-y-0.5 text-[9px] text-slate-700">
                      {capturedPayments.map((p) => (
                        <div key={p.id} className="flex justify-between gap-1">
                          <span className="uppercase truncate">
                            • {p.amount < 0 ? 'REFUND ' : ''}{p.method.replace('_', ' ')} {p.reference ? `(${p.reference})` : ''}
                          </span>
                          <span className="shrink-0 tabular-nums">{money(p.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-between text-xs font-black pt-1 border-t border-black">
                    <span>BALANCE DUE:</span>
                    <span className="tabular-nums text-black">{money(folio.balanceDue)}</span>
                  </div>
                </div>

                {/* Statutory Footer */}
                <div className="pt-2.5 text-center space-y-0.5 text-[9px] text-slate-700">
                  <p className="font-bold text-black uppercase text-[10px]">
                    {folio.balanceDue <= 0 ? '✓ SETTLED & PAID IN FULL' : '⚠ BALANCE OUTSTANDING'}
                  </p>
                  <p>Thank you for staying with {hotelName}!</p>
                  <p className="text-[8px] text-slate-500">Printed: {formatDateTime(new Date().toISOString())}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Actions Bar (Hidden when printed) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 print:hidden">
          <p className="text-[11px] text-muted">
            {printFormat === 'a4'
              ? 'Formatted as an OPERA-standard A4 Guest Folio & Statutory Tax Invoice.'
              : 'Formatted for standard POS thermal printers (Epson, TVS, Xprinter, Posiflex).'}
          </p>

          <div className="flex items-center gap-2">
            {printFormat !== 'a4' && (
              <button
                type="button"
                onClick={handleDirectThermalPrint}
                disabled={isStreamingEscPos}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ground px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface transition cursor-pointer active:scale-95 disabled:opacity-50"
                title="Stream raw ESC/POS bytes directly via USB/Serial without browser print dialog"
              >
                <span>⚡</span>
                <span>{isStreamingEscPos ? 'Streaming...' : 'Direct Thermal'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleBrowserPrint}
              className="inline-flex items-center gap-2 rounded-xl bg-primary hover:opacity-90 px-4 py-2 text-xs font-bold text-primary-foreground shadow-md transition cursor-pointer active:scale-95"
            >
              <span>🖨️</span>
              <span>{printFormat === 'a4' ? 'Print A4 Folio / Invoice' : `Print ${printFormat} Receipt`}</span>
            </button>
          </div>
        </div>
      </div>
    </PrintModalPortal>
  );
}
