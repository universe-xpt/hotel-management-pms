/**
 * Pure deterministic unit conversion, recipe costing, and non-AI reorder math
 * shared across @erp/api and @erp/web.
 */

export type NormalizedUnitFamily = 'mass' | 'volume' | 'count';

export interface CanonicalUnit {
  family: NormalizedUnitFamily;
  code: 'kg' | 'g' | 'l' | 'ml' | 'count';
  factorToBase: number; // relative to 'kg' (mass) or 'l' (volume) or 1 (count)
  shortLabel: string;
}

/**
 * Maps human labels from `property_lookups` / legacy SKUs like:
 * "kg (Kilograms)", "grams (g)", "litres (Litres)", "l", "ml (Millilitres)", "bottles", "pcs (Pieces)"
 */
export function normalizeUnit(rawUnit: string | null | undefined): CanonicalUnit {
  const s = (rawUnit || '').trim().toLowerCase();
  if (!s) {
    return { family: 'count', code: 'count', factorToBase: 1, shortLabel: 'pcs' };
  }

  // Mass family (base = kg)
  if (s === 'g' || s === 'gm' || s === 'gms' || s.startsWith('gram') || s.includes('(g)')) {
    return { family: 'mass', code: 'g', factorToBase: 0.001, shortLabel: 'g' };
  }
  if (s === 'kg' || s === 'kgs' || s.startsWith('kg ') || s.includes('kilogram')) {
    return { family: 'mass', code: 'kg', factorToBase: 1, shortLabel: 'kg' };
  }

  // Volume family (base = l)
  if (s === 'ml' || s.startsWith('ml ') || s.includes('millilit')) {
    return { family: 'volume', code: 'ml', factorToBase: 0.001, shortLabel: 'ml' };
  }
  if (s === 'l' || s === 'ltr' || s === 'ltrs' || s.startsWith('litre') || s.startsWith('liter')) {
    return { family: 'volume', code: 'l', factorToBase: 1, shortLabel: 'l' };
  }

  // Discrete count units (1:1 unless explicitly converted by user)
  const short = s.split(/\s+/)[0] || 'pcs';
  return { family: 'count', code: 'count', factorToBase: 1, shortLabel: short };
}

export function areUnitsCompatible(unitA?: string | null, unitB?: string | null): boolean {
  const a = normalizeUnit(unitA);
  const b = normalizeUnit(unitB);
  if (a.family !== b.family) return false;
  if (a.family === 'count') {
    return a.shortLabel === b.shortLabel || !unitA || !unitB;
  }
  return true;
}

/**
 * Returns valid recipe input units for a given SKU storage unit.
 * E.g. storage "kg" -> ["grams", "kg"], storage "litres" -> ["ml", "litres"].
 */
export function getCompatibleRecipeUnits(storageUnit: string): Array<{ value: string; label: string }> {
  const norm = normalizeUnit(storageUnit);
  if (norm.family === 'mass') {
    return [
      { value: 'grams', label: 'grams (g)' },
      { value: storageUnit, label: storageUnit },
    ];
  }
  if (norm.family === 'volume') {
    return [
      { value: 'ml', label: 'ml (Millilitres)' },
      { value: storageUnit, label: storageUnit },
    ];
  }
  return [{ value: storageUnit, label: storageUnit }];
}

/**
 * Converts `quantity` expressed in `fromUnit` into `toStorageUnit` (rounds cleanly to 4 decimals).
 */
export function convertToStorageUnit(
  quantity: number,
  fromUnit: string | null | undefined,
  toStorageUnit: string | null | undefined,
): { convertedQty: number; conversionApplied: boolean; ratio: number } {
  const qty = Number(quantity) || 0;
  if (qty === 0) return { convertedQty: 0, conversionApplied: false, ratio: 1 };

  const from = normalizeUnit(fromUnit || toStorageUnit);
  const to = normalizeUnit(toStorageUnit || fromUnit);

  if (from.family !== to.family) {
    // Fallback 1:1 if mismatched discrete labels
    return { convertedQty: Math.round(qty * 1000) / 1000, conversionApplied: false, ratio: 1 };
  }

  if (from.family === 'count') {
    return { convertedQty: Math.round(qty * 1000) / 1000, conversionApplied: false, ratio: 1 };
  }

  const ratio = from.factorToBase / to.factorToBase;
  const converted = Math.round(qty * ratio * 10000) / 10000;
  return {
    convertedQty: Math.round(converted * 1000) / 1000,
    conversionApplied: Math.abs(ratio - 1) > 0.00001,
    ratio,
  };
}

export interface ReorderCalculationInput {
  currentStock: number;
  minimumAlertStock: number;
  parLevel: number;
  reorderPoint: number;
  leadTimeDays: number;
  isPerishable: boolean;
  /** Historical average daily consumption over the lookback window */
  avgDailyUsage: number;
  /** Consumption recorded today so far */
  consumedToday: number;
  /** Known confirmed Banquet + expected Housekeeping demand in target horizon */
  scheduledEventDemand: number;
  /** Quantity already ordered in open Purchase Orders not yet received */
  onOrderQty: number;
  costPerUnit: number;
  horizonDays: 1 | 7 | 30;
}

export type ReorderUrgency = 'CRITICAL' | 'ORDER_TONIGHT' | 'REORDER_SOON' | 'OK';

export interface ReorderCalculationResult {
  horizonDemand: number;
  targetStockLevel: number;
  netAvailableAfterOrders: number;
  suggestedOrderQty: number;
  estimatedOrderCost: number;
  daysOfStockLeft: number | null;
  urgency: ReorderUrgency;
}

/**
 * Deterministic hospitality purchasing formula (zero AI):
 * - Forecasts usage from trailing Average Daily Usage (ADU) + Confirmed Banquets/Housekeeping demand
 * - Accounts for supplier lead time, minimum safety stock / par level, and pending open Purchase Orders
 * - Avoids over-ordering short shelf-life perishables when horizon is 7/30 days unless weekly planning needs bulk view
 */
export function computeDeterministicReorder(input: ReorderCalculationInput): ReorderCalculationResult {
  const current = Number(input.currentStock) || 0;
  const minAlert = Math.max(0, Number(input.minimumAlertStock) || 0);
  const par = Math.max(minAlert, Number(input.parLevel) || minAlert * 2);
  const reorderPt = Math.max(0, Number(input.reorderPoint) || minAlert);
  const leadDays = Math.max(0, Number(input.leadTimeDays) || 1);
  const adu = Math.max(0, Number(input.avgDailyUsage) || 0);
  const scheduled = Math.max(0, Number(input.scheduledEventDemand) || 0);
  const onOrder = Math.max(0, Number(input.onOrderQty) || 0);
  const cost = Math.max(0, Number(input.costPerUnit) || 0);

  // Use effective daily run-rate: max(ADU, today's consumption * 0.5 only when ADU is zero on day 1)
  const effectiveAdu = adu > 0 ? adu : Number(input.consumedToday) > 0 ? Number(input.consumedToday) : 0;

  const daysOfStockLeft =
    effectiveAdu > 0 ? Math.max(0, Math.round(((current + onOrder) / effectiveAdu) * 10) / 10) : null;

  // Target days to cover = horizonDays + leadTimeDays (capped for daily perishables in 1-day view)
  const coverageDays =
    input.horizonDays === 1
      ? 1 + Math.min(leadDays, 1) // Tonight's order covers tomorrow + delivery buffer
      : input.horizonDays + leadDays;

  const forecastUsage = effectiveAdu * coverageDays;

  // Safety buffer: reorder point for tomorrow, or par_level floor for weekly/monthly
  const safetyBuffer = input.horizonDays === 1 ? Math.max(minAlert, effectiveAdu * 0.5) : Math.max(par, minAlert);

  const rawTarget = Math.max(safetyBuffer, forecastUsage + scheduled + minAlert);
  const netAvailable = current + onOrder;
  const rawShortfall = Math.max(0, rawTarget - netAvailable);
  const suggestedOrderQty = Math.round(rawShortfall * 100) / 100;
  const estimatedOrderCost = Math.round(suggestedOrderQty * cost * 100) / 100;

  let urgency: ReorderUrgency = 'OK';
  if (current <= 0 || (daysOfStockLeft !== null && daysOfStockLeft < 1) || (scheduled > 0 && current < scheduled)) {
    urgency = 'CRITICAL';
  } else if (
    current <= reorderPt ||
    (daysOfStockLeft !== null && daysOfStockLeft <= leadDays + 1) ||
    (input.horizonDays === 1 && suggestedOrderQty > 0 && (input.isPerishable || current <= minAlert * 1.25))
  ) {
    urgency = 'ORDER_TONIGHT';
  } else if (suggestedOrderQty > 0) {
    urgency = 'REORDER_SOON';
  }

  return {
    horizonDemand: Math.round((forecastUsage + scheduled) * 100) / 100,
    targetStockLevel: Math.round(rawTarget * 100) / 100,
    netAvailableAfterOrders: Math.round(netAvailable * 100) / 100,
    suggestedOrderQty,
    estimatedOrderCost,
    daysOfStockLeft,
    urgency,
  };
}
