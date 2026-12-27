'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ROLE_LABELS, ROLES, type Role } from '@erp/shared';
import { ThemeSettingsSection } from '@/components/theme-settings-section';
import { MultiRolePicker } from '@/components/multi-role-picker';
import {
  btnCls,
  btnGhostCls,
  btnDangerCls,
  FieldError,
  inputCls,
  CustomDropdown,
  CustomTimePicker,
  type DropdownOption,
  EmptyState,
} from '@/components/ui';
import { validateIpv4, validateSacCode } from '@/lib/validation';
import { getRoomTypeTheme } from '@/lib/room-types';
import { TransferDeleteModal, type TransferItemPreview, type TransferTargetOption } from '@/components/transfer-delete-modal';
import {
  createRoomSetting,
  updateRoomSetting,
  createRoomTypeSetting,
  updateRoomTypeSetting,
  deleteRoomTypeAction,
  transferRoomFloorAction,
  deleteRoomAction,
  updatePropertyProfileSetting,
  updateUpiSetting,
  updateKeySystemSetting,
  createPosTerminalSetting,
  setDefaultPosTerminalSetting,
  pingPosTerminalSetting,
  deletePosTerminalSetting,
  togglePosTerminalLiveModeSetting,
  saveChannelConnectionSetting,
  onboardStaffSetting,
  toggleStaffStatusSetting,
  deleteStaffSetting,
  updateComplianceSetting,
  updateMarketingSetting,
  createExpenseCategorySetting,
  updateVendorSetting,
  createVendorSetting,
  deleteVendorSetting,
  createCommonExpenseSetting,
  updateCommonExpenseAction,
  deleteCommonExpenseSetting,
  createVenueSetting,
  updateVenueSetting,
  deleteVenueTransferAction,
  updateConciergeSetting,
  updateNightAuditScheduleSetting,
  createChartOfAccountSetting,
  deleteChartOfAccountSetting,
  configureRecipeBOMSetting,
  createMinibarItemSetting,
  updateMinibarItemSetting,
  deleteMinibarItemSetting,
  createDynamicPricingRuleSetting,
  updateDynamicPricingRuleSetting,
  deleteDynamicPricingRuleSetting,
  logHousekeepingTurnaroundSetting,
  updatePosTerminalAction,
  updateStaffProfileSettingAction,
  createAncillaryServiceAction,
  updateAncillaryServiceAction,
  deleteAncillaryServiceAction,
  createPropertyLookupAction,
  updatePropertyLookupAction,
  deletePropertyLookupAction,
} from './actions';
import {
  createBanquetPackageAction,
  updateBanquetPackageAction,
  deleteBanquetPackageAction,
} from '../banquets/actions';
import {
  updateCategoryAction,
  deleteCategoryAction,
} from '../expenses/actions';
import {
  createRawMaterialAction,
  updateRawMaterialAction,
  deleteRawMaterialAction,
  createInventoryCategoryAction,
  updateInventoryCategoryAction,
  deleteInventoryCategoryAction,
} from '../inventory/actions';
import { createCorporateAccountAction } from '../corporate/actions';
import {
  createRestaurantTableAction,
  updateRestaurantTableAction,
  deleteRestaurantTableAction,
  createRestaurantOutletAction,
  updateRestaurantOutletAction,
  deleteRestaurantOutletAction,
  createMenuCategoryAction,
  updateMenuCategoryAction,
  deleteMenuCategoryAction,
  createMenuItemAction,
  updateMenuItemAction,
  deleteMenuItemAction,
  toggleMenuItemStockAction,
  createKitchenStationAction,
  updateKitchenStationAction,
  deleteKitchenStationAction,
  createDiningZoneAction,
  updateDiningZoneAction,
  deleteDiningZoneAction,
} from '../restaurant/actions';
import { approveStaffRequestAction, rejectStaffRequestAction } from '../staff/actions';

export interface RoomTypeRecord {
  id: string;
  name: string;
  baseRate: number;
  hourlyRate?: number | null;
  capacity: number;
  description?: string | null;
}

export interface RoomRecord {
  id: string;
  roomTypeId: string;
  number: string;
  floor: number;
  status: string;
  baseRate?: number | null;
  hourlyRate?: number | null;
  lockType?: string | null;
}

export interface OutletDto {
  id: string;
  name: string;
  code: string;
  outletType: string;
}

export interface TableDto {
  id: string;
  outletId: string;
  tableNumber: string;
  capacity: number;
  section?: string | null;
  status?: string;
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  name: string;
  itemCode?: string;
  description?: string | null;
  price: number;
  foodType?: 'veg' | 'non_veg' | 'egg' | string;
  isVeg?: boolean;
  sacCode?: string;
  gstRate?: number;
  isAvailable?: boolean;
  isOutOfStock?: boolean;
  kitchenStation?: string | null;
}

export interface MenuCategoryDto {
  id: string;
  name: string;
  items?: MenuItemDto[];
}

const TAB_ACTION_LINKS: Record<string, { href: string; label: string }> = {
  property: { href: '/dashboard', label: "Go to Front Desk" },
  theme: { href: '/dashboard', label: 'Preview on Dashboard' },
  rooms: { href: '/rooms', label: 'Go to Rooms Rack' },
  restaurant: { href: '/restaurant', label: 'Go to Restaurant POS' },
  payments: { href: '/billing', label: 'Go to Bills & Payments' },
  channels: { href: '/channel-manager', label: 'Go to OTAs' },
  staff: { href: '/staff', label: 'Go to Staff Directory' },
  compliance: { href: '/compliance', label: 'Go to BoI Portal' },
  marketing: { href: '/marketing', label: 'Go to Loyalty CRM' },
  keycards: { href: '/keycards', label: 'Go to Room Keys' },
  expenses: { href: '/expenses', label: 'Go to Petty Cash' },
  banquets: { href: '/banquets', label: 'Go to Banquets' },
  inventory: { href: '/inventory', label: 'Go to Stores Stock' },
  corporate: { href: '/corporate', label: 'Go to City Ledger' },
  concierge: { href: '/guest-portal?room=204', label: 'Open Guest Portal' },
  nightaudit: { href: '/night-audit', label: 'Go to Night Audit' },
  accounting: { href: '/income', label: 'Go to Income & GL' },
  recipes: { href: '/restaurant', label: 'Go to Restaurant POS' },
  minibar: { href: '/rooms', label: 'Go to Rooms Rack' },
  pricing: { href: '/room-calendar', label: 'Go to Room Calendar' },
  housekeeping: { href: '/housekeeping', label: 'Go to Housekeeping' },
};

interface SettingsViewProps {
  initialTab: string;
  initialOk?: string | null;
  initialError?: string | null;
  role: string;
  property: {
    id: string;
    name: string;
    currency: string;
    timezone?: string;
    gstin?: string | null;
    fssaiLicenseNumber?: string | null;
    slug?: string;
    defaultCheckInTime?: string;
    defaultCheckOutTime?: string;
    tagline?: string | null;
    contactPhone?: string | null;
  };
  rooms: RoomRecord[];
  types: RoomTypeRecord[];
  tables: TableDto[];
  outlets: OutletDto[];
  menu: MenuCategoryDto[];
  upiSettings: {
    tenantId?: string;
    propertyId?: string;
    upiId: string;
    upiMerchantName: string;
    propertyName: string;
    paymentWebhookKey?: string | null;
    isOwner: boolean;
  } | null;
  terminals: any[];
  channelData: {
    channels: any[];
    stats: { otaBookingsCount: number };
  };
  users: any[];
  pendingStaffRequests?: {
    id: string;
    email: string;
    fullName: string;
    requestedNote?: string | null;
    createdAt: string;
  }[];
  allowedStaffRoles?: string[];
  keycards: any[];
  keySystemSettings?: {
    keySystemMode: 'brass_only' | 'rfid_only' | 'hybrid';
    enableMobileQr: boolean;
  };
  complianceSettings?: {
    boiHotelCode: string;
    policeJurisdiction: string;
    rule114bCashLimit: number;
  };
  marketingSettings?: {
    loyaltySilverPct: number;
    loyaltyGoldPct: number;
    loyaltyPlatinumPct: number;
    loyaltyPointsPer100: number;
    reviewDelay: string;
    googleReviewUrl: string;
  };
  expenseCategories?: {
    id: string;
    code: string;
    name: string;
    icon: string;
    badgeColor: string;
    glAccountCode?: string;
    description: string | null;
    isSystem: boolean;
    vouchersCount?: number;
    templatesCount?: number;
  }[];
  expenseVouchers?: {
    id: string;
    voucherNumber: string;
    category: string;
    amount: number;
    paidTo: string;
  }[];
  vendors?: {
    id: string;
    name: string;
    category: string;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
    gstin: string | null;
    paymentTerms: string;
    isActive: boolean;
  }[];
  venues?: {
    id: string;
    name: string;
    type: string;
    maxPax: number;
    baseRentalRate: number;
    amenities: string[];
    isActive: boolean;
  }[];
  banquetBookings?: {
    id: string;
    venueId: string;
    eventName: string;
    eventDate: string;
    status: string;
  }[];
  rawMaterials?: {
    id: string;
    name: string;
    category: string;
    unit: string;
    currentStock: number;
    minimumAlertStock: number;
    costPerUnit: number;
    skuCode?: string | null;
    defaultVendorName?: string | null;
    storageLocation?: string | null;
  }[];
  inventoryCategories?: {
    id: string;
    code: string;
    name: string;
    icon: string;
    description: string | null;
    isSystem: boolean;
  }[];
  corporateAccounts?: {
    id: string;
    companyName: string;
    gstin: string | null;
    panNumber: string | null;
    contactPerson: string | null;
    creditLimit: number;
    currentBalance: number;
    creditPeriodDays: number;
  }[];
  conciergeSettings?: {
    wifiSsid: string;
    wifiPassword: string;
    receptionPhone: string;
    receptionWhatsapp: string;
    breakfastTiming?: string;
    poolTiming?: string;
    gymTiming?: string;
    googleReviewUrl?: string;
  } | null;
  commonExpenses?: {
    id: string;
    name: string;
    categoryCode: string;
    defaultAmount: number;
    defaultVendorName: string | null;
    defaultPaymentMode: string;
    description: string | null;
    isActive: boolean;
  }[];
  nightAuditSchedule?: {
    autoAuditEnabled: boolean;
    autoAuditTime: string;
    autoAuditLastRunAt?: string | null;
  };
  chartOfAccounts?: {
    id: string;
    accountCode: string;
    accountName: string;
    accountType: string;
    subCategory?: string | null;
    isSystem: boolean;
    isActive: boolean;
    currentBalance: number;
  }[];
  recipesOverview?: {
    menuItemId: string;
    itemName: string;
    categoryName?: string;
    sellingPrice: number;
    ingredientsCount: number;
    theoreticalCost: number;
    grossMarginPercent: number;
  }[];
  minibarCatalog?: {
    id: string;
    itemName: string;
    category: string;
    unitPrice: number;
    isActive: boolean;
    rawMaterialId?: string | null;
    linkedMaterialName?: string | null;
    linkedMaterialStock?: number | null;
    linkedMaterialUnit?: string | null;
  }[];
  dynamicPricingRules?: {
    id: string;
    ruleName: string;
    ruleType: string;
    conditionMinOccupancy?: number | null;
    conditionMaxOccupancy?: number | null;
    priceMultiplier: number;
    isActive: boolean;
  }[];
  housekeepingLogs?: {
    id: string;
    roomId: string;
    roomNumber: string;
    attendantName: string;
    fromStatus: string;
    toStatus: string;
    inspectionNotes?: string | null;
    maintenanceIssue?: string | null;
    loggedAt: string;
  }[];
  reservedBookings?: {
    id: string;
    roomId: string;
    guestName: string;
    checkIn: string;
    checkOut: string;
  }[];
  kitchenStations?: {
    id: string;
    code: string;
    name: string;
    icon: string;
    printerName?: string | null;
    dishCount?: number;
  }[];
  diningZones?: {
    id: string;
    name: string;
    icon: string;
    tableCount?: number;
  }[];
  banquetPackages?: {
    id: string;
    name: string;
    defaultRate: number;
    description?: string | null;
    isActive: boolean;
  }[];
  ancillaryServices?: {
    id: string;
    name: string;
    categoryCode: string;
    sacCode: string;
    gstRate: number;
    defaultPrice: number;
    description?: string | null;
    isActive: boolean;
  }[];
  propertyLookups?: {
    id: string;
    kind: 'department' | 'shift' | 'storage_location' | 'inventory_unit' | 'lost_found_locker' | 'concierge_request';
    code: string;
    label: string;
    icon: string;
    description?: string | null;
    sortOrder?: number;
    isActive: boolean;
  }[];
  readOnly: boolean;
}

export function SettingsView({
  initialTab,
  initialOk = null,
  initialError = null,
  role,
  property,
  rooms,
  types,
  tables,
  outlets,
  menu,
  upiSettings,
  terminals,
  channelData,
  users,
  pendingStaffRequests = [],
  allowedStaffRoles,
  keycards,
  keySystemSettings,
  complianceSettings = {
    boiHotelCode: 'BOI-MH-MUM-4821',
    policeJurisdiction: 'Marine Drive Police Station, Zone 1',
    rule114bCashLimit: 50000,
  },
  marketingSettings = {
    loyaltySilverPct: 5,
    loyaltyGoldPct: 10,
    loyaltyPlatinumPct: 15,
    loyaltyPointsPer100: 10,
    reviewDelay: '2_hours',
    googleReviewUrl: 'https://maps.google.com',
  },
  expenseCategories = [],
  expenseVouchers = [],
  vendors = [],
  venues = [],
  banquetBookings = [],
  rawMaterials = [],
  corporateAccounts = [],
  conciergeSettings = null,
  commonExpenses = [],
  inventoryCategories = [],
  nightAuditSchedule = { autoAuditEnabled: false, autoAuditTime: '02:00' },
  chartOfAccounts = [],
  recipesOverview = [],
  minibarCatalog = [],
  dynamicPricingRules = [],
  housekeepingLogs = [],
  reservedBookings = [],
  kitchenStations = [],
  diningZones = [],
  banquetPackages = [],
  ancillaryServices = [],
  propertyLookups = [],
  readOnly,
}: SettingsViewProps) {
  const router = useRouter();
  const [tab, setTab] = useState(initialTab || 'all');
  const [copiedPayWebhook, setCopiedPayWebhook] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    type: 'ok' | 'error';
    text: string;
    href?: string;
    linkLabel?: string;
  } | null>(null);
  const [toastProgress, setToastProgress] = useState(100);
  const isToastPausedRef = useRef(false);

  const showToast = (next: {
    type: 'ok' | 'error';
    text: string;
    tabKey?: string;
    href?: string;
    linkLabel?: string;
  }) => {
    const resolvedTab = next.tabKey || (tab !== 'all' ? tab : initialTab !== 'all' ? initialTab : 'property');
    const link = next.href
      ? { href: next.href, label: next.linkLabel || 'Open Page' }
      : TAB_ACTION_LINKS[resolvedTab] || { href: '/dashboard', label: "Go to Front Desk" };
    setToast({
      id: Date.now() + Math.random(),
      type: next.type,
      text: next.text,
      href: next.type === 'ok' ? link.href : undefined,
      linkLabel: next.type === 'ok' ? link.label : undefined,
    });
  };

  // Compatibility wrapper so all setMsg calls open the 3s floating popup
  const setMsg = (next: { type: 'ok' | 'error'; text: string } | null, tabKey?: string) => {
    if (!next) {
      setToast(null);
      return;
    }
    showToast({ ...next, tabKey });
  };

  // Show popup on Server Action redirect (?ok=... or ?error=...) and strip params from URL
  useEffect(() => {
    if (!initialOk && !initialError) return;
    const text = initialError || initialOk || '';
    showToast({
      type: initialError ? 'error' : 'ok',
      text,
      tabKey: initialTab && initialTab !== 'all' ? initialTab : 'property',
    });

    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        let changed = false;
        if (url.searchParams.has('ok')) {
          url.searchParams.delete('ok');
          changed = true;
        }
        if (url.searchParams.has('error')) {
          url.searchParams.delete('error');
          changed = true;
        }
        if (changed) {
          const qs = url.searchParams.toString();
          window.history.replaceState(window.history.state, '', url.pathname + (qs ? `?${qs}` : '') + url.hash);
        }
      } catch {}
    }
  }, [initialOk, initialError, initialTab]);

  // Auto-dismiss floating popup after 3 seconds (pauses on hover)
  useEffect(() => {
    if (!toast) return;
    setToastProgress(100);
    let remaining = 3000;
    const interval = 50;
    const timer = setInterval(() => {
      if (isToastPausedRef.current) return;
      remaining -= interval;
      setToastProgress(Math.max(0, (remaining / 3000) * 100));
      if (remaining <= 0) {
        clearInterval(timer);
        setToast(null);
      }
    }, interval);
    return () => clearInterval(timer);
  }, [toast?.id]);

  // Floor zone & Kitchen stations state (synced via DB)
  const initialZonesList = useMemo(() => {
    const dbNames = diningZones.map((z) => z.name);
    const tableNames = tables.map((t) => t.section || 'Main AC Hall');
    return Array.from(new Set([...dbNames, ...tableNames, 'Main AC Hall'])).filter(Boolean);
  }, [diningZones, tables]);

  const [zones, setZones] = useState<string[]>(initialZonesList);
  useEffect(() => {
    setZones(initialZonesList);
  }, [initialZonesList]);

  const [localStations, setLocalStations] = useState(
    kitchenStations.length > 0
      ? kitchenStations
      : [
          { id: 'main_kitchen', code: 'main_kitchen', name: 'Main Kitchen & Curry', icon: '🍳', printerName: null, dishCount: 0 },
          { id: 'tandoor', code: 'tandoor', name: 'Tandoor & Clay Oven', icon: '🔥', printerName: null, dishCount: 0 },
          { id: 'bar', code: 'bar', name: 'Bar & Beverages', icon: '🍸', printerName: null, dishCount: 0 },
          { id: 'pantry', code: 'pantry', name: 'Pantry & Cold Kitchen', icon: '🥗', printerName: null, dishCount: 0 },
          { id: 'bakery', code: 'bakery', name: 'Bakery & Desserts', icon: '🥖', printerName: null, dishCount: 0 },
        ],
  );
  useEffect(() => {
    if (kitchenStations.length > 0) setLocalStations(kitchenStations);
  }, [kitchenStations]);

  const [newStationName, setNewStationName] = useState('');
  const [newStationIcon, setNewStationIcon] = useState('🍳');
  const [newStationPrinter, setNewStationPrinter] = useState('');
  const [editingStation, setEditingStation] = useState<{
    id: string;
    code: string;
    name: string;
    icon: string;
    printerName: string;
  } | null>(null);

  const [editingTerminal, setEditingTerminal] = useState<{
    id: string;
    name: string;
    provider: string;
    connectionType: string;
    terminalId: string;
    merchantId: string;
    ipAddress: string;
    port: string;
  } | null>(null);

  const [editingStaff, setEditingStaff] = useState<{
    id: string;
    fullName: string;
    role: string;
    roles: string[];
    department: string;
    shift: string;
  } | null>(null);

  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgRate, setNewPkgRate] = useState('850');
  const [newPkgDesc, setNewPkgDesc] = useState('');
  const [editingPkg, setEditingPkg] = useState<{
    id: string;
    name: string;
    defaultRate: string;
    description: string;
  } | null>(null);

  const [newZoneName, setNewZoneName] = useState('');
  const [renameFrom, setRenameFrom] = useState('');
  const [renameTo, setRenameTo] = useState('');
  const [zoneToDelete, setZoneToDelete] = useState<string | null>(null);
  const [deleteReassignTarget, setDeleteReassignTarget] = useState<string>('Main AC Hall');
  const [zoneToDeleteDropdown, setZoneToDeleteDropdown] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Local Menu & Tables state for instantaneous UI updates & dining controls
  const [localMenu, setLocalMenu] = useState<MenuCategoryDto[]>(menu);
  const [localTables, setLocalTables] = useState<TableDto[]>(tables);
  const [menuSearchQuery, setMenuSearchQuery] = useState('');
  const [menuDietaryFilter, setMenuDietaryFilter] = useState<'all' | 'veg' | 'non_veg' | 'egg'>('all');
  const [menuCatFilter, setMenuCatFilter] = useState<string>('all');
  const [menuStockFilter, setMenuStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [tableZoneFilter, setTableZoneFilter] = useState<string>('all');
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingSku, setEditingSku] = useState<{
    id: string;
    name: string;
    category: string;
    unit: string;
    currentStock: number;
    minimumAlertStock: number;
    costPerUnit: number;
    skuCode?: string | null;
    defaultVendorName?: string | null;
    storageLocation?: string | null;
  } | null>(null);

  // Shared Transfer-Before-Delete Modal State (covers Expenses, Inventory, Menu, Room Types, Floors, Outlets, Banquets)
  const [transferModal, setTransferModal] = useState<{
    kind:
      | 'expense_category'
      | 'inventory_category'
      | 'menu_category'
      | 'kitchen_station'
      | 'room_type'
      | 'floor'
      | 'room'
      | 'outlet'
      | 'banquet_venue';
    id: string;
    title: string;
    entityName: string;
    itemLabel: string;
    targetLabel: string;
    currentItems: TransferItemPreview[];
    targetOptions: TransferTargetOption[];
    emptyMessage?: string;
    confirmLabel?: string;
    tabKey: string;
  } | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferErr, setTransferErr] = useState<string | null>(null);

  // Shared Inline Edit Modal State for Categories / Outlets / Floors / Vendors / Dishes / Tables / Templates
  const [editingDish, setEditingDish] = useState<{
    id: string;
    categoryId: string;
    name: string;
    itemCode: string;
    price: string;
    foodType: 'veg' | 'non_veg' | 'egg';
    description: string;
    kitchenStation: string;
  } | null>(null);
  const [editingTable, setEditingTable] = useState<{
    id: string;
    tableNumber: string;
    capacity: string;
    section: string;
  } | null>(null);
  const [editingCommonExpense, setEditingCommonExpense] = useState<{
    id: string;
    name: string;
    categoryCode: string;
    defaultAmount: string;
    defaultVendorName: string;
    defaultPaymentMode: string;
    description: string;
  } | null>(null);
  const [editingExpenseCat, setEditingExpenseCat] = useState<{
    id: string;
    name: string;
    icon: string;
    glAccountCode: string;
    description: string;
  } | null>(null);
  const [editingInventoryCat, setEditingInventoryCat] = useState<{
    id: string;
    name: string;
    icon: string;
    description: string;
  } | null>(null);
  const [editingMenuCat, setEditingMenuCat] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [editingOutlet, setEditingOutlet] = useState<{
    id: string;
    name: string;
    code: string;
    outletType: string;
    serviceChargePercent: number;
  } | null>(null);
  const [editingFloor, setEditingFloor] = useState<{
    fromFloor: number;
    toFloor: string;
  } | null>(null);
  const [editingVendor, setEditingVendor] = useState<{
    id: string;
    name: string;
    category: string;
    contactPerson: string;
    phone: string;
    gstin: string;
    paymentTerms: string;
  } | null>(null);
  const [editingService, setEditingService] = useState<{
    id: string;
    name: string;
    categoryCode: string;
    sacCode: string;
    gstRate: string;
    defaultPrice: string;
    description: string;
  } | null>(null);
  const [newSvcName, setNewSvcName] = useState('');
  const [newSvcCategory, setNewSvcCategory] = useState('EXTRA_BED');
  const [newSvcSac, setNewSvcSac] = useState('996311');
  const [newSvcGst, setNewSvcGst] = useState('12');
  const [newSvcPrice, setNewSvcPrice] = useState('1000');
  const [newSvcDesc, setNewSvcDesc] = useState('');

  const [editingLookup, setEditingLookup] = useState<{
    id: string;
    kind: 'department' | 'shift' | 'storage_location' | 'inventory_unit' | 'lost_found_locker' | 'concierge_request';
    label: string;
    icon: string;
    description: string;
  } | null>(null);
  const [newLookupInputs, setNewLookupInputs] = useState<
    Record<string, { label: string; icon: string; description: string }>
  >({});

  const departmentsList = useMemo(
    () => propertyLookups.filter((l) => l.kind === 'department' && l.isActive !== false),
    [propertyLookups],
  );
  const shiftsList = useMemo(
    () => propertyLookups.filter((l) => l.kind === 'shift' && l.isActive !== false),
    [propertyLookups],
  );
  const storageLocationsList = useMemo(
    () => propertyLookups.filter((l) => l.kind === 'storage_location' && l.isActive !== false),
    [propertyLookups],
  );
  const inventoryUnitsList = useMemo(
    () => propertyLookups.filter((l) => l.kind === 'inventory_unit' && l.isActive !== false),
    [propertyLookups],
  );
  const lostFoundLockersList = useMemo(
    () => propertyLookups.filter((l) => l.kind === 'lost_found_locker' && l.isActive !== false),
    [propertyLookups],
  );
  const conciergeRequestsList = useMemo(
    () => propertyLookups.filter((l) => l.kind === 'concierge_request' && l.isActive !== false),
    [propertyLookups],
  );
  const [editBusy, setEditBusy] = useState(false);

  const floorGroups = useMemo(() => {
    const map = new Map<number, RoomRecord[]>();
    for (const r of rooms) {
      const f = Number(r.floor ?? 0);
      if (!map.has(f)) map.set(f, []);
      map.get(f)!.push(r);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([floor, list]) => ({ floor, rooms: list }));
  }, [rooms]);

  async function executeTransferDelete(targetValue: string) {
    if (!transferModal) return;
    setTransferBusy(true);
    setTransferErr(null);
    let res: { ok: boolean; error?: string; message?: string; data?: any } = { ok: false };

    if (transferModal.kind === 'expense_category') {
      res = await deleteCategoryAction(transferModal.id, targetValue || undefined);
    } else if (transferModal.kind === 'inventory_category') {
      res = await deleteInventoryCategoryAction(transferModal.id, targetValue || undefined);
    } else if (transferModal.kind === 'menu_category') {
      const r = await deleteMenuCategoryAction(transferModal.id, targetValue || undefined, false);
      res = { ok: r.ok, error: r.ok ? undefined : r.error, message: r.data?.message };
    } else if (transferModal.kind === 'room_type') {
      res = await deleteRoomTypeAction(transferModal.id, targetValue || undefined);
    } else if (transferModal.kind === 'floor') {
      res = await transferRoomFloorAction(Number(transferModal.id), Number(targetValue));
    } else if (transferModal.kind === 'room') {
      res = await deleteRoomAction(transferModal.id, targetValue || undefined);
    } else if (transferModal.kind === 'outlet') {
      const r = await deleteRestaurantOutletAction(transferModal.id, targetValue || undefined);
      res = { ok: r.ok, error: r.ok ? undefined : r.error, message: r.data?.message };
    } else if (transferModal.kind === 'banquet_venue') {
      res = await deleteVenueTransferAction(transferModal.id, targetValue || undefined);
    } else if (transferModal.kind === 'kitchen_station') {
      res = await deleteKitchenStationAction(transferModal.id, targetValue || undefined);
    }

    setTransferBusy(false);
    if (!res.ok) {
      setTransferErr(res.error || 'Transfer & delete failed.');
      return;
    }
    const doneTab = transferModal.tabKey;
    const msg = res.message || `Updated and removed "${transferModal.entityName}" safely.`;
    setTransferModal(null);
    setMsg({ type: 'ok', text: msg }, doneTab);
    router.refresh();
  }

  useEffect(() => {
    setLocalMenu(menu);
  }, [menu]);

  useEffect(() => {
    setLocalTables(tables);
  }, [tables]);

  const allDishes = useMemo(() => {
    return localMenu.flatMap((cat) =>
      (cat.items || []).map((it) => {
        const foodType = (it.foodType as 'veg' | 'non_veg' | 'egg') || (it.isVeg ? 'veg' : 'non_veg');
        return {
          ...it,
          categoryName: cat.name,
          foodType,
        };
      })
    );
  }, [localMenu]);

  const vegDishesCount = useMemo(() => allDishes.filter((d) => d.foodType === 'veg').length, [allDishes]);
  const nonVegDishesCount = useMemo(() => allDishes.filter((d) => d.foodType === 'non_veg').length, [allDishes]);
  const eggDishesCount = useMemo(() => allDishes.filter((d) => d.foodType === 'egg').length, [allDishes]);

  const filteredDishes = useMemo(() => {
    return allDishes.filter((dish) => {
      if (menuDietaryFilter !== 'all' && dish.foodType !== menuDietaryFilter) return false;
      if (menuCatFilter !== 'all' && dish.categoryId !== menuCatFilter) return false;
      if (menuStockFilter === 'in_stock' && dish.isOutOfStock) return false;
      if (menuStockFilter === 'out_of_stock' && !dish.isOutOfStock) return false;
      if (menuSearchQuery.trim()) {
        const q = menuSearchQuery.toLowerCase();
        const matchName = dish.name.toLowerCase().includes(q);
        const matchCode = (dish.itemCode || '').toLowerCase().includes(q);
        const matchCat = dish.categoryName.toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchCat) return false;
      }
      return true;
    });
  }, [allDishes, menuDietaryFilter, menuCatFilter, menuStockFilter, menuSearchQuery]);

  const filteredTablesList = useMemo(() => {
    if (tableZoneFilter === 'all') return localTables;
    return localTables.filter((t) => (t.section || 'Main AC Hall') === tableZoneFilter);
  }, [localTables, tableZoneFilter]);

  const handleDeleteDish = async (dishId: string, dishName: string) => {
    if (!confirm(`Are you sure you want to permanently delete "${dishName}" from the menu?`)) return;
    setSubmitting(true);
    try {
      const res = await deleteMenuItemAction(dishId);
      if (res.ok) {
        setLocalMenu((prev) =>
          prev.map((cat) => ({
            ...cat,
            items: (cat.items || []).filter((item) => item.id !== dishId),
          }))
        );
        setMsg({ type: 'ok', text: `Dish "${dishName}" removed from menu successfully.` }, 'restaurant');
        router.refresh();
      } else {
        setMsg({ type: 'error', text: res.error || 'Failed to delete dish.' }, 'restaurant');
      }
    } catch {
      setMsg({ type: 'error', text: 'An unexpected error occurred while deleting dish.' }, 'restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDishStock = async (dishId: string, currentStockState?: boolean) => {
    const nextOutOfStock = !currentStockState;
    setSubmitting(true);
    try {
      const res = await toggleMenuItemStockAction(dishId, { isOutOfStock: nextOutOfStock });
      if (res.ok) {
        setLocalMenu((prev) =>
          prev.map((cat) => ({
            ...cat,
            items: (cat.items || []).map((item) =>
              item.id === dishId ? { ...item, isOutOfStock: nextOutOfStock } : item
            ),
          }))
        );
        setMsg({
          type: 'ok',
          text: `Dish marked as ${nextOutOfStock ? 'Out of Stock' : 'In Stock'}.`,
        }, 'restaurant');
        router.refresh();
      } else {
        setMsg({ type: 'error', text: res.error || 'Failed to update stock.' }, 'restaurant');
      }
    } catch {
      setMsg({ type: 'error', text: 'Error updating stock.' }, 'restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTable = async (tableId: string, tableNumber: string) => {
    if (!confirm(`Are you sure you want to delete table "${tableNumber}"?`)) return;
    setSubmitting(true);
    try {
      const res = await deleteRestaurantTableAction(tableId);
      if (res.ok) {
        setLocalTables((prev) => prev.filter((t) => t.id !== tableId));
        setMsg({ type: 'ok', text: `Table "${tableNumber}" removed successfully.` }, 'restaurant');
        router.refresh();
      } else {
        setMsg({ type: 'error', text: res.error || 'Failed to delete table.' }, 'restaurant');
      }
    } catch {
      setMsg({ type: 'error', text: 'Error deleting table.' }, 'restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setSubmitting(true);
    try {
      const res = await createMenuCategoryAction({
        name: newCategoryName.trim(),
        sortOrder: localMenu.length + 1,
      });
      if (res.ok) {
        setMsg({ type: 'ok', text: `Category "${newCategoryName.trim()}" created successfully.` }, 'restaurant');
        setNewCategoryName('');
        setIsAddCategoryOpen(false);
        router.refresh();
      } else {
        setMsg({ type: 'error', text: res.error || 'Failed to create category.' }, 'restaurant');
      }
    } catch {
      setMsg({ type: 'error', text: 'Error creating category.' }, 'restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  // Selected outlet for table creation
  const defaultOutletId = outlets[0]?.id || '';
  const [selectedOutletId, setSelectedOutletId] = useState(defaultOutletId);

  // Sync custom and removed floor zones from localStorage
  useEffect(() => {
    try {
      const czKey = `aura_dine_custom_zones_${defaultOutletId || 'default'}`;
      const rzKey = `aura_dine_removed_zones_${defaultOutletId || 'default'}`;
      const savedCustom: string[] = JSON.parse(localStorage.getItem(czKey) || '[]');
      const savedRemoved: string[] = JSON.parse(localStorage.getItem(rzKey) || '[]');
      setZones((prev) => {
        const combined = Array.from(new Set([...prev, ...savedCustom])).filter(
          (z) => !savedRemoved.includes(z) || tables.some((t) => (t.section || 'Main AC Hall') === z),
        );
        return combined.length > 0 ? combined : ['Main AC Hall'];
      });
    } catch {}
  }, [defaultOutletId, tables]);

  const isOwner = role === 'owner';
  const currency = property.currency || 'INR';

  const switchTab = (nextTab: string) => {
    setTab(nextTab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', nextTab);
    window.history.pushState({}, '', url.toString());
  };

  const handleAddZone = async () => {
    const trimmed = newZoneName.trim();
    if (!trimmed) return;
    if (zones.some((z) => z.toLowerCase() === trimmed.toLowerCase())) {
      setMsg({ type: 'error', text: `Floor zone "${trimmed}" already exists.` }, 'restaurant');
      return;
    }
    setSubmitting(true);
    const res = await createDiningZoneAction({ name: trimmed });
    setSubmitting(false);
    if (!res.ok) {
      setMsg({ type: 'error', text: res.error || 'Failed to add floor zone.' }, 'restaurant');
      return;
    }
    setZones((prev) => [...prev, trimmed]);
    setNewZoneName('');
    setMsg({ type: 'ok', text: `Added new floor zone: "${trimmed}". Synced across all POS terminals.` }, 'restaurant');
    router.refresh();
  };

  const handleRenameZone = async () => {
    if (!renameFrom || !renameTo.trim()) return;
    const targetTo = renameTo.trim();
    const zoneRecord = diningZones.find((z) => z.name === renameFrom);
    setSubmitting(true);
    try {
      if (zoneRecord) {
        const res = await updateDiningZoneAction(zoneRecord.id, { name: targetTo });
        if (!res.ok) throw new Error(res.error || 'Failed to rename floor zone.');
      } else {
        const tablesInZone = tables.filter((t) => (t.section || 'Main AC Hall') === renameFrom);
        for (const t of tablesInZone) {
          await updateRestaurantTableAction(t.id, {
            tableNumber: t.tableNumber,
            capacity: t.capacity,
            section: targetTo,
          });
        }
      }
      setZones((prev) => prev.map((z) => (z === renameFrom ? targetTo : z)));
      setRenameFrom('');
      setRenameTo('');
      setMsg({ type: 'ok', text: `Renamed zone "${renameFrom}" to "${targetTo}" across all tables.` }, 'restaurant');
      router.refresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to rename floor zone.' }, 'restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const executeDeleteZone = async (targetZone: string, reassignTo: string) => {
    if (!targetZone) return;
    setSubmitting(true);
    try {
      const remainingZones = zones.filter((z) => z !== targetZone);
      const destination = reassignTo || remainingZones[0] || 'Main AC Hall';
      const zoneRecord = diningZones.find((z) => z.name === targetZone);

      if (zoneRecord) {
        const res = await deleteDiningZoneAction(zoneRecord.id, destination);
        if (!res.ok) throw new Error(res.error || 'Failed to delete floor zone.');
      } else {
        const tablesInZone = tables.filter((t) => (t.section || 'Main AC Hall') === targetZone);
        for (const t of tablesInZone) {
          await updateRestaurantTableAction(t.id, {
            tableNumber: t.tableNumber,
            capacity: t.capacity,
            section: destination,
          });
        }
      }

      setZones(remainingZones);
      setZoneToDelete(null);
      setZoneToDeleteDropdown('');
      setMsg({
        type: 'ok',
        text: `Floor zone "${targetZone}" removed safely.`,
      }, 'restaurant');
      router.refresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to delete floor zone.' }, 'restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const safeUsers = Array.isArray(users) ? users : ((users as any)?.staff ?? []);

  const tabsList = [
    {
      id: 'all',
      label: 'All Modules Overview',
      icon: '⚡',
      count: null,
      tooltip: 'View all hotel setup sections on one page.',
    },
    {
      id: 'theme',
      label: 'Theme & Accent Color',
      icon: '🎨',
      count: 'Appearance',
      tooltip: 'Switch Light/Dark theme and choose your brand button & highlight color.',
    },
    {
      id: 'property',
      label: 'Hotel Profile & Timings',
      icon: '🏛️',
      count: property.gstin ? 'GSTIN Set' : 'Setup',
      tooltip: 'Set hotel trade name, contact phone, GSTIN, FSSAI license, and standard Check-In / Check-Out times.',
    },
    {
      id: 'rooms',
      label: 'Rooms & Rates',
      icon: '🏨',
      count: `${rooms.length} Rooms`,
      tooltip: 'Manage floors, room types (Deluxe/Suite), nightly rates, hourly packages, and room numbers.',
    },
    {
      id: 'restaurant',
      label: 'Restaurant & F&B',
      icon: '🍽️',
      count: `${tables.length} Tables`,
      tooltip: 'Configure outlets, floor zones, dining tables, kitchen KOT stations, menu categories, and dish pricing.',
    },
    {
      id: 'payments',
      label: 'UPI, POS & Extra Charges',
      icon: '💳',
      count: isOwner ? 'Owner' : 'Protected',
      tooltip: 'Set receiving UPI ID, card/QR machines, and 1-click folio service charges (Extra Bed, Pickup, Laundry).',
    },
    {
      id: 'channels',
      label: 'OTA Channel APIs',
      icon: '🌐',
      count: '5 OTAs',
      tooltip: 'Connect MakeMyTrip, Booking.com, Agoda, Swiggy & Zomato for two-way bookings and orders.',
    },
    {
      id: 'staff',
      label: 'Staff, Roles & Shifts',
      icon: '👥',
      count: `${safeUsers.length} Staff`,
      tooltip: 'Add team logins, set role permissions, and manage hotel departments & shift timings.',
    },
    {
      id: 'compliance',
      label: 'Police & GST Reports',
      icon: '⚖️',
      count: 'Govt Reports',
      tooltip: 'Configure BOI C-Form police station details and ₹50,000 Rule 114B cash PAN limits.',
    },
    {
      id: 'marketing',
      label: 'Loyalty & Offers',
      icon: '📣',
      count: 'Loyalty CRM',
      tooltip: 'Configure Silver/Gold/Platinum repeat-guest discounts and automatic review links.',
    },
    {
      id: 'keycards',
      label: 'Door Locks & Keys',
      icon: '🔑',
      count: `${keycards.length} Keys`,
      tooltip: 'Switch between physical brass keys, RFID keycards, or hybrid door locks.',
    },
    {
      id: 'expenses',
      label: 'Petty Cash & Vendors',
      icon: '💵',
      count: `${expenseCategories.length} Cats • ${vendors.length} Vendors`,
      tooltip: 'Manage petty cash expense categories, approved suppliers, and quick recurring expense templates.',
    },
    {
      id: 'banquets',
      label: 'Banquets & Lawns',
      icon: '🎉',
      count: `${venues.length} Spaces`,
      tooltip: 'Configure marriage halls, lawns, rental rates, and per-plate banquet catering packages.',
    },
    {
      id: 'inventory',
      label: 'Stores & Stock',
      icon: '📦',
      count: `${rawMaterials.length} SKUs`,
      tooltip: 'Manage raw materials, store categories, storage locations (Chiller/Dry Store), and measurement units.',
    },
    {
      id: 'corporate',
      label: 'Corporate Accounts (Postpaid B2B)',
      icon: '💼',
      count: `${corporateAccounts.length} B2B`,
      tooltip: 'Register companies allowed to stay or dine on postpaid Bill-to-Company credit limits.',
    },
    {
      id: 'concierge',
      label: 'Guest QR Portal & Wi-Fi',
      icon: '🛎️',
      count: 'In-Room QR',
      tooltip: 'Customize the QR code page guests scan inside their room: Wi-Fi login, timings, room service & quick requests.',
    },
    {
      id: 'nightaudit',
      label: 'Automated Night Audit',
      icon: '🌙',
      count: nightAuditSchedule?.autoAuditEnabled ? 'Auto ON' : 'Manual',
      tooltip: 'Schedule automatic midnight day-closing and auto room-charge posting.',
    },
    {
      id: 'accounting',
      label: 'Chart of Accounts & General Ledger',
      icon: '📊',
      count: `${chartOfAccounts?.length || 0} Accounts`,
      tooltip: 'Add or edit Assets, Liabilities, Revenue & Expense ledger heads synced to Income & Tally exports.',
    },
    {
      id: 'recipes',
      label: 'Recipe Costing & BOM',
      icon: '🥗',
      count: `${recipesOverview?.length || 0} Dishes`,
      tooltip: 'Link kitchen dishes to raw ingredient quantities for automatic stock deduction on KOT.',
    },
    {
      id: 'minibar',
      label: 'Minibar Catalog',
      icon: '🍾',
      count: `${minibarCatalog?.length || 0} Items`,
      tooltip: 'Configure in-room fridge snacks & drinks and auto-posting folio prices.',
    },
    {
      id: 'pricing',
      label: 'Dynamic Pricing (RMS)',
      icon: '📈',
      count: `${dynamicPricingRules?.length || 0} Rules`,
      tooltip: 'Set automatic weekend surge or high-occupancy price multiplier rules.',
    },
    {
      id: 'housekeeping',
      label: 'Housekeeping & Lost-Found',
      icon: '🧹',
      count: `${housekeepingLogs?.length || 0} Logs`,
      tooltip: 'Log room cleaning turnarounds and manage Lost & Found storage lockers.',
    },
  ];

  const totalMenuItems = menu.reduce((acc, cat) => acc + (cat.items?.length || 0), 0);

  return (
    <>
    <div className="space-y-8">
      {/* Executive Overview Banner */}
      <div className="rounded-3xl border border-border dark:border-white/10 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 -mt-10 -mr-10 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold tracking-wider uppercase text-indigo-200 border border-white/10">
                Property Administration
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold flex items-center gap-1 ${
                  isOwner
                    ? 'bg-amber-400 text-foreground border border-amber-300'
                    : 'bg-indigo-500/30 text-indigo-200 border border-indigo-400/30'
                }`}
              >
                <span>{isOwner ? '👑' : '🛡️'}</span>
                {isOwner ? 'Owner Level Authority (Full Privilege)' : 'General Manager Authority'}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              {property.name} Configuration &amp; Setup Center
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Decoupled management hub to add rooms, configure dining floor zones &amp; menus, bind bank receiver UPI accounts, connect OTA channel APIs, and grant staff roles—without interrupting daily front office operations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-center">
              <div className="font-mono text-xl font-black text-white">{rooms.length}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Rooms Active</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-center">
              <div className="font-mono text-xl font-black text-white">{tables.length}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Dining Tables</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-center">
              <div className="font-mono text-xl font-black text-white">{totalMenuItems}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Dishes &amp; Items</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-center">
              <div className="font-mono text-xl font-black text-white">{safeUsers.length}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Team Members</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Navigation Bar - Clean, uncluttered, and readable */}
      <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-border" role="tablist" aria-label="Settings tabs">
        {tabsList.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${t.id}`}
              type="button"
              title={t.tooltip}
              onClick={() => switchTab(t.id)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer shadow-2xs ${
                active
                  ? 'bg-primary text-primary-foreground shadow-sm ring-2 ring-primary/25'
                  : 'bg-card text-foreground border border-border/80 hover:border-primary/40 hover:bg-muted/40 hover:text-foreground'
              }`}
            >
              <span aria-hidden="true" className="text-base">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 00. BRANDING & THEME CUSTOMIZER */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'theme') && (
        <ThemeSettingsSection
          onNotify={(text) => showToast({ type: 'ok', text, tabKey: 'theme' })}
        />
      )}

      {/* ========================================================================= */}
      {/* 00B. HOTEL IDENTITY & STATUTORY TAX PROFILE */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'property') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary/10 text-primary font-extrabold text-sm">
                  🏛️
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Hotel Property Identity &amp; Statutory Tax IDs
                </h2>
                <span className="rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-xs font-bold text-primary">
                  {property.currency || 'INR'} · {property.timezone || 'Asia/Kolkata'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Configure official hotel trade name, GSTIN (for tax invoices &amp; GSTR-1/Tally exports), FSSAI license number (for dining bills), timezone, and billing currency.
              </p>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs"
            >
              <span>Go to Front Desk</span>
              <span>&rarr;</span>
            </Link>
          </div>

          <form action={updatePropertyProfileSetting} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6">
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Hotel / Property Name *</label>
              <input
                name="name"
                required
                defaultValue={property.name}
                placeholder="e.g. Hotel Sunrise Grand"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Property Tagline (Shown on Portal)</label>
              <input
                name="tagline"
                defaultValue={property.tagline || ''}
                placeholder="e.g. Luxury Boutique Hospitality"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Official Contact Phone</label>
              <input
                name="contactPhone"
                defaultValue={property.contactPhone || ''}
                placeholder="e.g. +91 98765 43210"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Registered GSTIN (15 Digits)</label>
              <input
                name="gstin"
                defaultValue={property.gstin || ''}
                maxLength={15}
                placeholder="e.g. 27AAACG1234F1Z8"
                className={`${inputCls} font-mono uppercase`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">FSSAI License No. (14 Digits)</label>
              <input
                name="fssaiLicenseNumber"
                defaultValue={property.fssaiLicenseNumber || ''}
                maxLength={20}
                placeholder="e.g. 10022021000123"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Default Check-In Time</label>
              <CustomTimePicker
                name="defaultCheckInTime"
                defaultValue={property.defaultCheckInTime || '12:00'}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Default Check-Out Time</label>
              <CustomTimePicker
                name="defaultCheckOutTime"
                defaultValue={property.defaultCheckOutTime || '11:00'}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Timezone</label>
              <CustomDropdown
                name="timezone"
                defaultValue={property.timezone || 'Asia/Kolkata'}
                options={[
                  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST +05:30)' },
                  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST +04:00)' },
                  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT +08:00)' },
                  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
                  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-foreground/80 mb-1">Currency</label>
              <CustomDropdown
                name="currency"
                defaultValue={property.currency || 'INR'}
                options={[
                  { value: 'INR', label: 'INR (₹ Indian Rupee)' },
                  { value: 'USD', label: 'USD ($ US Dollar)' },
                  { value: 'EUR', label: 'EUR (€ Euro)' },
                  { value: 'AED', label: 'AED (UAE Dirham)' },
                  { value: 'GBP', label: 'GBP (£ Pound)' },
                ]}
              />
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-3">
              <button type="submit" disabled={readOnly} className={`${btnCls} w-full sm:w-auto`}>
                Save Property Profile &amp; Standard Timings
              </button>
            </div>
          </form>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 01. ROOMS & ACCOMMODATION MANAGEMENT */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'rooms') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary/10 text-primary font-extrabold text-sm">
                  🏨
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Rooms, Types &amp; Inventory Configuration
                </h2>
                <span className="rounded-full bg-primary/10 border border-primary/20 text-primary px-2.5 py-0.5 text-xs font-bold text-blue-800">
                  {rooms.length} Rooms Configured · {types.length} Types
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Setup room inventory, standard pricing tiers, hourly tariffs, and physical room number allocations.
              </p>
            </div>

            {/* CRITICAL: Button beside manage linking directly to the live operational page */}
            <Link
              href="/rooms"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Live Rooms Rack</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* 01 Add Room Type Form */}
            <form
              action={createRoomTypeSetting}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6"
            >
              <input type="hidden" name="back" value="/settings?tab=rooms" />
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-2xs">
                  01
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Add a Room Type</h3>
                  <p className="text-xs text-muted-foreground">Define base capacity and default night/hour tariffs.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground/80 mb-1">Room Type Name</label>
                <input
                  name="name"
                  required
                  placeholder="e.g. Executive Club Suite, Deluxe Sea Facing"
                  className={inputCls}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Nightly Rate ({currency})
                  </label>
                  <input
                    name="baseRate"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="4500"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Hourly Rate ({currency}) <span className="font-normal text-muted-foreground">(Optional)</span>
                  </label>
                  <input
                    name="hourlyRate"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Falls back to nightly ÷ 24"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Guest Capacity</label>
                  <input
                    name="capacity"
                    type="number"
                    min="1"
                    max="20"
                    defaultValue="2"
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Description <span className="font-normal text-muted-foreground">(Optional)</span>
                  </label>
                  <input
                    name="description"
                    maxLength={500}
                    placeholder="King bed, balcony, jacuzzi"
                    className={inputCls}
                  />
                </div>
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                + Create Room Type
              </button>
            </form>

            {/* 02 Add Room Form */}
            <form
              action={createRoomSetting}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6"
            >
              <input type="hidden" name="back" value="/settings?tab=rooms" />
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-2xs">
                  02
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Add a Room</h3>
                  <p className="text-xs text-muted-foreground">Allocate room number to floor and link room type.</p>
                </div>
              </div>

              {types.length > 0 ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-foreground/80 mb-1">Assigned Room Type</label>
                    <CustomDropdown
                      name="roomTypeId"
                      required
                      placeholder="Choose a room type"
                      options={types.map((type) => {
                        const theme = getRoomTypeTheme(type.name);
                        return {
                          value: type.id,
                          label: `${type.name} (${money(type.baseRate, currency)}/night)`,
                          badge: `${type.capacity} Guests`,
                          icon: (
                            <span
                              className={`inline-block h-2.5 w-2.5 rounded-full ${theme.dot} shrink-0`}
                              title={`Category Identity: ${theme.colorName}`}
                            />
                          ),
                        };
                      })}
                      aria-label="Room type selector"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-foreground/80 mb-1">Room Number</label>
                      <input
                        name="number"
                        required
                        placeholder="e.g. 101, 204, V-12"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-foreground/80 mb-1">Floor Level</label>
                      <input
                        name="floor"
                        type="number"
                        min="-5"
                        max="200"
                        defaultValue="1"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-foreground/80 mb-1">
                        Nightly Override ({currency}) <span className="font-normal text-muted-foreground">(Optional)</span>
                      </label>
                      <input
                        name="baseRate"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Inherit type tariff"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-foreground/80 mb-1">
                        Hourly Override ({currency}) <span className="font-normal text-muted-foreground">(Optional)</span>
                      </label>
                      <input
                        name="hourlyRate"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Inherit type tariff"
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-foreground/80 mb-1">
                        Door Lock Hardware Type
                      </label>
                      <CustomDropdown
                        name="lockType"
                        defaultValue="both"
                        options={[
                          { value: 'both', label: '🗝️💳 Dual Lock (Smart Lock + Brass Master Key)' },
                          { value: 'rfid_card', label: '💳 RFID Smart Card Lock Only (Contactless MIFARE)' },
                          { value: 'brass_key', label: '🗝️ Physical Brass Keychain Only (Heritage)' },
                        ]}
                        aria-label="Door Lock Hardware Type"
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={readOnly} className={btnCls}>
                    + Create Room
                  </button>
                </>
              ) : (
                <EmptyState
                  title="Create a Room Type First"
                  description="Room types supply the default rates and capacity for individual rooms."
                />
              )}
            </form>
          </div>

          {/* Existing Room Types Management & Live Tariffs */}
          {types.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border">
              <h3 className="text-sm font-bold text-foreground">Configured Room Types &amp; Default Tariffs</h3>
              <div className="grid gap-4 xl:grid-cols-2">
                {types.map((type) => {
                  const theme = getRoomTypeTheme(type.name);
                  return (
                    <details
                      key={type.id}
                      className="group rounded-2xl border border-border bg-card p-4 shadow-2xs hover:border-muted-foreground/40 transition-colors"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`h-2.5 w-2.5 rounded-full ${theme.dot} shadow-2xs`} />
                            <p className="text-sm font-bold text-foreground">{type.name}</p>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${theme.badge}`}>
                              <span>{theme.icon}</span>
                              <span>{theme.colorName}</span>
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {type.capacity} Guests · {money(type.baseRate, currency)} / night
                            {type.hourlyRate != null
                              ? ` · ${money(type.hourlyRate, currency)} / hr`
                              : ' · hourly fallback ÷ 24'}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-muted-foreground group-open:rotate-180 transition-transform">
                          ▼
                        </span>
                      </summary>
                    <form
                      action={updateRoomTypeSetting}
                      className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2"
                    >
                      <input type="hidden" name="id" value={type.id} />
                      <input type="hidden" name="back" value="/settings?tab=rooms" />
                      <div>
                        <label className="text-[11px] font-bold text-foreground/80">Type Name</label>
                        <input
                          name="name"
                          required
                          defaultValue={type.name}
                          className={`${inputCls} mt-1`}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-foreground/80">Nightly Rate</label>
                        <input
                          name="baseRate"
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          defaultValue={type.baseRate}
                          className={`${inputCls} mt-1`}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-foreground/80">Hourly Rate</label>
                        <input
                          name="hourlyRate"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={type.hourlyRate ?? ''}
                          placeholder="Fallback: nightly ÷ 24"
                          className={`${inputCls} mt-1`}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-foreground/80">Max Capacity</label>
                        <input
                          name="capacity"
                          type="number"
                          min="1"
                          max="20"
                          required
                          defaultValue={type.capacity}
                          className={`${inputCls} mt-1`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-bold text-foreground/80">Description</label>
                        <input
                          name="description"
                          maxLength={500}
                          defaultValue={type.description ?? ''}
                          className={`${inputCls} mt-1`}
                        />
                      </div>
                      <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={readOnly}
                          className={`${btnGhostCls} flex-1 text-xs`}
                        >
                          Save Room Type Changes
                        </button>
                        {types.length > 1 && (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => {
                              const attached = rooms.filter((r) => r.roomTypeId === type.id);
                              setTransferErr(null);
                              setTransferModal({
                                kind: 'room_type',
                                id: type.id,
                                title: `Delete Room Type: "${type.name}"`,
                                entityName: type.name,
                                itemLabel: 'room',
                                targetLabel: 'Transfer assigned rooms to room type',
                                currentItems: attached.map((r) => ({
                                  id: r.id,
                                  label: `Room ${r.number}`,
                                  sub: `Floor ${r.floor}`,
                                })),
                                targetOptions: types
                                  .filter((t) => t.id !== type.id)
                                  .map((t) => ({
                                    value: t.id,
                                    label: `${t.name} (${money(t.baseRate, currency)}/night)`,
                                  })),
                                tabKey: 'rooms',
                              });
                            }}
                            className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 cursor-pointer"
                          >
                            🗑️ Delete Type
                          </button>
                        )}
                      </div>
                    </form>
                  </details>
                );
              })}
              </div>
            </div>
          )}

          {/* Configured Hotel Floors Management (Rename/Renumber or Transfer & Remove Floor) */}
          {floorGroups.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Configured Hotel Floors ({floorGroups.length})</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Rename/renumber a floor or transfer all rooms from a floor to another floor cleanly.
                  </p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {floorGroups.map((fg) => (
                  <div
                    key={fg.floor}
                    className="rounded-2xl border border-border bg-card p-3.5 shadow-2xs flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-foreground">Floor {fg.floor}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {fg.rooms.length} room{fg.rooms.length === 1 ? '' : 's'}:{' '}
                        {fg.rooms.map((r) => r.number).slice(0, 6).join(', ')}
                        {fg.rooms.length > 6 ? ` +${fg.rooms.length - 6}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setEditingFloor({ fromFloor: fg.floor, toFloor: String(fg.floor + 1) })}
                        className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        ✏️ Move/Rename
                      </button>
                      {floorGroups.length > 1 && (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => {
                            setTransferErr(null);
                            setTransferModal({
                              kind: 'floor',
                              id: String(fg.floor),
                              title: `Remove Floor ${fg.floor} & Transfer Rooms`,
                              entityName: `Floor ${fg.floor}`,
                              itemLabel: 'room',
                              targetLabel: 'Transfer rooms on this floor to',
                              currentItems: fg.rooms.map((r) => ({
                                id: r.id,
                                label: `Room ${r.number}`,
                                sub: types.find((t) => t.id === r.roomTypeId)?.name || 'Room',
                              })),
                              targetOptions: floorGroups
                                .filter((o) => o.floor !== fg.floor)
                                .map((o) => ({
                                  value: String(o.floor),
                                  label: `Floor ${o.floor} (${o.rooms.length} existing rooms)`,
                                })),
                              tabKey: 'rooms',
                            });
                          }}
                          className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                        >
                          🗑️ Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Configured Individual Rooms List & Inline Edit */}
          {rooms.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">Configured Rooms ({rooms.length})</h3>
                <span className="text-[11px] text-muted-foreground">Expand any room to update number, floor, category, or rate overrides</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {rooms.map((rm) => {
                  const typeObj = types.find((t) => t.id === rm.roomTypeId);
                  return (
                    <details
                      key={rm.id}
                      className="group rounded-2xl border border-border bg-card p-3.5 shadow-2xs transition-colors"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-foreground">Room {rm.number}</span>
                            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              Floor {rm.floor}
                            </span>
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary capitalize">
                              {rm.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                            {typeObj?.name || 'Standard'} ·{' '}
                            {rm.baseRate != null
                              ? `${money(rm.baseRate, currency)} override`
                              : `${money(typeObj?.baseRate ?? 0, currency)} default`}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-muted-foreground group-open:rotate-180 transition-transform">
                          ▼
                        </span>
                      </summary>
                      <form action={updateRoomSetting} className="mt-3 grid gap-2.5 border-t border-border pt-3 sm:grid-cols-2 text-xs">
                        <input type="hidden" name="id" value={rm.id} />
                        <div>
                          <label className="block text-[11px] font-bold text-foreground/80 mb-1">Room Number</label>
                          <input name="number" required defaultValue={rm.number} className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-foreground/80 mb-1">Floor</label>
                          <input name="floor" type="number" min="-5" max="200" defaultValue={rm.floor} className={inputCls} />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-foreground/80 mb-1">Room Type</label>
                          <CustomDropdown
                            name="roomTypeId"
                            size="sm"
                            defaultValue={rm.roomTypeId}
                            options={types.map((t) => ({ value: t.id, label: `${t.name} (${money(t.baseRate, currency)})` }))}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-foreground/80 mb-1">Nightly Override</label>
                          <input name="baseRate" type="number" min="0" step="0.01" defaultValue={rm.baseRate ?? ''} placeholder="Inherit" className={inputCls} />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-foreground/80 mb-1">Hourly Override</label>
                          <input name="hourlyRate" type="number" min="0" step="0.01" defaultValue={rm.hourlyRate ?? ''} placeholder="Inherit" className={inputCls} />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-foreground/80 mb-1">Door Lock Hardware</label>
                          <CustomDropdown
                            name="lockType"
                            size="sm"
                            defaultValue={rm.lockType || 'both'}
                            options={[
                              { value: 'both', label: 'Dual Lock (Smart + Brass)' },
                              { value: 'rfid_card', label: 'RFID Card Only' },
                              { value: 'brass_key', label: 'Brass Key Only' },
                            ]}
                          />
                        </div>
                        <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                          <button type="submit" disabled={readOnly} className={`${btnGhostCls} flex-1 text-xs`}>
                            Save Room Changes
                          </button>
                          <button
                            type="button"
                            disabled={readOnly || rm.status === 'occupied'}
                            title={
                              rm.status === 'occupied'
                                ? 'Cannot remove room while a checked-in guest is in-house'
                                : `Remove Room ${rm.number}`
                            }
                            onClick={() => {
                              const upcoming = reservedBookings.filter((b) => b.roomId === rm.id);
                              setTransferErr(null);
                              setTransferModal({
                                kind: 'room',
                                id: rm.id,
                                title: `Remove Room ${rm.number}`,
                                entityName: `Room ${rm.number} (Floor ${rm.floor})`,
                                itemLabel: 'upcoming reservation',
                                targetLabel: 'Transfer Upcoming Bookings to Room *',
                                currentItems: upcoming.map((b) => ({
                                  id: b.id,
                                  label: b.guestName || 'Guest Booking',
                                  sub: `${b.checkIn} -> ${b.checkOut}`,
                                })),
                                targetOptions: rooms
                                  .filter((o) => o.id !== rm.id)
                                  .map((o) => ({
                                    value: o.id,
                                    label: `Room ${o.number} (Floor ${o.floor} · ${types.find((t) => t.id === o.roomTypeId)?.name || 'Room'})`,
                                  })),
                                emptyMessage: `No upcoming bookings are attached to Room ${rm.number}. Confirm to remove or archive it from active hotel inventory.`,
                                confirmLabel: upcoming.length > 0 ? 'Transfer Bookings & Remove Room' : 'Remove Room',
                                tabKey: 'rooms',
                              });
                            }}
                            className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition-colors disabled:opacity-35 cursor-pointer"
                          >
                            🗑️ Delete
                          </button>
                        </div>
                      </form>
                    </details>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ========================================================================= */}
      {/* 02. RESTAURANT, F&B & OUTLETS MANAGEMENT */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'restaurant') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-extrabold text-sm">
                  🍽️
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Restaurant, Floor Zones &amp; Menu Dishes
                </h2>
                <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {tables.length} Tables · {zones.length} Floor Zones · {totalMenuItems} Menu Dishes
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Manage physical dining floor plans, custom dining zones, menu dish catalog, and Swiggy / Zomato order ingestion.
              </p>
            </div>

            {/* CRITICAL: Direct operational link button beside manage */}
            <Link
              href="/restaurant"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Live Dining POS</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          {/* Sub-section 0: Dining Outlets Configuration */}
          <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>🏪</span> Restaurant &amp; F&amp;B Outlets ({outlets.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Create or deactivate dining outlets (Main Restaurant, Rooftop Bar, Cafe, Room Service).
                </p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const fd = new FormData(form);
                  const name = String(fd.get('outletName') || '').trim();
                  const code = String(fd.get('outletCode') || '').trim().toUpperCase() || name.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
                  const outletType = (String(fd.get('outletType') || 'dine_in') as 'dine_in' | 'bar' | 'cafe' | 'room_service' | 'banquet' | 'takeaway');
                  const serviceChargePercent = Number(fd.get('serviceChargePercent') || 5);
                  const res = await createRestaurantOutletAction({
                    name,
                    code,
                    outletType,
                    serviceChargePercent,
                    isStandalone: false,
                  });
                  if (res.ok) {
                    form.reset();
                    setMsg({ type: 'ok', text: `Outlet "${name}" created successfully.` }, 'restaurant');
                    router.refresh();
                  } else {
                    setMsg({ type: 'error', text: res.error || 'Failed to create outlet.' }, 'restaurant');
                  }
                }}
                className="grid gap-3 sm:grid-cols-2 rounded-xl border border-border bg-card p-4 text-xs"
              >
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Outlet Name *</label>
                  <input name="outletName" required placeholder="e.g. Sky Lounge Bar" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Short Code *</label>
                  <input name="outletCode" required placeholder="e.g. SKY-01" className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Outlet Type</label>
                  <CustomDropdown
                    name="outletType"
                    size="sm"
                    defaultValue="dine_in"
                    options={[
                      { value: 'dine_in', label: 'Full Service Dine-In' },
                      { value: 'bar', label: 'Bar & Lounge' },
                      { value: 'cafe', label: 'Cafe & Bakery' },
                      { value: 'room_service', label: 'In-Room Dining' },
                      { value: 'banquet', label: 'Banquet & Events' },
                      { value: 'takeaway', label: 'Cloud Kitchen / Takeaway' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Service Charge %</label>
                  <input name="serviceChargePercent" type="number" step="0.5" min="0" max="30" defaultValue="5" className={inputCls} />
                </div>
                <button type="submit" disabled={readOnly} className={`${btnCls} sm:col-span-2`}>
                  + Add Dining Outlet
                </button>
              </form>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {outlets.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-foreground">{o.name}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">
                        {o.code} · {o.outletType.replace('_', ' ').toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          setEditingOutlet({
                            id: o.id,
                            name: o.name,
                            code: o.code,
                            outletType: o.outletType,
                            serviceChargePercent: Number((o as any).serviceChargePercent ?? 5),
                          })
                        }
                        className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        ✏️ Edit
                      </button>
                      {outlets.length > 1 && (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => {
                            const ownedTables = localTables.filter((t) => (t as any).outletId === o.id);
                            setTransferErr(null);
                            setTransferModal({
                              kind: 'outlet',
                              id: o.id,
                              title: `Remove / Deactivate Outlet: "${o.name}"`,
                              entityName: o.name,
                              itemLabel: 'dining table',
                              targetLabel: 'Transfer dining tables to outlet',
                              currentItems: ownedTables.map((t) => ({
                                id: t.id,
                                label: `Table ${t.tableNumber}`,
                                sub: t.section || 'Main AC Hall',
                              })),
                              targetOptions: outlets
                                .filter((other) => other.id !== o.id)
                                .map((other) => ({ value: other.id, label: `${other.name} (${other.code})` })),
                              emptyMessage: 'No dining tables bound solely to this outlet. Safe to deactivate/archive.',
                              tabKey: 'restaurant',
                            });
                          }}
                          className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 transition cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sub-section 1: Floor Zones Customization */}
          <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-500/25 bg-emerald-50/30 dark:bg-emerald-950/20 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>🗺️</span> Custom Floor Zones Configuration
                </h3>
                <p className="text-xs text-muted-foreground">
                  Hotels vary from beach shacks to rooftop bars. Add custom zones or rename existing ones across all tables.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  placeholder="e.g. Executive Lounge, Beach Cabana"
                  className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                <button
                  type="button"
                  onClick={handleAddZone}
                  className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-colors cursor-pointer"
                >
                  + Add Zone
                </button>
              </div>
            </div>

            {/* Live Active Zones Chips with Direct Delete Button */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {zones.map((zone) => {
                const count = tables.filter((t) => (t.section || 'Main AC Hall') === zone).length;
                const isSelectedForDelete = zoneToDelete === zone;
                return (
                  <div
                    key={zone}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-2xs transition-all ${
                      isSelectedForDelete
                        ? 'border-rose-400 dark:border-rose-500/50 bg-rose-50 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100 ring-2 ring-rose-300 dark:ring-rose-500/30'
                        : 'border-emerald-200 dark:border-emerald-500/30 bg-card text-foreground hover:border-emerald-400 dark:hover:border-emerald-400/50'
                    }`}
                  >
                    <span>{zone}</span>
                    <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                      {count} {count === 1 ? 'table' : 'tables'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (isSelectedForDelete) {
                          setZoneToDelete(null);
                          setZoneToDeleteDropdown('');
                        } else {
                          setZoneToDelete(zone);
                          setZoneToDeleteDropdown(zone);
                          const other = zones.find((z) => z !== zone) || 'Main AC Hall';
                          setDeleteReassignTarget(other);
                        }
                      }}
                      className="flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:bg-rose-200 dark:hover:bg-rose-500/30 hover:text-rose-800 dark:hover:text-rose-200 transition-colors cursor-pointer"
                      title={`Delete floor zone "${zone}"`}
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Interactive Confirmation & Reassignment Card for Deleting Zone */}
            {zoneToDelete && (
              <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/95 dark:bg-rose-950/35 p-4 space-y-3 animate-in fade-in-50 duration-200 shadow-xs">
                <div className="flex items-center justify-between gap-2 border-b border-rose-200/60 dark:border-rose-500/25 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🗑️</span>
                    <h4 className="text-xs font-bold text-rose-950 dark:text-rose-100">
                      Delete Floor Zone: &ldquo;{zoneToDelete}&rdquo;
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setZoneToDelete(null);
                      setZoneToDeleteDropdown('');
                    }}
                    className="text-xs text-rose-700 dark:text-rose-300 hover:text-rose-950 dark:hover:text-rose-100 font-bold cursor-pointer"
                  >
                    Cancel ✕
                  </button>
                </div>

                {tables.filter((t) => (t.section || 'Main AC Hall') === zoneToDelete).length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                      This zone currently has <strong>{tables.filter((t) => (t.section || 'Main AC Hall') === zoneToDelete).length} table(s)</strong> assigned to it ({tables.filter((t) => (t.section || 'Main AC Hall') === zoneToDelete).map((t) => t.tableNumber).join(', ')}).
                      Select where to reassign these tables:
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="w-56">
                        <CustomDropdown
                          size="sm"
                          defaultValue={deleteReassignTarget}
                          onChange={(val) => setDeleteReassignTarget(val)}
                          options={zones.filter((z) => z !== zoneToDelete).map((z) => ({ value: z, label: z }))}
                          aria-label="Reassign tables destination zone"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => executeDeleteZone(zoneToDelete, deleteReassignTarget)}
                        className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? 'Reassigning & Deleting...' : 'Reassign Tables & Delete Zone'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setZoneToDelete(null);
                          setZoneToDeleteDropdown('');
                        }}
                        className="rounded-xl border border-border bg-card text-foreground px-3 py-2 text-xs font-bold hover:bg-muted transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-rose-900 dark:text-rose-200">
                      This zone has <strong>0 tables</strong>. Confirm permanent deletion?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => executeDeleteZone(zoneToDelete, '')}
                        className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-1.5 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setZoneToDelete(null);
                          setZoneToDeleteDropdown('');
                        }}
                        className="rounded-xl border border-border bg-card text-foreground px-3 py-1.5 text-xs font-bold hover:bg-muted transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick Rename Zone Across Tables */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-emerald-200/50 dark:border-emerald-500/20">
              <span className="text-xs font-bold text-foreground/80">Rename Zone:</span>
              <div className="w-48">
                <CustomDropdown
                  placeholder="Select zone to rename"
                  size="sm"
                  defaultValue={renameFrom}
                  onChange={(val) => setRenameFrom(val)}
                  options={zones.map((z) => ({ value: z, label: z }))}
                  aria-label="Zone to rename"
                />
              </div>
              <span className="text-xs text-muted-foreground">&rarr;</span>
              <input
                type="text"
                value={renameTo}
                onChange={(e) => setRenameTo(e.target.value)}
                placeholder="New name..."
                className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs w-44"
              />
              <button
                type="button"
                onClick={handleRenameZone}
                disabled={!renameFrom || !renameTo.trim()}
                className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                Apply Rename
              </button>
            </div>

            {/* Dedicated Delete Zone Row */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-emerald-200/50 dark:border-emerald-500/20">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1">
                <span>🗑️</span> Delete Zone:
              </span>
              <div className="w-56">
                <CustomDropdown
                  placeholder="Select zone to delete..."
                  size="sm"
                  defaultValue={zoneToDeleteDropdown}
                  onChange={(val) => {
                    setZoneToDeleteDropdown(val);
                    setZoneToDelete(val);
                    const other = zones.find((z) => z !== val) || 'Main AC Hall';
                    setDeleteReassignTarget(other);
                  }}
                  options={zones.map((z) => ({
                    value: z,
                    label: `${z} (${tables.filter((t) => (t.section || 'Main AC Hall') === z).length} tables)`,
                  }))}
                  aria-label="Select zone to delete"
                />
              </div>
              {zoneToDeleteDropdown && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setZoneToDelete(zoneToDeleteDropdown);
                    const other = zones.find((z) => z !== zoneToDeleteDropdown) || 'Main AC Hall';
                    setDeleteReassignTarget(other);
                  }}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  Configure &amp; Delete
                </button>
              )}
            </div>
          </div>

          {/* Sub-section 1B: Kitchen Stations & KOT Routing CRUD */}
          <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>👨‍🍳</span> Kitchen Stations &amp; KOT Routing ({localStations.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Create, rename, or remove kitchen preparation counters (Main Kitchen, Tandoor, Bar, Live Wok, Bakery). Synced live across Dish Catalog, Restaurant POS &amp; KDS filters.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newStationIcon}
                onChange={(e) => setNewStationIcon(e.target.value)}
                maxLength={4}
                placeholder="🍳"
                className="w-14 rounded-xl border border-border bg-card px-2 py-1.5 text-center text-xs font-bold text-foreground"
                aria-label="Kitchen station emoji icon"
              />
              <input
                type="text"
                value={newStationName}
                onChange={(e) => setNewStationName(e.target.value)}
                placeholder="Station Name (e.g. Live Chaat Counter, Wok)"
                className="flex-1 min-w-[200px] rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground"
              />
              <input
                type="text"
                value={newStationPrinter}
                onChange={(e) => setNewStationPrinter(e.target.value)}
                placeholder="KOT Printer (Optional)"
                className="w-44 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground"
              />
              <button
                type="button"
                disabled={readOnly || submitting || !newStationName.trim()}
                onClick={async () => {
                  setSubmitting(true);
                  const res = await createKitchenStationAction({
                    name: newStationName.trim(),
                    icon: newStationIcon.trim() || '🍳',
                    printerName: newStationPrinter.trim() || undefined,
                  });
                  setSubmitting(false);
                  if (res.ok && res.station) {
                    setLocalStations((prev) => [...prev, res.station]);
                    setNewStationName('');
                    setNewStationPrinter('');
                    setMsg({ type: 'ok', text: res.message || `Kitchen station created.` }, 'restaurant');
                    router.refresh();
                  } else {
                    setMsg({ type: 'error', text: res.error || 'Could not create kitchen station.' }, 'restaurant');
                  }
                }}
                className="rounded-xl bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                + Add Station
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {localStations.map((st) => {
                const attached = allDishes.filter((d) => (d.kitchenStation || 'main_kitchen') === st.code);
                return (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg shrink-0">{st.icon || '🍳'}</span>
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{st.name}</p>
                        <p className="text-[10px] text-muted-foreground font-mono truncate">
                          {attached.length} dish(es){st.printerName ? ` · 🖨️ ${st.printerName}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={readOnly || submitting}
                        onClick={() =>
                          setEditingStation({
                            id: st.id,
                            code: st.code,
                            name: st.name,
                            icon: st.icon || '🍳',
                            printerName: st.printerName || '',
                          })
                        }
                        className="rounded-lg border border-border bg-muted/40 px-2 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                        title={`Edit ${st.name}`}
                      >
                        ✏️
                      </button>
                      {localStations.length > 1 && (
                        <button
                          type="button"
                          disabled={readOnly || submitting}
                          onClick={() => {
                            setTransferErr(null);
                            setTransferModal({
                              kind: 'kitchen_station',
                              id: st.id,
                              title: `Delete Kitchen Station: "${st.name}"`,
                              entityName: st.name,
                              itemLabel: 'menu dish',
                              targetLabel: 'Move assigned dishes to station',
                              currentItems: attached.map((d) => ({
                                id: d.id,
                                label: d.name,
                                sub: d.categoryName,
                              })),
                              targetOptions: localStations
                                .filter((other) => other.id !== st.id)
                                .map((other) => ({
                                  value: other.code,
                                  label: `${other.icon} ${other.name}`,
                                })),
                              emptyMessage: `No dishes are routed to "${st.name}". Confirm deletion.`,
                              confirmLabel: attached.length > 0 ? 'Transfer Dishes & Delete Station' : 'Delete Station',
                              tabKey: 'restaurant',
                            });
                          }}
                          className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                          title={`Delete ${st.name}`}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* Add Dining Table Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fd = new FormData(form);
                const tableNumber = String(fd.get('tableNumber') || '').trim();
                const capacity = Number(fd.get('capacity') || 4);
                const section = String(fd.get('section') || 'Main AC Hall');
                const outletId = String(fd.get('outletId') || outlets[0]?.id || '');
                const res = await createRestaurantTableAction({
                  outletId,
                  tableNumber,
                  capacity,
                  section,
                });
                if (res.ok) {
                  form.reset();
                  setMsg({ type: 'ok', text: `Table "${tableNumber}" added successfully.` }, 'restaurant');
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to add table.' }, 'restaurant');
                }
              }}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-700 text-white text-xs font-bold shadow-2xs">
                  01
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Add Dining Table</h3>
                  <p className="text-xs text-muted-foreground">Configure table number, covers, and floor zone.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground/80 mb-1">Floor Zone / Section</label>
                <CustomDropdown
                  name="section"
                  placeholder="Select Floor Zone"
                  defaultValue={zones[0] || 'Main AC Hall'}
                  options={zones.map((z) => ({ value: z, label: z }))}
                  aria-label="Floor zone selector"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Table Number</label>
                  <input
                    name="tableNumber"
                    required
                    placeholder="e.g. T-11, Rooftop-01"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Seating Capacity (Covers)</label>
                  <input
                    name="capacity"
                    type="number"
                    min="1"
                    max="50"
                    defaultValue="4"
                    required
                    className={inputCls}
                  />
                </div>
              </div>

              {outlets.length > 1 && (
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Restaurant Outlet</label>
                  <CustomDropdown
                    name="outletId"
                    defaultValue={outlets[0]?.id}
                    options={outlets.map((o) => ({ value: o.id, label: o.name }))}
                    aria-label="Restaurant outlet selector"
                  />
                </div>
              )}

              <button type="submit" disabled={readOnly} className={btnCls}>
                + Add Dining Table
              </button>
            </form>

            {/* Add Menu Item / Dish Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fd = new FormData(form);
                const name = String(fd.get('name') || '').trim();
                const price = Number(fd.get('price') || 0);
                const categoryId = String(fd.get('categoryId') || '');
                const dietary = (fd.get('dietary') as 'veg' | 'non_veg' | 'egg') || 'veg';
                const kitchenStation = String(fd.get('kitchenStation') || localStations[0]?.code || 'main_kitchen');
                const sacCode = '996331';
                const gstRate = 5;

                if (!categoryId) {
                  setMsg({ type: 'error', text: 'Please create or choose a menu category first.' }, 'restaurant');
                  return;
                }

                const res = await createMenuItemAction({
                  categoryId,
                  name,
                  price,
                  foodType: dietary,
                  sacCode,
                  gstRate,
                  kitchenStation,
                });
                if (res.ok) {
                  form.reset();
                  setMsg({ type: 'ok', text: `Dish "${name}" added to menu successfully!` }, 'restaurant');
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to add menu item.' }, 'restaurant');
                }
              }}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-2xs">
                  02
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Add Menu Item / Dish</h3>
                  <p className="text-xs text-muted-foreground">Configure dish name, price, dietary, and 5% F&amp;B GST.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground/80 mb-1">Menu Category</label>
                {menu.length > 0 ? (
                  <CustomDropdown
                    name="categoryId"
                    placeholder="Select menu category"
                    defaultValue={menu[0]?.id}
                    options={menu.map((cat) => ({
                      value: cat.id,
                      label: `${cat.name} (${cat.items?.length || 0} dishes)`,
                    }))}
                    aria-label="Menu category selector"
                  />
                ) : (
                  <p className="text-xs text-rose-600 font-medium">
                    No menu categories configured. Add a category below first.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground/80 mb-1">Dish Name</label>
                <input
                  name="name"
                  required
                  placeholder="e.g. Murgh Makhani, Paneer Tikka Angare, Cold Brew"
                  className={inputCls}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Price ({currency})
                  </label>
                  <input
                    name="price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="395"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Dietary Tag</label>
                  <CustomDropdown
                    name="dietary"
                    defaultValue="veg"
                    options={[
                      { value: 'veg', label: '🟢 Vegetarian' },
                      { value: 'non_veg', label: '🔴 Non-Vegetarian' },
                      { value: 'egg', label: '🥚 Contains Egg' },
                    ]}
                    aria-label="Dietary tag"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Kitchen Station</label>
                  <CustomDropdown
                    name="kitchenStation"
                    defaultValue={localStations[0]?.code || 'main_kitchen'}
                    options={localStations.map((st) => ({
                      value: st.code,
                      label: `${st.icon} ${st.name}`,
                    }))}
                    aria-label="Kitchen station"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground bg-muted/50 border border-border px-3 py-2 rounded-xl">
                <span>Indian Statutory GST: <strong>5% SAC 996331</strong> (F&amp;B Service)</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-bold">Auto-applied</span>
              </div>

              <button type="submit" disabled={readOnly || menu.length === 0} className={btnCls}>
                + Add Dish to Menu
              </button>
            </form>
          </div>

          {/* ========================================================================= */}
          {/* SUB-SECTION 3: MASTER RESTAURANT MENU DISHES CATALOG & DELETION */}
          {/* ========================================================================= */}
          <div className="space-y-4 pt-6 border-t border-border">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground font-bold text-sm shadow-xs">
                    📋
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-black text-foreground">
                        Menu Dishes Master &amp; Dietary Catalog
                      </h3>
                      <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-black text-foreground">
                        {allDishes.length} Total
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground font-medium">
                      Filter by Veg / Non-Veg / Egg, live out-of-stock toggle, edit details, and dish deletion.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddCategoryOpen((prev) => !prev)}
                  className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted shadow-2xs transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <span>📁</span>
                  <span>{isAddCategoryOpen ? 'Cancel' : '+ New Category'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Add Category Card */}
            {isAddCategoryOpen && (
              <form onSubmit={handleAddCategory} className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/25 p-4 space-y-3 animate-in fade-in-50 duration-200">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-emerald-950 dark:text-emerald-100 flex items-center gap-1.5">
                    <span>✨</span> Create New Menu Category
                  </h4>
                  <button
                    type="button"
                    onClick={() => setIsAddCategoryOpen(false)}
                    className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Tandoori Starters, Biryani, Italian Breads, Mocktails"
                    className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground shadow-2xs flex-1 min-w-[240px]"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !newCategoryName.trim()}
                    className="rounded-xl bg-primary hover:opacity-90 text-primary-foreground px-4 py-2 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Creating...' : '+ Save Category'}
                  </button>
                </div>
              </form>
            )}

            {/* Configured Menu Categories (Edit Name & Transfer Dishes Before Delete) */}
            {localMenu.length > 0 && (
              <div className="rounded-2xl border border-border bg-muted/20 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Configured Kitchen Menu Categories ({localMenu.length})
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Deleting a category lets you transfer its dishes to another category first
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {localMenu.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{cat.name}</p>
                        <p className="text-[10px] text-muted-foreground">{(cat.items || []).length} dishes</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => setEditingMenuCat({ id: cat.id, name: cat.name })}
                          className="rounded-lg border border-border bg-muted/40 px-2 py-1 text-[10px] font-bold text-foreground hover:bg-muted cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                        {localMenu.length > 1 && (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => {
                              const dishes = cat.items || [];
                              setTransferErr(null);
                              setTransferModal({
                                kind: 'menu_category',
                                id: cat.id,
                                title: `Delete Menu Category: "${cat.name}"`,
                                entityName: cat.name,
                                itemLabel: 'dish',
                                targetLabel: 'Transfer all dishes to menu category',
                                currentItems: dishes.map((d) => ({
                                  id: d.id,
                                  label: d.name,
                                  sub: `₹${d.price}`,
                                })),
                                targetOptions: localMenu
                                  .filter((other) => other.id !== cat.id)
                                  .map((other) => ({
                                    value: other.id,
                                    label: `${other.name} (${(other.items || []).length} dishes)`,
                                  })),
                                tabKey: 'restaurant',
                              });
                            }}
                            className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Filter Controls Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-muted/40 p-4 rounded-2xl border border-border shadow-2xs">
              {/* Left: Dietary Filters */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMenuDietaryFilter('all')}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    menuDietaryFilter === 'all'
                      ? 'bg-primary text-primary-foreground shadow-xs font-black'
                      : 'bg-card text-foreground border border-border hover:bg-muted'
                  }`}
                >
                  All ({allDishes.length})
                </button>

                <button
                  type="button"
                  onClick={() => setMenuDietaryFilter('veg')}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    menuDietaryFilter === 'veg'
                      ? 'bg-emerald-700 text-white shadow-xs font-black ring-2 ring-emerald-500/30'
                      : 'bg-card text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 hover:bg-emerald-50 dark:hover:bg-emerald-500/15'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                  <span>Pure Veg ({vegDishesCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMenuDietaryFilter('non_veg')}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    menuDietaryFilter === 'non_veg'
                      ? 'bg-rose-700 text-white shadow-xs font-black ring-2 ring-rose-500/30'
                      : 'bg-card text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 hover:bg-rose-50 dark:hover:bg-rose-500/15'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-rose-500 inline-block" />
                  <span>Non-Veg ({nonVegDishesCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMenuDietaryFilter('egg')}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    menuDietaryFilter === 'egg'
                      ? 'bg-amber-600 text-white shadow-xs font-black ring-2 ring-amber-500/30'
                      : 'bg-card text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 hover:bg-amber-50 dark:hover:bg-amber-500/15'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" />
                  <span>Egg ({eggDishesCount})</span>
                </button>
              </div>

              {/* Right: Search, Category, Stock Filters */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-56">
                  <input
                    type="text"
                    value={menuSearchQuery}
                    onChange={(e) => setMenuSearchQuery(e.target.value)}
                    placeholder="Search dish or code..."
                    className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs focus:outline-none focus:ring-2 focus:ring-primary/25"
                  />
                  {menuSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setMenuSearchQuery('')}
                      className="absolute right-2.5 top-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="w-48">
                  <CustomDropdown
                    size="sm"
                    value={menuCatFilter}
                    onChange={(val) => setMenuCatFilter(val)}
                    options={[
                      { value: 'all', label: `All Categories (${allDishes.length})` },
                      ...localMenu.map((cat) => ({
                        value: cat.id,
                        label: `${cat.name} (${cat.items?.length || 0})`,
                      })),
                    ]}
                    aria-label="Filter dishes by category"
                  />
                </div>

                <div className="w-36">
                  <CustomDropdown
                    size="sm"
                    value={menuStockFilter}
                    onChange={(val) => setMenuStockFilter(val as any)}
                    options={[
                      { value: 'all', label: 'All Stock' },
                      { value: 'in_stock', label: '✓ In Stock' },
                      { value: 'out_of_stock', label: '⚠️ Out of Stock' },
                    ]}
                    aria-label="Filter dishes by stock"
                  />
                </div>
              </div>
            </div>

            {/* Menu Items Table */}
            {filteredDishes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-8 text-center space-y-2">
                <span className="text-2xl">🍽️</span>
                <p className="text-xs font-bold text-foreground/80">No dishes match the selected dietary or category filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setMenuDietaryFilter('all');
                    setMenuCatFilter('all');
                    setMenuStockFilter('all');
                    setMenuSearchQuery('');
                  }}
                  className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
                <table className="w-full min-w-[720px] text-left text-xs" aria-label="Menu dishes catalog">
                  <thead className="border-b border-border bg-muted/60 font-bold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-3">Code</th>
                      <th scope="col" className="px-4 py-3">Dish Particulars</th>
                      <th scope="col" className="px-4 py-3">Dietary</th>
                      <th scope="col" className="px-4 py-3">Category</th>
                      <th scope="col" className="px-4 py-3">Tariff</th>
                      <th scope="col" className="px-4 py-3">GST Slab</th>
                      <th scope="col" className="px-4 py-3 text-center">Stock Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-medium text-foreground">
                    {filteredDishes.map((dish) => (
                      <tr key={dish.id} className="hover:bg-muted/40 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-foreground">
                          {dish.itemCode || 'DISH'}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-foreground text-sm">{dish.name}</p>
                          {dish.description && (
                            <p className="text-[11px] text-muted-foreground line-clamp-1">{dish.description}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {dish.foodType === 'veg' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/30 px-2 py-0.5 text-[11px] font-bold text-emerald-900 dark:text-emerald-300 shadow-2xs">
                              <span className="h-2 w-2 rounded-full bg-emerald-600 inline-block" />
                              <span>Pure Veg</span>
                            </span>
                          ) : dish.foodType === 'non_veg' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/30 px-2 py-0.5 text-[11px] font-bold text-rose-900 dark:text-rose-300 shadow-2xs">
                              <span className="h-2 w-2 rounded-full bg-rose-600 inline-block" />
                              <span>Non-Veg</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:text-amber-300 shadow-2xs">
                              <span className="h-2 w-2 rounded-full bg-amber-600 inline-block" />
                              <span>Egg</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-lg bg-muted border border-border px-2 py-0.5 text-[11px] font-bold text-foreground">
                            {dish.categoryName}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold text-foreground text-sm">
                          ₹{Number(dish.price).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          SAC 996331 (5%)
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            disabled={readOnly || submitting}
                            onClick={() => handleToggleDishStock(dish.id, dish.isOutOfStock)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer shadow-2xs disabled:opacity-50 ${
                              dish.isOutOfStock
                                ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-900 dark:text-rose-300 border border-rose-300 dark:border-rose-500/30 hover:bg-rose-200 dark:hover:bg-rose-500/30'
                                : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30 hover:bg-emerald-200 dark:hover:bg-emerald-500/30'
                            }`}
                            title={dish.isOutOfStock ? 'Item is Out of Stock. Click to mark In Stock.' : 'Item is In Stock. Click to mark Out of Stock.'}
                          >
                            {dish.isOutOfStock ? '⚠️ Out of Stock' : '✓ In Stock'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={readOnly || submitting}
                              onClick={() =>
                                setEditingDish({
                                  id: dish.id,
                                  categoryId: dish.categoryId,
                                  name: dish.name,
                                  itemCode: dish.itemCode || '',
                                  price: String(dish.price),
                                  foodType: (dish.foodType as 'veg' | 'non_veg' | 'egg') || 'veg',
                                  description: dish.description || '',
                                  kitchenStation: dish.kitchenStation || 'main_kitchen',
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted transition-all shadow-2xs cursor-pointer disabled:opacity-40"
                              title={`Edit "${dish.name}"`}
                              aria-label={`Edit dish ${dish.name}`}
                            >
                              <span>✏️</span>
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={readOnly || submitting}
                              onClick={() => handleDeleteDish(dish.id, dish.name)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition-all shadow-2xs cursor-pointer disabled:opacity-40"
                              title={`Delete "${dish.name}" from menu`}
                              aria-label={`Delete dish ${dish.name}`}
                            >
                              <span>🗑️</span>
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ========================================================================= */}
          {/* SUB-SECTION 4: DINING TABLES MASTER INVENTORY & DELETION                  */}
          {/* ========================================================================= */}
          <div className="space-y-4 pt-6 border-t border-border">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground font-bold text-sm shadow-xs">
                  🪑
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-black text-foreground">
                      Dining Tables Master &amp; Floor Inventory
                    </h3>
                    <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-black text-foreground">
                      {localTables.length} Tables
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground font-medium">
                    View active dining tables, check seating covers, filter by zone, or delete vacant tables.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-muted-foreground">Filter Zone:</span>
                <div className="w-52">
                  <CustomDropdown
                    size="sm"
                    value={tableZoneFilter}
                    onChange={(val) => setTableZoneFilter(val)}
                    options={[
                      { value: 'all', label: `All Zones (${localTables.length} tables)` },
                      ...zones.map((z) => ({
                        value: z,
                        label: `${z} (${localTables.filter((t) => (t.section || 'Main AC Hall') === z).length})`,
                      })),
                    ]}
                    aria-label="Filter tables by zone"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6 gap-2.5 sm:gap-3">
              {filteredTablesList.map((t) => {
                const isVacant = !t.status || t.status === 'vacant';
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-border bg-card p-3 sm:p-3.5 shadow-2xs flex flex-col justify-between space-y-2.5 hover:border-primary/40 transition-all min-w-0"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className="font-display text-base font-black text-foreground truncate">{t.tableNumber}</p>
                        <p className="text-[10px] font-bold text-muted-foreground truncate">{t.section || 'Main AC Hall'}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.2 text-[9px] font-black uppercase tracking-wider ${
                          isVacant
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                            : 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                        }`}
                      >
                        {isVacant ? 'Vacant' : 'Occupied'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                      <span className="text-muted-foreground font-medium text-[11px]">👥 {t.capacity} Covers</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={readOnly || submitting}
                          onClick={() =>
                            setEditingTable({
                              id: t.id,
                              tableNumber: t.tableNumber,
                              capacity: String(t.capacity),
                              section: t.section || 'Main AC Hall',
                            })
                          }
                          className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-20 cursor-pointer"
                          title={`Edit Table ${t.tableNumber}`}
                          aria-label={`Edit table ${t.tableNumber}`}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          disabled={!isVacant || readOnly || submitting}
                          onClick={() => handleDeleteTable(t.id, t.tableNumber)}
                          className="rounded-lg p-1 text-muted-foreground hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 transition-colors disabled:opacity-20 cursor-pointer"
                          title={isVacant ? `Delete Table ${t.tableNumber}` : 'Cannot delete an occupied table with active order'}
                          aria-label={`Delete table ${t.tableNumber}`}
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 03. BANKING, UPI & POS HARDWARE MANAGEMENT (OWNER AUTHORITY) */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'payments') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-extrabold text-sm">
                  💳
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Bank Settlement, Receiver UPI &amp; POS Machines
                </h2>
                {isOwner ? (
                  <span className="rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/30 px-2.5 py-0.5 text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1">
                    <span>👑</span> Owner Authority
                  </span>
                ) : (
                  <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-bold text-muted-foreground flex items-center gap-1">
                    <span>🔒</span> Manager View (Protected Financials)
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Configure direct NPCI UPI receiver VPA and connect hardware EDC POS card swipe terminals (Pine Labs, Paytm, Innoviti).
              </p>
            </div>

            {/* CRITICAL: Direct operational link button beside manage */}
            <Link
              href="/billing"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Live Cashier Folios</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          {/* If Manager (not Owner), render security barrier note */}
          {!isOwner && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs font-medium text-amber-950 dark:text-amber-200 flex items-start gap-3">
              <span className="text-base">🔒</span>
              <div>
                <strong className="font-bold">Protected Financial Policy: </strong>
                Only the legal Property Owner can modify the receiving bank account UPI VPA and register primary settlement terminals. As General Manager, you have visibility over active machines and settlement channels.
              </div>
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-2">
            {/* Bank Receiver UPI VPA Card */}
            <div className="space-y-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-500/30 bg-gradient-to-br from-indigo-50/50 via-white to-slate-50 dark:from-indigo-950/35 dark:via-card dark:to-card p-5 sm:p-6 shadow-2xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-white font-extrabold text-sm shadow-xs">
                    ₹
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Front Desk Receiver UPI VPA</h3>
                    <p className="text-xs text-muted-foreground">NPCI Direct Bank Settlement</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-300">
                  ✓ Verified NPCI
                </span>
              </div>

              <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-card/90 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-semibold">Active Receiver VPA:</span>
                  <span className="font-mono font-black text-indigo-950 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/30 px-2.5 py-0.5 rounded-lg text-sm">
                    {upiSettings?.upiId || 'grandazure@icici'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-semibold">Registered Merchant Name:</span>
                  <span className="font-bold text-foreground">
                    {upiSettings?.upiMerchantName || property.name}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground pt-1 border-t border-border">
                  Guest QR scans on invoices, restaurant bills, and direct web booking deposits settle directly to this account with zero intermediary delay.
                </p>
              </div>

              {isOwner && (
                <form
                  action={updateUpiSetting}
                  className="space-y-3 pt-2 border-t border-indigo-200/60 dark:border-indigo-500/20"
                >
                  <label className="block text-xs font-bold text-foreground/80">
                    Update Receiver UPI ID
                    <input
                      name="upiId"
                      required
                      defaultValue={upiSettings?.upiId || 'grandazure@icici'}
                      placeholder="e.g. yourhotel@icici, property@hdfcbank"
                      className={`${inputCls} mt-1`}
                    />
                  </label>
                  <label className="block text-xs font-bold text-foreground/80">
                    Registered Merchant Name
                    <input
                      name="upiMerchantName"
                      defaultValue={upiSettings?.upiMerchantName || property.name}
                      placeholder="Hotel Legal Entity Name"
                      className={`${inputCls} mt-1`}
                    />
                  </label>
                  <button type="submit" disabled={readOnly} className={btnCls}>
                    Save UPI Receiver Settings
                  </button>
                </form>
              )}
            </div>

            {/* POS EDC Card Swipe Terminals & Counter QR Boxes */}
            <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground font-extrabold text-sm shadow-xs">
                    💳
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-foreground">POS Terminals &amp; Counter QR Boxes</h3>
                    <p className="text-xs text-muted-foreground">Pine Labs · Paytm · Razorpay · PhonePe · BharatPe · Innoviti · Mswipe</p>
                  </div>
                </div>
                <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-foreground">
                  {terminals.length} Connected
                </span>
              </div>

              {upiSettings?.tenantId && upiSettings?.propertyId && upiSettings?.paymentWebhookKey && (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-foreground">Live Property Payment Webhook Path</span>
                    <button
                      type="button"
                      onClick={() => {
                        const path = `/api/public/payments/webhook/${upiSettings.tenantId}/${upiSettings.propertyId}/${upiSettings.paymentWebhookKey}/razorpay_pos`;
                        const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
                        navigator.clipboard?.writeText(fullUrl);
                        setCopiedPayWebhook(true);
                        setTimeout(() => setCopiedPayWebhook(false), 2000);
                      }}
                      className="rounded-lg border border-border bg-card px-2.5 py-1 text-[10px] font-bold text-foreground hover:bg-muted cursor-pointer"
                    >
                      {copiedPayWebhook ? '✓ Copied Full URL' : 'Copy Webhook URL'}
                    </button>
                  </div>
                  <p className="font-mono text-[10px] text-muted-foreground break-all">
                    {`/api/public/payments/webhook/${upiSettings.tenantId}/${upiSettings.propertyId}/${upiSettings.paymentWebhookKey}/<provider>`}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Supports Razorpay, Paytm, PhonePe, BharatPe, Cashfree &amp; Pine Labs (HMAC SHA-256 verified when Webhook Secret is saved).
                  </p>
                </div>
              )}

              {/* Connected Terminals List */}
              <div className="space-y-2">
                {terminals.length > 0 ? (
                  terminals.map((term: any) => (
                    <div
                      key={term.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-xs shadow-2xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-foreground flex items-center gap-2 flex-wrap">
                          <span>{term.name}</span>
                          {term.isDefault && (
                            <span className="rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300 px-1.5 py-0.5 text-[9px] font-bold">
                              Default
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                            ● Online
                          </span>
                          <span
                            className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              term.liveMode
                                ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
                                : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                            }`}
                          >
                            {term.liveMode ? 'Live API' : 'Sandbox Mode'}
                          </span>
                          {(term.hasApiKey || term.hasWebhookSecret) && (
                            <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border border-border bg-muted text-muted-foreground">
                              Keys Saved
                            </span>
                          )}
                        </div>
                        <div className="text-muted-foreground text-[11px] font-mono mt-0.5">
                          TID: {term.terminalId} · {term.provider?.toUpperCase()} · {term.connectionType}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => pingPosTerminalSetting(term.id)}
                          className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                        >
                          Ping
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => togglePosTerminalLiveModeSetting(term.id, term.name, !term.liveMode)}
                            className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                          >
                            {term.liveMode ? 'Switch Sandbox' : 'Switch Live'}
                          </button>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingTerminal({
                                id: term.id,
                                name: term.name || '',
                                provider: term.provider || 'pinelabs_plutus',
                                connectionType: term.connectionType || 'cloud_api',
                                terminalId: term.terminalId || '',
                                merchantId: term.merchantId || '',
                                ipAddress: term.ipAddress || '',
                                port: term.port ? String(term.port) : '',
                              })
                            }
                            className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                        )}
                        {isOwner && !term.isDefault && (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => setDefaultPosTerminalSetting(term.id, term.name)}
                            className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition cursor-pointer"
                          >
                            Set Default
                          </button>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => {
                              if (confirm(`Deactivate POS terminal "${term.name}"?`)) {
                                deletePosTerminalSetting(term.id, term.name);
                              }
                            }}
                            className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground py-2">
                    No hardware EDC terminals configured yet. Register front desk counter machines below.
                  </p>
                )}
              </div>

              {isOwner && (
                <form
                  action={createPosTerminalSetting}
                  className="space-y-3 pt-3 border-t border-border"
                >
                  <input type="hidden" name="back" value="/settings?tab=payments" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-[11px] font-bold text-foreground/80">Terminal Label</label>
                      <input
                        name="name"
                        required
                        placeholder="e.g. Front Desk Terminal 1"
                        className={`${inputCls} mt-1`}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-foreground/80">Terminal ID (TID)</label>
                      <input
                        name="terminalId"
                        required
                        placeholder="e.g. PL-98214"
                        className={`${inputCls} mt-1`}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-foreground/80">Provider</label>
                      <CustomDropdown
                        name="provider"
                        defaultValue="pine_labs"
                        options={[
                          { value: 'pine_labs', label: 'Pine Labs Plutus' },
                          { value: 'paytm_edc', label: 'Paytm Smart EDC / QR' },
                          { value: 'razorpay_pos', label: 'Razorpay POS / Dynamic QR' },
                          { value: 'phonepe_qr', label: 'PhonePe Business QR / Soundbox' },
                          { value: 'bharatpe_qr', label: 'BharatPe QR / Swipe' },
                          { value: 'cashfree_qr', label: 'Cashfree Dynamic QR' },
                          { value: 'mswipe', label: 'Mswipe EDC' },
                          { value: 'innoviti', label: 'Innoviti uniPAY' },
                          { value: 'ingenico_lan', label: 'Ingenico Lane IP' },
                          { value: 'static_qr_box', label: 'Standalone Counter QR Box' },
                          { value: 'generic_ip', label: 'Standard Bank IP EDC' },
                        ]}
                        aria-label="POS provider"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-foreground/80">Connection Mode</label>
                      <CustomDropdown
                        name="connectionType"
                        defaultValue="cloud_lan"
                        options={[
                          { value: 'cloud_lan', label: 'Cloud LAN / Wi-Fi Push' },
                          { value: 'aggregator_qr', label: 'Payment Aggregator Dynamic QR' },
                          { value: 'webhook_only', label: 'Standalone QR Box + Webhook' },
                          { value: 'web_serial', label: 'USB Serial COM' },
                          { value: 'standalone', label: 'Standalone Manual Slip' },
                        ]}
                        aria-label="Connection type"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-foreground/80">Merchant API Key (Optional, Encrypted)</label>
                      <input
                        name="apiKey"
                        type="password"
                        placeholder="Optional for Live Push"
                        className={`${inputCls} mt-1`}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-foreground/80">Webhook Secret (Optional, Encrypted)</label>
                      <input
                        name="webhookSecret"
                        type="password"
                        placeholder="Optional HMAC signing key"
                        className={`${inputCls} mt-1`}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs font-semibold text-foreground/80 cursor-pointer">
                      <input type="checkbox" name="isDefault" className="rounded accent-primary" />
                      <span>Set as primary terminal for cashier folios</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-foreground/80 cursor-pointer">
                      <input type="checkbox" name="liveMode" className="rounded accent-primary" />
                      <span>Enable Live Gateway Mode (uncheck for Sandbox testing)</span>
                    </label>
                  </div>
                  <button type="submit" disabled={readOnly} className={btnCls}>
                    + Register POS Machine
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* 03B. Extra Guest Services & Folio Rate Card (Synced to Billing -> Post New Charge) */}
          <div className="border-t border-border pt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>🛎️</span> Extra Guest Services &amp; Folio Rate Card
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure preset charges (Extra Bed, Airport Pickup, Express Laundry, Spa, Early Check-In) for 1-click posting on guest bills.
                </p>
              </div>
              <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                {ancillaryServices.length} Services Configured
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await createAncillaryServiceAction({
                    name: newSvcName.trim(),
                    categoryCode: newSvcCategory,
                    sacCode: newSvcSac.trim() || '996311',
                    gstRate: Number(newSvcGst) || 0,
                    defaultPrice: Number(newSvcPrice) || 0,
                    description: newSvcDesc.trim() || undefined,
                  });
                  if (res.ok) {
                    setNewSvcName('');
                    setNewSvcDesc('');
                    setMsg({ type: 'ok', text: res.message || 'Service charge added & synced to Billing.' }, 'payments');
                    router.refresh();
                  } else {
                    setMsg({ type: 'error', text: res.error || 'Failed to add service.' }, 'payments');
                  }
                }}
                className="rounded-2xl border border-border bg-muted/20 p-5 space-y-3"
              >
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Billable Guest Service</h4>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Service / Charge Name *</label>
                  <input
                    required
                    value={newSvcName}
                    onChange={(e) => setNewSvcName(e.target.value)}
                    placeholder="e.g. Extra Mattress / Rollaway Bed"
                    className={inputCls}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Folio Category</label>
                    <CustomDropdown
                      size="sm"
                      value={newSvcCategory}
                      onChange={setNewSvcCategory}
                      options={[
                        { value: 'EXTRA_BED', label: 'Extra Bed' },
                        { value: 'LAUNDRY', label: 'Laundry' },
                        { value: 'SPA', label: 'Spa & Wellness' },
                        { value: 'TRANSPORT', label: 'Cab / Pickup' },
                        { value: 'MINIBAR', label: 'Minibar' },
                        { value: 'MISC', label: 'Misc Charge' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Default Rate (₹) *</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={newSvcPrice}
                      onChange={(e) => setNewSvcPrice(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">GST %</label>
                    <CustomDropdown
                      size="sm"
                      value={newSvcGst}
                      onChange={setNewSvcGst}
                      options={[
                        { value: '0', label: '0% (Exempt)' },
                        { value: '5', label: '5% GST' },
                        { value: '12', label: '12% GST' },
                        { value: '18', label: '18% GST' },
                        { value: '28', label: '28% GST' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">SAC / HSN Code</label>
                    <input
                      data-error-managed="true"
                      aria-invalid={Boolean(newSvcSac.trim() && validateSacCode(newSvcSac, false))}
                      value={newSvcSac}
                      onChange={(e) => setNewSvcSac(e.target.value)}
                      placeholder="996311"
                      className={`${inputCls} font-mono`}
                    />
                    <FieldError message={newSvcSac.trim() ? validateSacCode(newSvcSac, false) : null} />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Description (Optional)</label>
                  <input
                    value={newSvcDesc}
                    onChange={(e) => setNewSvcDesc(e.target.value)}
                    placeholder="e.g. Per night extra bed with breakfast"
                    className={inputCls}
                  />
                </div>
                <button type="submit" disabled={readOnly} className={btnCls}>
                  + Save Service Charge
                </button>
              </form>

              <div className="lg:col-span-2 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Active Folio Rate Card Items (1-Click on Bills &amp; Checkout)
                </h4>
                <div className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden text-xs max-h-80 overflow-y-auto">
                  {ancillaryServices.map((svc) => (
                    <div key={svc.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5 hover:bg-muted/30 transition">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-foreground">{svc.name}</span>
                          <span className="rounded-md bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                            {svc.categoryCode}
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            SAC {svc.sacCode} · {svc.gstRate}% GST
                          </span>
                        </div>
                        {svc.description && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">{svc.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold text-foreground">₹{Number(svc.defaultPrice || 0).toLocaleString('en-IN')}</span>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            setEditingService({
                              id: svc.id,
                              name: svc.name,
                              categoryCode: svc.categoryCode,
                              sacCode: svc.sacCode,
                              gstRate: String(svc.gstRate),
                              defaultPrice: String(svc.defaultPrice),
                              description: svc.description || '',
                            })
                          }
                          className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={async () => {
                            if (confirm(`Remove "${svc.name}" from quick folio charges?`)) {
                              const res = await deleteAncillaryServiceAction(svc.id);
                              if (res.ok) {
                                setMsg({ type: 'ok', text: res.message || `Service "${svc.name}" deleted.` }, 'payments');
                                router.refresh();
                              } else {
                                setMsg({ type: 'error', text: res.error || 'Failed to delete service.' }, 'payments');
                              }
                            }
                          }}
                          className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                  {ancillaryServices.length === 0 && (
                    <div className="p-6 text-center text-muted-foreground">
                      No ancillary services added yet. Add Extra Bed, Airport Pickup, or Express Laundry on the left.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 04. OTA CHANNEL MANAGER & APIS */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'channels') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-extrabold text-sm">
                  🌐
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  OTA Channel Manager &amp; External APIs
                </h2>
                <span className="rounded-full bg-sky-100 dark:bg-sky-500/20 border border-sky-200 dark:border-sky-500/30 px-2.5 py-0.5 text-xs font-bold text-sky-800 dark:text-sky-300">
                  MakeMyTrip · Booking.com · Agoda · Swiggy · Zomato
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Synchronize 2-way room rate parity, live inventory calendars, and online delivery food orders.
              </p>
            </div>

            {/* CRITICAL: Direct operational link button beside manage */}
            <Link
              href="/channel-manager"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Live Channel Manager</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* OTA Connection Setup Form */}
            <form
              action={saveChannelConnectionSetting}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-sky-600 text-white text-xs font-bold shadow-2xs">
                  01
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Configure OTA Channel API</h3>
                  <p className="text-xs text-muted-foreground">Bind API credentials and commission structure.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground/80 mb-1">Select OTA Channel</label>
                <CustomDropdown
                  name="channelKey"
                  defaultValue="makemytrip"
                  options={[
                    { value: 'makemytrip', label: 'MakeMyTrip / Goibibo Direct API' },
                    { value: 'booking_com', label: 'Booking.com XML Connectivity' },
                    { value: 'agoda', label: 'Agoda YCS API' },
                    { value: 'airbnb', label: 'Airbnb Partner Sync' },
                    { value: 'swiggy', label: 'Swiggy Food Webhook API' },
                    { value: 'zomato', label: 'Zomato Merchant Engine API' },
                  ]}
                  aria-label="Channel selection"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Channel Display Name</label>
                  <input
                    name="channelName"
                    required
                    defaultValue="MakeMyTrip India"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Hotel Property Code</label>
                  <input
                    name="hotelCode"
                    required
                    defaultValue="MMT-GA-4921"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">API Key / Client ID</label>
                  <input
                    name="apiKey"
                    type="password"
                    defaultValue="mmt_live_key_93182"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">API Secret / Token</label>
                  <input
                    name="apiSecret"
                    type="password"
                    defaultValue="mmt_sec_99182312"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Commission Rate (%)</label>
                  <input
                    name="commissionRate"
                    type="number"
                    min="0"
                    max="50"
                    defaultValue="18"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Sync Mode</label>
                  <CustomDropdown
                    name="syncMode"
                    defaultValue="two_way"
                    options={[
                      { value: 'two_way', label: '2-Way (Rates + Inventory + Bookings)' },
                      { value: 'push_only', label: 'Push Only (Rates & Availability)' },
                      { value: 'pull_only', label: 'Pull Only (Reservations Only)' },
                    ]}
                    aria-label="Sync mode"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-foreground/80 cursor-pointer">
                <input type="checkbox" name="isActive" defaultChecked className="rounded" />
                <span>Enable live real-time rate pushing &amp; instant booking ingestion</span>
              </label>

              <button type="submit" disabled={readOnly} className={btnCls}>
                Save Channel Integration
              </button>
            </form>

            {/* Webhook & Rate Sync Overview */}
            <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-2xs">
                  02
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">API Webhooks &amp; Status</h3>
                  <p className="text-xs text-muted-foreground">Provide this endpoint to OTA technical portals.</p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="text-xs font-bold text-foreground">Inbound Booking Webhook URL:</div>
                <div className="font-mono text-xs text-indigo-900 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 p-2.5 rounded-xl break-all select-all">
                  https://api.grandazure.com/api/hotel/channels/webhook
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  When a guest books on MakeMyTrip, Agoda, or Swiggy, their servers dispatch an instant JSON webhook payload here. Aura PMS automatically maps the guest profile, confirms the reservation, and fires KOT if F&amp;B.
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-950 dark:text-emerald-100">
                  <span>Rate Parity Engine</span>
                  <span className="rounded-full bg-emerald-200 dark:bg-emerald-500/25 text-emerald-950 dark:text-emerald-200 px-2 py-0.5 text-[10px]">ACTIVE</span>
                </div>
                <p className="text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
                  Automatic inventory lock: When the last available room is sold at the front desk, all connected OTAs are instantly closed within 850 milliseconds to eliminate overbooking risks.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 05. STAFF DIRECTORY & ACCESS CONTROL */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'staff') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 font-extrabold text-sm">
                  👥
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Staff Directory &amp; Role-Based Permissions
                </h2>
                <span className="rounded-full bg-purple-100 dark:bg-purple-500/20 border border-purple-200 dark:border-purple-500/30 px-2.5 py-0.5 text-xs font-bold text-purple-800 dark:text-purple-300">
                  {safeUsers.length} Team Members Configured
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Grant role-based access for Front Desk, Housekeeping, General Managers, and Owners.
              </p>
            </div>

            {/* CRITICAL: Direct operational link button beside manage */}
            <Link
              href="/staff"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Staff Directory</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* Quick Invite Staff Form */}
            <form
              action={onboardStaffSetting}
              className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-purple-600 text-white text-xs font-bold shadow-2xs">
                  +
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Onboard New Team Member</h3>
                  <p className="text-xs text-muted-foreground">Assign specific operational permission tier.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground/80 mb-1">Full Name</label>
                <input
                  name="fullName"
                  required
                  placeholder="e.g. Aarav Mehta, Sunita Rao"
                  className={inputCls}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Work Email</label>
                  <input
                    name="email"
                    type="email"
                    required
                    placeholder="name@hotel.com"
                    className={inputCls}
                  />
                </div>
                <div>
                  <MultiRolePicker
                    allowedRoles={
                      allowedStaffRoles && allowedStaffRoles.length > 0
                        ? allowedStaffRoles
                        : isOwner
                        ? [...ROLES]
                        : ROLES.filter((r) => !['owner', 'manager', 'accountant'].includes(r))
                    }
                    defaultValue={['frontdesk']}
                    label="Assigned Roles (1 or Multiple, or 1-Click Preset)"
                    compact
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Department</label>
                  <CustomDropdown
                    name="department"
                    defaultValue={departmentsList[0]?.label || 'Front Office'}
                    options={(departmentsList.length > 0
                      ? departmentsList
                      : [
                          { label: 'Front Office', icon: '🛎️' },
                          { label: 'Housekeeping', icon: '🧹' },
                          { label: 'F&B Service', icon: '🍽️' },
                          { label: 'Kitchen / Culinary', icon: '🍳' },
                          { label: 'Accounts & Finance', icon: '📊' },
                          { label: 'Maintenance & Engineering', icon: '🔧' },
                          { label: 'Management', icon: '👔' },
                        ]
                    ).map((d: any) => ({
                      value: d.label,
                      label: d.label,
                      icon: <span>{d.icon || '🏢'}</span>,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">Shift</label>
                  <CustomDropdown
                    name="shift"
                    defaultValue={shiftsList[0]?.label || 'Morning Shift (07:00 - 15:00)'}
                    options={(shiftsList.length > 0
                      ? shiftsList
                      : [
                          { label: 'Morning Shift (07:00 - 15:00)', icon: '🌅' },
                          { label: 'Evening Shift (15:00 - 23:00)', icon: '🌆' },
                          { label: 'Night Shift (23:00 - 07:00)', icon: '🌙' },
                          { label: 'General Shift (10:00 - 19:00)', icon: '☀️' },
                        ]
                    ).map((s: any) => ({
                      value: s.label,
                      label: s.label,
                      icon: <span>{s.icon || '⏰'}</span>,
                    }))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Initial Password (Optional — leave blank for Google 1-Click / OTP)
                  </label>
                  <input
                    name="password"
                    type="password"
                    minLength={8}
                    data-validate="min-password:8"
                    placeholder="Leave blank so staff can sign in via Google 1-Click"
                    className={inputCls}
                  />
                </div>
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                Onboard Staff Member
              </button>
            </form>

            {/* Role Hierarchy Policy Matrix */}
            <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">System Role &amp; Permission Boundaries</h3>
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-border bg-card p-3 space-y-1">
                  <div className="font-bold text-foreground flex items-center justify-between">
                    <span>Housekeeping</span>
                    <span className="rounded-full bg-muted text-muted-foreground border border-border px-2 py-0.5 text-[10px]">Operations Only</span>
                  </div>
                  <p className="text-muted-foreground text-[11px]">
                    Can view room status, toggle Ready / Cleaning / Maintenance, return keys. Zero access to billing, guests, or management.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-3 space-y-1">
                  <div className="font-bold text-foreground flex items-center justify-between">
                    <span>Front Desk</span>
                    <span className="rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 px-2 py-0.5 text-[10px]">Front Office Execution</span>
                  </div>
                  <p className="text-muted-foreground text-[11px]">
                    Check-in, check-out, room calendar, guest master, billing folios, F&amp;B POS orders, BoI Form C. No configuration access.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-3 space-y-1">
                  <div className="font-bold text-foreground flex items-center justify-between">
                    <span>General Manager</span>
                    <span className="rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300 px-2 py-0.5 text-[10px]">Operational Management</span>
                  </div>
                  <p className="text-muted-foreground text-[11px]">
                    Full access to Settings Hub: add rooms, set rates, dining zones, menu dishes, OTA APIs, staff invites, Night Audit.
                  </p>
                </div>

                <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/10 p-3 space-y-1">
                  <div className="font-bold text-amber-950 dark:text-amber-200 flex items-center justify-between">
                    <span>Property Owner</span>
                    <span className="rounded-full bg-amber-200 dark:bg-amber-500/30 text-amber-950 dark:text-amber-200 px-2 py-0.5 text-[10px] font-extrabold">Full Authority</span>
                  </div>
                  <p className="text-amber-900 dark:text-amber-200/80 text-[11px]">
                    All Manager powers PLUS Bank UPI Receiver VPA, EDC POS Card machines, Owner Income P&amp;L Board Pack, and Multi-Hotel chain.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Pending Google 1-Click Staff Access Requests */}
          {pendingStaffRequests.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  📩 Pending Google 1-Click Staff Access Requests ({pendingStaffRequests.length})
                </h3>
                <Link href="/staff" className="text-xs font-bold text-primary hover:underline">
                  Manage in Staff Directory &rarr;
                </Link>
              </div>
              <div className="space-y-2">
                {pendingStaffRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-foreground">{req.fullName}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{req.email}</div>
                      {req.requestedNote && <div className="text-[11px] text-foreground/80 mt-0.5">{req.requestedNote}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={async () => {
                          const res = await approveStaffRequestAction(req.id, {
                            role: 'frontdesk',
                            department: 'Front Office',
                            shift: 'General',
                          });
                          if (res.ok) {
                            setMsg({ type: 'ok', text: res.message || `Approved ${req.fullName}` }, 'staff');
                            router.refresh();
                          } else {
                            setMsg({ type: 'error', text: res.error || 'Could not approve request' }, 'staff');
                          }
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Quick Approve (Front Desk)
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={async () => {
                            const res = await approveStaffRequestAction(req.id, {
                              role: 'manager',
                              department: 'Management',
                              shift: 'General',
                            });
                            if (res.ok) {
                              setMsg({ type: 'ok', text: res.message || `Approved ${req.fullName} as Manager` }, 'staff');
                              router.refresh();
                            } else {
                              setMsg({ type: 'error', text: res.error || 'Could not approve request' }, 'staff');
                            }
                          }}
                          className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-primary/20 cursor-pointer"
                        >
                          Approve as GM
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={async () => {
                          const res = await rejectStaffRequestAction(req.id);
                          if (res.ok) {
                            setMsg({ type: 'ok', text: res.message || 'Request rejected' }, 'staff');
                            router.refresh();
                          } else {
                            setMsg({ type: 'error', text: res.error || 'Failed to reject' }, 'staff');
                          }
                        }}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Configured Team Members & Quick Access Toggles */}
          {safeUsers.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">Active Staff Accounts ({safeUsers.length})</h3>
                <span className="text-[11px] text-muted-foreground">Suspend/activate logins or remove team access</span>
              </div>
              <div className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden text-xs max-h-80 overflow-y-auto">
                {safeUsers.map((u: any) => {
                  const memberRoles: string[] =
                    Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : [u.role || 'frontdesk'];
                  const canManageMember =
                    isOwner || !memberRoles.some((r) => ['owner', 'manager', 'accountant'].includes(r));
                  return (
                    <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 hover:bg-muted/30 transition">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-foreground">{u.fullName}</span>
                          {memberRoles.map((r) => (
                            <span key={r} className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
                              {ROLE_LABELS[r as Role] || r}
                            </span>
                          ))}
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            u.isActive !== false
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}>
                            {u.isActive !== false ? 'Active' : 'Suspended'}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {u.email} {u.department ? `· ${u.department}` : ''} {u.shift ? `· ${u.shift}` : ''}
                        </p>
                      </div>
                      {canManageMember && !memberRoles.includes('owner') && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingStaff({
                                id: u.id,
                                fullName: u.fullName || '',
                                role: memberRoles[0],
                                roles: memberRoles,
                                department: u.department || 'Front Office',
                                shift: u.shift || 'Morning Shift',
                              })
                            }
                            className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => toggleStaffStatusSetting(u.id, u.fullName)}
                            className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                          >
                            {u.isActive !== false ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => {
                              if (confirm(`Remove staff member "${u.fullName}" from this property?`)) {
                                deleteStaffSetting(u.id, u.fullName);
                              }
                            }}
                            className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hotel Departments & Shift Timings Master Lists (Synced to Staff & Inventory) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 border-t border-border pt-6">
            {([
              { kind: 'department' as const, title: 'Hotel Departments', list: departmentsList, placeholder: 'e.g. Concierge & Bell Desk', defaultIcon: '🏢' },
              { kind: 'shift' as const, title: 'Work Shift Schedules', list: shiftsList, placeholder: 'e.g. Split Shift (08:00-12:00 / 18:00-22:00)', defaultIcon: '⏰' },
            ]).map((cfg) => {
              const draft = newLookupInputs[cfg.kind] || { label: '', icon: cfg.defaultIcon, description: '' };
              return (
                <div key={cfg.kind} className="rounded-2xl border border-border bg-muted/20 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-foreground">{cfg.title} ({cfg.list.length})</h4>
                    <span className="text-[10px] text-muted-foreground">Synced across Staff &amp; Inventory</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={draft.icon}
                      onChange={(e) => setNewLookupInputs({ ...newLookupInputs, [cfg.kind]: { ...draft, icon: e.target.value } })}
                      className={`${inputCls} w-12 text-center`}
                    />
                    <input
                      value={draft.label}
                      onChange={(e) => setNewLookupInputs({ ...newLookupInputs, [cfg.kind]: { ...draft, label: e.target.value } })}
                      placeholder={cfg.placeholder}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      disabled={readOnly || !draft.label.trim()}
                      onClick={async () => {
                        const res = await createPropertyLookupAction({
                          kind: cfg.kind,
                          label: draft.label.trim(),
                          icon: draft.icon.trim() || cfg.defaultIcon,
                        });
                        if (res.ok) {
                          setNewLookupInputs({ ...newLookupInputs, [cfg.kind]: { label: '', icon: cfg.defaultIcon, description: '' } });
                          setMsg({ type: 'ok', text: res.message || `Added "${draft.label}".` }, 'staff');
                          router.refresh();
                        } else {
                          setMsg({ type: 'error', text: res.error || 'Failed to add.' }, 'staff');
                        }
                      }}
                      className={`${btnCls} shrink-0`}
                    >
                      + Add
                    </button>
                  </div>
                  <div className="divide-y divide-border rounded-xl border border-border bg-card max-h-48 overflow-y-auto">
                    {cfg.list.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="font-semibold text-foreground truncate">
                          {item.icon} {item.label}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingLookup({
                                id: item.id,
                                kind: cfg.kind,
                                label: item.label,
                                icon: item.icon || cfg.defaultIcon,
                                description: item.description || '',
                              })
                            }
                            className="rounded border border-border px-2 py-0.5 text-[10px] font-bold hover:bg-muted cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={async () => {
                              if (confirm(`Delete "${item.label}"?`)) {
                                const res = await deletePropertyLookupAction(item.id);
                                if (res.ok) {
                                  setMsg({ type: 'ok', text: res.message || `"${item.label}" removed.` }, 'staff');
                                  router.refresh();
                                } else {
                                  setMsg({ type: 'error', text: res.error || 'Failed to delete.' }, 'staff');
                                }
                              }
                            }}
                            className="rounded bg-rose-50 dark:bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            Del
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 06. STATUTORY BOI, POLICE & GST COMPLIANCE */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'compliance') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 font-extrabold text-sm">
                  ⚖️
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Statutory BoI &amp; Indian Legal Mandates
                </h2>
                <span className="rounded-full bg-teal-100 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-500/30 px-2.5 py-0.5 text-xs font-bold text-teal-800 dark:text-teal-300">
                  BoI Form C · Police Midnight Beat · Dual GST
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Statutory foreign guest passport registration with the Bureau of Immigration and local police jurisdiction beat book.
              </p>
            </div>

            {/* CRITICAL: Direct operational link button beside manage */}
            <Link
              href="/compliance"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Statutory BoI Portal</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <form action={updateComplianceSetting} className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">Indian Compliance Configurations</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Bureau of Immigration (BoI) Hotel Code
                  </label>
                  <input
                    name="boiHotelCode"
                    required
                    defaultValue={complianceSettings?.boiHotelCode || 'BOI-MH-MUM-4821'}
                    className={inputCls}
                    placeholder="BoI registration code"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Local Police Station Jurisdiction
                  </label>
                  <input
                    name="policeJurisdiction"
                    required
                    defaultValue={complianceSettings?.policeJurisdiction || 'Marine Drive Police Station, Zone 1'}
                    className={inputCls}
                    placeholder="Police jurisdiction"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Rule 114B PAN Cash Payment Limit (₹)
                  </label>
                  <input
                    name="rule114bCashLimit"
                    type="number"
                    min="1000"
                    max="500000"
                    required
                    defaultValue={complianceSettings?.rule114bCashLimit ?? 50000}
                    className={inputCls}
                    placeholder="50000"
                  />
                </div>
                <button
                  type="submit"
                  disabled={readOnly}
                  className={btnCls}
                >
                  Save Statutory Settings
                </button>
              </div>
            </form>

            <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">Mandatory GST HSN/SAC Mapping (56th GST Council)</h3>
              <div className="space-y-2 text-xs">
                <div className="rounded-xl border border-border bg-card p-3">
                  <div className="font-bold text-foreground">SAC 996311: Room Accommodation</div>
                  <p className="text-muted-foreground text-[11px] mt-0.5">
                    5% GST (without ITC) when declared tariff &le; ₹7,500/night; 18% GST (with ITC) when declared tariff &gt; ₹7,500/night.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-3">
                  <div className="font-bold text-foreground">SAC 996331: Restaurant &amp; In-Room Dining</div>
                  <p className="text-muted-foreground text-[11px] mt-0.5">
                    Flat 5% GST without input tax credit for hotel restaurants.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-3">
                  <div className="font-bold text-foreground">Dual GST Engine (CGST + SGST vs IGST)</div>
                  <p className="text-muted-foreground text-[11px] mt-0.5">
                    Automatically splits intra-state stays into 2.5%/9% CGST + SGST, or 5%/18% IGST for interstate guests.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 07. MARKETING & LOYALTY CRM */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'marketing') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 font-extrabold text-sm">
                  📣
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Marketing, Loyalty Program &amp; Guest Retention
                </h2>
                <span className="rounded-full bg-rose-100 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30 px-2.5 py-0.5 text-xs font-bold text-rose-800 dark:text-rose-300">
                  Silver · Gold · Platinum Tiers Active
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Setup loyalty tiers, points accumulation per stay, and automated WhatsApp guest review reminders.
              </p>
            </div>

            {/* CRITICAL: Direct operational link button beside manage */}
            <Link
              href="/marketing"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Go to Marketing Hub</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <form action={updateMarketingSetting} className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">Loyalty Tier Discount Settings</h3>
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-bold text-foreground/80">Silver Tier (%)</label>
                    <input
                      name="loyaltySilverPct"
                      defaultValue={marketingSettings?.loyaltySilverPct ?? 5}
                      type="number"
                      min="0"
                      max="30"
                      className={`${inputCls} mt-1`}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-foreground/80">Gold Tier (%)</label>
                    <input
                      name="loyaltyGoldPct"
                      defaultValue={marketingSettings?.loyaltyGoldPct ?? 10}
                      type="number"
                      min="0"
                      max="40"
                      className={`${inputCls} mt-1`}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-foreground/80">Platinum Tier (%)</label>
                    <input
                      name="loyaltyPlatinumPct"
                      defaultValue={marketingSettings?.loyaltyPlatinumPct ?? 15}
                      type="number"
                      min="0"
                      max="50"
                      className={`${inputCls} mt-1`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Loyalty Points per ₹100 Spent
                  </label>
                  <input
                    name="loyaltyPointsPer100"
                    defaultValue={marketingSettings?.loyaltyPointsPer100 ?? 10}
                    type="number"
                    min="1"
                    max="500"
                    className={inputCls}
                  />
                </div>
                <button
                  type="submit"
                  disabled={readOnly}
                  className={btnCls}
                >
                  Save Loyalty Rules
                </button>
              </div>
            </form>

            <form action={updateMarketingSetting} className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">WhatsApp Automation Engine</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Send Google Review Link After Checkout
                  </label>
                  <CustomDropdown
                    name="reviewDelay"
                    defaultValue={marketingSettings?.reviewDelay || '2_hours'}
                    options={[
                      { value: 'instant', label: 'Immediately on checkout settlement' },
                      { value: '2_hours', label: '2 hours after departure (Recommended)' },
                      { value: 'next_day', label: 'Next morning at 10:00 AM' },
                    ]}
                    aria-label="Review timing"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground/80 mb-1">
                    Google Business Review URL
                  </label>
                  <input
                    name="googleReviewUrl"
                    defaultValue={marketingSettings?.googleReviewUrl || 'https://g.page/r/grandazure/review'}
                    className={inputCls}
                    placeholder="https://g.page/r/yourhotel/review"
                  />
                </div>
                <button
                  type="submit"
                  disabled={readOnly}
                  className={btnCls}
                >
                  Save WhatsApp Automation
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 08. KEYCARDS & ACCESS HARDWARE */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'keycards') && (
        <section className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs text-card-foreground">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 font-extrabold text-sm">
                  🔑
                </span>
                <h2 className="font-display text-xl font-bold text-foreground">
                  Door Locks &amp; Key Access Architecture
                </h2>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                  keySystemSettings?.keySystemMode === 'brass_only'
                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30'
                    : keySystemSettings?.keySystemMode === 'rfid_only'
                    ? 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-500/30'
                    : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30'
                }`}>
                  {keySystemSettings?.keySystemMode === 'brass_only'
                    ? '🗝️ Boutique Heritage (Brass Only)'
                    : keySystemSettings?.keySystemMode === 'rfid_only'
                    ? '💳 Modern Hotel (RFID Only)'
                    : '🗝️💳 Hybrid Combination Mode'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Configure your property lock standard: Traditional physical brass key tags, modern contactless MIFARE RFID smart cards, or a hybrid combination.
              </p>
            </div>

            <Link
              href="/keycards"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-all shadow-xs cursor-pointer group"
            >
              <span>🚀 Open Front Desk Key Cabinet</span>
              <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
            </Link>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* Property Key System Configuration Form */}
            <form action={updateKeySystemSetting} className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">Property Lock &amp; Key Policy</h3>
              <p className="text-xs text-muted-foreground">
                Choose the lock hardware architecture that matches your property operations.
              </p>

              <div className="space-y-2.5">
                <label className={`block rounded-xl border p-3 cursor-pointer transition-all ${
                  (keySystemSettings?.keySystemMode || 'hybrid') === 'hybrid'
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20 ring-1 ring-indigo-500'
                    : 'border-border bg-card hover:border-muted-foreground/40'
                }`}>
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="keySystemMode"
                      value="hybrid"
                      defaultChecked={(keySystemSettings?.keySystemMode || 'hybrid') === 'hybrid'}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-xs font-bold text-foreground">🗝️💳 Hybrid / Combination (Recommended)</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Supports both physical brass keychains and contactless RFID cards. Ideal for properties with heritage and modern wings, or smart locks with mechanical backup master keys.
                      </p>
                    </div>
                  </div>
                </label>

                <label className={`block rounded-xl border p-3 cursor-pointer transition-all ${
                  keySystemSettings?.keySystemMode === 'brass_only'
                    ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/20 ring-1 ring-amber-500'
                    : 'border-border bg-card hover:border-muted-foreground/40'
                }`}>
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="keySystemMode"
                      value="brass_only"
                      defaultChecked={keySystemSettings?.keySystemMode === 'brass_only'}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-xs font-bold text-foreground">🗝️ Boutique / Heritage Hotel (Brass Keys Only)</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Traditional solid brass numbered key tags. Hides electronic RFID encoder interfaces and focuses entirely on front desk slot cabinet custody &amp; audits.
                      </p>
                    </div>
                  </div>
                </label>

                <label className={`block rounded-xl border p-3 cursor-pointer transition-all ${
                  keySystemSettings?.keySystemMode === 'rfid_only'
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20 ring-1 ring-indigo-500'
                    : 'border-border bg-card hover:border-muted-foreground/40'
                }`}>
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="keySystemMode"
                      value="rfid_only"
                      defaultChecked={keySystemSettings?.keySystemMode === 'rfid_only'}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-xs font-bold text-foreground">💳 Modern Electronic Hotel (RFID Cards Only)</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Contactless MIFARE / NFC smart keycards programmed via USB reader. Automatic expiration on checkout and instant replacement card invalidation.
                      </p>
                    </div>
                  </div>
                </label>
              </div>

              <div className="pt-2 border-t border-border">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-foreground/80 cursor-pointer">
                  <input
                    type="checkbox"
                    name="enableMobileQr"
                    defaultChecked={keySystemSettings?.enableMobileQr ?? true}
                    className="rounded text-indigo-600"
                  />
                  <span>📱 Enable Digital Smartphone QR Mobile Keycards for Checked-in Guests</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={readOnly}
                className={btnCls}
              >
                Save Lock Architecture Policy
              </button>
            </form>

            {/* Inventory & Active Hardware Breakdown */}
            <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-5 sm:p-6 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground">Access Key Inventory &amp; Custody</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-card p-3.5 space-y-1">
                  <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">🗝️ Brass Keychains</div>
                  <div className="font-mono text-2xl font-black text-foreground">
                    {keycards.filter((k: any) => k.keyType === 'physical_brass').length}
                  </div>
                  <p className="text-[10px] text-muted-foreground">Pigeonhole tag cabinet</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-3.5 space-y-1">
                  <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 uppercase">💳 RFID Smart Cards</div>
                  <div className="font-mono text-2xl font-black text-foreground">
                    {keycards.filter((k: any) => k.keyType === 'rfid_mifare').length}
                  </div>
                  <p className="text-[10px] text-muted-foreground">MIFARE / 13.56MHz</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-3.5 space-y-1">
                  <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">In Slot / Cabinet</div>
                  <div className="font-mono text-2xl font-black text-emerald-600 dark:text-emerald-400">
                    {keycards.filter((k: any) => k.status === 'in_slot').length}
                  </div>
                  <p className="text-[10px] text-muted-foreground">Available at front desk</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-3.5 space-y-1">
                  <div className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase">With Guests</div>
                  <div className="font-mono text-2xl font-black text-blue-600 dark:text-blue-400">
                    {keycards.filter((k: any) => k.status === 'issued_to_guest').length}
                  </div>
                  <p className="text-[10px] text-muted-foreground">Active checked-in stays</p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-4 space-y-2 text-xs">
                <p className="font-bold text-foreground">Real-World PMS Automation Rules Active:</p>
                <ul className="space-y-1 text-muted-foreground list-disc list-inside text-[11px]">
                  <li>Automated custody return to slot upon guest checkout or cancellation.</li>
                  <li>Security integrity: keys can only be issued to verified occupants of that specific room.</li>
                  <li>Tamper-proof custody audit logs tracking handovers between guests and front desk.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 9. PETTY CASH CATEGORIES & APPROVED HOTEL VENDORS CONSOLE */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'expenses') && (
        <section id="settings-expenses" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">💵</span>
                <h2 className="text-lg font-bold text-foreground">Petty Cash Categories &amp; Approved Vendors</h2>
                <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  {expenseCategories.length} Categories • {vendors.length} Vendors
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Configure expense categories and approved suppliers (fuel, milk, laundry, electrical) with payment terms and GSTIN.
              </p>
            </div>
            <Link
              href="/expenses"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition"
            >
              <span>Go to Front Desk Expense Ledger ›</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {/* Category Configuration Form & List */}
            <div className="space-y-5">
              <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Create Expense Category</h3>
                <form action={createExpenseCategorySetting} className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-bold text-foreground/80">Category Name *</label>
                      <input
                        name="name"
                        required
                        placeholder="e.g. Pest Control, Gardening, Pool Chemicals"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Icon Emoji</label>
                      <input
                        name="icon"
                        defaultValue="📦"
                        placeholder="e.g. 🌿"
                        className={`${inputCls} text-center`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Description</label>
                    <input
                      name="description"
                      placeholder="e.g. Monthly pest fumigation or garden fertilizers"
                      className={inputCls}
                    />
                  </div>
                  <button type="submit" disabled={readOnly} className={btnCls}>
                    + Add Category
                  </button>
                </form>
              </div>

              {/* Categories List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Configured Categories ({expenseCategories.length})</h4>
                <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs">
                  {expenseCategories.map((c) => {
                    const matchedVouchers = expenseVouchers.filter((v) => v.category === c.code);
                    const matchedTemplates = commonExpenses.filter((ci) => ci.categoryCode === c.code);
                    const totalLinked = (c.vouchersCount ?? matchedVouchers.length) + (c.templatesCount ?? matchedTemplates.length);
                    return (
                      <div key={c.id} className="flex items-center justify-between gap-2 p-3 hover:bg-muted/40">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-lg shrink-0">{c.icon || '📦'}</span>
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{c.name}</p>
                            <p className="text-[11px] text-muted-foreground font-mono truncate">
                              {c.code} · GL {c.glAccountCode || '5030'} · {totalLinked} linked item(s)
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingExpenseCat({
                                id: c.id,
                                name: c.name,
                                icon: c.icon || '📦',
                                glAccountCode: c.glAccountCode || '5030',
                                description: c.description || '',
                              })
                            }
                            className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          {expenseCategories.length > 1 && (
                            <button
                              type="button"
                              disabled={readOnly}
                              onClick={() => {
                                const items: TransferItemPreview[] = [
                                  ...matchedVouchers.map((v) => ({
                                    id: v.id,
                                    label: `${v.voucherNumber} · ${v.paidTo}`,
                                    sub: `₹${v.amount}`,
                                  })),
                                  ...matchedTemplates.map((t) => ({
                                    id: `tpl-${t.id}`,
                                    label: `Template: ${t.name}`,
                                    sub: `₹${t.defaultAmount}`,
                                  })),
                                ];
                                setTransferErr(null);
                                setTransferModal({
                                  kind: 'expense_category',
                                  id: c.id,
                                  title: `Delete Expense Category: "${c.name}"`,
                                  entityName: c.name,
                                  itemLabel: 'voucher / template',
                                  targetLabel: 'Transfer all vouchers & templates to category',
                                  currentItems: items,
                                  targetOptions: expenseCategories
                                    .filter((other) => other.id !== c.id)
                                    .map((other) => ({
                                      value: other.code,
                                      label: `${other.icon || '📦'} ${other.name} (GL ${other.glAccountCode || '5030'})`,
                                    })),
                                  tabKey: 'expenses',
                                });
                              }}
                              className="rounded-md bg-rose-50 dark:bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 transition cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Approved Vendors Configuration Form & List */}
            <div className="space-y-5">
              <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Register Approved Hotel Vendor</h3>
                <form action={createVendorSetting} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Vendor / Trade Name *</label>
                      <input name="name" required placeholder="e.g. Bharat Petroleum, City Dairy" className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Category Tag</label>
                      <input name="category" placeholder="e.g. Fuel, Dairy, Hardware" className={inputCls} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Contact Person</label>
                      <input name="contactPerson" placeholder="e.g. Ramesh Kumar" className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Phone</label>
                      <input name="phone" placeholder="+91 98210 11223" className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">GSTIN</label>
                      <input name="gstin" placeholder="15 Digits" className={`${inputCls} font-mono`} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Payment Terms</label>
                      <CustomDropdown
                        name="paymentTerms"
                        defaultValue="Cash on Delivery"
                        options={[
                          { value: 'Cash on Delivery', label: 'Cash on Delivery' },
                          { value: 'Weekly Cheque', label: 'Weekly Cheque' },
                          { value: 'Monthly Account', label: 'Monthly Account' },
                          { value: 'Net 15 Days', label: 'Net 15 Days' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Supplier Address / Depot</label>
                      <input name="address" placeholder="e.g. Station Road Sector 4" className={inputCls} />
                    </div>
                  </div>

                  <button type="submit" disabled={readOnly} className={btnCls}>
                    Register Vendor
                  </button>
                </form>
              </div>

              {/* Vendors List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Registered Approved Suppliers</h4>
                <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs max-h-80 overflow-y-auto">
                  {vendors.map((v) => (
                    <div key={v.id} className="flex items-center justify-between p-3 hover:bg-muted/40">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-foreground">{v.name}</p>
                          <span className="rounded-md bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                            {v.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {v.contactPerson && `${v.contactPerson} • `}{v.phone && `${v.phone} • `}Terms: {v.paymentTerms}
                        </p>
                        {v.gstin && <p className="text-[10px] font-mono text-muted-foreground">GST: {v.gstin}</p>}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            setEditingVendor({
                              id: v.id,
                              name: v.name,
                              category: v.category,
                              contactPerson: v.contactPerson || '',
                              phone: v.phone || '',
                              gstin: v.gstin || '',
                              paymentTerms: v.paymentTerms || 'Cash on Delivery',
                            })
                          }
                          className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => deleteVendorSetting(v.id)}
                          className="rounded-md bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 transition shrink-0 cursor-pointer"
                        >
                          Deactivate
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Recurring Common Expense Items Catalog */}
          <div className="border-t border-border pt-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>⚡</span> Recurring Common Expense Items Catalog
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Pre-configure common recurring operational items (GenSet Diesel, Dairy Milk, Thermal Paper, Spares) for 1-click entry on front desk vouchers.
                </p>
              </div>
              <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                {commonExpenses.length} Items Configured
              </span>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
              {/* Form to add Common Expense Item */}
              <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Common Expense Template</h4>
                <form action={createCommonExpenseSetting} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Item Name *</label>
                    <input
                      name="name"
                      required
                      placeholder="e.g. GenSet Diesel (40L) or Dairy Milk (20L)"
                      className={inputCls}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Expense Category *</label>
                      <CustomDropdown
                        name="categoryCode"
                        defaultValue={expenseCategories[0]?.code || 'DIESEL_GENSET'}
                        options={expenseCategories.map((c) => ({
                          value: c.code,
                          label: c.name,
                          icon: <span>{c.icon || '🏷️'}</span>,
                        }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Default Amount (₹ INR)</label>
                      <input
                        name="defaultAmount"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue="0"
                        placeholder="e.g. 2800"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Default Supplier / Vendor</label>
                      <input
                        name="defaultVendorName"
                        list="settings-vendor-suggestions"
                        placeholder="e.g. Bharat Petroleum"
                        className={inputCls}
                      />
                      <datalist id="settings-vendor-suggestions">
                        {vendors.map((v) => (
                          <option key={v.id} value={v.name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Disbursed Mode</label>
                      <CustomDropdown
                        name="defaultPaymentMode"
                        defaultValue="CASH_DRAWER"
                        options={[
                          { value: 'CASH_DRAWER', label: 'Cash Drawer', icon: <span>💵</span> },
                          { value: 'UPI', label: 'Manager UPI', icon: <span>📱</span> },
                          { value: 'BANK_TRANSFER', label: 'Net Banking', icon: <span>🏦</span> },
                          { value: 'COMPANY_CARD', label: 'Company Card', icon: <span>💳</span> },
                        ]}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Standard Purpose / Description</label>
                    <input
                      name="description"
                      placeholder="e.g. Backup generator diesel refilling during power outages"
                      className={inputCls}
                    />
                  </div>

                  <button type="submit" disabled={readOnly} className={btnCls}>
                    + Add to Common Catalog
                  </button>
                </form>
              </div>

              {/* List of Configured Common Expense Items */}
              <div className="space-y-2 lg:col-span-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Configured Standard Items</h4>
                <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs max-h-96 overflow-y-auto">
                  {commonExpenses.map((ci) => {
                    const cat = expenseCategories.find((c) => c.code === ci.categoryCode);
                    return (
                      <div key={ci.id} className="flex items-center justify-between p-3.5 hover:bg-muted/40">
                        <div className="flex items-start gap-3">
                          <span className="text-2xl mt-0.5">{cat?.icon || '🏷️'}</span>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-foreground text-[13px]">{ci.name}</p>
                              <span className="rounded-md bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                                {cat?.name || ci.categoryCode}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {ci.defaultVendorName && `Vendor: ${ci.defaultVendorName} • `}
                              Disbursed: {ci.defaultPaymentMode.replace('_', ' ')}
                              {ci.description && ` • ${ci.description}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right mr-2">
                            <p className="font-mono font-bold text-foreground text-sm">
                              ₹{ci.defaultAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </p>
                            <p className="text-[10px] text-muted-foreground">Default rate</p>
                          </div>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingCommonExpense({
                                id: ci.id,
                                name: ci.name,
                                categoryCode: ci.categoryCode,
                                defaultAmount: String(ci.defaultAmount),
                                defaultVendorName: ci.defaultVendorName || '',
                                defaultPaymentMode: ci.defaultPaymentMode || 'CASH_DRAWER',
                                description: ci.description || '',
                              })
                            }
                            className="rounded-md bg-muted px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted/80 transition cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => deleteCommonExpenseSetting(ci.id)}
                            className="rounded-md bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 transition cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {commonExpenses.length === 0 && (
                    <div className="p-8 text-center text-xs text-muted-foreground">
                      No common expense items configured yet. Add recurring items above.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 10. BANQUETS, LAWNS & CONFERENCE VENUES CONFIGURATION */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'banquets') && (
        <section id="settings-banquets" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">🎉</span>
                <h2 className="text-lg font-bold text-foreground">Banquet Venues &amp; Event Lawns Configuration</h2>
                <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  {venues.length} Configured Venues
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Setup banquet halls, wedding lawns, and corporate boardrooms with capacity, base rental tariffs, and AV/decor amenities.
              </p>
            </div>
            <Link
              href="/banquets"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition"
            >
              <span>Go to Live Banquet Calendar &amp; BEO ›</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            {/* Form */}
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Banquet / Event Space</h3>
              <form action={createVenueSetting} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Venue Space Name *</label>
                  <input name="name" required placeholder="e.g. Royal Palms Wedding Lawn" className={inputCls} />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Venue Type</label>
                    <CustomDropdown
                      name="type"
                      defaultValue="BANQUET_HALL"
                      options={[
                        { value: 'BANQUET_HALL', label: 'Banquet Hall' },
                        { value: 'LAWN', label: 'Outdoor Lawn' },
                        { value: 'BOARDROOM', label: 'Executive Boardroom' },
                        { value: 'ROOFTOP_TERRACE', label: 'Rooftop Terrace' },
                        { value: 'CONFERENCE_CENTER', label: 'Conference Center' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Max Pax Capacity *</label>
                    <input name="maxPax" type="number" min="5" defaultValue="150" className={inputCls} />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Base Session Rental Rate (₹ INR) *</label>
                  <input name="baseRentalRate" type="number" min="0" defaultValue="45000" className={inputCls} />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Key Amenities (Comma-separated)</label>
                  <input
                    name="amenities"
                    placeholder="Central AC, Stage, Projector, Sound System, Valet"
                    defaultValue="Central AC, Stage, Sound System, Valet Parking"
                    className={inputCls}
                  />
                </div>

                <button type="submit" disabled={readOnly} className={btnCls}>
                  + Create Event Space
                </button>
              </form>
            </div>

            {/* List */}
            <div className="col-span-2 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Configured Event Venues</h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {venues.map((v) => (
                  <div key={v.id} className="rounded-xl border border-border bg-card p-4 space-y-2 text-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground text-sm">{v.name}</span>
                        <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground uppercase">
                          {v.type.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-muted-foreground">
                        <span>Max Capacity: <strong>{v.maxPax} Pax</strong></span>
                        <span>Base Rental: <strong>₹{v.baseRentalRate.toLocaleString('en-IN')}</strong></span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {v.amenities.map((a: string, idx: number) => (
                          <span key={idx} className="rounded bg-muted/50 px-1.5 py-0.5 text-[10px] text-foreground/80 border border-border">
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
                      <details className="flex-1">
                        <summary className="inline-flex cursor-pointer list-none rounded-md bg-muted px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted/70 transition">
                          ✏️ Edit Space
                        </summary>
                        <form action={updateVenueSetting} className="mt-3 space-y-2 border-t border-border pt-3">
                          <input type="hidden" name="id" value={v.id} />
                          <input name="name" required defaultValue={v.name} placeholder="Space Name" className={inputCls} />
                          <div className="grid grid-cols-2 gap-2">
                            <input name="maxPax" type="number" min="5" defaultValue={v.maxPax} className={inputCls} />
                            <input name="baseRentalRate" type="number" min="0" defaultValue={v.baseRentalRate} className={inputCls} />
                          </div>
                          <input name="amenities" defaultValue={v.amenities.join(', ')} placeholder="Amenities comma separated" className={inputCls} />
                          <button type="submit" disabled={readOnly} className={`${btnGhostCls} w-full text-[11px]`}>
                            Save Venue Changes
                          </button>
                        </form>
                      </details>
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          const todayStr = new Date().toISOString().slice(0, 10);
                          const upcoming = banquetBookings.filter(
                            (b) =>
                              b.venueId === v.id &&
                              ['TENTATIVE', 'CONFIRMED', 'IN_PROGRESS'].includes(b.status) &&
                              String(b.eventDate).slice(0, 10) >= todayStr,
                          );
                          setTransferErr(null);
                          setTransferModal({
                            kind: 'banquet_venue',
                            id: v.id,
                            title: `Deactivate Event Venue: "${v.name}"`,
                            entityName: v.name,
                            itemLabel: 'upcoming event booking',
                            targetLabel: 'Transfer upcoming events to alternate space',
                            currentItems: upcoming.map((b) => ({
                              id: b.id,
                              label: b.eventName,
                              sub: String(b.eventDate).slice(0, 10),
                            })),
                            targetOptions: venues
                              .filter((other) => other.id !== v.id && other.isActive)
                              .map((other) => ({
                                value: other.id,
                                label: `${other.name} (${other.maxPax} Pax)`,
                              })),
                            emptyMessage: `No upcoming active events scheduled in "${v.name}". Safe to deactivate.`,
                            confirmLabel: upcoming.length > 0 ? 'Transfer Events & Deactivate' : 'Deactivate Venue',
                            tabKey: 'banquets',
                          });
                        }}
                        className="shrink-0 rounded-md bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition cursor-pointer"
                      >
                        Deactivate
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Banquet Catering Menu Packages CRUD */}
          <div className="border-t border-border pt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>🍽️</span> Catering &amp; Menu Packages Master ({banquetPackages.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Manage per-plate banquet buffet packages &amp; base tariffs selectable when booking events in /banquets.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-border bg-muted/20 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Catering Package</h4>
                <input
                  type="text"
                  value={newPkgName}
                  onChange={(e) => setNewPkgName(e.target.value)}
                  placeholder="Package Name (e.g. Royal Wedding Gold)"
                  className={inputCls}
                />
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={newPkgRate}
                  onChange={(e) => setNewPkgRate(e.target.value)}
                  placeholder="Default ₹ per Plate"
                  className={inputCls}
                />
                <input
                  type="text"
                  value={newPkgDesc}
                  onChange={(e) => setNewPkgDesc(e.target.value)}
                  placeholder="Courses included (e.g. 4 Starters, 5 Mains)"
                  className={inputCls}
                />
                <button
                  type="button"
                  disabled={readOnly || submitting || !newPkgName.trim()}
                  onClick={async () => {
                    setSubmitting(true);
                    const res = await createBanquetPackageAction({
                      name: newPkgName.trim(),
                      defaultRate: Number(newPkgRate) || 0,
                      description: newPkgDesc.trim() || undefined,
                    });
                    setSubmitting(false);
                    if (res.ok) {
                      setNewPkgName('');
                      setNewPkgDesc('');
                      setMsg({ type: 'ok', text: res.message || 'Banquet package created.' }, 'banquets');
                      router.refresh();
                    } else {
                      setMsg({ type: 'error', text: res.error || 'Could not create banquet package.' }, 'banquets');
                    }
                  }}
                  className={btnCls}
                >
                  + Add Menu Package
                </button>
              </div>

              <div className="lg:col-span-2 divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs max-h-72 overflow-y-auto">
                {banquetPackages.map((pkg) => (
                  <div key={pkg.id} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-muted/30">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground">{pkg.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        ₹{Number(pkg.defaultRate).toLocaleString('en-IN')}/pax {pkg.description ? `· ${pkg.description}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          setEditingPkg({
                            id: pkg.id,
                            name: pkg.name,
                            defaultRate: String(pkg.defaultRate),
                            description: pkg.description || '',
                          })
                        }
                        className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        ✏️ Edit
                      </button>
                      {banquetPackages.length > 1 && (
                        <button
                          type="button"
                          disabled={readOnly || submitting}
                          onClick={async () => {
                            if (!confirm(`Delete catering package "${pkg.name}"?`)) return;
                            setSubmitting(true);
                            const res = await deleteBanquetPackageAction(pkg.id);
                            setSubmitting(false);
                            if (res.ok) {
                              setMsg({ type: 'ok', text: res.message || 'Package deleted.' }, 'banquets');
                              router.refresh();
                            } else {
                              setMsg({ type: 'error', text: res.error || 'Could not delete package.' }, 'banquets');
                            }
                          }}
                          className="rounded-lg bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {banquetPackages.length === 0 && (
                  <div className="p-6 text-center text-muted-foreground">No catering packages configured yet.</div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 11. STORES & KITCHEN RAW MATERIAL INVENTORY CONFIGURATION */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'inventory') && (
        <section id="settings-inventory" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">📦</span>
                <h2 className="text-lg font-bold text-foreground">Stores &amp; Kitchen Raw Material Catalog</h2>
                <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  {rawMaterials.length} Active SKUs
                </span>
                <span className="rounded-full bg-amber-100 dark:bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {rawMaterials.filter((m) => m.currentStock <= m.minimumAlertStock).length} Low Stock
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Configure raw materials, store SKUs, units of measurement, storage locations, suppliers, and reorder alert thresholds.
              </p>
            </div>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition"
            >
              <span>Go to Live Stores &amp; Stock Ledger ›</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            {/* Add Item Form */}
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Material / Store SKU</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const fd = new FormData(form);
                  const skuName = String(fd.get('name') || '').trim();
                  const res = await createRawMaterialAction({
                    name: skuName,
                    category: String(fd.get('category') || (inventoryCategories[0]?.name || 'Dry Groceries & Staples')),
                    unit: String(fd.get('unit') || 'kg'),
                    currentStock: parseFloat(String(fd.get('currentStock') || 0)),
                    minimumAlertStock: parseFloat(String(fd.get('minimumAlertStock') || 5)),
                    costPerUnit: parseFloat(String(fd.get('costPerUnit') || 0)),
                    storageLocation: String(fd.get('storageLocation') || 'Main Store').trim(),
                    defaultVendorName: String(fd.get('defaultVendorName') || '').trim() || undefined,
                  });
                  if (res.ok) {
                    form.reset();
                    setMsg({ type: 'ok', text: `Store item "${skuName}" registered successfully.` }, 'inventory');
                    router.refresh();
                  } else {
                    setMsg({ type: 'error', text: res.error || 'Failed to register store item.' }, 'inventory');
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Item Name *</label>
                  <input name="name" required placeholder="e.g. Basmati Rice XXL, Amul Butter, Dental Kit" className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Category</label>
                    <CustomDropdown
                      name="category"
                      defaultValue={inventoryCategories[0]?.name || 'Dry Groceries & Staples'}
                      options={(inventoryCategories.length > 0 ? inventoryCategories : [
                        { name: 'Dry Groceries & Staples', icon: '🌾' },
                        { name: 'Dairy & Perishables', icon: '🥛' },
                        { name: 'Meat & Poultry', icon: '🥩' },
                        { name: 'Spices & Condiments', icon: '🧂' },
                        { name: 'Beverages & Bar', icon: '☕' },
                        { name: 'Housekeeping & Toiletries', icon: '🪥' },
                        { name: 'Linen & Bedding Store', icon: '🧺' },
                        { name: 'Cleaning & Sanitizers', icon: '🧼' },
                      ]).map((c: any) => ({
                        value: c.name,
                        label: c.name,
                        icon: <span>{c.icon || '📦'}</span>,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Unit</label>
                    <CustomDropdown
                      name="unit"
                      defaultValue={inventoryUnitsList[0]?.label || 'kg'}
                      options={(inventoryUnitsList.length > 0
                        ? inventoryUnitsList
                        : [
                            { label: 'kg', description: 'Kilograms' },
                            { label: 'litres', description: 'Litres' },
                            { label: 'packets', description: 'Packs' },
                            { label: 'pcs', description: 'Pieces' },
                            { label: 'grams', description: 'Grams' },
                            { label: 'tins', description: 'Cans' },
                            { label: 'bottles', description: 'Bottles' },
                            { label: 'boxes', description: 'Boxes' },
                          ]
                      ).map((u: any) => ({
                        value: u.label,
                        label: u.description ? `${u.label} (${u.description})` : u.label,
                      }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Storage Location</label>
                    <CustomDropdown
                      name="storageLocation"
                      defaultValue={storageLocationsList[0]?.label || 'Main Dry Store'}
                      options={(storageLocationsList.length > 0
                        ? storageLocationsList
                        : [
                            { label: 'Main Dry Store', icon: '🏬' },
                            { label: 'Walk-in Chiller', icon: '❄️' },
                            { label: 'Deep Freezer', icon: '🧊' },
                            { label: 'Housekeeping Linen Room', icon: '🧺' },
                            { label: 'Bar & Beverage Cellar', icon: '🍾' },
                          ]
                      ).map((loc: any) => ({
                        value: loc.label,
                        label: loc.label,
                        icon: <span>{loc.icon || '📍'}</span>,
                      }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Default Supplier</label>
                    <input name="defaultVendorName" list="settings-inventory-vendors" placeholder="e.g. Metro Cash & Carry" className={inputCls} />
                    <datalist id="settings-inventory-vendors">
                      {vendors.map((v) => (
                        <option key={v.id} value={v.name} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Current Stock</label>
                    <input name="currentStock" type="number" min="0" step="0.01" defaultValue="20" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Min Alert</label>
                    <input name="minimumAlertStock" type="number" min="0" step="0.01" defaultValue="5" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Cost/Unit (₹)</label>
                    <input name="costPerUnit" type="number" min="0" step="0.01" defaultValue="120" className={inputCls} />
                  </div>
                </div>
                <button type="submit" disabled={readOnly} className={btnCls}>
                  + Register SKU
                </button>
              </form>
            </div>

            {/* List */}
            <div className="col-span-2 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Configured Raw Materials &amp; Store SKUs</h4>
              <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs max-h-96 overflow-y-auto">
                {rawMaterials.map((m) => {
                  const isLow = m.currentStock <= m.minimumAlertStock;
                  return (
                    <div key={m.id} className="flex items-center justify-between p-3.5 hover:bg-muted/40 transition">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-foreground text-sm">{m.name}</p>
                          <span className="rounded-md bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                            {m.category}
                          </span>
                          {isLow && (
                            <span className="rounded-md bg-rose-100 dark:bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:text-rose-300 animate-pulse">
                              Low Stock Alert
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Stock: <strong className="text-foreground">{m.currentStock} {m.unit}</strong> • Reorder at: ≤{m.minimumAlertStock} {m.unit}
                          {m.storageLocation && ` • Loc: ${m.storageLocation}`}
                          {m.defaultVendorName && ` • Vendor: ${m.defaultVendorName}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <p className="font-mono font-bold text-foreground">₹{m.costPerUnit}/{m.unit}</p>
                          <p className="text-[10px] text-muted-foreground">Total: ₹{(m.currentStock * m.costPerUnit).toFixed(0)}</p>
                        </div>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => setEditingSku(m)}
                          className="rounded-md bg-muted border border-border px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted/70 transition cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={async () => {
                            if (confirm(`Delete store item "${m.name}"?`)) {
                              const res = await deleteRawMaterialAction(m.id);
                              if (res.ok) {
                                setMsg({ type: 'ok', text: `Store item "${m.name}" deleted.` }, 'inventory');
                                router.refresh();
                              } else {
                                setMsg({ type: 'error', text: res.error || 'Failed to delete store item.' }, 'inventory');
                              }
                            }
                          }}
                          className="rounded-md bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
                {rawMaterials.length === 0 && (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    No store raw material SKUs configured. Add one on the left.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Store Categories Management (CRUD) */}
          <div className="border-t border-border pt-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>🏷️</span> Store &amp; Inventory Categories Management
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure department store categories (Groceries, Housekeeping Amenities, Linens, Pool Chemicals, Bar Stock).
                </p>
              </div>
              <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                {inventoryCategories.length} Categories Active
              </span>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
              {/* Form */}
              <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Store Category</h4>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const fd = new FormData(form);
                    const catName = String(fd.get('name') || '').trim();
                    const res = await createInventoryCategoryAction({
                      name: catName,
                      icon: String(fd.get('icon') || '📦').trim(),
                      description: String(fd.get('description') || '').trim() || undefined,
                    });
                    if (res.ok) {
                      form.reset();
                      setMsg({ type: 'ok', text: `Store category "${catName}" added.` }, 'inventory');
                      router.refresh();
                    } else {
                      setMsg({ type: 'error', text: res.error || 'Failed to add category.' }, 'inventory');
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-bold text-foreground/80">Category Name *</label>
                      <input name="name" required placeholder="e.g. Pool Chemicals, Bakery" className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80">Icon</label>
                      <input name="icon" defaultValue="📦" className={`${inputCls} text-center`} />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Description</label>
                    <input name="description" placeholder="e.g. Swimming pool water treatment salts & chlorine" className={inputCls} />
                  </div>
                  <button type="submit" disabled={readOnly} className={btnCls}>
                    + Add Category
                  </button>
                </form>
              </div>

              {/* List */}
              <div className="space-y-2 lg:col-span-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Configured Store Categories</h4>
                <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs max-h-72 overflow-y-auto">
                  {inventoryCategories.map((c) => {
                    const skusInCat = rawMaterials.filter(
                      (rm) => rm.category === c.name || rm.category === c.code,
                    );
                    return (
                      <div key={c.id} className="flex items-center justify-between gap-2 p-3 hover:bg-muted/40">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-xl shrink-0">{c.icon || '📦'}</span>
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{c.name}</p>
                            <p className="text-[11px] text-muted-foreground font-mono truncate">
                              {c.code} · {skusInCat.length} SKU(s) {c.description ? `• ${c.description}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingInventoryCat({
                                id: c.id,
                                name: c.name,
                                icon: c.icon || '📦',
                                description: c.description || '',
                              })
                            }
                            className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          {inventoryCategories.length > 1 && (
                            <button
                              type="button"
                              disabled={readOnly}
                              onClick={() => {
                                setTransferErr(null);
                                setTransferModal({
                                  kind: 'inventory_category',
                                  id: c.id,
                                  title: `Delete Store Category: "${c.name}"`,
                                  entityName: c.name,
                                  itemLabel: 'store SKU',
                                  targetLabel: 'Transfer all raw materials to category',
                                  currentItems: skusInCat.map((rm) => ({
                                    id: rm.id,
                                    label: rm.name,
                                    sub: `${rm.currentStock} ${rm.unit}`,
                                  })),
                                  targetOptions: inventoryCategories
                                    .filter((other) => other.id !== c.id)
                                    .map((other) => ({
                                      value: other.id,
                                      label: `${other.icon || '📦'} ${other.name}`,
                                    })),
                                  tabKey: 'inventory',
                                });
                              }}
                              className="rounded-md bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Edit SKU Modal */}
          {editingSku && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in">
              <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground max-h-[92vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <span>✏️</span> Edit Store Material SKU: {editingSku.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingSku(null)}
                    className="text-muted-foreground hover:text-foreground text-lg font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    const updatedName = String(fd.get('name') || '').trim();
                    const res = await updateRawMaterialAction(editingSku.id, {
                      name: updatedName,
                      category: String(fd.get('category') || editingSku.category),
                      unit: String(fd.get('unit') || editingSku.unit),
                      currentStock: parseFloat(String(fd.get('currentStock') || editingSku.currentStock)),
                      minimumAlertStock: parseFloat(String(fd.get('minimumAlertStock') || editingSku.minimumAlertStock)),
                      costPerUnit: parseFloat(String(fd.get('costPerUnit') || editingSku.costPerUnit)),
                      storageLocation: String(fd.get('storageLocation') || '').trim() || undefined,
                      defaultVendorName: String(fd.get('defaultVendorName') || '').trim() || undefined,
                    });
                    if (res.ok) {
                      setEditingSku(null);
                      setMsg({ type: 'ok', text: `Store item "${updatedName}" updated successfully.` }, 'inventory');
                      router.refresh();
                    } else {
                      setMsg({ type: 'error', text: res.error || 'Failed to update store item.' }, 'inventory');
                    }
                  }}
                  className="mt-4 space-y-3 text-xs"
                >
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Item Name *</label>
                    <input name="name" defaultValue={editingSku.name} required className={inputCls} />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Category</label>
                      <CustomDropdown
                        name="category"
                        defaultValue={editingSku.category}
                        options={(inventoryCategories.length > 0 ? inventoryCategories : [
                          { name: 'Dry Groceries & Staples', icon: '🌾' },
                          { name: 'Dairy & Perishables', icon: '🥛' },
                          { name: 'Meat & Poultry', icon: '🥩' },
                          { name: 'Spices & Condiments', icon: '🧂' },
                          { name: 'Beverages & Bar', icon: '☕' },
                          { name: 'Housekeeping & Toiletries', icon: '🪥' },
                          { name: 'Linen & Bedding Store', icon: '🧺' },
                          { name: 'Cleaning & Sanitizers', icon: '🧼' },
                        ]).map((c: any) => ({
                          value: c.name,
                          label: c.name,
                          icon: <span>{c.icon || '📦'}</span>,
                        }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Unit</label>
                      <CustomDropdown
                        name="unit"
                        defaultValue={editingSku.unit}
                        options={(inventoryUnitsList.length > 0
                          ? inventoryUnitsList
                          : [
                              { label: 'kg', description: 'Kilograms' },
                              { label: 'litres', description: 'Litres' },
                              { label: 'packets', description: 'Packs' },
                              { label: 'pcs', description: 'Pieces' },
                              { label: 'grams', description: 'Grams' },
                              { label: 'tins', description: 'Cans' },
                              { label: 'bottles', description: 'Bottles' },
                              { label: 'boxes', description: 'Boxes' },
                            ]
                        ).map((u: any) => ({
                          value: u.label,
                          label: u.description ? `${u.label} (${u.description})` : u.label,
                        }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Storage Location</label>
                      <CustomDropdown
                        name="storageLocation"
                        defaultValue={editingSku.storageLocation || storageLocationsList[0]?.label || 'Main Dry Store'}
                        options={(storageLocationsList.length > 0
                          ? storageLocationsList
                          : [
                              { label: 'Main Dry Store', icon: '🏬' },
                              { label: 'Walk-in Chiller', icon: '❄️' },
                              { label: 'Deep Freezer', icon: '🧊' },
                              { label: 'Housekeeping Linen Room', icon: '🧺' },
                              { label: 'Bar & Beverage Cellar', icon: '🍾' },
                            ]
                        ).map((loc: any) => ({
                          value: loc.label,
                          label: loc.label,
                          icon: <span>{loc.icon || '📍'}</span>,
                        }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Default Supplier</label>
                      <input name="defaultVendorName" defaultValue={editingSku.defaultVendorName || ''} className={inputCls} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Current Stock</label>
                      <input name="currentStock" type="number" min="0" step="0.01" defaultValue={editingSku.currentStock} className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Reorder Threshold</label>
                      <input name="minimumAlertStock" type="number" min="0" step="0.01" defaultValue={editingSku.minimumAlertStock} className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-foreground/80 mb-1">Unit Cost (₹)</label>
                      <input name="costPerUnit" type="number" min="0" step="0.01" defaultValue={editingSku.costPerUnit} className={inputCls} />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                    <button
                      type="button"
                      onClick={() => setEditingSku(null)}
                      className="rounded-xl px-4 py-2 font-bold text-muted-foreground hover:bg-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button type="submit" className={btnCls}>
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Storage Locations & Measurement Units Master Lists */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 border-t border-border pt-6">
            {([
              { kind: 'storage_location' as const, title: 'Store Rooms & Cold Storage Locations', list: storageLocationsList, placeholder: 'e.g. Basement Spice Store', defaultIcon: '🏬', tabKey: 'inventory' },
              { kind: 'inventory_unit' as const, title: 'Stock Measurement Units (UOM)', list: inventoryUnitsList, placeholder: 'e.g. trays / dozen / barrels', defaultIcon: '⚖️', tabKey: 'inventory' },
            ]).map((cfg) => {
              const draft = newLookupInputs[cfg.kind] || { label: '', icon: cfg.defaultIcon, description: '' };
              return (
                <div key={cfg.kind} className="rounded-2xl border border-border bg-muted/20 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-foreground">{cfg.title} ({cfg.list.length})</h4>
                    <span className="text-[10px] text-muted-foreground">Synced to Stores &amp; GRN</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={draft.icon}
                      onChange={(e) => setNewLookupInputs({ ...newLookupInputs, [cfg.kind]: { ...draft, icon: e.target.value } })}
                      className={`${inputCls} w-12 text-center`}
                    />
                    <input
                      value={draft.label}
                      onChange={(e) => setNewLookupInputs({ ...newLookupInputs, [cfg.kind]: { ...draft, label: e.target.value } })}
                      placeholder={cfg.placeholder}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      disabled={readOnly || !draft.label.trim()}
                      onClick={async () => {
                        const res = await createPropertyLookupAction({
                          kind: cfg.kind,
                          label: draft.label.trim(),
                          icon: draft.icon.trim() || cfg.defaultIcon,
                        });
                        if (res.ok) {
                          setNewLookupInputs({ ...newLookupInputs, [cfg.kind]: { label: '', icon: cfg.defaultIcon, description: '' } });
                          setMsg({ type: 'ok', text: res.message || `Added "${draft.label}".` }, cfg.tabKey);
                          router.refresh();
                        } else {
                          setMsg({ type: 'error', text: res.error || 'Failed to add.' }, cfg.tabKey);
                        }
                      }}
                      className={`${btnCls} shrink-0`}
                    >
                      + Add
                    </button>
                  </div>
                  <div className="divide-y divide-border rounded-xl border border-border bg-card max-h-48 overflow-y-auto">
                    {cfg.list.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="font-semibold text-foreground truncate">
                          {item.icon} {item.label}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() =>
                              setEditingLookup({
                                id: item.id,
                                kind: cfg.kind,
                                label: item.label,
                                icon: item.icon || cfg.defaultIcon,
                                description: item.description || '',
                              })
                            }
                            className="rounded border border-border px-2 py-0.5 text-[10px] font-bold hover:bg-muted cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={async () => {
                              if (confirm(`Delete "${item.label}"?`)) {
                                const res = await deletePropertyLookupAction(item.id);
                                if (res.ok) {
                                  setMsg({ type: 'ok', text: res.message || `"${item.label}" removed.` }, cfg.tabKey);
                                  router.refresh();
                                } else {
                                  setMsg({ type: 'error', text: res.error || 'Failed to delete.' }, cfg.tabKey);
                                }
                              }
                            }}
                            className="rounded bg-rose-50 dark:bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            Del
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 12. CORPORATE ACCOUNTS & CITY LEDGER CONFIGURATION */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'corporate') && (
        <section id="settings-corporate" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">💼</span>
                <h2 className="text-lg font-bold text-foreground">Corporate Accounts &amp; Travel Agencies (BTC)</h2>
                <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  {corporateAccounts.length} B2B Accounts
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Manage B2B company accounts, GSTIN, sanctioned credit limits, and credit period days for direct folio billing.
              </p>
            </div>
            <Link
              href="/corporate"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition"
            >
              <span>Go to City Ledger &amp; Aging Summary ›</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            {/* Add B2B Account Form */}
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Register Corporate Account</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const fd = new FormData(form);
                  const companyName = String(fd.get('companyName') || '').trim();
                  const res = await createCorporateAccountAction({
                    companyName,
                    gstin: String(fd.get('gstin') || '').trim().toUpperCase() || undefined,
                    panNumber: String(fd.get('panNumber') || '').trim().toUpperCase() || undefined,
                    contactPerson: String(fd.get('contactPerson') || '').trim() || undefined,
                    creditLimit: parseFloat(String(fd.get('creditLimit') || 0)),
                    creditPeriodDays: parseInt(String(fd.get('creditPeriodDays') || 30)),
                    billingAddress: { address: String(fd.get('address') || '').trim() },
                  });
                  if (res.ok) {
                    form.reset();
                    setMsg({ type: 'ok', text: `Corporate account "${companyName}" registered.` }, 'corporate');
                    router.refresh();
                  } else {
                    setMsg({ type: 'error', text: res.error || 'Failed to register corporate account.' }, 'corporate');
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Company / Agency Name *</label>
                  <input name="companyName" required placeholder="e.g. Infosys Ltd, TCS" className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">GSTIN</label>
                    <input name="gstin" placeholder="15 Digits" className={`${inputCls} font-mono`} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">PAN</label>
                    <input name="panNumber" placeholder="10 Digits" className={`${inputCls} font-mono`} />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Contact Person</label>
                  <input name="contactPerson" placeholder="e.g. Rajiv Menon" className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Credit Limit (₹)</label>
                    <input name="creditLimit" type="number" defaultValue="200000" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80 mb-1">Terms (Days)</label>
                    <CustomDropdown
                      name="creditPeriodDays"
                      defaultValue="30"
                      options={[
                        { value: '15', label: '15 Days' },
                        { value: '30', label: '30 Days' },
                        { value: '45', label: '45 Days' },
                        { value: '60', label: '60 Days' },
                      ]}
                    />
                  </div>
                </div>
                <button type="submit" disabled={readOnly} className={btnCls}>
                  + Register Corporate Account
                </button>
              </form>
            </div>

            {/* List */}
            <div className="col-span-2 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Corporate Accounts</h4>
              <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden text-xs max-h-80 overflow-y-auto">
                {corporateAccounts.map((a) => (
                  <div key={a.id} className="flex items-center justify-between p-3 hover:bg-muted/40">
                    <div>
                      <p className="font-bold text-foreground">{a.companyName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {a.contactPerson && `${a.contactPerson} • `}Terms: {a.creditPeriodDays} Days
                      </p>
                      {a.gstin && <p className="text-[10px] font-mono text-muted-foreground">GST: {a.gstin}</p>}
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-bold text-foreground">Limit: ₹{a.creditLimit.toLocaleString('en-IN')}</p>
                      <p className="font-mono text-rose-600 dark:text-rose-400 font-bold">Due: ₹{a.currentBalance.toLocaleString('en-IN')}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 13. IN-ROOM DIGITAL GUEST CONCIERGE SETTINGS */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'concierge') && (
        <section id="settings-concierge" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">🛎️</span>
                <h2 className="text-lg font-bold text-foreground">Guest QR Portal &amp; In-Room Wi-Fi Setup</h2>
                <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  In-Room QR Experience
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Guests scan the room tent-card QR code to view Wi-Fi password, order live Room Service to their room, or tap 1-click housekeeping request buttons (routed directly to Housekeeping &amp; Front Desk).
              </p>
            </div>
            <a
              href="/guest-portal?room=204"
              target="_blank"
              rel="noreferrer"
              title="Open a live guest-facing preview of what Room 204 sees when scanning the bedside QR code."
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition"
            >
              <span>Preview Live Guest QR Portal (Room 204) ›</span>
            </a>
          </div>

          <form action={updateConciergeSetting} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {/* Wi-Fi Settings */}
              <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">📶 Guest Wi-Fi Network</h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Wi-Fi Network Name (SSID) *</label>
                    <input
                      name="wifiSsid"
                      required
                      defaultValue={conciergeSettings?.wifiSsid || `${property.name.replace(/\s+/g, '')}_Guest`}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Wi-Fi Password *</label>
                    <input
                      name="wifiPassword"
                      required
                      defaultValue={conciergeSettings?.wifiPassword || 'Welcome2026!'}
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              {/* Front Desk Helpline & WhatsApp */}
              <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">💬 Front Desk Contact &amp; WhatsApp</h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Reception Phone Helpline *</label>
                    <input
                      name="receptionPhone"
                      required
                      defaultValue={conciergeSettings?.receptionPhone || '+91 98765 43210'}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-foreground/80">Front Desk WhatsApp Direct *</label>
                    <input
                      name="receptionWhatsapp"
                      required
                      defaultValue={conciergeSettings?.receptionWhatsapp || '+91 98765 43210'}
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Hotel Amenities & Timings */}
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">🏨 Hotel Operating Hours &amp; Review Link</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Breakfast Buffet Hours</label>
                  <input
                    name="breakfastTiming"
                    defaultValue={conciergeSettings?.breakfastTiming || '7:00 AM - 10:30 AM (Main Restaurant)'}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Swimming Pool Hours</label>
                  <input
                    name="poolTiming"
                    defaultValue={conciergeSettings?.poolTiming || '6:00 AM - 8:00 PM'}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-foreground/80">Fitness Gym Hours</label>
                  <input
                    name="gymTiming"
                    defaultValue={conciergeSettings?.gymTiming || '24 Hours (Keycard Access)'}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80">Google Maps 5-Star Review Link</label>
                <input
                  name="googleReviewUrl"
                  defaultValue={conciergeSettings?.googleReviewUrl || 'https://maps.google.com'}
                  placeholder="https://g.page/r/your-hotel-review"
                  className={inputCls}
                />
              </div>
            </div>

            <button type="submit" disabled={readOnly} className={btnCls}>
              Save Guest QR Portal &amp; Wi-Fi Settings
            </button>
          </form>

          {/* Guest Portal 1-Click Quick Request Buttons CRUD */}
          <div className="border-t border-border pt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>✨</span> Customizable 1-Click Guest Request Buttons
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure the quick buttons shown on the Guest QR Portal (e.g., Fresh Towels, Room Cleaning, Extra Water). Tapping any button creates a live ticket for Housekeeping.
                </p>
              </div>
              <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold text-foreground">
                {conciergeRequestsList.length} Buttons Live
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
              <div className="rounded-2xl border border-border bg-muted/20 p-4 space-y-3">
                <h4 className="font-bold uppercase tracking-wider text-foreground/80">+ Add Quick Request Button</h4>
                {(() => {
                  const draft = newLookupInputs['concierge_request'] || { label: '', icon: '🛎️', description: '' };
                  return (
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <input
                          value={draft.icon}
                          onChange={(e) => setNewLookupInputs({ ...newLookupInputs, concierge_request: { ...draft, icon: e.target.value } })}
                          className={`${inputCls} w-14 text-center`}
                          placeholder="🛎️"
                        />
                        <input
                          value={draft.label}
                          onChange={(e) => setNewLookupInputs({ ...newLookupInputs, concierge_request: { ...draft, label: e.target.value } })}
                          className={inputCls}
                          placeholder="e.g. Request Iron & Board"
                        />
                      </div>
                      <input
                        value={draft.description}
                        onChange={(e) => setNewLookupInputs({ ...newLookupInputs, concierge_request: { ...draft, description: e.target.value } })}
                        className={inputCls}
                        placeholder="Category / Note (e.g. Housekeeping / Concierge)"
                      />
                      <button
                        type="button"
                        disabled={readOnly || !draft.label.trim()}
                        onClick={async () => {
                          const res = await createPropertyLookupAction({
                            kind: 'concierge_request',
                            label: draft.label.trim(),
                            icon: draft.icon.trim() || '🛎️',
                            description: draft.description.trim() || 'Housekeeping & Guest Comfort',
                          });
                          if (res.ok) {
                            setNewLookupInputs({ ...newLookupInputs, concierge_request: { label: '', icon: '🛎️', description: '' } });
                            setMsg({ type: 'ok', text: res.message || `Added request button "${draft.label}".` }, 'concierge');
                            router.refresh();
                          } else {
                            setMsg({ type: 'error', text: res.error || 'Failed to add request button.' }, 'concierge');
                          }
                        }}
                        className={btnCls}
                      >
                        + Add Button to QR Portal
                      </button>
                    </div>
                  );
                })()}
              </div>
              <div className="lg:col-span-2 divide-y divide-border rounded-2xl border border-border bg-card max-h-60 overflow-y-auto">
                {conciergeRequestsList.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <div className="font-bold text-foreground">
                        {item.icon} {item.label}
                      </div>
                      {item.description && (
                        <p className="text-[11px] text-muted-foreground">{item.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          setEditingLookup({
                            id: item.id,
                            kind: 'concierge_request',
                            label: item.label,
                            icon: item.icon || '🛎️',
                            description: item.description || '',
                          })
                        }
                        className="rounded border border-border px-2.5 py-1 text-[11px] font-bold hover:bg-muted cursor-pointer"
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={async () => {
                          if (confirm(`Remove "${item.label}" from Guest QR Portal?`)) {
                            const res = await deletePropertyLookupAction(item.id);
                            if (res.ok) {
                              setMsg({ type: 'ok', text: res.message || `Removed "${item.label}".` }, 'concierge');
                              router.refresh();
                            } else {
                              setMsg({ type: 'error', text: res.error || 'Failed to delete.' }, 'concierge');
                            }
                          }
                        }}
                        className="rounded bg-rose-50 dark:bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 15. AUTOMATED NIGHT AUDIT CONFIGURATION */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'nightaudit') && (
        <section id="settings-nightaudit" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">🌙</span>
                <h2 className="text-lg font-bold text-foreground">Automated Night Audit Scheduler</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Configure auto-rollover of daily business dates, automatic room rate charge postings, and tax journal postings at a fixed midnight schedule.
              </p>
            </div>
            <a
              href="/night-audit"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-colors"
            >
              <span>Go to Live Night Audit Center</span>
              <span>→</span>
            </a>
          </div>

          <form action={updateNightAuditScheduleSetting} className="space-y-6 max-w-2xl">
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Enable Automated Scheduled Rollover</h3>
                  <p className="text-xs text-muted-foreground">When enabled, the system automatically runs the daily audit at the specified hour without requiring manual staff intervention.</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    name="autoAuditEnabled"
                    value="true"
                    defaultChecked={nightAuditSchedule?.autoAuditEnabled}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-muted border border-border peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Scheduled Execution Time *</label>
                <CustomTimePicker
                  name="autoAuditTime"
                  defaultValue={nightAuditSchedule?.autoAuditTime || '02:00'}
                  required
                  aria-label="Scheduled Night Audit Execution Time"
                />
              </div>

              {nightAuditSchedule?.autoAuditLastRunAt && (
                <div className="text-[11px] text-muted-foreground pt-2 border-t border-border">
                  Last automated audit executed at: <span className="font-semibold text-foreground/80">{new Date(nightAuditSchedule.autoAuditLastRunAt).toLocaleString()}</span>
                </div>
              )}
            </div>

            <button type="submit" disabled={readOnly} className={btnCls}>
              Save Night Audit Schedule
            </button>
          </form>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 16. CHART OF ACCOUNTS & GENERAL LEDGER */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'accounting') && (
        <section id="settings-accounting" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">📊</span>
                <h2 className="text-lg font-bold text-foreground">Chart of Accounts &amp; General Ledger (COA)</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Configure double-entry accounting ledger accounts (Assets, Liabilities, Equity, Operating Revenue, and Operational Expenses).
              </p>
            </div>
            <a
              href="/income"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-colors"
            >
              <span>View Financial Income &amp; Analytics</span>
              <span>→</span>
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Create Account Form */}
            <form action={createChartOfAccountSetting} className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Ledger Account</h3>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Account Code *</label>
                <input
                  name="accountCode"
                  required
                  placeholder="e.g. 1060, 5070"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Account Name *</label>
                <input
                  name="accountName"
                  required
                  placeholder="e.g. Laundry Chemicals Expense, Petty Cash"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Account Type *</label>
                <CustomDropdown
                  name="accountType"
                  defaultValue="EXPENSE"
                  options={[
                    { value: 'ASSET', label: 'ASSET (Cash, Bank, Debtors, Inventory)' },
                    { value: 'LIABILITY', label: 'LIABILITY (Duties & Taxes, Creditors, Advances)' },
                    { value: 'EQUITY', label: 'EQUITY (Capital, Retained Earnings)' },
                    { value: 'REVENUE', label: 'REVENUE (Room Tariff, F&B, Banquets)' },
                    { value: 'EXPENSE', label: 'EXPENSE (Cost of Goods, Fuel, Welfare)' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Sub-Category (Optional)</label>
                <input
                  name="subCategory"
                  placeholder="e.g. Operating Expenses, Bank Accounts"
                  className={inputCls}
                />
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                + Add Account to Ledger
              </button>
            </form>

            {/* Configured Accounts Table */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="bg-muted/70 px-4 py-3 border-b border-border text-xs font-bold text-foreground">
                Active Chart of Accounts ({chartOfAccounts.length} accounts configured)
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-border">
                {chartOfAccounts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">No accounts configured yet.</div>
                ) : (
                  chartOfAccounts.map((acc) => (
                    <div key={acc.id} className="p-3.5 flex items-center justify-between hover:bg-muted/40 text-xs transition-colors">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-foreground bg-muted border border-border px-1.5 py-0.5 rounded text-[11px]">{acc.accountCode}</span>
                          <span className="font-semibold text-foreground">{acc.accountName}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            acc.accountType === 'ASSET' ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300' :
                            acc.accountType === 'LIABILITY' ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300' :
                            acc.accountType === 'REVENUE' ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300' :
                            acc.accountType === 'EXPENSE' ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300' : 'bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300'
                          }`}>
                            {acc.accountType}
                          </span>
                          {acc.isSystem && (
                            <span className="text-[10px] bg-muted border border-border text-muted-foreground px-1.5 py-0.5 rounded font-mono">SYSTEM</span>
                          )}
                        </div>
                        {acc.subCategory && <div className="text-[11px] text-muted-foreground">{acc.subCategory}</div>}
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="font-mono font-bold text-foreground/80">
                          {money(acc.currentBalance || 0, currency)}
                        </div>
                        {!acc.isSystem && (
                          <form action={deleteChartOfAccountSetting}>
                            <input type="hidden" name="id" value={acc.id} />
                            <button
                              type="submit"
                              disabled={readOnly}
                              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 font-bold text-[11px] px-2 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                            >
                              Delete
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 17. RECIPE COSTING & KITCHEN BOM */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'recipes') && (
        <section id="settings-recipes" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">🥗</span>
                <h2 className="text-lg font-bold text-foreground">Recipe Costing &amp; Kitchen Bill of Materials (BOM)</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Link restaurant menu items to raw material SKUs. When orders are prepared in the kitchen, inventory is automatically depleted and theoretical food margins are tracked.
              </p>
            </div>
            <a
              href="/inventory"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-colors"
            >
              <span>View Stores &amp; Raw Materials</span>
              <span>→</span>
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Configure Recipe Link Form */}
            <form action={configureRecipeBOMSetting} className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Link Dish Ingredient BOM</h3>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Select Menu Dish *</label>
                <CustomDropdown
                  name="menuItemId"
                  required
                  placeholder="Select a menu item..."
                  options={menu.flatMap((c) =>
                    (c.items || []).map((i) => ({
                      value: i.id,
                      label: `${i.name} (₹${i.price})`,
                    }))
                  )}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Select Raw Material Ingredient *</label>
                <CustomDropdown
                  name="rawMaterialId"
                  required
                  placeholder="Select store SKU..."
                  options={rawMaterials.map((m) => ({
                    value: m.id,
                    label: `${m.name} (${m.unit} @ ₹${m.costPerUnit})`,
                  }))}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Portion Quantity Required *</label>
                <input
                  name="quantityPerPortion"
                  type="number"
                  step="0.001"
                  required
                  defaultValue="0.25"
                  className={inputCls}
                />
                <span className="text-[10px] text-muted-foreground">e.g. 0.25 for 250g or 0.1 for 100ml</span>
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                Save Recipe BOM Link
              </button>
            </form>

            {/* Recipes Margin Overview Table */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="bg-muted/70 px-4 py-3 border-b border-border text-xs font-bold text-foreground flex justify-between">
                <span>Dishes &amp; Theoretical Costing Analysis ({recipesOverview.length} items)</span>
                <span className="text-[11px] text-muted-foreground">Gross Margin % = (Price - Cost) / Price</span>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-border">
                {recipesOverview.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">No dish recipe BOMs mapped yet.</div>
                ) : (
                  recipesOverview.map((item) => (
                    <div key={item.menuItemId} className="p-3.5 flex items-center justify-between hover:bg-muted/40 text-xs transition-colors">
                      <div>
                        <div className="font-semibold text-foreground">{item.itemName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {item.categoryName || 'General'} · <span className="font-mono text-indigo-600 dark:text-indigo-400 font-semibold">{item.ingredientsCount} raw ingredients linked</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 text-right">
                        <div>
                          <div className="text-[11px] text-muted-foreground">Theoretical Cost</div>
                          <div className="font-mono font-bold text-foreground/80">{money(item.theoreticalCost, currency)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">Selling Price</div>
                          <div className="font-mono font-bold text-foreground">{money(item.sellingPrice, currency)}</div>
                        </div>
                        <div className={`px-2 py-1 rounded-full text-[11px] font-bold ${
                          item.grossMarginPercent >= 65 ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300' :
                          item.grossMarginPercent >= 45 ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300' : 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                        }`}>
                          {item.grossMarginPercent}% Margin
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 18. MINIBAR AMENITIES & IN-ROOM CATALOG */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'minibar') && (
        <section id="settings-minibar" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">🍾</span>
                <h2 className="text-lg font-bold text-foreground">Minibar Amenities Catalog</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Configure in-room minibar beverages, premium snacks, and confectionery with standardized prices for one-click billing to guest folios.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Add Minibar Item Form */}
            <form action={createMinibarItemSetting} className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Minibar Item</h3>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Item Name *</label>
                <input
                  name="itemName"
                  required
                  placeholder="e.g. Perrier Sparkling Water (330ml)"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Category *</label>
                <CustomDropdown
                  name="category"
                  defaultValue="BEVERAGE"
                  options={[
                    { value: 'BEVERAGE', label: 'Beverage (Water, Soda, Juice)' },
                    { value: 'SNACKS', label: 'Snacks (Nuts, Crisps, Cookies)' },
                    { value: 'CONFECTIONERY', label: 'Confectionery & Chocolates' },
                    { value: 'PREMIUM', label: 'Premium Alcoholic / Craft' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Unit Tariff (INR) *</label>
                <input
                  name="unitPrice"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  placeholder="e.g. 150.00"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">
                  Auto-Deduct Store SKU (Optional)
                </label>
                <CustomDropdown
                  name="rawMaterialId"
                  defaultValue=""
                  placeholder="Link to Store Stock SKU..."
                  options={[
                    { value: '', label: 'None (Billing only)' },
                    ...rawMaterials.map((m) => ({
                      value: m.id,
                      label: `${m.name} (${m.currentStock} ${m.unit})`,
                    })),
                  ]}
                />
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                + Add Minibar Item
              </button>
            </form>

            {/* Configured Minibar Items */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="bg-muted/70 px-4 py-3 border-b border-border text-xs font-bold text-foreground">
                Active Minibar Catalog ({minibarCatalog.length} items)
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-border">
                {minibarCatalog.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">No minibar items configured.</div>
                ) : (
                  minibarCatalog.map((item) => (
                    <div key={item.id} className="p-3.5 hover:bg-muted/30 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-foreground">{item.itemName}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                              {item.category}
                            </span>
                            {item.linkedMaterialName && (
                              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                                📦 Linked: {item.linkedMaterialName} ({item.linkedMaterialStock ?? 0} {item.linkedMaterialUnit || 'pcs'})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-foreground">{money(item.unitPrice, currency)}</span>
                          <form action={deleteMinibarItemSetting}>
                            <input type="hidden" name="id" value={item.id} />
                            <button
                              type="submit"
                              disabled={readOnly}
                              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 font-bold text-[11px] px-2 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                            >
                              Remove
                            </button>
                          </form>
                        </div>
                      </div>
                      <details>
                        <summary className="cursor-pointer list-none text-[11px] font-bold text-primary hover:underline">
                          ✏️ Edit item / price
                        </summary>
                        <form action={updateMinibarItemSetting} className="mt-2 grid gap-2 sm:grid-cols-6 items-end">
                          <input type="hidden" name="id" value={item.id} />
                          <div className="sm:col-span-2">
                            <input name="itemName" required defaultValue={item.itemName} className={inputCls} />
                          </div>
                          <div>
                            <input name="unitPrice" type="number" min="0" step="0.01" required defaultValue={item.unitPrice} className={inputCls} />
                          </div>
                          <div className="sm:col-span-2">
                            <CustomDropdown
                              size="sm"
                              name="rawMaterialId"
                              defaultValue={item.rawMaterialId || ''}
                              options={[
                                { value: '', label: 'No Store SKU link' },
                                ...rawMaterials.map((m) => ({
                                  value: m.id,
                                  label: `${m.name} (${m.unit})`,
                                })),
                              ]}
                            />
                          </div>
                          <div>
                            <button type="submit" disabled={readOnly} className={`${btnGhostCls} w-full text-[11px]`}>
                              Save
                            </button>
                          </div>
                        </form>
                      </details>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 19. DYNAMIC PRICING & REVENUE MANAGEMENT (RMS) */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'pricing') && (
        <section id="settings-pricing" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">📈</span>
                <h2 className="text-lg font-bold text-foreground">Dynamic Pricing &amp; Revenue Management (RMS)</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Configure automated rule triggers for occupancy surge pricing, weekend premiums, and last-minute vacancy discounts.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Create Rule Form */}
            <form action={createDynamicPricingRuleSetting} className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Add Dynamic Pricing Rule</h3>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Rule Name *</label>
                <input
                  name="ruleName"
                  required
                  placeholder="e.g. Peak Occupancy Surge (+20%)"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Rule Type *</label>
                <CustomDropdown
                  name="ruleType"
                  defaultValue="OCCUPANCY_SURGE"
                  options={[
                    { value: 'OCCUPANCY_SURGE', label: 'Occupancy Surge (High Demand)' },
                    { value: 'WEEKEND_MULTIPLIER', label: 'Weekend Fri/Sat Premium' },
                    { value: 'LAST_MINUTE_DISCOUNT', label: 'Last-Minute Saver (Low Demand)' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Min Occupancy %</label>
                  <input
                    name="conditionMinOccupancy"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    placeholder="e.g. 75"
                    className={inputCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-foreground/80 mb-1">Max Occupancy %</label>
                  <input
                    name="conditionMaxOccupancy"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    placeholder="e.g. 40"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Price Multiplier *</label>
                <input
                  name="priceMultiplier"
                  type="number"
                  min="0.1"
                  max="5"
                  step="0.05"
                  required
                  defaultValue="1.15"
                  className={inputCls}
                />
                <span className="text-[10px] text-muted-foreground">1.15 = +15% price increase · 0.85 = 15% discount</span>
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                + Save Pricing Rule
              </button>
            </form>

            {/* Active Pricing Rules List */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="bg-muted/70 px-4 py-3 border-b border-border text-xs font-bold text-foreground">
                Configured Dynamic Tariff Rules ({dynamicPricingRules.length} rules)
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-border">
                {dynamicPricingRules.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">No dynamic pricing rules configured.</div>
                ) : (
                  dynamicPricingRules.map((r) => (
                    <div key={r.id} className="p-3.5 hover:bg-muted/30 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="font-semibold text-foreground">{r.ruleName}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {r.ruleType.replace('_', ' ')}
                            {r.conditionMinOccupancy != null && ` · Trigger when occupancy ≥ ${r.conditionMinOccupancy}%`}
                            {r.conditionMaxOccupancy != null && ` · Trigger when occupancy ≤ ${r.conditionMaxOccupancy}%`}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className={`px-2.5 py-1 rounded-full font-mono font-bold text-xs ${
                            r.priceMultiplier >= 1.0
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                          }`}>
                            {r.priceMultiplier}x Multiplier
                          </span>
                          <form action={deleteDynamicPricingRuleSetting}>
                            <input type="hidden" name="id" value={r.id} />
                            <button
                              type="submit"
                              disabled={readOnly}
                              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 font-bold text-[11px] px-2 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                            >
                              Delete
                            </button>
                          </form>
                        </div>
                      </div>
                      <details>
                        <summary className="cursor-pointer list-none text-[11px] font-bold text-primary hover:underline">
                          ✏️ Edit pricing rule
                        </summary>
                        <form action={updateDynamicPricingRuleSetting} className="mt-2 grid gap-2 sm:grid-cols-4 items-end">
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="isActive" value={r.isActive ? 'true' : 'false'} />
                          <div className="sm:col-span-2">
                            <input name="ruleName" required defaultValue={r.ruleName} className={inputCls} />
                          </div>
                          <div>
                            <input name="priceMultiplier" type="number" step="0.05" required defaultValue={r.priceMultiplier} className={inputCls} />
                          </div>
                          <div>
                            <button type="submit" disabled={readOnly} className={`${btnGhostCls} w-full text-[11px]`}>
                              Save
                            </button>
                          </div>
                        </form>
                      </details>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 20. HOUSEKEEPING TURNAROUND & INSPECTION */}
      {/* ========================================================================= */}
      {(tab === 'all' || tab === 'housekeeping') && (
        <section id="settings-housekeeping" className="space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl">🧹</span>
                <h2 className="text-lg font-bold text-foreground">Housekeeping Turnaround &amp; Inspection Console</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Log room turnaround inspections, maintenance work orders, and cleaning status transitions directly.
              </p>
            </div>
            <a
              href="/housekeeping"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-colors"
            >
              <span>Go to Housekeeping Live Board</span>
              <span>→</span>
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Quick Turnaround Log Form */}
            <form action={logHousekeepingTurnaroundSetting} className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/80">+ Log Room Turnaround</h3>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Select Room *</label>
                <CustomDropdown
                  name="roomId"
                  required
                  placeholder="Select a room..."
                  options={rooms.map((r) => ({
                    value: r.id,
                    label: `Room ${r.number} (Current: ${r.status})`,
                  }))}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Target Cleanliness Status *</label>
                <CustomDropdown
                  name="toStatus"
                  defaultValue="available"
                  options={[
                    { value: 'available', label: 'Ready / Inspected (Available)' },
                    { value: 'cleaning', label: 'Cleaning In Progress' },
                    { value: 'maintenance', label: 'Out of Order / Maintenance' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Attendant / Inspector Name</label>
                <input
                  name="attendantName"
                  placeholder="e.g. Ramesh Kumar (Supervisor)"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Inspection Notes</label>
                <input
                  name="inspectionNotes"
                  placeholder="e.g. Fresh linen laid, bath amenities replenished"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-foreground/80 mb-1">Maintenance Issue (If any)</label>
                <input
                  name="maintenanceIssue"
                  placeholder="e.g. Washroom exhaust fan noisy"
                  className={inputCls}
                />
              </div>

              <button type="submit" disabled={readOnly} className={btnCls}>
                Save Turnaround Status
              </button>
            </form>

            {/* Recent Turnaround Logs Table */}
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card overflow-hidden">
              <div className="bg-muted/70 px-4 py-3 border-b border-border text-xs font-bold text-foreground">
                Recent Room Inspections &amp; Turnaround History ({housekeepingLogs.length} events)
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-border">
                {housekeepingLogs.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">No housekeeping logs recorded yet.</div>
                ) : (
                  housekeepingLogs.map((log) => (
                    <div key={log.id} className="p-3.5 flex items-center justify-between hover:bg-muted/40 text-xs transition-colors">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground bg-muted border border-border px-2 py-0.5 rounded">Room {log.roomNumber}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400 capitalize">{log.toStatus}</span>
                          <span className="text-[10px] text-muted-foreground">by {log.attendantName}</span>
                        </div>
                        {log.inspectionNotes && <div className="text-[11px] text-muted-foreground">{log.inspectionNotes}</div>}
                        {log.maintenanceIssue && (
                          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                            <span>⚠️ Issue:</span>
                            <span>{log.maintenanceIssue}</span>
                          </div>
                        )}
                      </div>

                      <div className="text-[10px] text-muted-foreground text-right">
                        {new Date(log.loggedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Lost & Found Storage Lockers CRUD */}
          <div className="border-t border-border pt-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">🗄️ Lost &amp; Found Storage Lockers / Cabinets</h3>
                <p className="text-xs text-muted-foreground">Synced directly into the Lost &amp; Found Locker selector on the Housekeeping page.</p>
              </div>
              <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-xs font-semibold">
                {lostFoundLockersList.length} Lockers
              </span>
            </div>
            {(() => {
              const draft = newLookupInputs['lost_found_locker'] || { label: '', icon: '🗄️', description: '' };
              return (
                <div className="flex flex-wrap gap-2">
                  <input
                    value={draft.icon}
                    onChange={(e) => setNewLookupInputs({ ...newLookupInputs, lost_found_locker: { ...draft, icon: e.target.value } })}
                    className={`${inputCls} w-12 text-center`}
                  />
                  <input
                    value={draft.label}
                    onChange={(e) => setNewLookupInputs({ ...newLookupInputs, lost_found_locker: { ...draft, label: e.target.value } })}
                    placeholder="e.g. Executive Office Vault D"
                    className={`${inputCls} max-w-xs`}
                  />
                  <button
                    type="button"
                    disabled={readOnly || !draft.label.trim()}
                    onClick={async () => {
                      const res = await createPropertyLookupAction({
                        kind: 'lost_found_locker',
                        label: draft.label.trim(),
                        icon: draft.icon.trim() || '🗄️',
                      });
                      if (res.ok) {
                        setNewLookupInputs({ ...newLookupInputs, lost_found_locker: { label: '', icon: '🗄️', description: '' } });
                        setMsg({ type: 'ok', text: res.message || `Added locker "${draft.label}".` }, 'housekeeping');
                        router.refresh();
                      } else {
                        setMsg({ type: 'error', text: res.error || 'Failed to add locker.' }, 'housekeeping');
                      }
                    }}
                    className={btnCls}
                  >
                    + Add Locker
                  </button>
                </div>
              );
            })()}
            <div className="flex flex-wrap gap-2">
              {lostFoundLockersList.map((item) => (
                <div key={item.id} className="inline-flex items-center gap-2 rounded-xl border border-border bg-muted/20 px-3 py-1.5">
                  <span className="font-semibold text-foreground">{item.icon} {item.label}</span>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      setEditingLookup({
                        id: item.id,
                        kind: 'lost_found_locker',
                        label: item.label,
                        icon: item.icon || '🗄️',
                        description: item.description || '',
                      })
                    }
                    className="text-[10px] font-bold text-primary hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={async () => {
                      if (confirm(`Delete locker "${item.label}"?`)) {
                        const res = await deletePropertyLookupAction(item.id);
                        if (res.ok) {
                          setMsg({ type: 'ok', text: res.message || `Locker "${item.label}" removed.` }, 'housekeeping');
                          router.refresh();
                        } else {
                          setMsg({ type: 'error', text: res.error || 'Failed to delete locker.' }, 'housekeeping');
                        }
                      }
                    }}
                    className="text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>

      {/* Shared Transfer Items Before Delete Modal */}
      {transferModal && (
        <TransferDeleteModal
          isOpen={true}
          onClose={() => setTransferModal(null)}
          title={transferModal.title}
          entityName={transferModal.entityName}
          itemLabel={transferModal.itemLabel}
          targetLabel={transferModal.targetLabel}
          currentItems={transferModal.currentItems}
          targetOptions={transferModal.targetOptions}
          emptyMessage={transferModal.emptyMessage}
          confirmLabel={transferModal.confirmLabel}
          busy={transferBusy}
          error={transferErr}
          onConfirm={executeTransferDelete}
        />
      )}

      {/* Edit Expense Category Modal */}
      {editingExpenseCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Expense Category</h3>
              <button type="button" onClick={() => setEditingExpenseCat(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateCategoryAction(editingExpenseCat.id, {
                  name: editingExpenseCat.name,
                  icon: editingExpenseCat.icon,
                  glAccountCode: editingExpenseCat.glAccountCode,
                  description: editingExpenseCat.description,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: `Category "${editingExpenseCat.name}" updated.` }, 'expenses');
                  setEditingExpenseCat(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update category.' }, 'expenses');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block font-bold mb-1">Category Name *</label>
                  <input required value={editingExpenseCat.name} onChange={(e) => setEditingExpenseCat({ ...editingExpenseCat, name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Icon</label>
                  <input value={editingExpenseCat.icon} onChange={(e) => setEditingExpenseCat({ ...editingExpenseCat, icon: e.target.value })} className={`${inputCls} text-center`} />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">GL Expense Ledger Code</label>
                <CustomDropdown
                  size="sm"
                  value={editingExpenseCat.glAccountCode}
                  onChange={(val) => setEditingExpenseCat({ ...editingExpenseCat, glAccountCode: val })}
                  options={[
                    { value: '5010', label: '5010 · Kitchen Raw Materials & Groceries' },
                    { value: '5020', label: '5020 · GenSet Diesel & Property Utilities' },
                    { value: '5030', label: '5030 · Facility Repairs & Maintenance Spares' },
                    { value: '5040', label: '5040 · Staff Welfare & Employee Meals' },
                    { value: '5050', label: '5050 · Outsourced Linen & Laundry' },
                    { value: '5060', label: '5060 · Printing, Stationery & Key Sleeves' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Description</label>
                <input value={editingExpenseCat.description} onChange={(e) => setEditingExpenseCat({ ...editingExpenseCat, description: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingExpenseCat(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Category'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Approved Vendor Modal */}
      {editingVendor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Approved Vendor</h3>
              <button type="button" onClick={() => setEditingVendor(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateVendorSetting(editingVendor.id, {
                  name: editingVendor.name,
                  category: editingVendor.category,
                  contactPerson: editingVendor.contactPerson,
                  phone: editingVendor.phone,
                  gstin: editingVendor.gstin,
                  paymentTerms: editingVendor.paymentTerms,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: `Vendor "${editingVendor.name}" updated.` }, 'expenses');
                  setEditingVendor(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update vendor.' }, 'expenses');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Vendor / Trade Name *</label>
                <input required value={editingVendor.name} onChange={(e) => setEditingVendor({ ...editingVendor, name: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Category Tag</label>
                  <input value={editingVendor.category} onChange={(e) => setEditingVendor({ ...editingVendor, category: e.target.value })} className={inputCls} />
                </div>
                <div className="min-w-0">
                  <label className="block font-bold mb-1">Phone</label>
                  <input name="phone" type="tel" value={editingVendor.phone} onChange={(e) => setEditingVendor({ ...editingVendor, phone: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="block font-bold mb-1">Contact Person</label>
                  <input name="contactPerson" value={editingVendor.contactPerson} onChange={(e) => setEditingVendor({ ...editingVendor, contactPerson: e.target.value })} className={inputCls} />
                </div>
                <div className="min-w-0">
                  <label className="block font-bold mb-1">GSTIN</label>
                  <input name="gstin" maxLength={15} value={editingVendor.gstin} onChange={(e) => setEditingVendor({ ...editingVendor, gstin: e.target.value.toUpperCase() })} className={`${inputCls} font-mono uppercase`} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingVendor(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Vendor'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Inventory Category Modal */}
      {editingInventoryCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Store Category</h3>
              <button type="button" onClick={() => setEditingInventoryCat(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateInventoryCategoryAction(editingInventoryCat.id, {
                  name: editingInventoryCat.name,
                  icon: editingInventoryCat.icon,
                  description: editingInventoryCat.description,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: `Store category "${editingInventoryCat.name}" updated.` }, 'inventory');
                  setEditingInventoryCat(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update category.' }, 'inventory');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block font-bold mb-1">Category Name *</label>
                  <input required value={editingInventoryCat.name} onChange={(e) => setEditingInventoryCat({ ...editingInventoryCat, name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Icon</label>
                  <input value={editingInventoryCat.icon} onChange={(e) => setEditingInventoryCat({ ...editingInventoryCat, icon: e.target.value })} className={`${inputCls} text-center`} />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Description</label>
                <input value={editingInventoryCat.description} onChange={(e) => setEditingInventoryCat({ ...editingInventoryCat, description: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingInventoryCat(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Category'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Menu Category Modal */}
      {editingMenuCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Rename Kitchen Menu Category</h3>
              <button type="button" onClick={() => setEditingMenuCat(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateMenuCategoryAction(editingMenuCat.id, { name: editingMenuCat.name });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: `Menu category renamed to "${editingMenuCat.name}".` }, 'restaurant');
                  setEditingMenuCat(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to rename category.' }, 'restaurant');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Category Name *</label>
                <input required value={editingMenuCat.name} onChange={(e) => setEditingMenuCat({ ...editingMenuCat, name: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingMenuCat(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Category'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Dining Outlet Modal */}
      {editingOutlet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Restaurant Outlet</h3>
              <button type="button" onClick={() => setEditingOutlet(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateRestaurantOutletAction(editingOutlet.id, editingOutlet);
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: `Outlet "${editingOutlet.name}" updated.` }, 'restaurant');
                  setEditingOutlet(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update outlet.' }, 'restaurant');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Outlet Name *</label>
                  <input required value={editingOutlet.name} onChange={(e) => setEditingOutlet({ ...editingOutlet, name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Code *</label>
                  <input required value={editingOutlet.code} onChange={(e) => setEditingOutlet({ ...editingOutlet, code: e.target.value.toUpperCase() })} className={`${inputCls} font-mono uppercase`} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Type</label>
                  <CustomDropdown
                    size="sm"
                    value={editingOutlet.outletType}
                    onChange={(v) => setEditingOutlet({ ...editingOutlet, outletType: v })}
                    options={[
                      { value: 'dine_in', label: 'Full Service Dine-In' },
                      { value: 'bar', label: 'Bar & Lounge' },
                      { value: 'cafe', label: 'Cafe & Bakery' },
                      { value: 'room_service', label: 'In-Room Dining' },
                      { value: 'banquet', label: 'Banquet & Events' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Service Charge %</label>
                  <input type="number" step="0.5" min="0" max="30" value={editingOutlet.serviceChargePercent} onChange={(e) => setEditingOutlet({ ...editingOutlet, serviceChargePercent: Number(e.target.value) || 0 })} className={inputCls} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingOutlet(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Outlet'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move / Renumber Hotel Floor Modal */}
      {editingFloor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Move / Renumber Floor {editingFloor.fromFloor}</h3>
              <button type="button" onClick={() => setEditingFloor(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await transferRoomFloorAction(editingFloor.fromFloor, Number(editingFloor.toFloor));
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || 'Rooms transferred to new floor.' }, 'rooms');
                  setEditingFloor(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to move rooms.' }, 'rooms');
                }
              }}
              className="space-y-3"
            >
              <p className="text-muted-foreground">
                Moves all rooms currently on Floor {editingFloor.fromFloor} to the new floor number cleanly.
              </p>
              <div>
                <label className="block font-bold mb-1">Target Floor Number *</label>
                <input
                  type="number"
                  min="-5"
                  max="200"
                  required
                  value={editingFloor.toFloor}
                  onChange={(e) => setEditingFloor({ ...editingFloor, toFloor: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingFloor(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Moving…' : 'Move All Rooms'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Menu Dish Modal */}
      {editingDish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Menu Dish</h3>
              <button type="button" onClick={() => setEditingDish(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateMenuItemAction(editingDish.id, {
                  categoryId: editingDish.categoryId,
                  name: editingDish.name,
                  itemCode: editingDish.itemCode || undefined,
                  price: Number(editingDish.price),
                  foodType: editingDish.foodType,
                  description: editingDish.description,
                  kitchenStation: editingDish.kitchenStation,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || `Dish "${editingDish.name}" updated.` }, 'restaurant');
                  setEditingDish(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update dish.' }, 'restaurant');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1">Dish Name *</label>
                  <input required value={editingDish.name} onChange={(e) => setEditingDish({ ...editingDish, name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Item Code</label>
                  <input value={editingDish.itemCode} onChange={(e) => setEditingDish({ ...editingDish, itemCode: e.target.value })} className={`${inputCls} font-mono uppercase`} />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold mb-1">Category *</label>
                  <CustomDropdown
                    size="sm"
                    value={editingDish.categoryId}
                    onChange={(v) => setEditingDish({ ...editingDish, categoryId: v })}
                    options={localMenu.map((c) => ({ value: c.id, label: c.name }))}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tariff Price (₹) *</label>
                  <input type="number" step="0.01" min="1" required value={editingDish.price} onChange={(e) => setEditingDish({ ...editingDish, price: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Dietary Type</label>
                  <CustomDropdown
                    size="sm"
                    value={editingDish.foodType}
                    onChange={(v) => setEditingDish({ ...editingDish, foodType: v as 'veg' | 'non_veg' | 'egg' })}
                    options={[
                      { value: 'veg', label: 'Pure Veg' },
                      { value: 'non_veg', label: 'Non-Veg' },
                      { value: 'egg', label: 'Egg' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Kitchen Station</label>
                  <CustomDropdown
                    size="sm"
                    value={editingDish.kitchenStation}
                    onChange={(v) => setEditingDish({ ...editingDish, kitchenStation: v })}
                    options={localStations.map((st) => ({
                      value: st.code,
                      label: `${st.icon} ${st.name}`,
                    }))}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Description</label>
                  <input value={editingDish.description} onChange={(e) => setEditingDish({ ...editingDish, description: e.target.value })} placeholder="Ingredients or plating note" className={inputCls} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingDish(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Dish'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Dining Table Modal */}
      {editingTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Dining Table</h3>
              <button type="button" onClick={() => setEditingTable(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateRestaurantTableAction(editingTable.id, {
                  tableNumber: editingTable.tableNumber,
                  capacity: Number(editingTable.capacity) || 4,
                  section: editingTable.section,
                });
                setEditBusy(false);
                if (res.ok) {
                  setLocalTables((prev) =>
                    prev.map((tbl) =>
                      tbl.id === editingTable.id
                        ? {
                            ...tbl,
                            tableNumber: editingTable.tableNumber,
                            capacity: Number(editingTable.capacity) || tbl.capacity,
                            section: editingTable.section,
                          }
                        : tbl,
                    ),
                  );
                  setMsg({ type: 'ok', text: `Table "${editingTable.tableNumber}" updated.` }, 'restaurant');
                  setEditingTable(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update table.' }, 'restaurant');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Table Number *</label>
                  <input required value={editingTable.tableNumber} onChange={(e) => setEditingTable({ ...editingTable, tableNumber: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Covers / Seats *</label>
                  <input type="number" min="1" max="50" required value={editingTable.capacity} onChange={(e) => setEditingTable({ ...editingTable, capacity: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Floor Zone / Section *</label>
                <input required value={editingTable.section} onChange={(e) => setEditingTable({ ...editingTable, section: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingTable(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Table'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Common Expense Template Modal */}
      {editingCommonExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Common Expense Template</h3>
              <button type="button" onClick={() => setEditingCommonExpense(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateCommonExpenseAction(editingCommonExpense.id, {
                  name: editingCommonExpense.name,
                  categoryCode: editingCommonExpense.categoryCode,
                  defaultAmount: Number(editingCommonExpense.defaultAmount) || 0,
                  defaultVendorName: editingCommonExpense.defaultVendorName,
                  defaultPaymentMode: editingCommonExpense.defaultPaymentMode,
                  description: editingCommonExpense.description,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || `Template "${editingCommonExpense.name}" updated.` }, 'expenses');
                  setEditingCommonExpense(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update template.' }, 'expenses');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Template Name *</label>
                <input required value={editingCommonExpense.name} onChange={(e) => setEditingCommonExpense({ ...editingCommonExpense, name: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Expense Category *</label>
                  <CustomDropdown
                    size="sm"
                    value={editingCommonExpense.categoryCode}
                    onChange={(v) => setEditingCommonExpense({ ...editingCommonExpense, categoryCode: v })}
                    options={expenseCategories.map((c) => ({ value: c.code, label: `${c.icon} ${c.name}` }))}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Default Amount (₹)</label>
                  <input type="number" min="0" step="0.01" value={editingCommonExpense.defaultAmount} onChange={(e) => setEditingCommonExpense({ ...editingCommonExpense, defaultAmount: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Default Vendor</label>
                  <input value={editingCommonExpense.defaultVendorName} onChange={(e) => setEditingCommonExpense({ ...editingCommonExpense, defaultVendorName: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Disbursed Mode</label>
                  <CustomDropdown
                    size="sm"
                    value={editingCommonExpense.defaultPaymentMode}
                    onChange={(v) => setEditingCommonExpense({ ...editingCommonExpense, defaultPaymentMode: v })}
                    options={[
                      { value: 'CASH_DRAWER', label: 'Cash Drawer' },
                      { value: 'UPI', label: 'Business UPI' },
                      { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                      { value: 'PETTY_CARD', label: 'Petty Card' },
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Description</label>
                <input value={editingCommonExpense.description} onChange={(e) => setEditingCommonExpense({ ...editingCommonExpense, description: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingCommonExpense(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Template'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Kitchen Station Modal */}
      {editingStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Kitchen Station</h3>
              <button type="button" onClick={() => setEditingStation(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateKitchenStationAction(editingStation.id, {
                  name: editingStation.name,
                  icon: editingStation.icon,
                  printerName: editingStation.printerName,
                });
                setEditBusy(false);
                if (res.ok) {
                  setLocalStations((prev) =>
                    prev.map((s) =>
                      s.id === editingStation.id
                        ? { ...s, name: editingStation.name, icon: editingStation.icon, printerName: editingStation.printerName }
                        : s,
                    ),
                  );
                  setMsg({ type: 'ok', text: res.message || `Station "${editingStation.name}" updated.` }, 'restaurant');
                  setEditingStation(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update kitchen station.' }, 'restaurant');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block font-bold mb-1">Icon</label>
                  <input value={editingStation.icon} onChange={(e) => setEditingStation({ ...editingStation, icon: e.target.value })} className={`${inputCls} text-center`} />
                </div>
                <div className="col-span-3">
                  <label className="block font-bold mb-1">Station Name *</label>
                  <input required value={editingStation.name} onChange={(e) => setEditingStation({ ...editingStation, name: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">KOT Printer / IP (Optional)</label>
                <input value={editingStation.printerName} onChange={(e) => setEditingStation({ ...editingStation, printerName: e.target.value })} placeholder="e.g. Epson TM-T82 Tandoor" className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingStation(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Station'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit POS Terminal Modal */}
      {editingTerminal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit POS Terminal / QR Box</h3>
              <button type="button" onClick={() => setEditingTerminal(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (editingTerminal.ipAddress.trim()) {
                  const ipErr = validateIpv4(editingTerminal.ipAddress, false);
                  if (ipErr) {
                    setMsg({ type: 'error', text: ipErr }, 'payments');
                    return;
                  }
                }
                setEditBusy(true);
                const res = await updatePosTerminalAction(editingTerminal.id, {
                  name: editingTerminal.name,
                  provider: editingTerminal.provider,
                  connectionType: editingTerminal.connectionType,
                  terminalId: editingTerminal.terminalId || undefined,
                  merchantId: editingTerminal.merchantId || undefined,
                  ipAddress: editingTerminal.ipAddress || undefined,
                  port: editingTerminal.port ? Number(editingTerminal.port) : undefined,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: `POS Terminal "${editingTerminal.name}" updated.` }, 'payments');
                  setEditingTerminal(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update terminal.' }, 'payments');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Device Label *</label>
                <input required value={editingTerminal.name} onChange={(e) => setEditingTerminal({ ...editingTerminal, name: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Provider</label>
                  <CustomDropdown
                    size="sm"
                    value={editingTerminal.provider}
                    onChange={(v) => setEditingTerminal({ ...editingTerminal, provider: v })}
                    options={[
                      { value: 'pinelabs_plutus', label: 'Pine Labs Plutus' },
                      { value: 'paytm_edc', label: 'Paytm Smart EDC / Soundbox' },
                      { value: 'razorpay_pos', label: 'Razorpay POS / Dynamic QR' },
                      { value: 'phonepe_qr', label: 'PhonePe Business QR' },
                      { value: 'bharatpe_qr', label: 'BharatPe Soundbox' },
                      { value: 'cashfree_qr', label: 'Cashfree QR' },
                      { value: 'mswipe', label: 'Mswipe EDC' },
                      { value: 'innoviti', label: 'Innoviti EDC' },
                      { value: 'static_qr_box', label: 'Static Counter QR Box' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Terminal ID (TID)</label>
                  <input value={editingTerminal.terminalId} onChange={(e) => setEditingTerminal({ ...editingTerminal, terminalId: e.target.value })} className={`${inputCls} font-mono uppercase`} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Merchant ID (MID)</label>
                  <input value={editingTerminal.merchantId} onChange={(e) => setEditingTerminal({ ...editingTerminal, merchantId: e.target.value })} className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className="block font-bold mb-1">Local LAN IP</label>
                  <input
                    name="ipAddress"
                    data-error-managed="true"
                    aria-invalid={Boolean(editingTerminal.ipAddress.trim() && validateIpv4(editingTerminal.ipAddress, false))}
                    value={editingTerminal.ipAddress}
                    onChange={(e) => setEditingTerminal({ ...editingTerminal, ipAddress: e.target.value })}
                    placeholder="192.168.1.50"
                    className={`${inputCls} font-mono`}
                  />
                  <FieldError message={editingTerminal.ipAddress.trim() ? validateIpv4(editingTerminal.ipAddress, false) : null} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingTerminal(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Terminal'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Profile Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Staff Member</h3>
              <button type="button" onClick={() => setEditingStaff(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateStaffProfileSettingAction(editingStaff.id, {
                  fullName: editingStaff.fullName,
                  role: editingStaff.roles[0] || editingStaff.role,
                  roles: editingStaff.roles,
                  department: editingStaff.department,
                  shift: editingStaff.shift,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || `Updated "${editingStaff.fullName}".` }, 'staff');
                  setEditingStaff(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update staff member.' }, 'staff');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Full Name *</label>
                <input name="fullName" data-validate="person-name" required value={editingStaff.fullName} onChange={(e) => setEditingStaff({ ...editingStaff, fullName: e.target.value })} className={inputCls} />
              </div>
              <MultiRolePicker
                allowedRoles={
                  allowedStaffRoles && allowedStaffRoles.length > 0
                    ? allowedStaffRoles
                    : isOwner
                    ? [...ROLES]
                    : ROLES.filter((r) => !['owner', 'manager', 'accountant'].includes(r))
                }
                value={editingStaff.roles}
                onChange={(next) =>
                  setEditingStaff({ ...editingStaff, role: next[0], roles: next })
                }
                roleInputName=""
                rolesJsonInputName=""
                label="Assigned Roles (1 or Multiple)"
                compact
              />
              <div>
                <label className="block font-bold mb-1">Department</label>
                <CustomDropdown
                  size="sm"
                  value={editingStaff.department}
                  onChange={(v) => setEditingStaff({ ...editingStaff, department: v })}
                  options={(departmentsList.length > 0
                    ? departmentsList
                    : [
                        { label: 'Front Office', icon: '🛎️' },
                        { label: 'Housekeeping', icon: '🧹' },
                        { label: 'F&B Service', icon: '🍽️' },
                        { label: 'Kitchen / Culinary', icon: '🍳' },
                        { label: 'Accounts & Finance', icon: '📊' },
                        { label: 'Maintenance & Engineering', icon: '🔧' },
                        { label: 'Management', icon: '👔' },
                      ]
                  ).map((d: any) => ({ value: d.label, label: `${d.icon || '🏢'} ${d.label}` }))}
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Shift</label>
                <CustomDropdown
                  size="sm"
                  value={editingStaff.shift}
                  onChange={(v) => setEditingStaff({ ...editingStaff, shift: v })}
                  options={(shiftsList.length > 0
                    ? shiftsList
                    : [
                        { label: 'Morning Shift (07:00 - 15:00)', icon: '🌅' },
                        { label: 'Evening Shift (15:00 - 23:00)', icon: '🌆' },
                        { label: 'Night Shift (23:00 - 07:00)', icon: '🌙' },
                        { label: 'General Shift (10:00 - 19:00)', icon: '☀️' },
                      ]
                  ).map((s: any) => ({ value: s.label, label: `${s.icon || '⏰'} ${s.label}` }))}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingStaff(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Staff'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Banquet Catering Package Modal */}
      {editingPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Banquet Catering Package</h3>
              <button type="button" onClick={() => setEditingPkg(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updateBanquetPackageAction(editingPkg.id, {
                  name: editingPkg.name,
                  defaultRate: Number(editingPkg.defaultRate) || 0,
                  description: editingPkg.description,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || `Package "${editingPkg.name}" updated.` }, 'banquets');
                  setEditingPkg(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update package.' }, 'banquets');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Package Name *</label>
                <input required value={editingPkg.name} onChange={(e) => setEditingPkg({ ...editingPkg, name: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block font-bold mb-1">Default Price per Plate (₹) *</label>
                <input type="number" min="0" step="10" required value={editingPkg.defaultRate} onChange={(e) => setEditingPkg({ ...editingPkg, defaultRate: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block font-bold mb-1">Courses / Inclusions</label>
                <input value={editingPkg.description} onChange={(e) => setEditingPkg({ ...editingPkg, description: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingPkg(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Package'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Ancillary Service Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Guest Service Rate Card</h3>
              <button type="button" onClick={() => setEditingService(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (editingService.sacCode.trim()) {
                  const sacErr = validateSacCode(editingService.sacCode, false);
                  if (sacErr) {
                    setMsg({ type: 'error', text: sacErr }, 'payments');
                    return;
                  }
                }
                setEditBusy(true);
                const res = await updateAncillaryServiceAction(editingService.id, {
                  name: editingService.name.trim(),
                  categoryCode: editingService.categoryCode,
                  sacCode: editingService.sacCode.trim() || '996311',
                  gstRate: Number(editingService.gstRate) || 0,
                  defaultPrice: Number(editingService.defaultPrice) || 0,
                  description: editingService.description.trim() || undefined,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || `Updated "${editingService.name}".` }, 'payments');
                  setEditingService(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update service.' }, 'payments');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-bold mb-1">Service Name *</label>
                <input required value={editingService.name} onChange={(e) => setEditingService({ ...editingService, name: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Category</label>
                  <CustomDropdown
                    size="sm"
                    value={editingService.categoryCode}
                    onChange={(v) => setEditingService({ ...editingService, categoryCode: v })}
                    options={[
                      { value: 'EXTRA_BED', label: 'Extra Bed' },
                      { value: 'LAUNDRY', label: 'Laundry' },
                      { value: 'SPA', label: 'Spa & Wellness' },
                      { value: 'TRANSPORT', label: 'Cab / Pickup' },
                      { value: 'MINIBAR', label: 'Minibar' },
                      { value: 'MISC', label: 'Misc Charge' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Default Rate (₹) *</label>
                  <input type="number" min="0" step="1" required value={editingService.defaultPrice} onChange={(e) => setEditingService({ ...editingService, defaultPrice: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">GST %</label>
                  <CustomDropdown
                    size="sm"
                    value={editingService.gstRate}
                    onChange={(v) => setEditingService({ ...editingService, gstRate: v })}
                    options={[
                      { value: '0', label: '0% (Exempt)' },
                      { value: '5', label: '5% GST' },
                      { value: '12', label: '12% GST' },
                      { value: '18', label: '18% GST' },
                      { value: '28', label: '28% GST' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">SAC / HSN</label>
                  <input
                    data-error-managed="true"
                    aria-invalid={Boolean(editingService.sacCode.trim() && validateSacCode(editingService.sacCode, false))}
                    value={editingService.sacCode}
                    onChange={(e) => setEditingService({ ...editingService, sacCode: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                  <FieldError message={editingService.sacCode.trim() ? validateSacCode(editingService.sacCode, false) : null} />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Description</label>
                <input value={editingService.description} onChange={(e) => setEditingService({ ...editingService, description: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingService(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Service'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Property Lookup Modal (Departments / Shifts / Storage Locations / Units / Lockers / Guest Requests) */}
      {editingLookup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground">✏️ Edit Master List Item</h3>
              <button type="button" onClick={() => setEditingLookup(null)} className="text-muted-foreground hover:text-foreground font-bold cursor-pointer">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditBusy(true);
                const res = await updatePropertyLookupAction(editingLookup.id, {
                  label: editingLookup.label.trim(),
                  icon: editingLookup.icon.trim() || undefined,
                  description: editingLookup.description.trim() || undefined,
                });
                setEditBusy(false);
                if (res.ok) {
                  setMsg({ type: 'ok', text: res.message || `Updated "${editingLookup.label}".` }, tab !== 'all' ? tab : 'property');
                  setEditingLookup(null);
                  router.refresh();
                } else {
                  setMsg({ type: 'error', text: res.error || 'Failed to update item.' }, tab !== 'all' ? tab : 'property');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block font-bold mb-1">Icon</label>
                  <input value={editingLookup.icon} onChange={(e) => setEditingLookup({ ...editingLookup, icon: e.target.value })} className={`${inputCls} text-center`} />
                </div>
                <div className="col-span-3">
                  <label className="block font-bold mb-1">Label *</label>
                  <input required value={editingLookup.label} onChange={(e) => setEditingLookup({ ...editingLookup, label: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Description / Subtitle (Optional)</label>
                <input value={editingLookup.description} onChange={(e) => setEditingLookup({ ...editingLookup, description: e.target.value })} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button type="button" onClick={() => setEditingLookup(null)} className={btnGhostCls}>Cancel</button>
                <button type="submit" disabled={editBusy} className={btnCls}>{editBusy ? 'Saving…' : 'Save Item'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

    {typeof document !== 'undefined' &&
      toast &&
      createPortal(
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 top-5 z-[9999] flex justify-center px-3 pointer-events-none"
        >
          <div
            onMouseEnter={() => {
              isToastPausedRef.current = true;
            }}
            onMouseLeave={() => {
              isToastPausedRef.current = false;
            }}
            className={`pointer-events-auto w-full max-w-lg overflow-hidden rounded-2xl border shadow-[0_20px_50px_-12px_rgba(0,0,0,0.28)] backdrop-blur-xl animate-in fade-in slide-in-from-top-4 duration-200 ${
              toast.type === 'ok'
                ? 'border-emerald-300/90 bg-white/95 text-slate-900 ring-1 ring-emerald-500/20 dark:border-emerald-500/40 dark:bg-[#141418]/95 dark:text-white dark:ring-emerald-400/20'
                : 'border-rose-300/90 bg-white/95 text-rose-950 ring-1 ring-rose-500/20 dark:border-rose-500/40 dark:bg-[#1a1114]/95 dark:text-rose-100 dark:ring-rose-400/20'
            }`}
          >
            <div className="flex items-start gap-3.5 p-4">
              <span
                className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-black shadow-2xs ${
                  toast.type === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/25 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-600 ring-1 ring-rose-500/25 dark:bg-rose-500/20 dark:text-rose-300'
                }`}
              >
                {toast.type === 'ok' ? '✓' : '⚠️'}
              </span>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider ${
                      toast.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {toast.type === 'ok' ? 'Saved & Synced' : 'Action Error'}
                  </span>
                  <span className="text-[10px] font-medium text-muted-foreground tabular-nums">
                    Auto-hides in {Math.max(1, Math.ceil((toastProgress / 100) * 3))}s
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-bold leading-snug text-foreground">{toast.text}</p>
                {toast.type === 'ok' && toast.href && (
                  <div className="pt-0.5 flex flex-wrap items-center gap-2">
                    <Link
                      href={toast.href}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-90 transition-opacity"
                    >
                      <span>{toast.linkLabel || 'Open Page'}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Close popup notification"
                className="rounded-xl p-1.5 text-xs font-bold text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 w-full bg-muted/40">
              <div
                className={`h-full transition-[width] duration-75 ease-linear ${
                  toast.type === 'ok' ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
                style={{ width: `${toastProgress}%` }}
              />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}
