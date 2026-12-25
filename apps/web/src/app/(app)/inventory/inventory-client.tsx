'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { convertToStorageUnit, getCompatibleRecipeUnits } from '@erp/shared';
import { CustomDropdown, type DropdownOption } from '@/components/ui';
import {
  createRawMaterialAction,
  updateRawMaterialAction,
  deleteRawMaterialAction,
  restockRawMaterialAction,
  adjustRawMaterialAction,
  configureDishRecipeAction,
  getDishRecipeDetailAction,
} from './actions';
import { ReorderPurchasingView, type PurchaseOrderRow, type ReorderItemRow } from './reorder-purchasing-view';

export interface RawMaterial {
  id: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minimumAlertStock: number;
  parLevel?: number;
  reorderPoint?: number;
  leadTimeDays?: number;
  isPerishable?: boolean;
  shelfLifeDays?: number | null;
  costPerUnit: number;
  isLowStock: boolean;
  isOutOfStock?: boolean;
  lastRestockedAt: string | null;
  skuCode?: string | null;
  defaultVendorName?: string | null;
  storageLocation?: string | null;
}

export interface InventoryCategory {
  id: string;
  code: string;
  name: string;
  icon: string;
  description: string | null;
  isSystem: boolean;
}

export interface StockMovement {
  id: string;
  rawMaterialId: string;
  materialName: string;
  unit: string;
  movementType:
    | 'RESTOCK'
    | 'CONSUMPTION'
    | 'WASTAGE'
    | 'AUDIT_ADJUSTMENT'
    | 'REVERSAL'
    | 'MINIBAR_ISSUE'
    | 'HOUSEKEEPING_ISSUE'
    | 'BANQUET_ISSUE';
  quantity: number;
  unitQuantity?: number | null;
  conversionNote?: string | null;
  department: string | null;
  loggedBy: string | null;
  unitCost: number | null;
  referenceId: string | null;
  notes: string | null;
  createdAt: string;
}

const DEFAULT_CATEGORIES: InventoryCategory[] = [
  { id: '1', code: 'GROCERY', name: 'Dry Groceries & Staples', icon: '🌾', description: null, isSystem: true },
  { id: '2', code: 'DAIRY_PERISHABLES', name: 'Dairy & Perishables', icon: '🥛', description: null, isSystem: true },
  { id: '3', code: 'MEAT_POULTRY', name: 'Meat & Poultry', icon: '🥩', description: null, isSystem: true },
  { id: '4', code: 'SPICES_CONDIMENTS', name: 'Spices & Condiments', icon: '🧂', description: null, isSystem: true },
  { id: '5', code: 'BEVERAGES_BAR', name: 'Beverages & Bar', icon: '☕', description: null, isSystem: true },
  { id: '6', code: 'HOUSEKEEPING_AMENITIES', name: 'Housekeeping & Toiletries', icon: '🪥', description: null, isSystem: true },
  { id: '7', code: 'LINEN_LAUNDRY', name: 'Linen & Bedding Store', icon: '🧺', description: null, isSystem: true },
  { id: '8', code: 'CLEANING_CHEMICALS', name: 'Cleaning & Sanitizers', icon: '🧼', description: null, isSystem: true },
];

const UNIT_OPTIONS: DropdownOption[] = [
  { value: 'kg', label: 'kg (Kilograms)' },
  { value: 'litres', label: 'litres (Litres)' },
  { value: 'packets', label: 'packets (Packs)' },
  { value: 'pcs', label: 'pcs (Pieces)' },
  { value: 'grams', label: 'grams (Grams)' },
  { value: 'tins', label: 'tins (Cans)' },
  { value: 'bottles', label: 'bottles' },
  { value: 'boxes', label: 'boxes' },
];

export function InventoryClient({
  initialMaterials,
  initialCategories = [],
  initialMovements = [],
  vendors = [],
  recipesOverview = [],
  menuCategories = [],
  lookups = [],
  hasRecipesBom = true,
  initialTab = 'ledger',
  initialForecast = null,
  initialPurchaseOrders = [],
}: {
  initialMaterials: RawMaterial[];
  initialCategories?: InventoryCategory[];
  initialMovements?: StockMovement[];
  vendors?: { id: string; name: string }[];
  recipesOverview?: Array<{
    menuItemId: string;
    itemName: string;
    categoryName?: string;
    sellingPrice: number;
    ingredientsCount: number;
    theoreticalCost: number;
    grossMarginPercent: number;
    possiblePortions?: number | null;
    lowIngredients?: Array<{ materialName: string; status: 'OUT' | 'LOW' }>;
  }>;
  menuCategories?: Array<{
    id: string;
    name: string;
    items?: Array<{ id: string; name: string; price: number }>;
  }>;
  lookups?: {
    id: string;
    kind: string;
    code: string;
    label: string;
    icon?: string;
    description?: string | null;
    isActive?: boolean;
  }[];
  hasRecipesBom?: boolean;
  initialTab?: 'ledger' | 'movements' | 'recipes' | 'reorder';
  initialForecast?: { summary: any; items: ReorderItemRow[] } | null;
  initialPurchaseOrders?: PurchaseOrderRow[];
}) {
  const router = useRouter();
  const unitDropdownOptions: DropdownOption[] = useMemo(() => {
    const dbUnits = lookups.filter((l) => l.kind === 'inventory_unit' && l.isActive !== false);
    if (dbUnits.length === 0) return UNIT_OPTIONS;
    return dbUnits.map((u) => ({
      value: u.label,
      label: u.description ? `${u.label} (${u.description})` : u.label,
    }));
  }, [lookups]);

  const storageDropdownOptions: DropdownOption[] = useMemo(() => {
    const dbLocs = lookups.filter((l) => l.kind === 'storage_location' && l.isActive !== false);
    const fallback = [
      { value: 'Main Dry Store', label: '🏬 Main Dry Store' },
      { value: 'Walk-in Chiller', label: '❄️ Walk-in Chiller' },
      { value: 'Deep Freezer', label: '🧊 Deep Freezer' },
      { value: 'Housekeeping Linen Room', label: '🧺 Housekeeping Linen Room' },
      { value: 'Bar & Beverage Cellar', label: '🍾 Bar & Beverage Cellar' },
    ];
    if (dbLocs.length === 0) return fallback;
    return dbLocs.map((l) => ({
      value: l.label,
      label: `${l.icon || '📍'} ${l.label}`,
    }));
  }, [lookups]);

  const deptDropdownOptions: DropdownOption[] = useMemo(() => {
    const dbDepts = lookups.filter((l) => l.kind === 'department' && l.isActive !== false);
    if (dbDepts.length === 0) {
      return [
        { value: 'Main Kitchen', label: 'Main Kitchen' },
        { value: 'Banquet Kitchen', label: 'Banquet Kitchen' },
        { value: 'Bar & Lounge', label: 'Bar & Lounge' },
        { value: 'Housekeeping', label: 'Housekeeping' },
        { value: 'Staff Welfare Mess', label: 'Staff Mess' },
      ];
    }
    return dbDepts.map((d) => ({
      value: d.label,
      label: `${d.icon || '🏢'} ${d.label}`,
    }));
  }, [lookups]);

  const vendorDropdownOptions: DropdownOption[] = useMemo(() => {
    return [
      { value: '', label: 'Select Approved Vendor (Optional)' },
      ...vendors.map((v) => ({ value: v.name, label: `🚚 ${v.name}` })),
    ];
  }, [vendors]);
  const [activeTab, setActiveTab] = useState<'ledger' | 'movements' | 'recipes' | 'reorder'>(initialTab);
  const [materials, setMaterials] = useState<RawMaterial[]>(initialMaterials);
  const [categories, setCategories] = useState<InventoryCategory[]>(
    initialCategories.length > 0 ? initialCategories : DEFAULT_CATEGORIES
  );
  useEffect(() => {
    setMaterials(initialMaterials);
  }, [initialMaterials]);
  useEffect(() => {
    if (initialCategories.length > 0) setCategories(initialCategories);
  }, [initialCategories]);
  const [movements] = useState<StockMovement[]>(initialMovements);
  const [recipes] = useState(recipesOverview);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Modals & Multi-Ingredient Recipe BOM Editor
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [recipeDishId, setRecipeDishId] = useState('');
  const [recipeLines, setRecipeLines] = useState<
    Array<{ rawMaterialId: string; quantityPerPortion: number; recipeUnit: string }>
  >([]);
  const [recipeAddMaterialId, setRecipeAddMaterialId] = useState('');
  const [loadingRecipeLines, setLoadingRecipeLines] = useState(false);

  const [restockItem, setRestockItem] = useState<RawMaterial | null>(null);
  const [adjustItem, setAdjustItem] = useState<RawMaterial | null>(null);
  const [editItem, setEditItem] = useState<RawMaterial | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add Item State
  const [name, setName] = useState('');
  const [category, setCategory] = useState(categories[0]?.name || 'Dry Groceries & Staples');
  const [unit, setUnit] = useState('kg');
  const [currentStock, setCurrentStock] = useState('20');
  const [minimumAlertStock, setMinimumAlertStock] = useState('5');
  const [parLevel, setParLevel] = useState('20');
  const [leadTimeDays, setLeadTimeDays] = useState('1');
  const [isPerishable, setIsPerishable] = useState(false);
  const [costPerUnit, setCostPerUnit] = useState('150');
  const [storageLocation, setStorageLocation] = useState('Main Store');
  const [defaultVendorName, setDefaultVendorName] = useState('');

  // Restock Form State
  const [restockQty, setRestockQty] = useState('');
  const [restockUnitCost, setRestockUnitCost] = useState('');
  const [restockVendor, setRestockVendor] = useState('');
  const [restockInvoiceRef, setRestockInvoiceRef] = useState('');
  const [restockNotes, setRestockNotes] = useState('');

  // Adjust / Issue Form State
  const [adjustType, setAdjustType] = useState<'CONSUMPTION' | 'WASTAGE' | 'AUDIT_ADJUSTMENT'>('CONSUMPTION');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustDept, setAdjustDept] = useState('Main Kitchen');
  const [adjustReason, setAdjustReason] = useState('');

  // Edit Item Form State
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editUnit, setEditUnit] = useState('kg');
  const [editMinAlert, setEditMinAlert] = useState('');
  const [editParLevel, setEditParLevel] = useState('');
  const [editLeadTime, setEditLeadTime] = useState('1');
  const [editIsPerishable, setEditIsPerishable] = useState(false);
  const [editCostPerUnit, setEditCostPerUnit] = useState('');
  const [editStorageLoc, setEditStorageLoc] = useState('');
  const [editVendor, setEditVendor] = useState('');

  const filtered = materials.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      (m.storageLocation && m.storageLocation.toLowerCase().includes(search.toLowerCase())) ||
      (m.defaultVendorName && m.defaultVendorName.toLowerCase().includes(search.toLowerCase()));
    const matchesCategory = selectedCategory === 'ALL' || m.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const lowStockCount = materials.filter((m) => m.currentStock <= m.minimumAlertStock).length;
  const totalValuation = materials.reduce((acc, m) => acc + Math.max(0, m.currentStock) * m.costPerUnit, 0);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    setLoading(true);

    try {
      const res = await createRawMaterialAction({
        name: name.trim(),
        category,
        unit,
        currentStock: parseFloat(currentStock) || 0,
        minimumAlertStock: parseFloat(minimumAlertStock) || 0,
        parLevel: parseFloat(parLevel) || undefined,
        leadTimeDays: parseInt(leadTimeDays, 10) || 1,
        isPerishable,
        costPerUnit: parseFloat(costPerUnit) || 0,
        storageLocation: storageLocation.trim() || undefined,
        defaultVendorName: defaultVendorName.trim() || undefined,
      });

      if (!res.ok) throw new Error(res.error || 'Failed to create item');

      setIsAddModalOpen(false);
      setName('');
      router.refresh();

      if (res.item) {
        setMaterials((prev) => [res.item, ...prev]);
      }
    } catch (err: any) {
      setError(err.message || 'Error creating item');
    } finally {
      setLoading(false);
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockItem || !restockQty) return;
    setError(null);
    setLoading(true);

    try {
      const res = await restockRawMaterialAction(restockItem.id, {
        quantity: parseFloat(restockQty),
        costPerUnit: restockUnitCost ? parseFloat(restockUnitCost) : undefined,
        notes: [
          restockVendor.trim() ? `Vendor: ${restockVendor.trim()}` : '',
          restockInvoiceRef.trim() ? `Ref: ${restockInvoiceRef.trim()}` : '',
          restockNotes.trim(),
        ].filter(Boolean).join(' | ') || undefined,
      });

      if (!res.ok) throw new Error(res.error || 'Failed to restock item');

      setRestockItem(null);
      setRestockQty('');
      setRestockUnitCost('');
      setRestockVendor('');
      setRestockInvoiceRef('');
      setRestockNotes('');
      router.refresh();

      if (res.item) {
        setMaterials((prev) => prev.map((m) => (m.id === restockItem.id ? { ...m, ...res.item } : m)));
      }
    } catch (err: any) {
      setError(err.message || 'Error restocking item');
    } finally {
      setLoading(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem || !adjustQty) return;
    setError(null);
    setLoading(true);

    try {
      const res = await adjustRawMaterialAction(adjustItem.id, {
        movementType: adjustType,
        quantity: parseFloat(adjustQty),
        department: adjustType === 'CONSUMPTION' ? adjustDept : undefined,
        notes: adjustReason.trim() || undefined,
      });

      if (!res.ok) throw new Error(res.error || 'Failed to adjust stock');

      setAdjustItem(null);
      setAdjustQty('');
      setAdjustReason('');
      router.refresh();

      if (res.item) {
        setMaterials((prev) => prev.map((m) => (m.id === adjustItem.id ? { ...m, ...res.item } : m)));
      }
    } catch (err: any) {
      setError(err.message || 'Error adjusting stock');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    setError(null);
    setLoading(true);

    try {
      const res = await updateRawMaterialAction(editItem.id, {
        name: editName.trim(),
        category: editCategory,
        unit: editUnit,
        minimumAlertStock: parseFloat(editMinAlert) || 0,
        parLevel: parseFloat(editParLevel) || undefined,
        leadTimeDays: parseInt(editLeadTime, 10) || 1,
        isPerishable: editIsPerishable,
        costPerUnit: parseFloat(editCostPerUnit) || 0,
        storageLocation: editStorageLoc.trim() || undefined,
        defaultVendorName: editVendor.trim() || undefined,
      });

      if (!res.ok) throw new Error(res.error || 'Failed to update item');

      setEditItem(null);
      router.refresh();

      if (res.item) {
        setMaterials((prev) => prev.map((m) => (m.id === editItem.id ? { ...m, ...res.item } : m)));
      }
    } catch (err: any) {
      setError(err.message || 'Error updating item');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (item: RawMaterial) => {
    if (!confirm(`Are you sure you want to delete "${item.name}" from store inventory?`)) return;
    setLoading(true);
    try {
      const res = await deleteRawMaterialAction(item.id);
      if (!res.ok) throw new Error(res.error || 'Failed to delete item');
      setMaterials((prev) => prev.filter((m) => m.id !== item.id));
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Error deleting item');
    } finally {
      setLoading(false);
    }
  };

  const openEditModal = (m: RawMaterial) => {
    setEditItem(m);
    setEditName(m.name);
    setEditCategory(m.category);
    setEditUnit(m.unit);
    setEditMinAlert(String(m.minimumAlertStock));
    setEditParLevel(String(m.parLevel ?? Math.max(m.minimumAlertStock * 3, 10)));
    setEditLeadTime(String(m.leadTimeDays ?? 1));
    setEditIsPerishable(Boolean(m.isPerishable));
    setEditCostPerUnit(String(m.costPerUnit));
    setEditStorageLoc(m.storageLocation || 'Main Store');
    setEditVendor(m.defaultVendorName || '');
  };

  const loadDishRecipeForModal = async (dishId: string) => {
    setRecipeDishId(dishId);
    setRecipeAddMaterialId('');
    if (!dishId) {
      setRecipeLines([]);
      return;
    }
    setLoadingRecipeLines(true);
    const res = await getDishRecipeDetailAction(dishId);
    setLoadingRecipeLines(false);
    if (res.ok && res.ingredients) {
      setRecipeLines(
        res.ingredients.map((ing: any) => ({
          rawMaterialId: ing.rawMaterialId,
          quantityPerPortion: Number(ing.quantityPerPortion) || 0,
          recipeUnit: ing.recipeUnit || ing.storageUnit || ing.unit || 'kg',
        })),
      );
    } else {
      setRecipeLines([]);
    }
  };

  const handleLinkRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeDishId) return;
    setLoading(true);
    setError(null);
    try {
      const validLines = recipeLines.filter((l) => l.rawMaterialId && l.quantityPerPortion > 0);
      const res = await configureDishRecipeAction({
        menuItemId: recipeDishId,
        ingredients: validLines,
      });
      if (!res.ok) throw new Error(res.error || 'Failed to save recipe BOM');
      setIsRecipeModalOpen(false);
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Error saving recipe BOM');
    } finally {
      setLoading(false);
    }
  };

  const exportCSV = () => {
    const headers = ['Item Name', 'Category', 'Unit', 'Current Stock', 'Min Alert Threshold', 'Unit Cost (INR)', 'Total Value (INR)', 'Location', 'Supplier', 'Status'];
    const rows = filtered.map((m) => [
      `"${m.name.replace(/"/g, '""')}"`,
      m.category,
      m.unit,
      m.currentStock,
      m.minimumAlertStock,
      m.costPerUnit,
      (m.currentStock * m.costPerUnit).toFixed(2),
      m.storageLocation || 'Main Store',
      m.defaultVendorName || '',
      m.currentStock <= m.minimumAlertStock ? 'LOW STOCK' : 'OPTIMAL',
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `hotel_inventory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>📦</span> Stores &amp; Kitchen Raw Material Inventory
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track hotel stock, kitchen grocery consumption, reorder alerts, purchase receipt notes (GRN), and recipe BOM depletion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings?tab=inventory"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs sm:text-sm font-bold text-foreground hover:bg-muted/40 transition-colors shadow-2xs"
          >
            <span>⚙️ Manage in Settings</span>
          </Link>
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs sm:text-sm font-bold text-foreground hover:bg-muted/40 transition-colors shadow-2xs"
          >
            <span>📥 Export Stock CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-bold text-primary-foreground hover:opacity-90 transition-opacity shadow-sm"
          >
            <span>+ Add Material / SKU</span>
          </button>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Active SKUs</p>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-black text-foreground">{materials.length} Items</p>
          <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 font-normal truncate">Groceries &amp; amenities</p>
        </div>

        <div className={`rounded-2xl border p-3 sm:p-5 shadow-xs text-card-foreground min-w-0 ${lowStockCount > 0 ? 'border-rose-500/30 bg-rose-500/10' : 'border-border bg-card'}`}>
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Low Stock Alerts</p>
          <p className={`mt-1 sm:mt-2 text-lg sm:text-3xl font-black ${lowStockCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}>
            {lowStockCount} Items
          </p>
          <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 font-normal truncate">Below minimum threshold</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Stock Valuation</p>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-mono font-black text-emerald-600 dark:text-emerald-400 truncate">
            ₹{totalValuation.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 font-normal truncate">Current store asset value</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 sm:p-5 shadow-xs text-card-foreground min-w-0">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">Inventory Health</p>
          <p className="mt-1 sm:mt-2 text-lg sm:text-3xl font-black text-primary truncate">
            {materials.length > 0 ? Math.round(((materials.length - lowStockCount) / materials.length) * 100) : 100}% Optimal
          </p>
          <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 font-normal truncate">Stock availability ratio</p>
        </div>
      </div>

      {/* Tabs Switcher: Current Stock vs Movement Ledger vs Recipe BOM */}
      <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto border-b border-border pb-px">
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`pb-3 text-xs font-bold transition border-b-2 flex shrink-0 whitespace-nowrap items-center gap-2 cursor-pointer ${activeTab === 'ledger' ? 'border-primary text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          <span>📦 Current Store Inventory</span>
          <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-semibold text-foreground">
            {filtered.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('movements')}
          className={`pb-3 text-xs font-bold transition border-b-2 flex shrink-0 whitespace-nowrap items-center gap-2 cursor-pointer ${activeTab === 'movements' ? 'border-primary text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          <span>📋 GRN &amp; Movements Audit</span>
          <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-semibold text-foreground">
            {movements.length} Logs
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reorder')}
          className={`pb-3 text-xs font-bold transition border-b-2 flex shrink-0 whitespace-nowrap items-center gap-2 cursor-pointer ${activeTab === 'reorder' ? 'border-primary text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          <span>🛒 Nightly &amp; Weekly Ordering</span>
          {(initialForecast?.summary?.itemsNeedingOrderCount || 0) > 0 && (
            <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
              {initialForecast?.summary?.itemsNeedingOrderCount} Due
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('recipes')}
          className={`pb-3 text-xs font-bold transition border-b-2 flex shrink-0 whitespace-nowrap items-center gap-2 cursor-pointer ${activeTab === 'recipes' ? 'border-primary text-primary font-bold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          <span>🥗 Dish Recipe BOM</span>
          <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-semibold text-foreground">
            {recipes.length} Dishes
          </span>
        </button>
      </div>

      {/* TAB 4: DETERMINISTIC NIGHTLY & WEEKLY ORDERING (PO / GRN) */}
      {activeTab === 'reorder' && (
        <ReorderPurchasingView
          initialForecast={initialForecast}
          initialPurchaseOrders={initialPurchaseOrders}
        />
      )}

      {/* TAB 1: CURRENT STORE INVENTORY */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          {/* Search & Category Filter */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-border bg-card p-3 shadow-2xs text-card-foreground">
            <input
              type="text"
              placeholder="Search materials by name, location, or supplier…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
            />

            <div className="w-full sm:w-64">
              <CustomDropdown
                value={selectedCategory}
                onChange={setSelectedCategory}
                options={[
                  { value: 'ALL', label: 'All Categories' },
                  ...categories.map((c) => ({ value: c.name, label: `${c.icon} ${c.name}` })),
                ]}
              />
            </div>
          </div>

          {/* Table / Mobile Cards */}
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            {/* Mobile & Tablet Portrait Card View */}
            <div className="divide-y divide-border lg:hidden">
              {filtered.map((mat) => {
                const isLow = mat.currentStock <= mat.minimumAlertStock;
                const val = mat.currentStock * mat.costPerUnit;
                return (
                  <div key={mat.id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-foreground truncate">{mat.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {mat.category} · 📍 {mat.storageLocation || 'Main Store'}
                          {mat.defaultVendorName ? ` · ${mat.defaultVendorName}` : ''}
                        </p>
                      </div>
                      {mat.currentStock < 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          🚨 SHORTAGE ({mat.currentStock} {mat.unit})
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          ⚠️ LOW (≤{mat.minimumAlertStock})
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                          ✓ OPTIMAL
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2 text-center border border-border/60">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Stock</p>
                        <p className="font-mono font-bold text-foreground">{mat.currentStock} {mat.unit}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Unit Cost</p>
                        <p className="font-mono text-muted-foreground">₹{mat.costPerUnit.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Value</p>
                        <p className="font-mono font-black text-foreground">₹{val.toFixed(2)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRestockItem(mat);
                          setRestockUnitCost(String(mat.costPerUnit));
                          setRestockVendor(mat.defaultVendorName || '');
                        }}
                        className="flex-1 rounded-xl border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11px] font-bold text-primary hover:bg-primary/20 transition-all whitespace-nowrap cursor-pointer"
                      >
                        + Stock In
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustItem(mat)}
                        className="flex-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted/40 transition-all whitespace-nowrap cursor-pointer"
                      >
                        - Issue / Spoilage
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(mat)}
                        className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                        title="Edit item properties"
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(mat)}
                        className="rounded-xl border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/30 cursor-pointer"
                        title="Delete SKU"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  No materials found matching your search.
                </div>
              )}
            </div>

            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3.5">Item Name</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5">Storage Location</th>
                    <th className="px-4 py-3.5 text-right">Current Stock</th>
                    <th className="px-4 py-3.5 text-right">Unit Cost (₹)</th>
                    <th className="px-4 py-3.5 text-right">Total Value (₹)</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs sm:text-sm font-medium">
                  {filtered.map((mat) => {
                    const isLow = mat.currentStock <= mat.minimumAlertStock;
                    const val = mat.currentStock * mat.costPerUnit;
                    return (
                      <tr key={mat.id} className="hover:bg-muted/40 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-foreground">
                          <div className="flex items-center gap-2">
                            <span>{mat.name}</span>
                            {mat.defaultVendorName && (
                              <span className="text-xs text-muted-foreground font-normal">
                                · {mat.defaultVendorName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-muted-foreground">
                          {mat.category}
                        </td>
                        <td className="px-4 py-3.5 text-foreground">
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-foreground shadow-2xs">
                            <span className="text-sm">📍</span>
                            <span>{mat.storageLocation || 'Main Store'}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-foreground">
                          {mat.currentStock} {mat.unit}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-muted-foreground">
                          ₹{mat.costPerUnit.toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-black text-foreground">
                          ₹{val.toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5">
                          {mat.currentStock < 0 ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-rose-600 px-2.5 py-1 text-xs font-bold text-white">
                              🚨 SHORTAGE ({mat.currentStock} {mat.unit})
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-rose-500/10 border border-rose-500/20 px-2.5 py-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                              ⚠️ LOW (≤{mat.minimumAlertStock})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              ✓ OPTIMAL
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setRestockItem(mat);
                                setRestockUnitCost(String(mat.costPerUnit));
                                setRestockVendor(mat.defaultVendorName || '');
                              }}
                              className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-all shadow-2xs"
                              title="Record Goods Receipt Note (GRN)"
                            >
                              + Stock In
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdjustItem(mat)}
                              className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted/40 transition-all shadow-2xs"
                              title="Department Issue, Spoilage or Physical Audit"
                            >
                              - Issue / Spoilage
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(mat)}
                              className="rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-muted/40 transition-colors shadow-2xs"
                              title="Edit item properties"
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(mat)}
                              className="rounded-lg border border-rose-200 px-1.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/30"
                              title="Delete SKU"
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                        No materials found matching your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GOODS RECEIPTS & STOCK MOVEMENTS AUDIT TRAIL */}
      {activeTab === 'movements' && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs text-card-foreground">
            {/* Mobile Cards View for Movements */}
            <div className="divide-y divide-border lg:hidden">
              {movements.map((mov) => {
                const isRestock = mov.movementType === 'RESTOCK';
                const isWastage = mov.movementType === 'WASTAGE';
                return (
                  <div key={mov.id} className="p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{mov.materialName}</p>
                        <p className="text-[10px] font-mono text-muted-foreground">
                          {new Date(mov.createdAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          · {mov.department || 'Main Store'}
                        </p>
                      </div>
                      <span className={`shrink-0 font-mono font-bold ${isRestock || mov.movementType === 'REVERSAL' ? 'text-emerald-600' : 'text-foreground'}`}>
                        {isRestock || mov.movementType === 'REVERSAL' ? '+' : '-'}{mov.quantity} {mov.unit}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold text-foreground">
                        {isRestock
                          ? '+ GRN Restock'
                          : mov.movementType === 'REVERSAL'
                            ? '↩️ KOT Reversal'
                            : mov.movementType === 'MINIBAR_ISSUE'
                              ? '🍾 Minibar'
                              : mov.movementType === 'HOUSEKEEPING_ISSUE'
                                ? '🛏️ HK Turnaround'
                                : mov.movementType === 'BANQUET_ISSUE'
                                  ? '🥂 Banquet'
                                  : isWastage
                                    ? '⚠️ Wastage'
                                    : mov.movementType}
                      </span>
                      <span className="text-[11px] text-muted-foreground truncate">
                        {mov.notes || '—'}{mov.conversionNote ? ` (${mov.conversionNote})` : ''} · {mov.loggedBy || 'Staff'}
                      </span>
                    </div>
                  </div>
                );
              })}
              {movements.length === 0 && (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  No goods receipt or stock movements logged yet.
                </div>
              )}
            </div>

            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Item / SKU</th>
                    <th className="px-4 py-3 text-right">Quantity</th>
                    <th className="px-4 py-3">Department / Destination</th>
                    <th className="px-4 py-3">Notes &amp; Reference</th>
                    <th className="px-4 py-3">Logged By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 text-xs dark:divide-slate-800">
                  {movements.map((mov) => {
                    const isRestock = mov.movementType === 'RESTOCK';
                    const isWastage = mov.movementType === 'WASTAGE';
                    return (
                      <tr key={mov.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {new Date(mov.createdAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3">
                          {isRestock && (
                            <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              + GRN Restock
                            </span>
                          )}
                          {mov.movementType === 'REVERSAL' && (
                            <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              ↩️ KOT Reversal
                            </span>
                          )}
                          {mov.movementType === 'CONSUMPTION' && (
                            <span className="rounded-md bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                              - Kitchen / Dept Issue
                            </span>
                          )}
                          {mov.movementType === 'MINIBAR_ISSUE' && (
                            <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                              🍾 Minibar Issue
                            </span>
                          )}
                          {mov.movementType === 'HOUSEKEEPING_ISSUE' && (
                            <span className="rounded-md bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                              🛏️ Room Turnaround
                            </span>
                          )}
                          {mov.movementType === 'BANQUET_ISSUE' && (
                            <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                              🥂 Banquet BOM
                            </span>
                          )}
                          {isWastage && (
                            <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                              ⚠️ Wastage / Spoilage
                            </span>
                          )}
                          {mov.movementType === 'AUDIT_ADJUSTMENT' && (
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Audit Variance
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                          {mov.materialName}
                        </td>
                        <td className={`px-4 py-3 text-right font-mono font-bold ${isRestock || mov.movementType === 'REVERSAL' ? 'text-emerald-600' : 'text-slate-900 dark:text-white'}`}>
                          {isRestock || mov.movementType === 'REVERSAL' ? '+' : '-'}{mov.quantity} {mov.unit}
                          {mov.conversionNote && (
                            <span className="block text-[10px] font-normal text-muted-foreground">
                              {mov.conversionNote}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                          {mov.department || 'Main Store'}
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {mov.notes || '—'}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-400">
                          {mov.loggedBy || 'Staff'}
                        </td>
                      </tr>
                    );
                  })}
                  {movements.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-xs text-slate-500">
                        No goods receipt or stock movements logged yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DISH RECIPE BOM & KITCHEN DEPLETION */}
      {activeTab === 'recipes' && !hasRecipesBom && (
        <div className="rounded-3xl border border-indigo-200 dark:border-indigo-900 bg-gradient-to-br from-indigo-50/60 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-950 dark:to-indigo-950/40 p-8 sm:p-12 text-center shadow-lg">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-3xl text-white shadow-md">
            🥗
          </div>
          <span className="mt-4 inline-block rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 px-3.5 py-1 text-xs font-bold uppercase tracking-wider">
            Enterprise Chain Feature
          </span>
          <h2 className="mt-3 text-2xl font-black text-slate-900 dark:text-white font-display">
            Recipe Bill of Materials (BOM) &amp; Automated Kitchen Depletion
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto leading-relaxed">
            Eliminate kitchen food waste and inventory shrinkage. Automatically decrement raw store ingredients when KOTs are prepared, and calculate real-time dish recipe costs and gross margins.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/upgrade?feature=hotel.recipes_bom"
              className="rounded-xl bg-primary hover:opacity-90 text-primary-foreground px-6 py-3 text-xs font-bold shadow-md transition-all active:scale-[0.98] cursor-pointer"
            >
              🚀 Upgrade to Enterprise Chain Plan
            </Link>
          </div>
        </div>
      )}

      {activeTab === 'recipes' && hasRecipesBom && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-indigo-950 dark:border-indigo-900/50 dark:bg-indigo-950/20 dark:text-indigo-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">👨‍🍳</span>
              <div>
                <p className="font-bold">Automated Kitchen Inventory Depletion Active</p>
                <p className="text-[11px] opacity-80">
                  Every time restaurant waitstaff or room service punches a KOT, the linked raw materials are automatically deducted from the Store Inventory and logged in the Movements Audit Trail.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsRecipeModalOpen(true);
                const firstId = recipes[0]?.menuItemId || '';
                void loadDishRecipeForModal(firstId);
              }}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 shadow-sm cursor-pointer"
            >
              + Edit / Link Recipe (BOM)
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-card shadow-2xs overflow-hidden text-card-foreground">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Menu Dish Item</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-center">Linked Ingredients</th>
                    <th className="px-4 py-3 text-center">Servable Now</th>
                    <th className="px-4 py-3 text-right">Theoretical Raw Cost</th>
                    <th className="px-4 py-3 text-right">Selling Price</th>
                    <th className="px-4 py-3 text-right">Gross Food Margin</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recipes.map((r) => (
                    <tr key={r.menuItemId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                        {r.itemName}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {r.categoryName || 'General'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-mono font-bold text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-full text-[11px]">
                          {r.ingredientsCount} raw items
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {r.possiblePortions === null || r.possiblePortions === undefined ? (
                          <span className="text-[11px] text-muted-foreground">No BOM</span>
                        ) : r.possiblePortions <= 0 ? (
                          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            ⚠️ 0 left
                          </span>
                        ) : (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              r.possiblePortions <= 5
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {r.possiblePortions} plates
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-700 dark:text-slate-300">
                        ₹{r.theoreticalCost.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                        ₹{r.sellingPrice.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          r.grossMarginPercent >= 65 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                          r.grossMarginPercent >= 45 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        }`}>
                          {r.grossMarginPercent}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setIsRecipeModalOpen(true);
                            void loadDishRecipeForModal(r.menuItemId);
                          }}
                          className="rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                          ✏️ Edit BOM
                        </button>
                      </td>
                    </tr>
                  ))}
                  {recipes.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                        No restaurant dishes mapped yet. Click &quot;+ Edit / Link Recipe (BOM)&quot; to link menu items to store SKUs.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl text-card-foreground border border-border">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📦</span> Add New Store / Raw Material SKU
              </h2>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                ⚠️ {error}
              </div>
            )}

            <form onSubmit={handleAdd} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Item / SKU Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Basmati Rice, Fresh Paneer, Amul Butter, Dental Kit"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Store Category *
                  </label>
                  <CustomDropdown
                    value={category}
                    onChange={setCategory}
                    options={categories.map((c) => ({ value: c.name, label: `${c.icon} ${c.name}` }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Unit of Measurement *
                  </label>
                  <CustomDropdown value={unit} onChange={setUnit} options={unitDropdownOptions} />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Initial Stock *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={currentStock}
                    onChange={(e) => setCurrentStock(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Min Alert *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={minimumAlertStock}
                    onChange={(e) => setMinimumAlertStock(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Cost/Unit (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={costPerUnit}
                    onChange={(e) => setCostPerUnit(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Storage Location / Shelf
                  </label>
                  <CustomDropdown
                    value={storageLocation}
                    onChange={setStorageLocation}
                    options={storageDropdownOptions}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Preferred Supplier / Vendor
                  </label>
                  {vendors.length > 0 ? (
                    <CustomDropdown
                      value={defaultVendorName}
                      onChange={setDefaultVendorName}
                      options={vendorDropdownOptions}
                    />
                  ) : (
                    <input
                      type="text"
                      placeholder="e.g. Metro Cash & Carry, Amrit Dairy"
                      value={defaultVendorName}
                      onChange={(e) => setDefaultVendorName(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Par Level (Weekly)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={parLevel}
                    onChange={(e) => setParLevel(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Lead Time (Days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    value={leadTimeDays}
                    onChange={(e) => setLeadTimeDays(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPerishable}
                      onChange={(e) => setIsPerishable(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>Daily Perishable</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Adding…' : '+ Add SKU'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Multi-Ingredient Recipe BOM Editor Modal */}
      {isRecipeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-card p-6 shadow-2xl text-card-foreground border border-border max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>🥗</span> Configure Dish Recipe BOM (Multi-Ingredient &amp; Unit Conversion)
              </h2>
              <button
                type="button"
                onClick={() => setIsRecipeModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleLinkRecipe} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Restaurant Menu Dish *
                </label>
                <CustomDropdown
                  value={recipeDishId}
                  onChange={(val) => void loadDishRecipeForModal(val)}
                  placeholder="Select a menu item…"
                  options={menuCategories.flatMap((c) =>
                    (c.items || []).map((i) => ({
                      value: i.id,
                      label: `${i.name} (₹${i.price})`,
                    }))
                  )}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase text-muted-foreground">
                    Ingredients Deducted Per 1 Portion ({recipeLines.length})
                  </span>
                  {recipeLines.length > 0 && (
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      Est. Plate Cost: ₹
                      {recipeLines
                        .reduce((sum, line) => {
                          const mat = materials.find((m) => m.id === line.rawMaterialId);
                          if (!mat) return sum;
                          const { convertedQty } = convertToStorageUnit(
                            line.quantityPerPortion,
                            line.recipeUnit,
                            mat.unit,
                          );
                          return sum + convertedQty * mat.costPerUnit;
                        }, 0)
                        .toFixed(2)}
                    </span>
                  )}
                </div>

                {loadingRecipeLines ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">Loading existing BOM…</p>
                ) : recipeLines.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No ingredients configured for this dish yet. Add one below!
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {recipeLines.map((line) => {
                      const mat = materials.find((m) => m.id === line.rawMaterialId);
                      const storageUnit = mat?.unit || 'kg';
                      const { convertedQty } = convertToStorageUnit(
                        line.quantityPerPortion,
                        line.recipeUnit,
                        storageUnit,
                      );
                      const unitOpts = getCompatibleRecipeUnits(storageUnit);
                      return (
                        <div
                          key={line.rawMaterialId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs"
                        >
                          <div className="min-w-[140px] flex-1">
                            <p className="font-bold text-foreground">{mat?.name || 'Material'}</p>
                            <p className="text-[10px] text-muted-foreground">
                              Depletes {convertedQty} {storageUnit} (Stock: {mat?.currentStock ?? 0} {storageUnit})
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              required
                              value={line.quantityPerPortion}
                              onChange={(e) => {
                                const q = parseFloat(e.target.value) || 0;
                                setRecipeLines((prev) =>
                                  prev.map((x) =>
                                    x.rawMaterialId === line.rawMaterialId
                                      ? { ...x, quantityPerPortion: q }
                                      : x,
                                  ),
                                );
                              }}
                              className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-xs font-mono font-bold text-foreground"
                            />
                            <div className="w-36">
                              <CustomDropdown
                                size="sm"
                                value={line.recipeUnit}
                                onChange={(u) =>
                                  setRecipeLines((prev) =>
                                    prev.map((x) =>
                                      x.rawMaterialId === line.rawMaterialId ? { ...x, recipeUnit: u } : x,
                                    ),
                                  )
                                }
                                options={unitOpts}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setRecipeLines((prev) =>
                                  prev.filter((x) => x.rawMaterialId !== line.rawMaterialId),
                                )
                              }
                              className="text-muted-foreground hover:text-rose-600 font-bold px-1.5 cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2">
                  <label className="block text-[11px] font-bold uppercase text-muted-foreground mb-1">
                    + Add Raw Material Ingredient to This Dish
                  </label>
                  <CustomDropdown
                    value={recipeAddMaterialId}
                    onChange={(matId) => {
                      if (!matId) return;
                      const mat = materials.find((m) => m.id === matId);
                      if (!mat || recipeLines.some((r) => r.rawMaterialId === matId)) return;
                      const defaultUnit = mat.unit.toLowerCase().startsWith('kg')
                        ? 'grams'
                        : mat.unit.toLowerCase().startsWith('l')
                          ? 'ml'
                          : mat.unit;
                      setRecipeLines((prev) => [
                        ...prev,
                        {
                          rawMaterialId: matId,
                          quantityPerPortion: defaultUnit === 'grams' ? 150 : defaultUnit === 'ml' ? 100 : 1,
                          recipeUnit: defaultUnit,
                        },
                      ]);
                      setRecipeAddMaterialId('');
                    }}
                    placeholder="Select ingredient to add…"
                    options={materials
                      .filter((m) => !recipeLines.some((r) => r.rawMaterialId === m.id))
                      .map((m) => ({
                        value: m.id,
                        label: `${m.name} (${m.currentStock} ${m.unit} @ ₹${m.costPerUnit})`,
                      }))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRecipeModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !recipeDishId}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Saving BOM…' : 'Save Full Recipe BOM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock In / Goods Receipt Note (GRN) Modal */}
      {restockItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl text-card-foreground border border-border">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📥</span> Stock In / Goods Receipt (GRN)
              </h2>
              <button
                type="button"
                onClick={() => setRestockItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 p-3 bg-muted/40 rounded-xl border border-border">
              <p className="font-bold text-xs text-slate-900 dark:text-white">{restockItem.name}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Current Stock: <span className="font-bold">{restockItem.currentStock} {restockItem.unit}</span> | Current Cost: ₹{restockItem.costPerUnit}/{restockItem.unit}
              </p>
            </div>

            <form onSubmit={handleRestock} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Quantity Received ({restockItem.unit}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="e.g. 25"
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Purchase Rate (₹/{restockItem.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder={String(restockItem.costPerUnit)}
                    value={restockUnitCost}
                    onChange={(e) => setRestockUnitCost(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
              </div>

              {vendors.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Approved Supplier / Vendor (GRN)
                  </label>
                  <CustomDropdown
                    value={restockVendor}
                    onChange={setRestockVendor}
                    options={vendorDropdownOptions}
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Vendor Bill / Supplier Note
                </label>
                <input
                  type="text"
                  placeholder="e.g. Metro Cash & Carry Invoice #88124"
                  value={restockInvoiceRef}
                  onChange={(e) => setRestockInvoiceRef(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Receiving Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Fresh morning delivery, temperature verified"
                  value={restockNotes}
                  onChange={(e) => setRestockNotes(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRestockItem(null)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Recording…' : 'Record GRN Stock In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Out / Issue Modal */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-2xl text-card-foreground border border-border">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📤</span> Stock Out / Department Issue
              </h2>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 p-3 bg-muted/40 rounded-xl border border-border">
              <p className="font-bold text-xs text-slate-900 dark:text-white">{adjustItem.name}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Available to Issue: <span className="font-bold text-slate-900 dark:text-white">{adjustItem.currentStock} {adjustItem.unit}</span>
              </p>
            </div>

            <form onSubmit={handleAdjust} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Movement Purpose *
                </label>
                <CustomDropdown
                  value={adjustType}
                  onChange={(v) => setAdjustType(v as any)}
                  options={[
                    { value: 'CONSUMPTION', label: 'Department Consumption / Requisition' },
                    { value: 'WASTAGE', label: 'Spoilage, Expired or Damaged' },
                    { value: 'AUDIT_ADJUSTMENT', label: 'Physical Store Count Audit Variance' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Quantity ({adjustItem.unit}) *
                  </label>
                  <input
                    name="adjustQty"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    max={adjustType === 'AUDIT_ADJUSTMENT' ? undefined : adjustItem.currentStock}
                    placeholder={`Max ${adjustItem.currentStock}`}
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>

                {adjustType === 'CONSUMPTION' && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      Destination Dept *
                    </label>
                    <CustomDropdown
                      value={adjustDept}
                      onChange={setAdjustDept}
                      options={deptDropdownOptions}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Reason / Requisition Note
                </label>
                <input
                  type="text"
                  placeholder="e.g. Daily dinner buffet preparation requisition"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAdjustItem(null)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-500 disabled:opacity-50"
                >
                  {loading ? 'Deducting…' : 'Confirm Stock Deduction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Item Modal */}
      {editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl text-card-foreground border border-border">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>✏️</span> Edit Store Item / SKU Details
              </h2>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                  Item / SKU Name *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Store Category *
                  </label>
                  <CustomDropdown
                    value={editCategory}
                    onChange={setEditCategory}
                    options={categories.map((c) => ({ value: c.name, label: `${c.icon} ${c.name}` }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Unit *
                  </label>
                  <CustomDropdown value={editUnit} onChange={setEditUnit} options={unitDropdownOptions} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Min Alert Threshold *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={editMinAlert}
                    onChange={(e) => setEditMinAlert(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Cost Per Unit (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={editCostPerUnit}
                    onChange={(e) => setEditCostPerUnit(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Storage Location
                  </label>
                  <CustomDropdown
                    value={editStorageLoc}
                    onChange={setEditStorageLoc}
                    options={storageDropdownOptions}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Default Supplier
                  </label>
                  {vendors.length > 0 ? (
                    <CustomDropdown
                      value={editVendor}
                      onChange={setEditVendor}
                      options={vendorDropdownOptions}
                    />
                  ) : (
                    <input
                      type="text"
                      value={editVendor}
                      onChange={(e) => setEditVendor(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Par Level (Weekly)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={editParLevel}
                    onChange={(e) => setEditParLevel(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                    Lead Time (Days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    value={editLeadTime}
                    onChange={(e) => setEditLeadTime(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editIsPerishable}
                      onChange={(e) => setEditIsPerishable(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>Daily Perishable</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-bold text-primary-foreground shadow-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
