import { Injectable } from '@nestjs/common';
import {
  computeDeterministicReorder,
  convertToStorageUnit,
  type ReorderUrgency,
} from '@erp/shared';

export interface BomOrderLine {
  menuItemId?: string | null;
  kotOrderItemId?: string | null;
  itemName: string;
  quantity: number;
}

export interface ShortageWarning {
  rawMaterialId: string;
  materialName: string;
  unit: string;
  availableStock: number;
  requiredQty: number;
  shortfallQty: number;
  dishesAffected: string[];
  status: 'OUT_OF_STOCK' | 'INSUFFICIENT' | 'LOW_AFTER_ORDER';
}

@Injectable()
export class InventoryBomService {
  /**
   * Computes aggregated ingredient shortages BEFORE punching an order so POS / Guest Portal
   * can warn waitstaff/guests without hard-blocking kitchen overrides.
   */
  async previewCartShortages(
    c: any,
    propertyId: string,
    items: Array<{ menuItemId?: string | null; itemName: string; quantity: number }>,
  ): Promise<{ hasWarnings: boolean; warnings: ShortageWarning[] }> {
    const validMenuIds = Array.from(
      new Set(items.map((i) => i.menuItemId).filter((id): id is string => Boolean(id))),
    );
    if (validMenuIds.length === 0) {
      return { hasWarnings: false, warnings: [] };
    }

    const recipeRows = (
      await c.query(
        `SELECT dr.menu_item_id AS "menuItemId",
                dr.raw_material_id AS "rawMaterialId",
                dr.quantity_per_portion::float8 AS "quantityPerPortion",
                coalesce(dr.recipe_unit, rm.unit) AS "recipeUnit",
                rm.name AS "materialName",
                rm.unit AS "storageUnit",
                rm.current_stock::float8 AS "currentStock",
                rm.minimum_alert_stock::float8 AS "minimumAlertStock"
         FROM dish_recipes dr
         JOIN raw_materials rm ON rm.id = dr.raw_material_id
         WHERE dr.property_id = $1
           AND rm.is_active = true
           AND dr.menu_item_id = ANY($2::uuid[])`,
        [propertyId, validMenuIds],
      )
    ).rows;

    if (recipeRows.length === 0) {
      return { hasWarnings: false, warnings: [] };
    }

    const demandByMat = new Map<
      string,
      {
        materialName: string;
        storageUnit: string;
        currentStock: number;
        minAlert: number;
        requiredQty: number;
        dishes: Set<string>;
      }
    >();

    for (const item of items) {
      if (!item.menuItemId || item.quantity <= 0) continue;
      const itemRecipes = recipeRows.filter((r: any) => r.menuItemId === item.menuItemId);
      for (const r of itemRecipes) {
        const { convertedQty } = convertToStorageUnit(
          Number(r.quantityPerPortion) * Number(item.quantity),
          r.recipeUnit,
          r.storageUnit,
        );
        const cur = demandByMat.get(r.rawMaterialId) ?? {
          materialName: r.materialName,
          storageUnit: r.storageUnit,
          currentStock: Number(r.currentStock),
          minAlert: Number(r.minimumAlertStock),
          requiredQty: 0,
          dishes: new Set<string>(),
        };
        cur.requiredQty = Math.round((cur.requiredQty + convertedQty) * 1000) / 1000;
        cur.dishes.add(item.itemName);
        demandByMat.set(r.rawMaterialId, cur);
      }
    }

    const warnings: ShortageWarning[] = [];
    for (const [rawMaterialId, d] of demandByMat.entries()) {
      const remaining = Math.round((d.currentStock - d.requiredQty) * 1000) / 1000;
      if (d.currentStock <= 0) {
        warnings.push({
          rawMaterialId,
          materialName: d.materialName,
          unit: d.storageUnit,
          availableStock: d.currentStock,
          requiredQty: d.requiredQty,
          shortfallQty: Math.round((d.requiredQty - Math.max(0, d.currentStock)) * 1000) / 1000,
          dishesAffected: Array.from(d.dishes),
          status: 'OUT_OF_STOCK',
        });
      } else if (remaining < 0) {
        warnings.push({
          rawMaterialId,
          materialName: d.materialName,
          unit: d.storageUnit,
          availableStock: d.currentStock,
          requiredQty: d.requiredQty,
          shortfallQty: Math.abs(remaining),
          dishesAffected: Array.from(d.dishes),
          status: 'INSUFFICIENT',
        });
      } else if (remaining <= d.minAlert) {
        warnings.push({
          rawMaterialId,
          materialName: d.materialName,
          unit: d.storageUnit,
          availableStock: d.currentStock,
          requiredQty: d.requiredQty,
          shortfallQty: 0,
          dishesAffected: Array.from(d.dishes),
          status: 'LOW_AFTER_ORDER',
        });
      }
    }

    return { hasWarnings: warnings.length > 0, warnings };
  }

  /**
   * Computes servable portions & ingredient warnings per dish for POS & Captain UI badges.
   */
  async getMenuAvailability(c: any, propertyId: string) {
    const rows = (
      await c.query(
        `SELECT dr.menu_item_id AS "menuItemId",
                dr.raw_material_id AS "rawMaterialId",
                dr.quantity_per_portion::float8 AS "quantityPerPortion",
                coalesce(dr.recipe_unit, rm.unit) AS "recipeUnit",
                rm.name AS "materialName",
                rm.unit AS "storageUnit",
                rm.current_stock::float8 AS "currentStock",
                rm.minimum_alert_stock::float8 AS "minimumAlertStock"
         FROM dish_recipes dr
         JOIN raw_materials rm ON rm.id = dr.raw_material_id
         WHERE dr.property_id = $1 AND rm.is_active = true`,
        [propertyId],
      )
    ).rows;

    const byDish = new Map<
      string,
      {
        possiblePortions: number | null;
        lowIngredients: Array<{
          materialName: string;
          currentStock: number;
          requiredPerPortion: number;
          unit: string;
          status: 'OUT' | 'LOW';
        }>;
      }
    >();

    for (const r of rows) {
      const { convertedQty } = convertToStorageUnit(
        Number(r.quantityPerPortion),
        r.recipeUnit,
        r.storageUnit,
      );
      if (convertedQty <= 0) continue;

      const stock = Number(r.currentStock);
      const minAlert = Number(r.minimumAlertStock);
      const portionsFromThis = stock <= 0 ? 0 : Math.floor(stock / convertedQty);

      const entry = byDish.get(r.menuItemId) ?? {
        possiblePortions: null,
        lowIngredients: [],
      };
      entry.possiblePortions =
        entry.possiblePortions === null
          ? portionsFromThis
          : Math.min(entry.possiblePortions, portionsFromThis);

      if (portionsFromThis <= 0) {
        entry.lowIngredients.push({
          materialName: r.materialName,
          currentStock: stock,
          requiredPerPortion: convertedQty,
          unit: r.storageUnit,
          status: 'OUT',
        });
      } else if (stock <= minAlert || portionsFromThis <= 5) {
        entry.lowIngredients.push({
          materialName: r.materialName,
          currentStock: stock,
          requiredPerPortion: convertedQty,
          unit: r.storageUnit,
          status: 'LOW',
        });
      }

      byDish.set(r.menuItemId, entry);
    }

    const result: Record<
      string,
      {
        hasRecipe: boolean;
        possiblePortions: number | null;
        lowIngredients: Array<{
          materialName: string;
          currentStock: number;
          requiredPerPortion: number;
          unit: string;
          status: 'OUT' | 'LOW';
        }>;
      }
    > = {};
    for (const [dishId, val] of byDish.entries()) {
      result[dishId] = { hasRecipe: true, ...val };
    }
    return result;
  }

  /**
   * Authoritative transactional BOM depletion used by Restaurant POS, KOT Rounds,
   * Room Service Guest Portal, and Aggregator Delivery Orders.
   * Uses unit conversion (g -> kg, ml -> l) and allows perpetual deficit balances without clamping.
   */
  async deductBomForOrderItems(
    c: any,
    params: {
      tenantId: string;
      propertyId: string;
      referenceId: string;
      department?: string;
      loggedBy?: string;
      orderSourceLabel: string;
      items: BomOrderLine[];
    },
  ): Promise<{
    deductedMovements: number;
    shortages: Array<{ materialName: string; unit: string; newStock: number }>;
  }> {
    const validMenuIds = Array.from(
      new Set(params.items.map((i) => i.menuItemId).filter((id): id is string => Boolean(id))),
    );
    if (validMenuIds.length === 0) {
      return { deductedMovements: 0, shortages: [] };
    }

    const recipesRes = await c.query(
      `SELECT dr.menu_item_id AS "menuItemId",
              dr.raw_material_id AS "rawMaterialId",
              dr.quantity_per_portion::float8 AS "quantityPerPortion",
              coalesce(dr.recipe_unit, rm.unit) AS "recipeUnit",
              rm.unit AS "storageUnit"
       FROM dish_recipes dr
       JOIN raw_materials rm ON rm.id = dr.raw_material_id
       WHERE dr.property_id = $1 AND dr.menu_item_id = ANY($2::uuid[])`,
      [params.propertyId, validMenuIds],
    );
    if (recipesRes.rows.length === 0) {
      return { deductedMovements: 0, shortages: [] };
    }

    const matIds = Array.from(
      new Set(recipesRes.rows.map((r: any) => String(r.rawMaterialId))),
    ).sort();

    // Deterministic row locks prevent deadlocks during concurrent table KOT blasts
    const lockedMats = (
      await c.query(
        `SELECT id, name, unit, current_stock::float8 AS "currentStock",
                minimum_alert_stock::float8 AS "minimumAlertStock",
                cost_per_unit::float8 AS "costPerUnit"
         FROM raw_materials
         WHERE property_id = $1 AND id = ANY($2::uuid[])
         ORDER BY id ASC
         FOR UPDATE`,
        [params.propertyId, matIds],
      )
    ).rows;
    const matMap = new Map<string, any>(lockedMats.map((m: any) => [m.id, m]));

    let deductedMovements = 0;
    const shortagesMap = new Map<string, { materialName: string; unit: string; newStock: number }>();

    for (const item of params.items) {
      if (!item.menuItemId || item.quantity <= 0) continue;
      const dishRecipes = recipesRes.rows.filter((r: any) => r.menuItemId === item.menuItemId);
      for (const rec of dishRecipes) {
        const mat = matMap.get(rec.rawMaterialId);
        if (!mat) continue;

        const rawRecipeTotal = Math.round(Number(rec.quantityPerPortion) * Number(item.quantity) * 1000) / 1000;
        const { convertedQty, conversionApplied } = convertToStorageUnit(
          rawRecipeTotal,
          rec.recipeUnit,
          mat.unit,
        );
        if (convertedQty <= 0) continue;

        const updRes = await c.query(
          `UPDATE raw_materials
           SET current_stock = current_stock - $1,
               updated_at = now()
           WHERE id = $2 AND property_id = $3
           RETURNING current_stock::float8 AS "currentStock"`,
          [convertedQty, mat.id, params.propertyId],
        );
        const newStock = Number(updRes.rows[0]?.currentStock ?? 0);
        mat.currentStock = newStock;

        if (newStock <= 0 || newStock <= Number(mat.minimumAlertStock)) {
          shortagesMap.set(mat.id, { materialName: mat.name, unit: mat.unit, newStock });
        }

        const conversionNote = conversionApplied
          ? `${rawRecipeTotal} ${rec.recipeUnit} → ${convertedQty} ${mat.unit}`
          : null;

        await c.query(
          `INSERT INTO stock_movements (
             tenant_id, property_id, raw_material_id, movement_type, quantity,
             department, logged_by, unit_cost, reference_id,
             menu_item_id, kot_order_item_id, unit_quantity, conversion_note, notes
           ) VALUES ($1, $2, $3, 'CONSUMPTION', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            params.tenantId,
            params.propertyId,
            mat.id,
            convertedQty,
            params.department || 'Main Kitchen',
            params.loggedBy || 'Kitchen Auto-BOM',
            mat.costPerUnit,
            params.referenceId,
            item.menuItemId,
            item.kotOrderItemId || null,
            rawRecipeTotal,
            conversionNote,
            `${params.orderSourceLabel}: ${item.quantity}x ${item.itemName}`,
          ],
        );
        deductedMovements += 1;
      }
    }

    return {
      deductedMovements,
      shortages: Array.from(shortagesMap.values()),
    };
  }

  /**
   * Reverses recipe deductions if a KOT item was voided BEFORE preparation ('queued'),
   * or records an explicit Wastage audit log if voided AFTER preparation started ('cooking'/'ready'/'served').
   */
  async handleKotItemVoidOrCancel(
    c: any,
    params: {
      tenantId: string;
      propertyId: string;
      kotNumber: string;
      kotOrderItemId: string;
      menuItemId?: string | null;
      itemName: string;
      quantity: number;
      itemStatus: string;
      reason: string;
      loggedBy?: string;
    },
  ): Promise<{ mode: 'REVERSAL' | 'WASTAGE' | 'NONE'; restoredCount: number }> {
    if (!params.menuItemId || params.quantity <= 0) {
      return { mode: 'NONE', restoredCount: 0 };
    }

    const recRows = (
      await c.query(
        `SELECT dr.raw_material_id AS "rawMaterialId",
                dr.quantity_per_portion::float8 AS "quantityPerPortion",
                coalesce(dr.recipe_unit, rm.unit) AS "recipeUnit",
                rm.unit AS "storageUnit",
                rm.cost_per_unit::float8 AS "costPerUnit"
         FROM dish_recipes dr
         JOIN raw_materials rm ON rm.id = dr.raw_material_id
         WHERE dr.property_id = $1 AND dr.menu_item_id = $2
         ORDER BY dr.raw_material_id ASC`,
        [params.propertyId, params.menuItemId],
      )
    ).rows;

    if (recRows.length === 0) {
      return { mode: 'NONE', restoredCount: 0 };
    }

    const wasPrepared = ['cooking', 'ready', 'served'].includes((params.itemStatus || '').toLowerCase());

    if (wasPrepared) {
      // Stock was already physically consumed in the pan -> do NOT restore to stock; log Wastage tag for food cost reports
      for (const rec of recRows) {
        const rawRecipeTotal = Math.round(Number(rec.quantityPerPortion) * Number(params.quantity) * 1000) / 1000;
        const { convertedQty } = convertToStorageUnit(rawRecipeTotal, rec.recipeUnit, rec.storageUnit);
        if (convertedQty <= 0) continue;

        await c.query(
          `INSERT INTO stock_movements (
             tenant_id, property_id, raw_material_id, movement_type, quantity,
             department, logged_by, unit_cost, reference_id,
             menu_item_id, kot_order_item_id, unit_quantity, notes
           ) VALUES ($1, $2, $3, 'WASTAGE', 0, 'Main Kitchen', $4, $5, $6, $7, $8, $9, $10)`,
          [
            params.tenantId,
            params.propertyId,
            rec.rawMaterialId,
            params.loggedBy || 'Kitchen Supervisor',
            rec.costPerUnit,
            params.kotNumber,
            params.menuItemId,
            params.kotOrderItemId,
            convertedQty,
            `Cooked void/spoilage (${params.quantity}x ${params.itemName}, ${convertedQty} ${rec.storageUnit} cooked & wasted): ${params.reason}`,
          ],
        );
      }
      return { mode: 'WASTAGE', restoredCount: 0 };
    }

    // Item was still 'queued' -> restore stock cleanly & log REVERSAL
    const matIds = Array.from(new Set(recRows.map((r: any) => String(r.rawMaterialId)))).sort();
    await c.query(
      `SELECT id FROM raw_materials WHERE property_id = $1 AND id = ANY($2::uuid[]) ORDER BY id ASC FOR UPDATE`,
      [params.propertyId, matIds],
    );

    let restoredCount = 0;
    for (const rec of recRows) {
      const rawRecipeTotal = Math.round(Number(rec.quantityPerPortion) * Number(params.quantity) * 1000) / 1000;
      const { convertedQty, conversionApplied } = convertToStorageUnit(
        rawRecipeTotal,
        rec.recipeUnit,
        rec.storageUnit,
      );
      if (convertedQty <= 0) continue;

      await c.query(
        `UPDATE raw_materials
         SET current_stock = current_stock + $1, updated_at = now()
         WHERE id = $2 AND property_id = $3`,
        [convertedQty, rec.rawMaterialId, params.propertyId],
      );

      await c.query(
        `INSERT INTO stock_movements (
           tenant_id, property_id, raw_material_id, movement_type, quantity,
           department, logged_by, unit_cost, reference_id,
           menu_item_id, kot_order_item_id, unit_quantity, conversion_note, notes
         ) VALUES ($1, $2, $3, 'REVERSAL', $4, 'Main Kitchen', $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          params.tenantId,
          params.propertyId,
          rec.rawMaterialId,
          convertedQty,
          params.loggedBy || 'Kitchen Supervisor',
          rec.costPerUnit,
          params.kotNumber,
          params.menuItemId,
          params.kotOrderItemId,
          rawRecipeTotal,
          conversionApplied ? `${rawRecipeTotal} ${rec.recipeUnit} → ${convertedQty} ${rec.storageUnit}` : null,
          `Uncooked KOT reversal (${params.quantity}x ${params.itemName}): ${params.reason}`,
        ],
      );
      restoredCount += 1;
    }

    return { mode: 'REVERSAL', restoredCount };
  }

  /**
   * Deducts linked SKU when a guest minibar charge is posted to a room folio.
   */
  async deductForMinibarCharge(
    c: any,
    params: {
      tenantId: string;
      propertyId: string;
      roomNumber: string;
      minibarItemId: string;
      minibarItemName: string;
      quantity: number;
      staffLabel: string;
    },
  ) {
    const linkRow = (
      await c.query(
        `SELECT m.raw_material_id AS "rawMaterialId",
                m.quantity_per_sale::float8 AS "qtyPerSale",
                rm.unit AS "storageUnit",
                rm.cost_per_unit::float8 AS "costPerUnit"
         FROM minibar_items m
         JOIN raw_materials rm ON rm.id = m.raw_material_id
         WHERE m.id = $1 AND m.property_id = $2`,
        [params.minibarItemId, params.propertyId],
      )
    ).rows[0];

    if (!linkRow?.rawMaterialId) return { deducted: false };

    const consumed = Math.round(Number(linkRow.qtyPerSale || 1) * Number(params.quantity) * 1000) / 1000;
    if (consumed <= 0) return { deducted: false };

    await c.query(
      `UPDATE raw_materials
       SET current_stock = current_stock - $1, updated_at = now()
       WHERE id = $2 AND property_id = $3`,
      [consumed, linkRow.rawMaterialId, params.propertyId],
    );

    await c.query(
      `INSERT INTO stock_movements (
         tenant_id, property_id, raw_material_id, movement_type, quantity,
         department, logged_by, unit_cost, reference_id, notes
       ) VALUES ($1, $2, $3, 'MINIBAR_ISSUE', $4, 'Bar & Beverage Cellar', $5, $6, $7, $8)`,
      [
        params.tenantId,
        params.propertyId,
        linkRow.rawMaterialId,
        consumed,
        params.staffLabel,
        linkRow.costPerUnit,
        `MINIBAR-RM-${params.roomNumber}`,
        `Minibar consumption Room ${params.roomNumber}: ${params.quantity}x ${params.minibarItemName}`,
      ],
    );

    return { deducted: true, consumed, unit: linkRow.storageUnit };
  }

  /**
   * Deducts configured Room Turnaround Amenities when Housekeeping turns a room clean & ready ('available').
   */
  async deductForHousekeepingTurnaround(
    c: any,
    params: {
      tenantId: string;
      propertyId: string;
      roomId: string;
      roomNumber: string;
      roomTypeId?: string | null;
      logId: string;
      attendantName: string;
    },
  ) {
    const stdRows = (
      await c.query(
        `SELECT s.raw_material_id AS "rawMaterialId",
                s.quantity_per_turnaround::float8 AS "qtyPerTurnaround",
                coalesce(s.recipe_unit, rm.unit) AS "recipeUnit",
                rm.unit AS "storageUnit",
                rm.cost_per_unit::float8 AS "costPerUnit"
         FROM room_amenity_standards s
         JOIN raw_materials rm ON rm.id = s.raw_material_id
         WHERE s.property_id = $1
           AND s.is_active = true
           AND rm.is_active = true
           AND (s.room_type_id = $2 OR s.room_type_id IS NULL)
         ORDER BY CASE WHEN s.room_type_id IS NOT NULL THEN 0 ELSE 1 END, s.raw_material_id ASC`,
        [params.propertyId, params.roomTypeId ?? null],
      )
    ).rows;

    if (stdRows.length === 0) return { deductedCount: 0 };

    // Deduplicate preferring room-type-specific standard over generic property default
    const seenMat = new Set<string>();
    let deductedCount = 0;

    for (const row of stdRows) {
      if (seenMat.has(row.rawMaterialId)) continue;
      seenMat.add(row.rawMaterialId);

      const { convertedQty, conversionApplied } = convertToStorageUnit(
        Number(row.qtyPerTurnaround),
        row.recipeUnit,
        row.storageUnit,
      );
      if (convertedQty <= 0) continue;

      await c.query(
        `UPDATE raw_materials
         SET current_stock = current_stock - $1, updated_at = now()
         WHERE id = $2 AND property_id = $3`,
        [convertedQty, row.rawMaterialId, params.propertyId],
      );

      await c.query(
        `INSERT INTO stock_movements (
           tenant_id, property_id, raw_material_id, movement_type, quantity,
           department, logged_by, unit_cost, reference_id, conversion_note, notes
         ) VALUES ($1, $2, $3, 'HOUSEKEEPING_ISSUE', $4, 'Housekeeping', $5, $6, $7, $8, $9)`,
        [
          params.tenantId,
          params.propertyId,
          row.rawMaterialId,
          convertedQty,
          params.attendantName,
          row.costPerUnit,
          `HK-ROOM-${params.roomNumber}`,
          conversionApplied ? `${row.qtyPerTurnaround} ${row.recipeUnit} → ${convertedQty} ${row.storageUnit}` : null,
          `Room ${params.roomNumber} turnaround amenities replenish`,
        ],
      );
      deductedCount += 1;
    }

    if (deductedCount > 0) {
      await c.query(
        `UPDATE housekeeping_logs SET amenities_deducted = true WHERE id = $1`,
        [params.logId],
      );
    }

    return { deductedCount };
  }

  /**
   * Idempotently deducts per-pax Banquet Package BOM when a banquet booking goes IN_PROGRESS / COMPLETED.
   */
  async deductForBanquetEvent(
    c: any,
    params: {
      tenantId: string;
      propertyId: string;
      bookingId: string;
      bookingNumber: string;
      eventName: string;
      menuPackage: string;
      paxCount: number;
      staffLabel: string;
    },
  ) {
    const bqtCheck = (
      await c.query(
        `SELECT inventory_deducted AS "inventoryDeducted"
         FROM banquet_bookings WHERE id = $1 AND property_id = $2 FOR UPDATE`,
        [params.bookingId, params.propertyId],
      )
    ).rows[0];
    if (!bqtCheck || bqtCheck.inventoryDeducted) {
      return { deductedCount: 0, alreadyDeducted: true };
    }

    const recipeRows = (
      await c.query(
        `SELECT bpr.raw_material_id AS "rawMaterialId",
                bpr.quantity_per_pax::float8 AS "qtyPerPax",
                coalesce(bpr.recipe_unit, rm.unit) AS "recipeUnit",
                rm.unit AS "storageUnit",
                rm.cost_per_unit::float8 AS "costPerUnit"
         FROM banquet_menu_packages pkg
         JOIN banquet_package_recipes bpr ON bpr.package_id = pkg.id
         JOIN raw_materials rm ON rm.id = bpr.raw_material_id
         WHERE pkg.property_id = $1
           AND lower(pkg.name) = lower($2)
           AND rm.is_active = true
         ORDER BY bpr.raw_material_id ASC`,
        [params.propertyId, params.menuPackage],
      )
    ).rows;

    if (recipeRows.length === 0) return { deductedCount: 0, alreadyDeducted: false };

    let deductedCount = 0;
    for (const r of recipeRows) {
      const totalRaw = Math.round(Number(r.qtyPerPax) * Number(params.paxCount) * 1000) / 1000;
      const { convertedQty, conversionApplied } = convertToStorageUnit(totalRaw, r.recipeUnit, r.storageUnit);
      if (convertedQty <= 0) continue;

      await c.query(
        `UPDATE raw_materials
         SET current_stock = current_stock - $1, updated_at = now()
         WHERE id = $2 AND property_id = $3`,
        [convertedQty, r.rawMaterialId, params.propertyId],
      );

      await c.query(
        `INSERT INTO stock_movements (
           tenant_id, property_id, raw_material_id, movement_type, quantity,
           department, logged_by, unit_cost, reference_id, unit_quantity, conversion_note, notes
         ) VALUES ($1, $2, $3, 'BANQUET_ISSUE', $4, 'Banquet Kitchen', $5, $6, $7, $8, $9, $10)`,
        [
          params.tenantId,
          params.propertyId,
          r.rawMaterialId,
          convertedQty,
          params.staffLabel,
          r.costPerUnit,
          params.bookingNumber,
          totalRaw,
          conversionApplied ? `${totalRaw} ${r.recipeUnit} → ${convertedQty} ${r.storageUnit}` : null,
          `Banquet ${params.bookingNumber} (${params.eventName}, ${params.paxCount} pax · ${params.menuPackage})`,
        ],
      );
      deductedCount += 1;
    }

    await c.query(
      `UPDATE banquet_bookings
       SET inventory_deducted = true, inventory_deducted_at = now()
       WHERE id = $1 AND property_id = $2`,
      [params.bookingId, params.propertyId],
    );

    return { deductedCount, alreadyDeducted: false };
  }

  /**
   * Non-AI deterministic Nightly / Weekly / Monthly Reorder Forecast:
   * Combines trailing consumption ADU + tomorrow/horizon confirmed Banquet & Housekeeping demand
   * + par levels + lead times - open Purchase Orders.
   */
  async buildReorderForecast(
    c: any,
    propertyId: string,
    horizonDays: 1 | 7 | 30,
  ) {
    const materials = (
      await c.query(
        `SELECT id, name, category, unit,
                current_stock::float8 AS "currentStock",
                minimum_alert_stock::float8 AS "minimumAlertStock",
                coalesce(par_level, minimum_alert_stock * 3, 20)::float8 AS "parLevel",
                coalesce(reorder_point, minimum_alert_stock)::float8 AS "reorderPoint",
                coalesce(lead_time_days, 1)::int AS "leadTimeDays",
                coalesce(is_perishable, false) AS "isPerishable",
                shelf_life_days AS "shelfLifeDays",
                coalesce(purchase_pack_size, 1)::float8 AS "purchasePackSize",
                cost_per_unit::float8 AS "costPerUnit",
                default_vendor_name AS "defaultVendorName",
                storage_location AS "storageLocation"
         FROM raw_materials
         WHERE property_id = $1 AND is_active = true
         ORDER BY name ASC`,
        [propertyId],
      )
    ).rows;

    // 1. Historical Net Consumption across 14d, 7d, and today
    const usageRows = (
      await c.query(
        `SELECT raw_material_id AS "rawMaterialId",
                coalesce(sum(CASE WHEN movement_type IN ('CONSUMPTION', 'WASTAGE', 'MINIBAR_ISSUE', 'HOUSEKEEPING_ISSUE', 'BANQUET_ISSUE') THEN quantity
                                  WHEN movement_type = 'REVERSAL' THEN -quantity ELSE 0 END), 0)::float8 AS "net14d",
                coalesce(sum(CASE WHEN created_at >= current_date - interval '6 days' AND movement_type IN ('CONSUMPTION', 'WASTAGE', 'MINIBAR_ISSUE', 'HOUSEKEEPING_ISSUE', 'BANQUET_ISSUE') THEN quantity
                                  WHEN created_at >= current_date - interval '6 days' AND movement_type = 'REVERSAL' THEN -quantity ELSE 0 END), 0)::float8 AS "net7d",
                coalesce(sum(CASE WHEN created_at::date = current_date AND movement_type IN ('CONSUMPTION', 'WASTAGE', 'MINIBAR_ISSUE', 'HOUSEKEEPING_ISSUE', 'BANQUET_ISSUE') THEN quantity
                                  WHEN created_at::date = current_date AND movement_type = 'REVERSAL' THEN -quantity ELSE 0 END), 0)::float8 AS "consumedToday",
                greatest(1, least(14, (current_date - min(created_at::date) + 1)))::int AS "observedDays"
         FROM stock_movements
         WHERE property_id = $1
           AND created_at >= current_date - interval '13 days'
           AND movement_type IN ('CONSUMPTION', 'WASTAGE', 'MINIBAR_ISSUE', 'HOUSEKEEPING_ISSUE', 'BANQUET_ISSUE', 'REVERSAL')
         GROUP BY raw_material_id`,
        [propertyId],
      )
    ).rows;
    const usageMap = new Map<string, any>(usageRows.map((u: any) => [u.rawMaterialId, u]));

    // 2. Confirmed Future Banquet Demand within window [tomorrow .. today + horizonDays]
    const bqtDemandRows = (
      await c.query(
        `SELECT bpr.raw_material_id AS "rawMaterialId",
                rm.unit AS "storageUnit",
                coalesce(bpr.recipe_unit, rm.unit) AS "recipeUnit",
                sum(b.pax_count * bpr.quantity_per_pax)::float8 AS "rawQty",
                count(DISTINCT b.id)::int AS "eventCount"
         FROM banquet_bookings b
         JOIN banquet_menu_packages pkg
           ON pkg.property_id = b.property_id AND lower(pkg.name) = lower(b.menu_package)
         JOIN banquet_package_recipes bpr ON bpr.package_id = pkg.id
         JOIN raw_materials rm ON rm.id = bpr.raw_material_id
         WHERE b.property_id = $1
           AND b.status IN ('CONFIRMED', 'IN_PROGRESS')
           AND b.inventory_deducted = false
           AND b.event_date BETWEEN (current_date + 1) AND (current_date + $2::int)
         GROUP BY bpr.raw_material_id, rm.unit, coalesce(bpr.recipe_unit, rm.unit)`,
        [propertyId, horizonDays],
      )
    ).rows;

    const bqtDemandMap = new Map<string, { qty: number; eventCount: number }>();
    for (const r of bqtDemandRows) {
      const { convertedQty } = convertToStorageUnit(Number(r.rawQty), r.recipeUnit, r.storageUnit);
      const prev = bqtDemandMap.get(r.rawMaterialId) ?? { qty: 0, eventCount: 0 };
      bqtDemandMap.set(r.rawMaterialId, {
        qty: Math.round((prev.qty + convertedQty) * 1000) / 1000,
        eventCount: prev.eventCount + Number(r.eventCount || 0),
      });
    }

    // 3. Expected Housekeeping Room Turnarounds from reservations checking out/in within horizon
    const turnCountRes = (
      await c.query(
        `SELECT r.room_type_id AS "roomTypeId", count(*)::int AS cnt
         FROM reservations res
         JOIN rooms r ON r.id = res.room_id
         WHERE res.property_id = $1
           AND res.status IN ('checked_in', 'reserved')
           AND (
             res.check_out BETWEEN (current_date + 1) AND (current_date + $2::int)
             OR res.check_in BETWEEN (current_date + 1) AND (current_date + $2::int)
           )
         GROUP BY r.room_type_id`,
        [propertyId, horizonDays],
      )
    ).rows;
    const totalExpectedTurnarounds = turnCountRes.reduce((s: number, x: any) => s + Number(x.cnt || 0), 0);

    const hkDemandMap = new Map<string, number>();
    if (totalExpectedTurnarounds > 0) {
      const hkStdRows = (
        await c.query(
          `SELECT s.room_type_id AS "roomTypeId",
                  s.raw_material_id AS "rawMaterialId",
                  s.quantity_per_turnaround::float8 AS "qtyPerTurnaround",
                  coalesce(s.recipe_unit, rm.unit) AS "recipeUnit",
                  rm.unit AS "storageUnit"
           FROM room_amenity_standards s
           JOIN raw_materials rm ON rm.id = s.raw_material_id
           WHERE s.property_id = $1 AND s.is_active = true AND rm.is_active = true`,
          [propertyId],
        )
      ).rows;

      const byMatAndType = new Map<string, Map<string, number>>();
      for (const s of hkStdRows) {
        const { convertedQty } = convertToStorageUnit(Number(s.qtyPerTurnaround), s.recipeUnit, s.storageUnit);
        if (!byMatAndType.has(s.rawMaterialId)) byMatAndType.set(s.rawMaterialId, new Map());
        byMatAndType.get(s.rawMaterialId)!.set(s.roomTypeId || 'DEFAULT', convertedQty);
      }
      for (const [matId, typeMap] of byMatAndType.entries()) {
        let totalQty = 0;
        for (const t of turnCountRes) {
          const perRoom = typeMap.get(t.roomTypeId) ?? typeMap.get('DEFAULT') ?? 0;
          totalQty += perRoom * Number(t.cnt || 0);
        }
        if (totalQty > 0) {
          hkDemandMap.set(matId, Math.round(totalQty * 1000) / 1000);
        }
      }
    }

    // 4. Open Purchase Orders already incoming
    const openPoRows = (
      await c.query(
        `SELECT poi.raw_material_id AS "rawMaterialId",
                sum(greatest(0, poi.ordered_qty - poi.received_qty))::float8 AS "onOrderQty"
         FROM purchase_order_items poi
         JOIN purchase_orders po ON po.id = poi.purchase_order_id
         WHERE po.property_id = $1
           AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'DRAFT')
         GROUP BY poi.raw_material_id`,
        [propertyId],
      )
    ).rows;
    const openPoMap = new Map<string, number>(
      openPoRows.map((p: any) => [p.rawMaterialId, Number(p.onOrderQty || 0)]),
    );

    const items = materials.map((m: any) => {
      const u = usageMap.get(m.id);
      const net14d = Math.max(0, Number(u?.net14d || 0));
      const net7d = Math.max(0, Number(u?.net7d || 0));
      const consumedToday = Math.max(0, Number(u?.consumedToday || 0));
      const observedDays = Number(u?.observedDays || 1);
      const avgDailyUsage = Math.round((net14d / observedDays) * 1000) / 1000;

      const bqt = bqtDemandMap.get(m.id) ?? { qty: 0, eventCount: 0 };
      const hkQty = hkDemandMap.get(m.id) ?? 0;
      const scheduledEventDemand = Math.round((bqt.qty + hkQty) * 1000) / 1000;
      const onOrderQty = openPoMap.get(m.id) ?? 0;

      const calc = computeDeterministicReorder({
        currentStock: Number(m.currentStock),
        minimumAlertStock: Number(m.minimumAlertStock),
        parLevel: Number(m.parLevel),
        reorderPoint: Number(m.reorderPoint),
        leadTimeDays: Number(m.leadTimeDays),
        isPerishable: Boolean(m.isPerishable),
        avgDailyUsage,
        consumedToday,
        scheduledEventDemand,
        onOrderQty,
        costPerUnit: Number(m.costPerUnit),
        horizonDays,
      });

      return {
        rawMaterialId: m.id,
        name: m.name,
        category: m.category,
        unit: m.unit,
        storageLocation: m.storageLocation || 'Main Store',
        vendorName: m.defaultVendorName || 'General Market / Open Purchase',
        isPerishable: Boolean(m.isPerishable),
        shelfLifeDays: m.shelfLifeDays,
        leadTimeDays: Number(m.leadTimeDays),
        currentStock: Number(m.currentStock),
        minimumAlertStock: Number(m.minimumAlertStock),
        parLevel: Number(m.parLevel),
        reorderPoint: Number(m.reorderPoint),
        costPerUnit: Number(m.costPerUnit),
        consumedToday,
        consumed7d: Math.round(net7d * 1000) / 1000,
        consumed14d: Math.round(net14d * 1000) / 1000,
        avgDailyUsage,
        banquetDemandQty: bqt.qty,
        banquetEventCount: bqt.eventCount,
        housekeepingDemandQty: hkQty,
        scheduledEventDemand,
        onOrderQty,
        ...calc,
      };
    });

    const priorityOrder: Record<ReorderUrgency, number> = {
      CRITICAL: 0,
      ORDER_TONIGHT: 1,
      REORDER_SOON: 2,
      OK: 3,
    };

    items.sort((a: any, b: any) => {
      const pDiff = priorityOrder[a.urgency as ReorderUrgency] - priorityOrder[b.urgency as ReorderUrgency];
      if (pDiff !== 0) return pDiff;
      return b.suggestedOrderQty - a.suggestedOrderQty;
    });

    const summary = {
      horizonDays,
      totalSkus: items.length,
      criticalCount: items.filter((i: any) => i.urgency === 'CRITICAL').length,
      orderTonightCount: items.filter((i: any) => i.urgency === 'ORDER_TONIGHT').length,
      reorderSoonCount: items.filter((i: any) => i.urgency === 'REORDER_SOON').length,
      itemsNeedingOrderCount: items.filter((i: any) => i.suggestedOrderQty > 0).length,
      totalEstimatedSpend:
        Math.round(items.reduce((s: number, i: any) => s + Number(i.estimatedOrderCost || 0), 0) * 100) / 100,
      expectedTurnarounds: totalExpectedTurnarounds,
      perishablesToOrderCount: items.filter((i: any) => i.isPerishable && i.suggestedOrderQty > 0).length,
    };

    return { summary, items };
  }
}
