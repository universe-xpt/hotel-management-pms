'use server';

import { revalidatePath } from 'next/cache';
import { api, errorMessage } from '@/lib/api';
import type {
  CreateKotOrderInput,
  UpdateKotStatusInput,
  ChargeKotToRoomInput,
  PunchKotRoundInput,
  MergeTablesInput,
  TransferTableInput,
  AdjustKotBillInput,
  SplitKotBillInput,
  SettleKotSplitInput,
  CreateRestaurantTableInput,
  UpdateRestaurantTableInput,
  CreateMenuCategoryInput,
  CreateMenuItemInput,
  CreateRestaurantOutletInput,
  UpdateAggregatorOrderStatusInput,
  ToggleMenuItemStockInput,
  CloseShiftInput,
  SimulateAggregatorOrderInput,
  UpdateOutletAggregatorConfigInput,
} from '@erp/shared';

export async function createKotOrderAction(input: CreateKotOrderInput) {
  try {
    const res = await api<any>('/hotel/restaurant/kots', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/inventory');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function punchKotRoundAction(id: string, input: PunchKotRoundInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${id}/round`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/inventory');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function mergeTablesAction(input: MergeTablesInput) {
  try {
    const res = await api<any>('/hotel/restaurant/tables/merge', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function transferTableAction(input: TransferTableInput) {
  try {
    const res = await api<any>('/hotel/restaurant/tables/transfer', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function adjustKotBillAction(id: string, input: AdjustKotBillInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${id}/bill-adjust`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function splitKotBillAction(id: string, input: SplitKotBillInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${id}/split`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function settleKotSplitAction(orderId: string, splitId: string, input: SettleKotSplitInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${orderId}/splits/${splitId}/settle`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function lookupCustomerAction(phone: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/customers/lookup?phone=${encodeURIComponent(phone)}`);
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateKotStatusAction(id: string, status: UpdateKotStatusInput['status']) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function chargeKotToRoomAction(id: string, input: ChargeKotToRoomInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${id}/charge-to-room`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/billing');
    revalidatePath('/reservations');
    revalidatePath('/room-calendar');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function settleKotDirectAction(
  id: string,
  paymentMethod = 'cash',
  customerPhone?: string,
  customerName?: string
) {
  try {
    const res = await api<any>(`/hotel/restaurant/kots/${id}/settle-direct`, {
      method: 'POST',
      body: JSON.stringify({ paymentMethod, customerPhone, customerName }),
    });
    revalidatePath('/restaurant');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/dashboard');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createRestaurantTableAction(input: CreateRestaurantTableInput) {
  try {
    const res = await api<any>('/hotel/restaurant/tables', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateRestaurantTableAction(id: string, input: UpdateRestaurantTableInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/tables/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteRestaurantTableAction(id: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/tables/${id}`, {
      method: 'DELETE',
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createMenuCategoryAction(input: CreateMenuCategoryInput) {
  try {
    const res = await api<any>('/hotel/restaurant/menu/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createMenuItemAction(input: CreateMenuItemInput) {
  try {
    const res = await api<any>('/hotel/restaurant/menu/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateMenuItemAction(
  id: string,
  input: {
    categoryId?: string;
    name?: string;
    itemCode?: string;
    description?: string;
    price?: number;
    foodType?: 'veg' | 'non_veg' | 'egg';
    sacCode?: string;
    gstRate?: number;
    kitchenStation?: string;
    isAvailable?: boolean;
  },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/menu/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res, item: res.item, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteMenuItemAction(id: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/menu/items/${id}`, {
      method: 'DELETE',
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateMenuCategoryAction(id: string, input: { name?: string; sortOrder?: number }) {
  try {
    const res = await api<any>(`/hotel/restaurant/menu/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteMenuCategoryAction(
  id: string,
  targetCategoryId?: string,
  deleteDishes = false,
) {
  try {
    const res = await api<any>(`/hotel/restaurant/menu/categories/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ targetCategoryId: targetCategoryId || undefined, deleteDishes }),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createRestaurantOutletAction(input: CreateRestaurantOutletInput) {
  try {
    const res = await api<any>('/hotel/restaurant/outlets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateRestaurantOutletAction(
  id: string,
  input: {
    name?: string;
    code?: string;
    outletType?: string;
    serviceChargePercent?: number;
  },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/outlets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteRestaurantOutletAction(id: string, targetOutletId?: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/outlets/${id}`, {
      method: 'DELETE',
      body: targetOutletId ? JSON.stringify({ targetOutletId }) : undefined,
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function reactivateRestaurantOutletAction(id: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/outlets/${id}/reactivate`, {
      method: 'PATCH',
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function toggleMenuItemStockAction(id: string, input: ToggleMenuItemStockInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/menu/items/${id}/toggle-stock`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateAggregatorOrderStatusAction(id: string, input: UpdateAggregatorOrderStatusInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/aggregators/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function simulateAggregatorOrderAction(input: SimulateAggregatorOrderInput) {
  try {
    const res = await api<any>('/hotel/restaurant/aggregators/simulate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateOutletAggregatorConfigAction(outletId: string, input: UpdateOutletAggregatorConfigInput) {
  try {
    const res = await api<any>(`/hotel/restaurant/outlets/${outletId}/aggregator-config`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function openShiftAction(outletId: string, shiftName: string, openingCash: number) {
  try {
    const res = await api<any>('/hotel/restaurant/shifts/open', {
      method: 'POST',
      body: JSON.stringify({ outletId, shiftName, openingCash }),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function closeShiftAction(input: CloseShiftInput) {
  try {
    const res = await api<any>('/hotel/restaurant/shifts/close', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function getRawMaterialsAction() {
  try {
    const res = await api<any[]>('/hotel/restaurant/inventory/raw-materials');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err), data: [] };
  }
}

export async function createRawMaterialAction(data: { name: string; category?: string; unit?: string; currentStock?: number; minimumAlertStock?: number; costPerUnit?: number }) {
  try {
    const res = await api<any>('/hotel/restaurant/inventory/raw-materials', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    revalidatePath('/restaurant');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function restockRawMaterialAction(id: string, data: { quantity: number; costPerUnit?: number; notes?: string }) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/raw-materials/${id}/restock`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    revalidatePath('/restaurant');
    revalidatePath('/inventory');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function getDishRecipeAction(menuItemId: string) {
  try {
    const res = await api<any[]>(`/hotel/restaurant/inventory/recipes/${menuItemId}`);
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err), data: [] };
  }
}

export async function configureDishRecipeAction(
  menuItemId: string,
  ingredients: Array<{ rawMaterialId: string; quantityPerPortion: number; recipeUnit?: string }>,
) {
  try {
    const res = await api<any>('/hotel/restaurant/inventory/recipes', {
      method: 'POST',
      body: JSON.stringify({ menuItemId, ingredients }),
    });
    revalidatePath('/restaurant');
    revalidatePath('/inventory');
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function checkKotStockAction(
  items: Array<{ menuItemId?: string | null; itemName: string; quantity: number }>,
) {
  try {
    const res = await api<{
      hasWarnings: boolean;
      warnings: Array<{
        rawMaterialId: string;
        materialName: string;
        unit: string;
        availableStock: number;
        requiredQty: number;
        shortfallQty: number;
        dishesAffected: string[];
        status: 'OUT_OF_STOCK' | 'INSUFFICIENT' | 'LOW_AFTER_ORDER';
      }>;
    }>('/hotel/restaurant/kots/check-stock', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, hasWarnings: false, warnings: [], error: errorMessage(err) };
  }
}

export async function createKitchenStationAction(input: {
  name: string;
  code?: string;
  icon?: string;
  printerName?: string;
}) {
  try {
    const res = await api<any>('/hotel/restaurant/kitchen-stations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, station: res.station, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateKitchenStationAction(
  id: string,
  input: { name?: string; icon?: string; printerName?: string; isActive?: boolean },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/kitchen-stations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, station: res.station, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteKitchenStationAction(id: string, targetStationCode?: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/kitchen-stations/${id}`, {
      method: 'DELETE',
      body: targetStationCode ? JSON.stringify({ targetStationCode }) : undefined,
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, message: res.message, transferredCount: res.transferredCount };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createDiningZoneAction(input: { name: string; icon?: string }) {
  try {
    const res = await api<any>('/hotel/restaurant/zones', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, zone: res.zone, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateDiningZoneAction(id: string, input: { name?: string; icon?: string }) {
  try {
    const res = await api<any>(`/hotel/restaurant/zones/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, zone: res.zone, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteDiningZoneAction(id: string, targetZoneName?: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/zones/${id}`, {
      method: 'DELETE',
      body: targetZoneName ? JSON.stringify({ targetZoneName }) : undefined,
    });
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, message: res.message, transferredCount: res.transferredCount };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
