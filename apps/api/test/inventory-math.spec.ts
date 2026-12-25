import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areUnitsCompatible,
  computeDeterministicReorder,
  convertToStorageUnit,
  getCompatibleRecipeUnits,
  normalizeUnit,
} from '@erp/shared';

test('unit normalization and conversion converts grams/kg and ml/litres deterministically', () => {
  assert.equal(normalizeUnit('grams (g)').code, 'g');
  assert.equal(normalizeUnit('kg (Kilograms)').code, 'kg');
  assert.equal(normalizeUnit('ml (Millilitres)').code, 'ml');
  assert.equal(normalizeUnit('litres (Litres)').code, 'l');

  const gToKg = convertToStorageUnit(250, 'grams (g)', 'kg (Kilograms)');
  assert.equal(gToKg.convertedQty, 0.25);
  assert.equal(gToKg.conversionApplied, true);

  const mlToL = convertToStorageUnit(150, 'ml', 'litres');
  assert.equal(mlToL.convertedQty, 0.15);
  assert.equal(mlToL.conversionApplied, true);

  const fineSpice = convertToStorageUnit(5, 'grams', 'kg');
  assert.equal(fineSpice.convertedQty, 0.005);

  const countUnits = convertToStorageUnit(2, 'bottles', 'bottles');
  assert.equal(countUnits.convertedQty, 2);
  assert.equal(countUnits.conversionApplied, false);

  assert.equal(areUnitsCompatible('grams', 'kg'), true);
  assert.equal(areUnitsCompatible('ml', 'kg'), false);
  assert.equal(getCompatibleRecipeUnits('kg').some((u) => u.value === 'grams'), true);
});

test('deterministic nightly reorder sheet calculates tomorrow perishable shortfall with banquets & open POs', () => {
  // Paneer: 3 kg on hand, 5 kg/day average usage, 4 kg tomorrow banquet demand, 4 kg min alert, 2 kg open PO coming
  const res = computeDeterministicReorder({
    currentStock: 3,
    minimumAlertStock: 4,
    parLevel: 15,
    reorderPoint: 5,
    leadTimeDays: 1,
    isPerishable: true,
    avgDailyUsage: 5,
    consumedToday: 5,
    scheduledEventDemand: 4,
    onOrderQty: 2,
    costPerUnit: 320,
    horizonDays: 1,
  });

  // Coverage days = 1 + 1 = 2 -> forecastUsage = 10, target = 10 + 4 + 4 = 18; net available = 3 + 2 = 5 -> order = 13 kg
  assert.equal(res.suggestedOrderQty, 13);
  assert.equal(res.estimatedOrderCost, 4160);
  assert.equal(res.urgency, 'CRITICAL');
  assert.equal(res.daysOfStockLeft, 1);
});

test('deterministic weekly reorder respects par level and open PO deduction without AI', () => {
  // Dry Rice: 25 kg on hand, 3 kg/day ADU, 1d lead time, 30 kg par level, 10 kg already on PO, no events
  const res = computeDeterministicReorder({
    currentStock: 25,
    minimumAlertStock: 10,
    parLevel: 30,
    reorderPoint: 15,
    leadTimeDays: 1,
    isPerishable: false,
    avgDailyUsage: 3,
    consumedToday: 2,
    scheduledEventDemand: 0,
    onOrderQty: 10,
    costPerUnit: 120,
    horizonDays: 7,
  });

  // coverageDays = 7 + 1 = 8 -> forecast = 24; rawTarget = max(30, 24 + 0 + 10) = 34; netAvailable = 35 -> order = 0
  assert.equal(res.netAvailableAfterOrders, 35);
  assert.equal(res.suggestedOrderQty, 0);
  assert.equal(res.urgency, 'OK');
});

test('stock dropping negative or below confirmed tomorrow banquet triggers CRITICAL urgency', () => {
  const res = computeDeterministicReorder({
    currentStock: -0.5,
    minimumAlertStock: 2,
    parLevel: 10,
    reorderPoint: 3,
    leadTimeDays: 1,
    isPerishable: true,
    avgDailyUsage: 1.5,
    consumedToday: 2,
    scheduledEventDemand: 0,
    onOrderQty: 0,
    costPerUnit: 200,
    horizonDays: 1,
  });

  assert.equal(res.urgency, 'CRITICAL');
  assert.ok(res.suggestedOrderQty >= 5.5);
});
