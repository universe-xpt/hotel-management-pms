'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { btnCls, btnGhostCls } from './ui';
import {
  analyzeDocumentWithVision,
  type ExtractedIdData,
  type SuggestedRedactionBox,
} from '@/lib/id-vision';

export type RedactionBox = SuggestedRedactionBox;

interface IdRedactionModalProps {
  isOpen: boolean;
  file: File | null;
  documentType?: 'aadhaar_masked' | 'passport' | 'driving_license' | 'voter_id' | 'pan' | 'other';
  onClose: () => void;
  onSave: (redactedFile: File, extractedData?: ExtractedIdData) => void;
}

declare global {
  interface Window {
    pdfjsLib?: {
      getDocument: (params: { data: Uint8Array }) => {
        promise: Promise<{
          getPage: (pageNumber: number) => Promise<{
            getViewport: (params: { scale: number }) => { width: number; height: number };
            render: (params: {
              canvasContext: CanvasRenderingContext2D;
              viewport: { width: number; height: number };
            }) => { promise: Promise<void> };
          }>;
        }>;
      };
      GlobalWorkerOptions: {
        workerSrc: string;
      };
    };
  }
}

export function IdRedactionModal({
  isOpen,
  file,
  documentType,
  onClose,
  onSave,
}: IdRedactionModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const documentTypeRef = useRef(documentType);
  documentTypeRef.current = documentType;

  const [activeFile, setActiveFile] = useState<File | null>(file);
  const [retryNonce, setRetryNonce] = useState(0);
  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<'select' | 'draw'>('draw');
  const [imageBitmapSource, setImageBitmapSource] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [currentDragRect, setCurrentDragRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [loadError, setLoadError] = useState<{ isPdf: boolean; message: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [complianceSummary, setComplianceSummary] = useState<string>('');
  const [extractedData, setExtractedData] = useState<ExtractedIdData>({});
  const [isScanningCv, setIsScanningCv] = useState<boolean>(false);
  const [cvStatusText, setCvStatusText] = useState<string>('');

  // Sync external file prop when modal opens or receives a new file
  useEffect(() => {
    setActiveFile(file);
  }, [file, isOpen]);

  // Helper: Load pdf.js from CDN with automatic mirror fallbacks
  const loadPdfJsFromCdn = useCallback(async () => {
    if (window.pdfjsLib) return;
    const sources = [
      {
        lib: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
        worker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
      },
      {
        lib: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
        worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
      },
      {
        lib: 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js',
        worker: 'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
      },
    ];

    let lastErr: unknown;
    for (const src of sources) {
      try {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = src.lib;
          script.async = true;
          script.onload = () => {
            if (window.pdfjsLib) {
              window.pdfjsLib.GlobalWorkerOptions.workerSrc = src.worker;
              resolve();
            } else {
              reject(new Error('pdfjsLib did not initialize'));
            }
          };
          script.onerror = () => reject(new Error(`Failed loading ${src.lib}`));
          document.head.appendChild(script);
        });
        return;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('PDF renderer unavailable');
  }, []);

  // Helper: Decode image reliably using createImageBitmap -> offscreen canvas, with FileReader DataURL fallback
  const decodeImageFile = useCallback(async (targetFile: File): Promise<HTMLCanvasElement | HTMLImageElement> => {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(targetFile);
        const offscreen = document.createElement('canvas');
        offscreen.width = bitmap.width;
        offscreen.height = bitmap.height;
        const ctx = offscreen.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          if (offscreen.width > 0 && offscreen.height > 0) {
            return offscreen;
          }
        }
        bitmap.close();
      } catch {
        // Fall through to FileReader DataURL decoder
      }
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
          resolve(reader.result);
        } else {
          reject(new Error('Could not read image bytes.'));
        }
      };
      reader.onerror = () => reject(new Error('Failed reading image file.'));
      reader.readAsDataURL(targetFile);
    });

    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
          resolve(img);
        } else {
          reject(new Error('Decoded image has zero dimensions.'));
        }
      };
      img.onerror = () => reject(new Error('Browser could not decode this image format. Please use JPG, PNG, or WebP.'));
      img.src = dataUrl;
    });
  }, []);

  // 1. Load File into Image or Canvas (supports JPEG, PNG, WebP, and PDF)
  useEffect(() => {
    if (!activeFile || !isOpen) {
      setImageBitmapSource(null);
      setBoxes([]);
      setExtractedData({});
      setLoadError(null);
      setActionError(null);
      setComplianceSummary('');
      setIsScanningCv(false);
      setCvStatusText('');
      return;
    }

    let cancelled = false;
    const isPdf = activeFile.type === 'application/pdf' || activeFile.name.toLowerCase().endsWith('.pdf');

    setImageBitmapSource(null);
    setBoxes([]);
    setSelectedBoxId(null);
    setExtractedData({});
    setComplianceSummary('');
    setLoadError(null);
    setActionError(null);
    setLoadingPreview(true);
    setIsScanningCv(false);

    const runVisionScan = async (source: HTMLImageElement | HTMLCanvasElement) => {
      setIsScanningCv(true);
      try {
        const analysis = await analyzeDocumentWithVision(
          source,
          activeFile.name,
          documentTypeRef.current,
          (status) => {
            if (!cancelled) setCvStatusText(status);
          },
        );
        if (cancelled) return;
        setBoxes(analysis.suggestedBoxes);
        setComplianceSummary(analysis.summary);
        setExtractedData(analysis.extractedData);
      } catch (visionErr) {
        console.warn('Vision scan skipped due to error:', visionErr);
        if (!cancelled) {
          setComplianceSummary('Document preview ready. Choose a Smart Preset above or drag on the image to draw blackout boxes.');
        }
      } finally {
        if (!cancelled) setIsScanningCv(false);
      }
    };

    if (isPdf) {
      (async () => {
        try {
          const arrayBuffer = await activeFile.arrayBuffer();
          if (cancelled) return;
          await loadPdfJsFromCdn();
          if (cancelled || !window.pdfjsLib) return;

          const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 2.0 });

          const offscreenCanvas = document.createElement('canvas');
          offscreenCanvas.width = viewport.width;
          offscreenCanvas.height = viewport.height;
          const ctx = offscreenCanvas.getContext('2d');
          if (!ctx) throw new Error('Could not create PDF canvas context');

          await page.render({ canvasContext: ctx, viewport }).promise;
          if (cancelled) return;

          setImageBitmapSource(offscreenCanvas);
          setLoadingPreview(false);
          await runVisionScan(offscreenCanvas);
        } catch (err: unknown) {
          console.warn('PDF rendering error:', err);
          if (cancelled) return;
          setLoadingPreview(false);
          setIsScanningCv(false);
          setLoadError({
            isPdf: true,
            message:
              'Could not render PDF preview directly in this browser. Capture or upload a JPG/PNG photo of the ID for instant 100% offline masking.',
          });
        }
      })();
    } else {
      (async () => {
        try {
          const decoded = await decodeImageFile(activeFile);
          if (cancelled) return;
          setImageBitmapSource(decoded);
          setLoadingPreview(false);
          await runVisionScan(decoded);
        } catch (err: unknown) {
          console.warn('Image rendering error:', err);
          if (cancelled) return;
          setLoadingPreview(false);
          setIsScanningCv(false);
          const msg = err instanceof Error ? err.message : 'Could not decode image file.';
          setLoadError({
            isPdf: false,
            message: `${msg} Try "Retry Preview" or upload another JPG/PNG photo.`,
          });
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [activeFile, isOpen, retryNonce, loadPdfJsFromCdn, decodeImageFile]);

  // 2. Apply Statutory Smart Presets for Indian ID Proofs
  const applySmartPreset = (type: string) => {
    if (!imageBitmapSource) return;
    const isAadhaar = type === 'aadhaar_masked' || type === 'aadhaar';
    const isPassport = type === 'passport';
    const isDl = type === 'driving_license';
    const isVoter = type === 'voter_id';
    const isPan = type === 'pan';

    if (isAadhaar) {
      setExtractedData((prev) => ({ ...prev, idType: 'aadhaar' }));
      // UIDAI Rule 2022 / Section 29: Mask first 8 digits & the unencrypted 2D QR Code
      const aadhaarBoxes: RedactionBox[] = [
        {
          id: 'aadhaar-digits-' + Date.now(),
          x: 28, // Covers digits 1-8 in the centered bottom strip (leaves last 4 visible)
          y: 71,
          width: 34,
          height: 12,
          label: 'XXXX XXXX (UIDAI SEC 29)',
          type: 'aadhaar_digits',
        },
        {
          id: 'aadhaar-qr-' + Date.now(),
          x: 64, // Covers the unencrypted demographic 2D QR code
          y: 50,
          width: 30,
          height: 42,
          label: 'QR CODE (CONFIDENTIAL)',
          type: 'aadhaar_qr',
        },
      ];
      setBoxes(aadhaarBoxes);
      setComplianceSummary(
        'UIDAI Section 29 Compliant: First 8 digits (XXXX XXXX) & 2D demographic QR code targeted for permanent blackout.',
      );
    } else if (isPassport) {
      setExtractedData((prev) => ({ ...prev, idType: 'passport' }));
      // MEA / Passport Act 1967: Redact bottom 2-line Machine Readable Zone (MRZ) & specimen signature
      const passportBoxes: RedactionBox[] = [
        {
          id: 'passport-mrz-' + Date.now(),
          x: 4,
          y: 80,
          width: 92,
          height: 18,
          label: 'MRZ LINES REDACTED (PASSPORT ACT)',
          type: 'mrz',
        },
        {
          id: 'passport-sig-' + Date.now(),
          x: 6,
          y: 65,
          width: 32,
          height: 12,
          label: 'SIGNATURE REDACTED',
          type: 'signature',
        },
      ];
      setBoxes(passportBoxes);
      setComplianceSummary(
        'Passport Compliance: Bottom 2 Machine-Readable Zone (MRZ) lines and specimen signature auto-targeted.',
      );
    } else if (isDl) {
      setExtractedData((prev) => ({ ...prev, idType: 'driving_license' }));
      // MoRTH Compliance: Redact license number and specimen signature
      const dlBoxes: RedactionBox[] = [
        {
          id: 'dl-number-' + Date.now(),
          x: 35,
          y: 25,
          width: 48,
          height: 12,
          label: 'DL NUMBER MASKED (MoRTH)',
          type: 'custom',
        },
        {
          id: 'dl-signature-' + Date.now(),
          x: 55,
          y: 65,
          width: 38,
          height: 16,
          label: 'SIGNATURE REDACTED (MoRTH)',
          type: 'signature',
        },
      ];
      setBoxes(dlBoxes);
      setComplianceSummary(
        'MoRTH Compliance: License number strip & specimen signature auto-targeted for identity privacy protection.',
      );
    } else if (isVoter) {
      setExtractedData((prev) => ({ ...prev, idType: 'voter_id' }));
      // Election Commission of India: Redact voter EPIC number and tracking barcode
      const voterBoxes: RedactionBox[] = [
        {
          id: 'voter-epic-' + Date.now(),
          x: 15,
          y: 20,
          width: 45,
          height: 14,
          label: 'EPIC MASKED (ECI COMPLIANT)',
          type: 'custom',
        },
        {
          id: 'voter-barcode-' + Date.now(),
          x: 60,
          y: 20,
          width: 35,
          height: 25,
          label: 'BARCODE REDACTED',
          type: 'barcode',
        },
      ];
      setBoxes(voterBoxes);
      setComplianceSummary(
        'Election Commission Compliance: EPIC serial number & tracking barcode targeted for privacy blackout.',
      );
    } else if (isPan) {
      setExtractedData((prev) => ({ ...prev, idType: 'pan' }));
      // Income Tax Rule 114B: Redact middle digits of PAN and signature
      const panBoxes: RedactionBox[] = [
        {
          id: 'pan-digits-' + Date.now(),
          x: 10,
          y: 68,
          width: 45,
          height: 14,
          label: 'PAN MASKED (IT RULE 114B)',
          type: 'custom',
        },
        {
          id: 'pan-sig-' + Date.now(),
          x: 58,
          y: 70,
          width: 36,
          height: 16,
          label: 'SIGNATURE REDACTED',
          type: 'signature',
        },
      ];
      setBoxes(panBoxes);
      setComplianceSummary(
        'IT Act Compliance: PAN card middle digits and specimen signature targeted for masking.',
      );
    } else {
      setBoxes([]);
      setComplianceSummary(
        'Drag crosshair over any sensitive numbers, QR codes, or signatures to create custom blackout boxes.',
      );
    }
  };

  // 3. Render Canvas with Document & Redaction Overlays
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageBitmapSource) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = imageBitmapSource.width;
    canvas.height = imageBitmapSource.height;

    // Draw document source (Image or PDF page canvas)
    ctx.drawImage(imageBitmapSource, 0, 0, imageBitmapSource.width, imageBitmapSource.height);

    // Draw active redaction boxes
    boxes.forEach((box) => {
      const bx = (box.x / 100) * canvas.width;
      const by = (box.y / 100) * canvas.height;
      const bw = (box.width / 100) * canvas.width;
      const bh = (box.height / 100) * canvas.height;

      const isSelected = box.id === selectedBoxId;

      // Solid pitch blackout
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, by, bw, bh);

      // Border highlight
      ctx.lineWidth = isSelected ? 4 : 2;
      ctx.strokeStyle = isSelected ? '#38bdf8' : '#475569';
      ctx.strokeRect(bx, by, bw, bh);

      // Security stamp label
      const fontSize = Math.max(11, Math.min(22, Math.floor(bh * 0.28)));
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const label = box.label || '[CONFIDENTIAL]';
      ctx.fillText(label, bx + bw / 2, by + bh / 2, Math.max(10, bw - 10));
    });

    // Draw active drag rectangle
    if (currentDragRect) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(currentDragRect.x, currentDragRect.y, currentDragRect.w, currentDragRect.h);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect(currentDragRect.x, currentDragRect.y, currentDragRect.w, currentDragRect.h);
      ctx.setLineDash([]);
    }
  }, [imageBitmapSource, boxes, selectedBoxId, currentDragRect]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  // Coordinate normalizer for Mouse & Touch
  const getCoordinatesFromEvent = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  // Interactive Drag & Draw Event Handlers
  const handleInteractionStart = (clientX: number, clientY: number) => {
    const coords = getCoordinatesFromEvent(clientX, clientY);
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Check if user tapped inside an existing box
    const clickedBox = [...boxes].reverse().find((b) => {
      const bx = (b.x / 100) * canvas.width;
      const by = (b.y / 100) * canvas.height;
      const bw = (b.width / 100) * canvas.width;
      const bh = (b.height / 100) * canvas.height;
      return coords.x >= bx && coords.x <= bx + bw && coords.y >= by && coords.y <= by + bh;
    });

    if (clickedBox && activeTool === 'select') {
      setSelectedBoxId(clickedBox.id);
      return;
    }

    // Start drawing new redaction box (or select existing on click)
    setIsDrawing(true);
    setDrawStart(coords);
    setSelectedBoxId(clickedBox ? clickedBox.id : null);
  };

  const handleInteractionMove = (clientX: number, clientY: number) => {
    if (!isDrawing || !drawStart) return;
    const current = getCoordinatesFromEvent(clientX, clientY);
    const x = Math.min(drawStart.x, current.x);
    const y = Math.min(drawStart.y, current.y);
    const w = Math.abs(current.x - drawStart.x);
    const h = Math.abs(current.y - drawStart.y);
    setCurrentDragRect({ x, y, w, h });
  };

  const handleInteractionEnd = () => {
    if (isDrawing && currentDragRect && canvasRef.current) {
      const canvas = canvasRef.current;
      if (currentDragRect.w > 15 && currentDragRect.h > 15) {
        const newBox: RedactionBox = {
          id: 'custom-' + Date.now(),
          x: Math.round((currentDragRect.x / canvas.width) * 1000) / 10,
          y: Math.round((currentDragRect.y / canvas.height) * 1000) / 10,
          width: Math.round((currentDragRect.w / canvas.width) * 1000) / 10,
          height: Math.round((currentDragRect.h / canvas.height) * 1000) / 10,
          label: '[REDACTED]',
          type: 'custom',
        };
        setBoxes((prev) => [...prev, newBox]);
        setSelectedBoxId(newBox.id);
      }
    }
    setIsDrawing(false);
    setDrawStart(null);
    setCurrentDragRect(null);
  };

  // Delete selected box
  const removeSelectedBox = () => {
    if (!selectedBoxId) return;
    setBoxes((prev) => prev.filter((b) => b.id !== selectedBoxId));
    setSelectedBoxId(null);
  };

  // Clear all boxes
  const clearAllBoxes = () => {
    setBoxes([]);
    setSelectedBoxId(null);
  };

  // 4. Burn Redactions Permanently & Save File
  const handleBurnAndSave = async () => {
    if (!activeFile || !imageBitmapSource) return;

    setIsProcessing(true);
    setActionError(null);

    try {
      const srcWidth =
        imageBitmapSource instanceof HTMLImageElement
          ? imageBitmapSource.naturalWidth || imageBitmapSource.width
          : imageBitmapSource.width;
      const srcHeight =
        imageBitmapSource instanceof HTMLImageElement
          ? imageBitmapSource.naturalHeight || imageBitmapSource.height
          : imageBitmapSource.height;

      if (!srcWidth || !srcHeight) {
        throw new Error('Document preview dimensions are empty. Try reloading the photo.');
      }

      // Cap maximum dimension at 2048px so oversized camera/PDF buffers never fail canvas.toBlob()
      const maxDim = 2048;
      const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = Math.max(1, Math.round(srcWidth * scale));
      exportCanvas.height = Math.max(1, Math.round(srcHeight * scale));

      const ctx = exportCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser canvas context is unavailable.');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
      ctx.drawImage(imageBitmapSource, 0, 0, exportCanvas.width, exportCanvas.height);

      // Permanently burn pitch black #000000 pixels
      boxes.forEach((box) => {
        const bx = (box.x / 100) * exportCanvas.width;
        const by = (box.y / 100) * exportCanvas.height;
        const bw = (box.width / 100) * exportCanvas.width;
        const bh = (box.height / 100) * exportCanvas.height;

        ctx.fillStyle = '#000000';
        ctx.fillRect(bx, by, bw, bh);

        const fontSize = Math.max(12, Math.min(24, Math.floor(bh * 0.28)));
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(box.label || '[CONFIDENTIAL · MASKED]', bx + bw / 2, by + bh / 2, Math.max(10, bw - 8));
      });

      // Add statutory audit watermark across bottom
      const footerH = Math.max(24, Math.round(exportCanvas.height * 0.045));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.fillRect(0, exportCanvas.height - footerH, exportCanvas.width, footerH);
      ctx.fillStyle = '#ffffff';
      const footerFont = Math.max(10, Math.min(16, Math.round(footerH * 0.42)));
      ctx.font = `bold ${footerFont}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        'SECURE KYC · MASKED UNDER SECTION 29 AADHAAR ACT / DPDP ACT 2023 · FOR HOTEL CHECK-IN USE ONLY',
        exportCanvas.width / 2,
        exportCanvas.height - footerH / 2,
        Math.max(40, exportCanvas.width - 16),
      );

      // Export canvas to JPEG Blob (with synchronous toDataURL fallback if toBlob returns null)
      let blob = await new Promise<Blob | null>((resolve) => {
        exportCanvas.toBlob((result) => resolve(result), 'image/jpeg', 0.88);
      });

      if (!blob) {
        const dataUrl = exportCanvas.toDataURL('image/jpeg', 0.88);
        const res = await fetch(dataUrl);
        blob = await res.blob();
      }

      if (!blob || blob.size === 0) {
        throw new Error('Could not generate masked JPEG file.');
      }

      const baseName = activeFile.name.replace(/\.[^/.]+$/, '');
      const maskedName = baseName.endsWith('-masked') ? `${baseName}.jpg` : `${baseName}-masked.jpg`;

      const maskedFile = new File([blob], maskedName, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });

      setIsProcessing(false);
      onSave(maskedFile, extractedData);
      onClose();
    } catch (err: unknown) {
      console.error('Error burning redaction:', err);
      setIsProcessing(false);
      setActionError(
        err instanceof Error ? err.message : 'Failed to burn redactions and save masked image. Please retry.',
      );
    }
  };

  const handleReplaceFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextFile = e.target.files?.[0];
    if (nextFile) {
      setActiveFile(nextFile);
      setRetryNonce((n) => n + 1);
    }
    e.target.value = '';
  };

  if (!isOpen || !activeFile) return null;

  const canModifyBoxes = Boolean(imageBitmapSource) && !loadingPreview && !loadError;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/85 p-3 sm:p-5 backdrop-blur-sm animate-in fade-in duration-150">
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={handleReplaceFileSelect}
        className="sr-only"
      />
      <div className="relative flex flex-col w-full max-w-4xl max-h-[94vh] rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-100 text-lg font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400">
              🛡️
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  UIDAI Section 29 &amp; DPDP Act ID Masking
                </h2>
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400">
                  ₹0 Cost · Client-Side CV
                </span>
                {isScanningCv && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300 animate-pulse">
                    <span className="h-2 w-2 rounded-full bg-cyan-500 animate-ping" />
                    {cvStatusText || 'Scanning document with Computer Vision...'}
                  </span>
                )}
                {extractedData.idType && !isScanningCv && (
                  <span className="rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 uppercase">
                    🛡️ {extractedData.idType.replace('_', ' ')}
                  </span>
                )}
                {extractedData.dateOfBirth && (
                  <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800 dark:bg-purple-950 dark:text-purple-300 flex items-center gap-1">
                    🎂 Extracted DOB: {extractedData.dateOfBirth}
                  </span>
                )}
                {extractedData.fullName && (
                  <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                    👤 {extractedData.fullName}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {complianceSummary}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            title="Close"
          >
            ✕
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 p-2.5 dark:border-white/5 dark:bg-white/[0.02] shrink-0 text-xs">
          {/* Statutory Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-500 text-[11px] mr-1">Smart Presets:</span>
            <button
              type="button"
              disabled={!canModifyBoxes}
              onClick={() => applySmartPreset('aadhaar_masked')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Masks first 8 digits & QR code to Section 29 compliance"
            >
              <span>⚡</span>
              <span>Aadhaar (8 Digits &amp; QR)</span>
            </button>
            <button
              type="button"
              disabled={!canModifyBoxes}
              onClick={() => applySmartPreset('passport')}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-900 hover:bg-blue-100 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Redacts MRZ bottom lines & signature"
            >
              <span>📘</span>
              <span>Passport MRZ</span>
            </button>
            <button
              type="button"
              disabled={!canModifyBoxes}
              onClick={() => applySmartPreset('driving_license')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Redacts driver signature"
            >
              <span>🚗</span>
              <span>Driving License</span>
            </button>
            <button
              type="button"
              disabled={!canModifyBoxes}
              onClick={() => applySmartPreset('voter_id')}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-300 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-900 hover:bg-purple-100 dark:border-purple-800/60 dark:bg-purple-950/40 dark:text-purple-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Redacts voter barcode"
            >
              <span>🗳️</span>
              <span>Voter ID</span>
            </button>
            <button
              type="button"
              disabled={!canModifyBoxes}
              onClick={() => applySmartPreset('pan')}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Redacts PAN digits & signature"
            >
              <span>💳</span>
              <span>PAN Card</span>
            </button>
          </div>

          {/* Interactive Tools */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canModifyBoxes}
              onClick={() => setActiveTool(activeTool === 'draw' ? 'select' : 'draw')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                activeTool === 'draw'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-white/5 dark:border-white/10 dark:text-white'
              }`}
            >
              {activeTool === 'draw' ? '✏️ Drawing Active (Drag on Image)' : '👆 Select / Move'}
            </button>
            {selectedBoxId && (
              <button
                type="button"
                onClick={removeSelectedBox}
                className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:border-rose-900/40 dark:text-rose-300 cursor-pointer"
              >
                🗑️ Delete Box
              </button>
            )}
            {boxes.length > 0 && (
              <button
                type="button"
                onClick={clearAllBoxes}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs px-2 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Informative Guidance When No ID is Detected Automatically */}
        {boxes.length === 0 && !isScanningCv && !loadingPreview && !loadError && Boolean(imageBitmapSource) && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-200 shrink-0">
            <div className="flex items-center gap-2 text-[11px]">
              <span>💡</span>
              <span>
                No ID document pattern detected automatically in this photo. Click a <strong>Smart Preset</strong> above (Aadhaar, Passport, PAN, DL, Voter ID) or drag with your mouse/touch on the image to draw blackout boxes manually.
              </span>
            </div>
          </div>
        )}

        {actionError && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            <span>⚠️ {actionError}</span>
          </div>
        )}

        {/* Viewport Canvas */}
        <div
          ref={containerRef}
          className="relative flex-1 overflow-auto bg-slate-950/90 p-4 flex items-center justify-center min-h-[360px]"
        >
          {loadingPreview ? (
            <div className="flex flex-col items-center justify-center p-8 space-y-3 text-cyan-400">
              <svg className="h-8 w-8 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <p className="text-xs font-semibold text-slate-300 animate-pulse">
                {activeFile.type === 'application/pdf' || activeFile.name.toLowerCase().endsWith('.pdf')
                  ? 'Rendering PDF page 1 for client-side redaction...'
                  : 'Loading document preview...'}
              </p>
            </div>
          ) : loadError ? (
            <div className="max-w-md rounded-xl border border-amber-500/30 bg-amber-950/40 p-5 text-center space-y-3 text-xs text-amber-200">
              <p className="text-sm font-bold text-amber-300">
                {loadError.isPdf ? '⚠️ PDF Preview Notice' : '⚠️ Image Preview Error'}
              </p>
              <p>{loadError.message}</p>
              <p className="text-[11px] text-slate-400">
                Supported formats: JPG, PNG, WebP, or single-page PDF.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  🔄 Retry Preview
                </button>
                <button
                  type="button"
                  onClick={() => replaceFileInputRef.current?.click()}
                  className="rounded-lg border border-white/20 bg-white/10 text-white px-3 py-1.5 text-xs font-semibold hover:bg-white/15 cursor-pointer"
                >
                  📁 Choose Different File
                </button>
              </div>
            </div>
          ) : (
            <div className="relative shadow-2xl rounded-lg overflow-hidden border border-white/10 touch-none">
              <canvas
                ref={canvasRef}
                onMouseDown={(e) => handleInteractionStart(e.clientX, e.clientY)}
                onMouseMove={(e) => handleInteractionMove(e.clientX, e.clientY)}
                onMouseUp={handleInteractionEnd}
                onTouchStart={(e) => {
                  const touch = e.touches[0];
                  if (touch) handleInteractionStart(touch.clientX, touch.clientY);
                }}
                onTouchMove={(e) => {
                  const touch = e.touches[0];
                  if (touch) handleInteractionMove(touch.clientX, touch.clientY);
                }}
                onTouchEnd={handleInteractionEnd}
                className={`max-h-[60vh] max-w-full object-contain ${
                  activeTool === 'draw' ? 'cursor-crosshair' : 'cursor-pointer'
                }`}
              />
            </div>
          )}
        </div>

        {/* Footer / Burn & Save Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 dark:border-white/10 bg-white dark:bg-slate-900 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>ℹ️</span>
            <span>
              {loadError
                ? 'Upload or retry a valid document preview to enable redaction.'
                : boxes.length === 0
                  ? 'No blackout boxes active yet. Drag on image or pick a Smart Preset.'
                  : `${boxes.length} black redaction ${boxes.length === 1 ? 'box' : 'boxes'} active${extractedData.idType ? ` (${extractedData.idType.replace('_', ' ').toUpperCase()})` : ''}. Click a box to delete or drag to add more.`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={btnGhostCls}>
              Cancel
            </button>
            <button
              type="button"
              disabled={isProcessing || loadingPreview || !imageBitmapSource}
              onClick={handleBurnAndSave}
              title={!imageBitmapSource ? 'Document preview must load before burning redactions' : 'Permanently burn blackout boxes and save masked document'}
              className={`${btnCls} font-bold text-xs py-2 px-4 min-h-0 shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {isProcessing ? (
                <span className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                  Burning Permanent Redactions...
                </span>
              ) : (
                '✓ Burn Redactions & Save Masked ID →'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
