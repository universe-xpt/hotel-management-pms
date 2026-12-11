'use client';

import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type PrintPageFormat = '80mm' | '58mm' | 'a4';

let activePrintModals = 0;

interface PrintModalPortalProps {
  children: ReactNode;
  format: PrintPageFormat;
  onClose?: () => void;
  overlayClassName?: string;
}

/**
 * Portals print preview modals directly into `document.body` and marks `body`
 * so `@media print` collapses the underlying app shell to 0 height, removes
 * `position: fixed` multi-page repetition, and applies the exact paper size.
 */
export function PrintModalPortal({
  children,
  format,
  onClose,
  overlayClassName = 'bg-black/60 backdrop-blur-xs p-3 sm:p-4',
}: PrintModalPortalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    activePrintModals += 1;
    document.body.classList.add('pms-print-modal-open');

    return () => {
      activePrintModals = Math.max(0, activePrintModals - 1);
      if (activePrintModals === 0) {
        document.body.classList.remove('pms-print-modal-open');
      }
    };
  }, []);

  if (!mounted) return null;

  const pageCss =
    format === '58mm'
      ? '@page { size: 58mm auto; margin: 1.5mm; }'
      : format === '80mm'
      ? '@page { size: 80mm auto; margin: 2mm; }'
      : '@page { size: A4 portrait; margin: 10mm; }';

  const handleBackdropClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  return createPortal(
    <div
      className={`pms-print-modal-portal fixed inset-0 z-50 flex items-center justify-center overflow-y-auto animate-in fade-in duration-150 ${overlayClassName}`}
      onClick={handleBackdropClick}
      role="presentation"
    >
      {children}
      <style jsx global>{`
        @media print {
          ${pageCss}
        }
      `}</style>
    </div>,
    document.body,
  );
}
