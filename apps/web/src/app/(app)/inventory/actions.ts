'use server';

import { revalidatePath } from 'next/cache';
import { api, errorMessage } from '@/lib/api';

export async function createRawMaterialAction(input: {
  name: string;
  category?: string;
  unit?: string;
  currentStock?: number;
  minimumAlertStock?: number;
  parLevel?: number;
  reorderPoint?: number;
  leadTimeDays?: number;
  isPerishable?: boolean;
  shelfLifeDays?: number;
  costPerUnit?: number;
  skuCode?: string;
  defaultVendorName?: string;
  storageLocation?: string;
}) {
  try {
    const res = await api<any>('/hotel/restaurant/inventory/raw-materials', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/night-audit');
    revalidatePath('/settings');
    return { ok: true, item: res.item, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateRawMaterialAction(
  id: string,
  input: {
    name?: string;
    category?: string;
    unit?: string;
    currentStock?: number;
    minimumAlertStock?: number;
    parLevel?: number;
    reorderPoint?: number;
    leadTimeDays?: number;
    isPerishable?: boolean;
    shelfLifeDays?: number | null;
    costPerUnit?: number;
    skuCode?: string;
    defaultVendorName?: string;
    storageLocation?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/raw-materials/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, item: res.item, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteRawMaterialAction(id: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/raw-materials/${id}`, {
      method: 'DELETE',
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function restockRawMaterialAction(
  id: string,
  input: {
    quantity: number;
    costPerUnit?: number;
    notes?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/raw-materials/${id}/restock`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, item: res.item, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function adjustRawMaterialAction(
  id: string,
  input: {
    quantity: number;
    movementType: 'CONSUMPTION' | 'WASTAGE' | 'AUDIT_ADJUSTMENT';
    department?: string;
    notes?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/raw-materials/${id}/adjust`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, item: res.item, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createInventoryCategoryAction(input: {
  name: string;
  code?: string;
  icon?: string;
  description?: string;
}) {
  try {
    const res = await api<any>('/hotel/restaurant/inventory/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, category: res.category, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateInventoryCategoryAction(
  id: string,
  input: { name?: string; icon?: string; description?: string },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, category: res.category, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteInventoryCategoryAction(id: string, targetCategoryId?: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/categories/${id}`, {
      method: 'DELETE',
      body: targetCategoryId ? JSON.stringify({ targetCategoryId }) : undefined,
    });
    revalidatePath('/inventory');
    revalidatePath('/settings');
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function getStockMovementsAction() {
  try {
    const res = await api<any[]>('/hotel/restaurant/inventory/movements');
    return { ok: true, movements: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err), movements: [] };
  }
}

export async function getDishRecipeDetailAction(menuItemId: string) {
  try {
    const res = await api<any[]>(`/hotel/restaurant/inventory/recipes/${menuItemId}`);
    return { ok: true, ingredients: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err), ingredients: [] };
  }
}

export async function configureDishRecipeAction(input: {
  menuItemId: string;
  ingredients: Array<{ rawMaterialId: string; quantityPerPortion: number; recipeUnit?: string }>;
}) {
  try {
    const res = await api<any>('/hotel/restaurant/inventory/recipes', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/restaurant');
    revalidatePath('/settings');
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function getReorderForecastAction(horizonDays: 1 | 7 | 30) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/reorder-forecast?horizon=${horizonDays}`);
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function createPurchaseOrdersAction(input: {
  horizon?: 'TOMORROW' | 'WEEKLY' | 'MONTHLY' | 'MANUAL';
  expectedDeliveryDate?: string;
  notes?: string;
  groupByVendor?: boolean;
  items: Array<{
    rawMaterialId: string;
    orderedQty: number;
    suggestedQty?: number;
    estimatedUnitCost?: number;
    vendorName?: string;
  }>;
}) {
  try {
    const res = await api<any>('/hotel/restaurant/inventory/purchase-orders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/inventory');
    revalidatePath('/night-audit');
    return { ok: true, orders: res.orders, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function receivePurchaseOrderAction(
  poId: string,
  input?: {
    invoiceRef?: string;
    notes?: string;
    recordExpense?: boolean;
    paymentMode?: 'CASH_DRAWER' | 'UPI' | 'BANK_TRANSFER' | 'COMPANY_CARD';
    items?: Array<{ itemId: string; receiveQty: number; actualUnitCost?: number }>;
  },
) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/purchase-orders/${poId}/receive`, {
      method: 'POST',
      body: JSON.stringify(input || {}),
    });
    revalidatePath('/inventory');
    revalidatePath('/restaurant');
    revalidatePath('/expenses');
    revalidatePath('/income');
    revalidatePath('/night-audit');
    return { ok: true, message: res.message, status: res.status };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function cancelPurchaseOrderAction(poId: string) {
  try {
    const res = await api<any>(`/hotel/restaurant/inventory/purchase-orders/${poId}/cancel`, {
      method: 'PATCH',
    });
    revalidatePath('/inventory');
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
