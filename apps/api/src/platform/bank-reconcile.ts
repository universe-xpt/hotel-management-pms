export interface ParsedBankCredit {
  txnDate: string | null;
  utrNumber: string;
  narration: string;
  creditAmount: number;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseIsoDate(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

  const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${yr}-${month}-${day}`;
    }
  }

  const dMonY = clean.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[-\s](\d{2,4})$/);
  if (dMonY) {
    const months: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };
    const m = months[dMonY[2].toLowerCase()];
    if (m) {
      const yr = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
      return `${yr}-${m}-${dMonY[1].padStart(2, '0')}`;
    }
  }

  return null;
}

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/[₹$,\s]/g, '').replace(/\((?:cr|dr)\)$/i, '').trim();
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
}

function extractUtrFromText(text: string): string | null {
  // Explicit UPI / IMPS / NEFT / RTGS / UTR patterns in Indian bank narrations
  const upiSlash = text.match(/(?:UPI|IMPS|UTR|RRN)[/:\-\s]+([A-Za-z0-9]{10,24})/i);
  if (upiSlash) return upiSlash[1].toUpperCase();

  const neftMatch = text.match(/(?:NEFT|RTGS)[/:\-\s]+([A-Za-z0-9]{8,24})/i);
  if (neftMatch) return neftMatch[1].toUpperCase();

  // Standalone 12-16 digit NPCI RRN / UTR numbers
  const rrnDigits = text.match(/\b(\d{12,18})\b/);
  if (rrnDigits) return rrnDigits[1];

  return null;
}

/**
 * Deterministically parses uploaded CSV/TSV/copy-pasted Indian bank statements
 * (HDFC, ICICI, SBI, Axis, Kotak, or Razorpay settlement rows) into verified credit entries.
 */
export function parseBankStatementCredits(rawText: string): ParsedBankCredit[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const firstDelimiter = lines[0].includes('\t') ? '\t' : lines[0].includes('|') ? '|' : ',';
  const headerCells = splitCsvLine(lines[0], firstDelimiter).map((h) => h.toLowerCase());

  const hasHeader = headerCells.some((h) =>
    /date|narration|description|particular|utr|ref|credit|deposit|amount/.test(h),
  );

  const dateCol = hasHeader ? headerCells.findIndex((h) => /date/.test(h)) : -1;
  const narrCol = hasHeader ? headerCells.findIndex((h) => /narration|description|particular|remark/.test(h)) : -1;
  const refCol = hasHeader ? headerCells.findIndex((h) => /utr|rrn|chq|ref/.test(h)) : -1;
  const creditCol = hasHeader ? headerCells.findIndex((h) => /credit|deposit|cr\b/.test(h)) : -1;
  const debitCol = hasHeader ? headerCells.findIndex((h) => /debit|withdraw|dr\b/.test(h)) : -1;
  const amountCol = hasHeader ? headerCells.findIndex((h) => /amount/.test(h)) : -1;

  const startIndex = hasHeader ? 1 : 0;
  const seenUtrs = new Set<string>();
  const results: ParsedBankCredit[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const delimiter = lines[i].includes('\t') ? '\t' : lines[i].includes('|') ? '|' : ',';
    const cells = splitCsvLine(lines[i], delimiter);
    if (cells.length === 0) continue;

    // Determine credit amount
    let creditAmount = 0;
    if (creditCol >= 0 && cells[creditCol] !== undefined) {
      creditAmount = parseAmount(cells[creditCol]);
    } else if (amountCol >= 0 && cells[amountCol] !== undefined) {
      const rawAmt = cells[amountCol];
      if (/dr$/i.test(rawAmt.trim()) || rawAmt.trim().startsWith('-')) continue;
      creditAmount = parseAmount(rawAmt);
    } else {
      // Fallback: find rightmost positive money cell that isn't obviously a running balance if there are 2+ numbers
      const numericCells = cells
        .map((c, idx) => ({ idx, val: parseAmount(c), raw: c }))
        .filter((x) => x.val > 0 && !/^\d{10,18}$/.test(x.raw.trim()));
      if (debitCol >= 0 && cells[debitCol] && parseAmount(cells[debitCol]) > 0 && numericCells.length === 1) {
        continue;
      }
      if (numericCells.length > 0) {
        creditAmount = numericCells[0].val;
      }
    }

    if (creditAmount <= 0) continue;

    const fullRowText = cells.join(' ');
    const txnDate =
      (dateCol >= 0 ? parseIsoDate(cells[dateCol]) : null) ||
      cells.map(parseIsoDate).find((d) => d !== null) ||
      null;

    const narration =
      (narrCol >= 0 && cells[narrCol]) ||
      cells.reduce((best, c) => (c.length > best.length ? c : best), '') ||
      fullRowText;

    const explicitRef = refCol >= 0 ? cells[refCol]?.trim() : '';
    const utrNumber =
      (explicitRef && explicitRef.length >= 6 ? explicitRef.toUpperCase() : null) ||
      extractUtrFromText(fullRowText);

    if (!utrNumber) continue;
    const utrKey = utrNumber.toLowerCase();
    if (seenUtrs.has(utrKey)) continue;
    seenUtrs.add(utrKey);

    results.push({
      txnDate,
      utrNumber,
      narration: narration.slice(0, 300),
      creditAmount,
    });
  }

  return results;
}
