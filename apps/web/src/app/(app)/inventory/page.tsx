import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
import { api, getMe, requireFeature } from '@/lib/api';
import { getRoleHomePath, userHasAnyRole } from '@/lib/role-routing';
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
    me,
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
    getMe(),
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

  if (!userHasAnyRole(me, ['owner', 'manager', 'storekeeper', 'kitchen', 'accountant'])) {
    redirect(
      getRoleHomePath(me.roles ?? me.role, me.tenant?.slug, me.email) +
        '?error=' +
        encodeURIComponent(
          'Access Restricted: Stores & Stock Inventory is reserved for Storekeepers, Kitchen Chefs, Accounts, and Management.',
        ),
    );
  }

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
