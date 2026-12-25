import { FEATURES } from '@erp/shared';
import { api, requireFeature } from '@/lib/api';
import { InventoryClient } from './inventory-client';

export const metadata = {
  title: 'Stores & Kitchen Raw Material Inventory | Hotel ERP',
  description: 'Manage store goods, kitchen raw materials, stock replenishment, and low stock alerts.',
};

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const [
    ent,
    [
      materials,
      categories,
      movements,
      vendors,
      recipesOverview,
      menuCategories,
      lookups,
      tomorrowForecast,
      purchaseOrders,
    ],
  ] = await Promise.all([
    requireFeature(FEATURES.HOTEL_INVENTORY),
    Promise.all([
      api<any[]>('/hotel/restaurant/inventory/raw-materials').catch(() => []),
      api<any[]>('/hotel/restaurant/inventory/categories').catch(() => []),
      api<any[]>('/hotel/restaurant/inventory/movements').catch(() => []),
      api<any[]>('/hotel/expenses/vendors').catch(() => []),
      api<any[]>('/hotel/restaurant/inventory/recipes-overview').catch(() => []),
      api<any[]>('/hotel/restaurant/menu').catch(() => []),
      api<any[]>('/hotel/config/lookups').catch(() => []),
      api<any>('/hotel/restaurant/inventory/reorder-forecast?horizon=1').catch(() => null),
      api<any[]>('/hotel/restaurant/inventory/purchase-orders').catch(() => []),
    ]),
  ]);

  const initialTab =
    tab === 'reorder' || tab === 'movements' || tab === 'recipes' || tab === 'ledger' ? tab : 'ledger';

  return (
    <InventoryClient
      initialMaterials={materials}
      initialCategories={categories}
      initialMovements={movements}
      vendors={vendors}
      recipesOverview={recipesOverview}
      menuCategories={menuCategories}
      lookups={lookups}
      hasRecipesBom={Boolean(ent.features[FEATURES.HOTEL_RECIPES_BOM])}
      initialTab={initialTab}
      initialForecast={tomorrowForecast}
      initialPurchaseOrders={purchaseOrders}
    />
  );
}
