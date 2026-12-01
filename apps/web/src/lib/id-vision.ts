// Free Client-Side Computer Vision & Multi-Document ID Detection Engine
// 100% Free: Runs completely inside the browser sandbox (WebAssembly OCR + Native BarcodeDetector)
// Zero cloud API fees, zero latency, 100% DPDP Act 2023 & UIDAI Section 29 compliance.

export interface ExtractedIdData {
  dateOfBirth?: string; // ISO YYYY-MM-DD format
  idType?: 'aadhaar' | 'passport' | 'driving_license' | 'voter_id' | 'pan' | 'other';
  idNumber?: string;
  fullName?: string;
  gender?: string;
}

export interface SuggestedRedactionBox {
  id: string;
  x: number; // percentage (0-100)
  y: number; // percentage (0-100)
  width: number; // percentage (0-100)
  height: number; // percentage (0-100)
  label: string;
  type: 'aadhaar_digits' | 'aadhaar_qr' | 'mrz' | 'signature' | 'barcode' | 'custom';
}

export interface VisionAnalysisResult {
  isDocumentDetected: boolean;
  detectedType: 'aadhaar' | 'passport' | 'driving_license' | 'voter_id' | 'pan' | 'unknown';
  confidence: number;
  extractedData: ExtractedIdData;
  suggestedBoxes: SuggestedRedactionBox[];
  summary: string;
}

// Global declaration for W3C BarcodeDetector API (Supported in Chrome, Edge, Android, Opera)
interface BarcodeBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DetectedBarcode {
  rawValue: string;
  format: string;
  boundingBox: BarcodeBoundingBox;
  cornerPoints?: Array<{ x: number; y: number }>;
}

declare global {
  interface Window {
    BarcodeDetector?: {
      new (options?: { formats: string[] }): {
        detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
      };
      getSupportedFormats?: () => Promise<string[]>;
    };
  }
}

/**
 * Normalizes any recognized date string (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, etc.) into ISO YYYY-MM-DD.
 */
export function normalizeDateToIso(rawDate: string): string | undefined {
  if (!rawDate) return undefined;
  const clean = rawDate.trim();

  // Already ISO format YYYY-MM-DD
  const isoMatch = clean.match(/^(\d{4})[-/.](\d{2})[-/.](\d{2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  // Indian standard DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const inMatch = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (inMatch) {
    const [, day, month, year] = inMatch;
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    const d = parseInt(day, 10);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Year of Birth only (e.g. YOB="1992")
  const yobMatch = clean.match(/^(\d{4})$/);
  if (yobMatch) {
    const y = parseInt(yobMatch[1], 10);
    if (y >= 1900 && y <= 2100) {
      return `${yobMatch[1]}-01-01`;
    }
  }

  return undefined;
}

/**
 * Parses Aadhaar 2D QR Code payload (both old XML-based QR and numeric/text QR).
 */
export function parseAadhaarQrPayload(payload: string): Partial<ExtractedIdData> {
  const result: Partial<ExtractedIdData> = { idType: 'aadhaar' };
  if (!payload) return result;

  // 1. Check for XML format (<PrintLetterBarcodeData ... />)
  if (payload.includes('PrintLetterBarcodeData') || payload.includes('<?xml')) {
    const dobMatch = payload.match(/dob="([^"]+)"/i);
    if (dobMatch && dobMatch[1]) {
      const iso = normalizeDateToIso(dobMatch[1]);
      if (iso) result.dateOfBirth = iso;
    } else {
      const yobMatch = payload.match(/yob="([^"]+)"/i);
      if (yobMatch && yobMatch[1]) {
        result.dateOfBirth = normalizeDateToIso(yobMatch[1]);
      }
    }

    const nameMatch = payload.match(/name="([^"]+)"/i);
    if (nameMatch && nameMatch[1]) {
      result.fullName = nameMatch[1].trim();
    }

    const genderMatch = payload.match(/gender="([^"]+)"/i);
    if (genderMatch && genderMatch[1]) {
      result.gender = genderMatch[1].trim().toUpperCase();
    }

    const uidMatch = payload.match(/uid="([^"]+)"/i);
    if (uidMatch && uidMatch[1]) {
      const cleanUid = uidMatch[1].replace(/\D/g, '');
      if (cleanUid.length >= 4) {
        result.idNumber = cleanUid.slice(-4);
      }
    }
    return result;
  }

  // 2. Generic Regex search in decoded text
  const dobRegex = /(?:dob|birth|d\.o\.b)[\s:=]*([0-9]{1,2}[-/.]\s*[0-9]{1,2}[-/.]\s*[0-9]{4})/i;
  const genericDobMatch = payload.match(dobRegex);
  if (genericDobMatch && genericDobMatch[1]) {
    const iso = normalizeDateToIso(genericDobMatch[1].replace(/\s+/g, ''));
    if (iso) result.dateOfBirth = iso;
  }

  return result;
}

/**
 * Parses Passport Machine Readable Zone (MRZ) 2-line format (ICAO 9303 TD3).
 */
export function parsePassportMrz(mrzText: string): Partial<ExtractedIdData> {
  const result: Partial<ExtractedIdData> = { idType: 'passport' };
  const lines = mrzText
    .split('\n')
    .map((l) => l.trim().toUpperCase())
    .filter((l) => l.length >= 30 && /^[A-Z0-9<]{30,44}$/.test(l));

  // Find line 1 (starts with P<) and line 2 (contains passport number and DOB)
  const line1 = lines.find((l) => l.startsWith('P<') || (l.startsWith('P') && l[1] === '<'));
  const line2 = lines.find((l) => l !== line1 && /^[A-Z0-9]{7,10}</.test(l)) || (lines.length > 1 ? lines[1] : undefined);

  if (line2) {
    const passNum = line2.slice(0, 9).replace(/</g, '');
    if (passNum) result.idNumber = passNum;

    // DOB in ICAO TD3 format is characters 13-18 (YYMMDD)
    const rawDob = line2.slice(13, 19);
    if (/^\d{6}$/.test(rawDob)) {
      const yy = parseInt(rawDob.slice(0, 2), 10);
      const mm = rawDob.slice(2, 4);
      const dd = rawDob.slice(4, 6);
      const currentYear = new Date().getFullYear() % 100;
      const fullYear = yy > currentYear ? 1900 + yy : 2000 + yy;
      result.dateOfBirth = `${fullYear}-${mm}-${dd}`;
    }
  }

  if (line1) {
    // Line 1 contains P<IND<SURNAME<<GIVEN<NAMES
    const namePart = line1.slice(5).split('<<');
    if (namePart.length >= 2) {
      const surname = namePart[0].replace(/</g, ' ').trim();
      const givenName = namePart[1].replace(/</g, ' ').trim();
      result.fullName = `${givenName} ${surname}`.trim();
    }
  }

  return result;
}

/**
 * Parses PAN card text for PAN number and Date of Birth.
 */
export function parsePanData(text: string): Partial<ExtractedIdData> {
  const result: Partial<ExtractedIdData> = { idType: 'pan' };
  const panRegex = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/;
  const panMatch = text.match(panRegex);
  if (panMatch) {
    result.idNumber = panMatch[1];
  }

  const dobRegex = /\b(\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\b/;
  const dobMatch = text.match(dobRegex);
  if (dobMatch) {
    const iso = normalizeDateToIso(dobMatch[1]);
    if (iso) result.dateOfBirth = iso;
  }

  return result;
}

/**
 * Parses Driving License text for DL number and Date of Birth.
 */
export function parseDlData(text: string): Partial<ExtractedIdData> {
  const result: Partial<ExtractedIdData> = { idType: 'driving_license' };
  const dlRegex = /\b([A-Z]{2}[- ]?[0-9]{2}[- ]?[0-9]{4,11})\b/;
  const dlMatch = text.match(dlRegex);
  if (dlMatch) {
    result.idNumber = dlMatch[1].replace(/[- ]/g, '');
  }

  const dobRegex = /(?:dob|birth|d\.o\.b)[\s:=]*([0-9]{1,2}[-/.]\s*[0-9]{1,2}[-/.]\s*[0-9]{4})/i;
  const dobMatch = text.match(dobRegex);
  if (dobMatch) {
    const iso = normalizeDateToIso(dobMatch[1].replace(/\s+/g, ''));
    if (iso) result.dateOfBirth = iso;
  }

  return result;
}

// Singleton reference to Tesseract OCR worker
let ocrWorkerPromise: Promise<any> | null = null;

async function getOcrWorker() {
  if (typeof window === 'undefined') return null;
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      try {
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker('eng');
        return worker;
      } catch (err) {
        console.warn('Tesseract OCR worker unavailable or offline:', err);
        return null;
      }
    })();
  }
  return ocrWorkerPromise;
}

/**
 * Free Browser-Level Computer Vision ID Analysis.
 * Combines:
 * 1. Native W3C BarcodeDetector (instant C++ 2D QR / Barcode detection)
 * 2. Tesseract.js WebAssembly OCR (client-side text and bounding box recognition)
 * 3. Geometry and statutory document layouts
 */
export async function analyzeDocumentWithVision(
  source: HTMLCanvasElement | HTMLImageElement,
  fileName = '',
  documentTypeHint = '',
  onProgress?: (status: string) => void,
): Promise<VisionAnalysisResult> {
  const width = source.width || 1000;
  const height = source.height || 650;
  const lowerName = fileName.toLowerCase();

  let detectedType: VisionAnalysisResult['detectedType'] = 'unknown';
  let isDocumentDetected = false;
  let confidence = 0;
  const extractedData: ExtractedIdData = {};
  const suggestedBoxes: SuggestedRedactionBox[] = [];
  let summary = '';

  onProgress?.('Scanning image with native Computer Vision...');

  // =========================================================================
  // PASS 1: Native Barcode & QR Code Vision Detector (Instant, 100% Free)
  // =========================================================================
  if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector!({
        formats: ['qr_code', 'data_matrix', 'code_128', 'code_39', 'pdf417'],
      });
      const barcodes = await detector.detect(source);

      if (barcodes && barcodes.length > 0) {
        isDocumentDetected = true;
        confidence = 0.95;

        for (const barcode of barcodes) {
          const raw = barcode.rawValue || '';
          const bb = barcode.boundingBox;

          // Convert bounding box to percentage with 4% safety margin
          const boxX = Math.max(0, Math.round(((bb.x - bb.width * 0.04) / width) * 100));
          const boxY = Math.max(0, Math.round(((bb.y - bb.height * 0.04) / height) * 100));
          const boxW = Math.min(100 - boxX, Math.round(((bb.width * 1.08) / width) * 100));
          const boxH = Math.min(100 - boxY, Math.round(((bb.height * 1.08) / height) * 100));

          // Check for Aadhaar XML QR or UIDAI BigInt Secure QR (>= 100 digits)
          const isNumericSecureQr = /^\d{100,}$/.test(raw.trim());
          if (
            raw.includes('PrintLetterBarcodeData') ||
            raw.includes('uid=') ||
            isNumericSecureQr ||
            lowerName.includes('aadhaar') ||
            lowerName.includes('aadhar')
          ) {
            detectedType = 'aadhaar';
            extractedData.idType = 'aadhaar';
            const parsed = parseAadhaarQrPayload(raw);
            Object.assign(extractedData, parsed);

            // Add auto-detected QR box
            suggestedBoxes.push({
              id: `qr-${Date.now()}`,
              x: boxX,
              y: boxY,
              width: boxW,
              height: boxH,
              label: 'QR CODE (CONFIDENTIAL)',
              type: 'aadhaar_qr',
            });

            // Add tentative 8-digit strip box; Pass 2 OCR will replace this with exact digit pixel bounds if located
            suggestedBoxes.push({
              id: `aadhaar-digits-heuristic-${Date.now()}`,
              x: boxX > 40 ? 15 : 45,
              y: 72,
              width: 38,
              height: 12,
              label: 'XXXX XXXX (UIDAI SEC 29)',
              type: 'aadhaar_digits',
            });

            summary = `Aadhaar QR detected via BarcodeDetector. 2D QR Code & first 8 digits targeted for masking.${
              extractedData.dateOfBirth ? ` Extracted DOB: ${extractedData.dateOfBirth}` : ''
            }`;
            break;
          } else {
            // General barcode detected (e.g. Voter ID / Driver License tracking code)
            suggestedBoxes.push({
              id: `barcode-${Date.now()}`,
              x: boxX,
              y: boxY,
              width: boxW,
              height: boxH,
              label: 'BARCODE REDACTED',
              type: 'barcode',
            });
            isDocumentDetected = true;
            summary = 'Document tracking barcode detected & targeted for redaction.';
          }
        }
      }
    } catch (err) {
      console.warn('BarcodeDetector pass skipped:', err);
    }
  }

  // =========================================================================
  // PASS 2: Client-Side WebAssembly OCR & Text Pattern Recognition
  // =========================================================================
  try {
    onProgress?.('Running local OCR engine (pinpointing digits & DOB)...');
    // Upscale small images (e.g. 500px wide card photos) up to 1400px so OCR reads small digits cleanly
    const ocrCanvas = document.createElement('canvas');
    const maxSourceDim = Math.max(width, height);
    const scale = maxSourceDim < 900 ? Math.min(2.2, 1400 / maxSourceDim) : Math.min(1, 1400 / maxSourceDim);
    ocrCanvas.width = Math.round(width * scale);
    ocrCanvas.height = Math.round(height * scale);
    const ocrCtx = ocrCanvas.getContext('2d');
    if (ocrCtx) {
      ocrCtx.drawImage(source, 0, 0, ocrCanvas.width, ocrCanvas.height);
      const worker = await getOcrWorker();

      if (worker) {
        // tesseract.js v7 requires { blocks: true } to populate lines & words bounding boxes
        const ocrPromise = worker.recognize(ocrCanvas, {}, { text: true, blocks: true });
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('OCR timeout')), 15000),
        );

        const ocrResult = (await Promise.race([ocrPromise, timeoutPromise])) as any;

        if (ocrResult && ocrResult.data) {
          const text = String(ocrResult.data.text || '').toUpperCase();

          type Bbox = { x0: number; y0: number; x1: number; y1: number };
          type OcrWord = { text: string; bbox: Bbox };
          type OcrLine = { text: string; bbox: Bbox; words: OcrWord[] };

          // Flatten tesseract.js v7 blocks -> paragraphs -> lines -> words
          const lines: OcrLine[] = [];
          const words: OcrWord[] = [];
          const blocks = (ocrResult.data.blocks || []) as Array<{
            paragraphs?: Array<{
              lines?: Array<{
                text?: string;
                bbox?: Bbox;
                words?: Array<{ text?: string; bbox?: Bbox }>;
              }>;
            }>;
          }>;
          for (const block of blocks) {
            for (const para of block.paragraphs || []) {
              for (const line of para.lines || []) {
                const lineWords: OcrWord[] = (line.words || [])
                  .filter((w): w is { text: string; bbox: Bbox } => Boolean(w?.text && w?.bbox))
                  .map((w) => ({ text: w.text, bbox: w.bbox }));
                words.push(...lineWords);
                if (line.text && line.bbox) {
                  lines.push({ text: line.text, bbox: line.bbox, words: lineWords });
                }
              }
            }
          }

          // Helper to convert OCR bbox to percentage coordinates on source image
          const toPercentBox = (
            bbox: Bbox,
            label: string,
            type: SuggestedRedactionBox['type'],
            padX = 0.08,
            padY = 0.18,
          ): SuggestedRedactionBox => {
            const rawX = bbox.x0 / scale;
            const rawY = bbox.y0 / scale;
            const rawW = (bbox.x1 - bbox.x0) / scale;
            const rawH = (bbox.y1 - bbox.y0) / scale;
            const x = Math.max(0, Math.round(((rawX - rawW * padX) / width) * 1000) / 10);
            const y = Math.max(0, Math.round(((rawY - rawH * padY) / height) * 1000) / 10);
            const w = Math.min(100 - x, Math.round(((rawW * (1 + padX * 2)) / width) * 1000) / 10);
            const h = Math.min(100 - y, Math.round(((rawH * (1 + padY * 2)) / height) * 1000) / 10);
            return {
              id: `ocr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              x,
              y,
              width: Math.max(2, w),
              height: Math.max(2, h),
              label,
              type,
            };
          };

          const mergeBboxes = (boxesToMerge: Bbox[]): Bbox => ({
            x0: Math.min(...boxesToMerge.map((b) => b.x0)),
            y0: Math.min(...boxesToMerge.map((b) => b.y0)),
            x1: Math.max(...boxesToMerge.map((b) => b.x1)),
            y1: Math.max(...boxesToMerge.map((b) => b.y1)),
          });

          // 2.1 AADHAAR DETECTION via OCR: 12-digit number (e.g., 6870 0624 0742)
          const aadhaarLineRegex = /\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/;
          const uidLine =
            lines.find((l) => !/\bVID\b/i.test(l.text) && aadhaarLineRegex.test(l.text)) ||
            lines.find((l) => aadhaarLineRegex.test(l.text));
          const nonVidText = text
            .split('\n')
            .filter((l) => !/\bVID\b/i.test(l))
            .join('\n');
          const aadhaarMatch = (uidLine?.text || nonVidText).match(aadhaarLineRegex);
          const hasAadhaarKeywords =
            text.includes('GOVERNMENT OF INDIA') ||
            text.includes('UNIQUE IDENTIFICATION') ||
            text.includes('AADHAAR') ||
            text.includes('UIDAI') ||
            /\bVID\s*[:\-]?\s*\d{4}/.test(text);

          if (aadhaarMatch || hasAadhaarKeywords) {
            detectedType = 'aadhaar';
            extractedData.idType = 'aadhaar';
            isDocumentDetected = true;
            confidence = 0.98;

            if (aadhaarMatch) {
              extractedData.idNumber = aadhaarMatch[3];
            }

            // Pinpoint the exact first 8 digits (e.g. "6870 0624" out of "6870 0624 0742")
            let uidBox: SuggestedRedactionBox | null = null;
            if (uidLine && aadhaarMatch) {
              const g1 = aadhaarMatch[1];
              const g2 = aadhaarMatch[2];
              const g3 = aadhaarMatch[3];

              // Find consecutive 3-word group [g1, g2, g3] inside uidLine.words
              const cleanWords = uidLine.words.map((w) => ({
                word: w,
                digits: w.text.replace(/\D/g, ''),
              }));
              let idx = cleanWords.findIndex(
                (cw, i) =>
                  cw.digits === g1 &&
                  cleanWords[i + 1]?.digits === g2 &&
                  cleanWords[i + 2]?.digits === g3,
              );
              if (idx === -1) {
                idx = cleanWords.findIndex(
                  (cw, i) => cw.digits === g1 && cleanWords[i + 1]?.digits === g2,
                );
              }

              if (idx !== -1) {
                // Exact union bbox of first 8 digits (g1 + g2), leaving g3 completely unmasked!
                const first8Bbox = mergeBboxes([cleanWords[idx].word.bbox, cleanWords[idx + 1].word.bbox]);
                uidBox = toPercentBox(first8Bbox, 'XXXX XXXX (UIDAI SEC 29)', 'aadhaar_digits', 0.08, 0.22);
              } else {
                // Fallback: look for merged 12-digit token or mask left 65% of the UID line
                const mergedWord = cleanWords.find((cw) => cw.digits.startsWith(`${g1}${g2}`));
                const targetBox = mergedWord?.word.bbox || uidLine.bbox;
                const partial8Bbox: Bbox = {
                  x0: targetBox.x0,
                  y0: targetBox.y0,
                  x1: targetBox.x0 + (targetBox.x1 - targetBox.x0) * 0.65,
                  y1: targetBox.y1,
                };
                uidBox = toPercentBox(partial8Bbox, 'XXXX XXXX (UIDAI SEC 29)', 'aadhaar_digits', 0.05, 0.22);
              }
            }

            if (uidBox) {
              // Remove any heuristic Pass 1 digit box in favor of the OCR-pinpointed box
              for (let i = suggestedBoxes.length - 1; i >= 0; i--) {
                if (suggestedBoxes[i].id.startsWith('aadhaar-digits-heuristic-')) {
                  suggestedBoxes.splice(i, 1);
                }
              }
              suggestedBoxes.push(uidBox);
            } else if (!suggestedBoxes.some((b) => b.type === 'aadhaar_digits')) {
              suggestedBoxes.push({
                id: `aadhaar-digits-${Date.now()}`,
                x: 28,
                y: 71,
                width: 34,
                height: 12,
                label: 'XXXX XXXX (UIDAI SEC 29)',
                type: 'aadhaar_digits',
              });
            }

            // Also mask first 12 digits of Virtual ID (VID : 9181 8038 5562 3212) if printed below Aadhaar
            const vidRegex = /\bVID\b[\s:]*(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})/i;
            const vidLine = lines.find((l) => vidRegex.test(l.text));
            if (vidLine) {
              const vidMatch = vidLine.text.match(vidRegex);
              if (vidMatch) {
                const [, v1, v2, v3] = vidMatch;
                const vidDigitsWords = vidLine.words.filter((w) => {
                  const d = w.text.replace(/\D/g, '');
                  return d === v1 || d === v2 || d === v3;
                });
                if (vidDigitsWords.length >= 2) {
                  suggestedBoxes.push(
                    toPercentBox(
                      mergeBboxes(vidDigitsWords.map((w) => w.bbox)),
                      'VID MASKED',
                      'aadhaar_digits',
                      0.06,
                      0.2,
                    ),
                  );
                }
              }
            }

            // Extract DOB from OCR text if not already extracted
            if (!extractedData.dateOfBirth) {
              const dobMatch = text.match(/(?:DOB|BIRTH|D\.O\.B)[\s:=]*([0-9]{1,2}[-/.]\s*[0-9]{1,2}[-/.]\s*[0-9]{4})/i);
              if (dobMatch && dobMatch[1]) {
                extractedData.dateOfBirth = normalizeDateToIso(dobMatch[1].replace(/\s+/g, ''));
              }
            }

            summary = `Aadhaar Card detected via OCR. First 8 digits targeted for permanent blackout.${
              extractedData.idNumber ? ` Last 4 digits: ${extractedData.idNumber}.` : ''
            }${extractedData.dateOfBirth ? ` Extracted DOB: ${extractedData.dateOfBirth}` : ''}`;
          }

          // 2.2 PAN CARD DETECTION: Pattern [A-Z]{5}[0-9]{4}[A-Z]
          const panRegex = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/;
          const panMatch = text.match(panRegex);
          const hasPanKeywords = text.includes('INCOME TAX DEPARTMENT') || text.includes('PERMANENT ACCOUNT NUMBER') || text.includes('GOVT. OF INDIA');

          if (panMatch || hasPanKeywords) {
            detectedType = 'pan';
            isDocumentDetected = true;
            confidence = 0.96;

            const panParsed = parsePanData(text);
            Object.assign(extractedData, panParsed);

            // Find word bounding box for PAN number (case-insensitive)
            const panWord = words.find((w) => panRegex.test(w.text.toUpperCase()));
            const panLine = lines.find((l) => panRegex.test(l.text.toUpperCase()));
            if (panWord) {
              // Mask middle characters of PAN while preserving hint or full PAN blackout
              suggestedBoxes.push(
                toPercentBox(panWord.bbox, 'PAN MASKED (IT RULE 114B)', 'custom'),
              );
            } else if (panLine) {
              suggestedBoxes.push(
                toPercentBox(panLine.bbox, 'PAN MASKED (IT RULE 114B)', 'custom'),
              );
            } else {
              suggestedBoxes.push({
                id: `pan-digits-${Date.now()}`,
                x: 10,
                y: 68,
                width: 45,
                height: 14,
                label: 'PAN MASKED (IT RULE 114B)',
                type: 'custom',
              });
            }

            // Also mask specimen signature block (standard bottom right on PAN)
            suggestedBoxes.push({
              id: `pan-sig-${Date.now()}`,
              x: 58,
              y: 70,
              width: 36,
              height: 16,
              label: 'SIGNATURE REDACTED',
              type: 'signature',
            });

            summary = `PAN Card detected. PAN number and holder signature targeted for masking. ${
              extractedData.dateOfBirth ? `Extracted DOB: ${extractedData.dateOfBirth}` : ''
            }`;
          }

          // 2.3 DRIVING LICENSE DETECTION: Pattern [A-Z]{2}[- ]?[0-9]{2}[- ]?[0-9]{4,11}
          const dlRegex = /\b([A-Z]{2}[- ]?[0-9]{2}[- ]?[0-9]{4,11})\b/;
          const dlMatch = text.match(dlRegex);
          const hasDlKeywords = text.includes('DRIVING LICENCE') || text.includes('DRIVING LICENSE') || text.includes('UNION OF INDIA') || text.includes('TRANSPORT DEPARTMENT');

          if (dlMatch || hasDlKeywords) {
            detectedType = 'driving_license';
            isDocumentDetected = true;
            confidence = 0.94;

            const dlParsed = parseDlData(text);
            Object.assign(extractedData, dlParsed);

            // Mask DL core registration serial
            const dlWord = words.find((w) => dlRegex.test(w.text.toUpperCase()));
            const dlLine = lines.find((l) => dlRegex.test(l.text.toUpperCase()));
            if (dlWord) {
              suggestedBoxes.push(
                toPercentBox(dlWord.bbox, 'DL NUMBER MASKED', 'custom'),
              );
            } else if (dlLine) {
              suggestedBoxes.push(
                toPercentBox(dlLine.bbox, 'DL NUMBER MASKED', 'custom'),
              );
            } else {
              suggestedBoxes.push({
                id: `dl-num-${Date.now()}`,
                x: 35,
                y: 25,
                width: 48,
                height: 12,
                label: 'DL NUMBER MASKED (MoRTH)',
                type: 'custom',
              });
            }

            // Mask driver specimen signature
            suggestedBoxes.push({
              id: `dl-sig-${Date.now()}`,
              x: 55,
              y: 65,
              width: 38,
              height: 16,
              label: 'SIGNATURE REDACTED (MoRTH)',
              type: 'signature',
            });

            summary = `Driving License detected. Registration serial & signature targeted for masking. ${
              extractedData.dateOfBirth ? `Extracted DOB: ${extractedData.dateOfBirth}` : ''
            }`;
          }

          // 2.4 PASSPORT DETECTION: 2-line MRZ zone starting with P< or lines with <<<<<
          const hasMrz = text.includes('P<') || text.includes('<<<<') || text.includes('REPUBLIC OF INDIA') || text.includes('PASSPORT');
          if (hasMrz) {
            detectedType = 'passport';
            extractedData.idType = 'passport';
            isDocumentDetected = true;
            confidence = 0.97;

            const passParsed = parsePassportMrz(text);
            Object.assign(extractedData, passParsed);

            // Locate actual MRZ lines dynamically in OCR output
            const mrzLines = lines.filter((l) => {
              const t = l.text.trim().toUpperCase();
              return t.includes('P<') || t.includes('<<<') || /^[A-Z0-9<]{20,}$/.test(t);
            });

            if (mrzLines.length > 0) {
              const mrzBbox = mergeBboxes(mrzLines.map((l) => l.bbox));
              suggestedBoxes.push(
                toPercentBox(mrzBbox, 'MRZ LINES REDACTED (PASSPORT ACT)', 'mrz', 0.04, 0.15),
              );
            } else {
              // Redact bottom 2 MRZ lines (y: 80% to 98%)
              suggestedBoxes.push({
                id: `passport-mrz-${Date.now()}`,
                x: 4,
                y: 80,
                width: 92,
                height: 18,
                label: 'MRZ LINES REDACTED (PASSPORT ACT)',
                type: 'mrz',
              });
            }

            // Redact holder specimen signature
            suggestedBoxes.push({
              id: `passport-sig-${Date.now()}`,
              x: 6,
              y: 65,
              width: 32,
              height: 12,
              label: 'SIGNATURE REDACTED',
              type: 'signature',
            });

            summary = `Passport detected. Machine-Readable Zone (MRZ) & signature targeted for masking. ${
              extractedData.dateOfBirth ? `Extracted DOB: ${extractedData.dateOfBirth}` : ''
            }`;
          }

          // 2.5 VOTER ID DETECTION (EPIC)
          const epicRegex = /\b([A-Z]{3}[0-9]{7})\b/;
          const epicMatch = text.match(epicRegex);
          const hasEpicKeywords = text.includes('ELECTION COMMISSION') || text.includes('ELECTOR') || text.includes('EPIC');
          if (epicMatch || hasEpicKeywords) {
            detectedType = 'voter_id';
            extractedData.idType = 'voter_id';
            isDocumentDetected = true;
            confidence = 0.92;

            if (epicMatch) extractedData.idNumber = epicMatch[1];

            const epicWord = words.find((w) => epicRegex.test(w.text.toUpperCase()));
            if (epicWord) {
              suggestedBoxes.push(
                toPercentBox(epicWord.bbox, 'EPIC MASKED (ECI COMPLIANT)', 'custom'),
              );
            } else {
              suggestedBoxes.push({
                id: `voter-epic-${Date.now()}`,
                x: 15,
                y: 20,
                width: 45,
                height: 14,
                label: 'EPIC MASKED (ECI COMPLIANT)',
                type: 'custom',
              });
            }

            suggestedBoxes.push({
              id: `voter-barcode-${Date.now()}`,
              x: 60,
              y: 20,
              width: 35,
              height: 25,
              label: 'BARCODE REDACTED',
              type: 'barcode',
            });

            summary = 'Voter ID card detected. EPIC identifier & barcode targeted for masking.';
          }

          // Global DOB fallback from OCR text if not extracted yet
          if (!extractedData.dateOfBirth) {
            const genericDobMatch = text.match(/\b([0-9]{1,2}[-/.]\s*[0-9]{1,2}[-/.]\s*[0-9]{4})\b/);
            if (genericDobMatch && genericDobMatch[1]) {
              const iso = normalizeDateToIso(genericDobMatch[1].replace(/\s+/g, ''));
              if (iso) extractedData.dateOfBirth = iso;
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('OCR pass skipped or timed out:', err);
  }

  // =========================================================================
  // PASS 3: File Name & Explicit Hint-Based Layout (Fallback if OCR is silent)
  // =========================================================================
  if (!isDocumentDetected) {
    const isAadhaarHint = lowerName.includes('aadhaar') || lowerName.includes('aadhar') || documentTypeHint === 'aadhaar_masked';
    const isPassportHint = lowerName.includes('passport') || documentTypeHint === 'passport';
    const isDlHint = lowerName.includes('license') || lowerName.includes('licence') || /\bdl\b/.test(lowerName) || documentTypeHint === 'driving_license';
    const isVoterHint = lowerName.includes('voter') || lowerName.includes('epic') || documentTypeHint === 'voter_id';
    const isPanHint = /\bpan\b/.test(lowerName) || documentTypeHint === 'pan';

    if (isAadhaarHint) {
      isDocumentDetected = true;
      detectedType = 'aadhaar';
      extractedData.idType = 'aadhaar';
      confidence = 0.85;
      suggestedBoxes.push(
        {
          id: `aadhaar-digits-${Date.now()}`,
          x: 28,
          y: 71,
          width: 34,
          height: 12,
          label: 'XXXX XXXX (UIDAI SEC 29)',
          type: 'aadhaar_digits',
        },
        {
          id: `aadhaar-qr-${Date.now()}`,
          x: 64,
          y: 50,
          width: 30,
          height: 42,
          label: 'QR CODE (CONFIDENTIAL)',
          type: 'aadhaar_qr',
        },
      );
      summary = 'Aadhaar Layout: First 8 digits (XXXX XXXX) & 2D demographic QR code targeted for permanent blackout.';
    } else if (isPassportHint) {
      isDocumentDetected = true;
      detectedType = 'passport';
      extractedData.idType = 'passport';
      confidence = 0.85;
      suggestedBoxes.push(
        {
          id: `passport-mrz-${Date.now()}`,
          x: 4,
          y: 80,
          width: 92,
          height: 18,
          label: 'MRZ LINES REDACTED (PASSPORT ACT)',
          type: 'mrz',
        },
        {
          id: `passport-sig-${Date.now()}`,
          x: 6,
          y: 65,
          width: 32,
          height: 12,
          label: 'SIGNATURE REDACTED',
          type: 'signature',
        },
      );
      summary = 'Passport Layout: Machine-Readable Zone (MRZ) & specimen signature auto-targeted.';
    } else if (isDlHint) {
      isDocumentDetected = true;
      detectedType = 'driving_license';
      extractedData.idType = 'driving_license';
      confidence = 0.85;
      suggestedBoxes.push(
        {
          id: `dl-num-${Date.now()}`,
          x: 35,
          y: 25,
          width: 48,
          height: 12,
          label: 'DL NUMBER MASKED (MoRTH)',
          type: 'custom',
        },
        {
          id: `dl-sig-${Date.now()}`,
          x: 55,
          y: 65,
          width: 38,
          height: 16,
          label: 'SIGNATURE REDACTED (MoRTH)',
          type: 'signature',
        },
      );
      summary = 'Driving License Layout: Number strip & holder signature auto-targeted for identity protection.';
    } else if (isVoterHint) {
      isDocumentDetected = true;
      detectedType = 'voter_id';
      extractedData.idType = 'voter_id';
      confidence = 0.85;
      suggestedBoxes.push(
        {
          id: `voter-epic-${Date.now()}`,
          x: 15,
          y: 20,
          width: 45,
          height: 14,
          label: 'EPIC MASKED (ECI COMPLIANT)',
          type: 'custom',
        },
        {
          id: `voter-barcode-${Date.now()}`,
          x: 60,
          y: 20,
          width: 35,
          height: 25,
          label: 'BARCODE REDACTED',
          type: 'barcode',
        },
      );
      summary = 'Voter ID Layout: Tracking barcode & serial number targeted for masking.';
    } else if (isPanHint) {
      isDocumentDetected = true;
      detectedType = 'pan';
      extractedData.idType = 'pan';
      confidence = 0.85;
      suggestedBoxes.push(
        {
          id: `pan-digits-${Date.now()}`,
          x: 10,
          y: 68,
          width: 45,
          height: 14,
          label: 'PAN MASKED (IT RULE 114B)',
          type: 'custom',
        },
        {
          id: `pan-sig-${Date.now()}`,
          x: 58,
          y: 70,
          width: 36,
          height: 16,
          label: 'SIGNATURE REDACTED',
          type: 'signature',
        },
      );
      summary = 'PAN Card Layout: Middle digits & specimen signature targeted for masking.';
    }
  }

  // =========================================================================
  // PASS 4: Non-ID Image Protection (e.g. photo of keyboard, room, random object)
  // =========================================================================
  if (!isDocumentDetected) {
    onProgress?.('Analysis complete: No ID document detected.');
    return {
      isDocumentDetected: false,
      detectedType: 'unknown',
      confidence: 0,
      extractedData: {},
      suggestedBoxes: [], // CRUCIAL: Zero false-positive boxes!
      summary: 'No standard ID pattern automatically detected. Tap a Smart Preset above or drag on the image to draw redactions manually.',
    };
  }

  onProgress?.(`Analysis complete: ${detectedType.toUpperCase()} document detected.`);
  return {
    isDocumentDetected,
    detectedType,
    confidence,
    extractedData,
    suggestedBoxes,
    summary,
  };
}
