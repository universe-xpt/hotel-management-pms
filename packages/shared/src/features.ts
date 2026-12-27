/**
 * Single list of feature keys used by guards (API) and gates (web).
 * The same keys are seeded into the `features` table (db/migrations/003_seed_catalog.sql).
 * Which plan gets which feature lives in the DB, not here, so plans can change without a deploy.
 */
export const FEATURES = {
  CORE_USERS: 'core.users',
  CORE_CUSTOM_FIELDS: 'core.custom_fields',
  CORE_API_ACCESS: 'core.api_access',
  CORE_AUDIT_EXPORT: 'core.audit_export',
  CORE_SSO: 'core.sso',
  HOTEL_ROOMS: 'hotel.rooms',
  HOTEL_RESERVATIONS: 'hotel.reservations',
  HOTEL_HOUSEKEEPING: 'hotel.housekeeping',
  HOTEL_BILLING: 'hotel.billing',
  HOTEL_NIGHT_AUDIT: 'hotel.night_audit',
  HOTEL_COMPLIANCE: 'hotel.compliance',
  HOTEL_TAPE_CHART: 'hotel.tape_chart',
  HOTEL_REPORTS_BASIC: 'hotel.reports_basic',
  HOTEL_REPORTS_ADVANCED: 'hotel.reports_advanced',
  HOTEL_POS: 'hotel.pos',
  HOTEL_CHANNEL_MANAGER: 'hotel.channel_manager',
  HOTEL_CORPORATE_LEDGER: 'hotel.corporate_ledger',
  HOTEL_CRS: 'hotel.crs',
  HOTEL_KEYCARDS: 'hotel.keycards',
  HOTEL_LOYALTY: 'hotel.loyalty',
  HOTEL_RESTAURANT_POS: 'hotel.restaurant.pos',
  HOTEL_INVENTORY: 'hotel.inventory',
  HOTEL_RECIPES_BOM: 'hotel.recipes_bom',
  HOTEL_ACCOUNTING_GL: 'hotel.accounting_gl',
  HOTEL_DYNAMIC_PRICING: 'hotel.dynamic_pricing',
  HOTEL_BANQUETS: 'hotel.banquets',
  HOTEL_EXPENSES: 'hotel.expenses',
  HOTEL_MINIBAR: 'hotel.minibar',
} as const;

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES];

export const PLAN_KEYS = ['starter', 'growth', 'enterprise', 'basic', 'plus', 'premium'] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export interface PlanTierConfig {
  key: PlanKey;
  name: string;
  tagline: string;
  targetSegment: string;
  monthlyPriceInr: number;
  maxRooms: number | null;
  maxStaff: number | null;
  badge?: string;
  features: readonly FeatureKey[];
  highlights: readonly string[];
}

export const HOSPITALITY_PLAN_TIERS: readonly PlanTierConfig[] = [
  {
    key: 'starter',
    name: 'Starter (Homestay & Small Hotel)',
    tagline: 'Streamlined operations for boutique homestays, bed & breakfasts, and budget hotels.',
    targetSegment: 'Homestays, B&Bs, Heritage Villas, Guesthouses (1 - 25 rooms)',
    monthlyPriceInr: 1499,
    maxRooms: 25,
    maxStaff: 3,
    features: [
      FEATURES.HOTEL_ROOMS,
      FEATURES.HOTEL_RESERVATIONS,
      FEATURES.HOTEL_TAPE_CHART,
      FEATURES.HOTEL_BILLING,
      FEATURES.HOTEL_COMPLIANCE,
      FEATURES.CORE_USERS,
    ],
    highlights: [
      'Visual Room Calendar Grid (Multi-day timeline view)',
      'Direct Walk-in & Phone Hourly/Day Stays',
      'Instant Cashiering (NPCI Dynamic UPI QR, Cash & Card receipts)',
      'Commission-Free Direct Guest Booking Engine (/book)',
      'Statutory Daily Police Station Beat Report & BoI Form C',
      'Client-Side Aadhaar Masking & UIDAI ID Redaction Canvas',
    ],
  },
  {
    key: 'growth',
    name: 'Growth (Mid-Scale & Resort)',
    tagline: 'Full-cycle operations with restaurant POS, inventory, housekeeping & automated night audit.',
    targetSegment: 'Business Hotels, Heritage Havelis, Boutique Resorts (25 - 80 rooms)',
    monthlyPriceInr: 3799,
    maxRooms: 80,
    maxStaff: 15,
    badge: 'Most Popular',
    features: [
      FEATURES.HOTEL_ROOMS,
      FEATURES.HOTEL_RESERVATIONS,
      FEATURES.HOTEL_TAPE_CHART,
      FEATURES.HOTEL_BILLING,
      FEATURES.HOTEL_COMPLIANCE,
      FEATURES.CORE_USERS,
      FEATURES.HOTEL_HOUSEKEEPING,
      FEATURES.HOTEL_NIGHT_AUDIT,
      FEATURES.HOTEL_REPORTS_BASIC,
      FEATURES.HOTEL_RESTAURANT_POS,
      FEATURES.HOTEL_INVENTORY,
      FEATURES.HOTEL_EXPENSES,
      FEATURES.HOTEL_BANQUETS,
      FEATURES.HOTEL_MINIBAR,
      FEATURES.CORE_CUSTOM_FIELDS,
    ],
    highlights: [
      'Everything in Starter, plus:',
      'Aura Dine F&B Restaurant POS with Multi-Round KOTs & KDS',
      'Mobile-Ready Housekeeping Attendant Hub (1-Tap Turnaround)',
      'In-Room Minibar Billing Directly to Guest Folio',
      'Stores & Kitchen Raw Material Inventory with GRN Stock-In',
      'Front Desk Petty Cash Drawer & Approved Vendor Registry',
      'Banquet Halls & Event Space Scheduling with Billing',
      'Daily Automated 02:00 AM Night Audit & Business Date Rollover',
      'EDC POS Card Machine Integration (Pine Labs, Paytm, Innoviti)',
    ],
  },
  {
    key: 'enterprise',
    name: 'Enterprise Chain (Luxury & Multi-Property Edition)',
    tagline: 'Multi-property governance, double-entry GL accounting, recipe BOM depletion & 2-way OTAs.',
    targetSegment: 'Luxury Hotel Chains, 5-Star Palace Properties & Premium Resorts',
    monthlyPriceInr: 8999,
    maxRooms: null,
    maxStaff: null,
    badge: 'Multi-Property Grade',
    features: [
      FEATURES.HOTEL_ROOMS,
      FEATURES.HOTEL_RESERVATIONS,
      FEATURES.HOTEL_TAPE_CHART,
      FEATURES.HOTEL_BILLING,
      FEATURES.HOTEL_COMPLIANCE,
      FEATURES.CORE_USERS,
      FEATURES.HOTEL_HOUSEKEEPING,
      FEATURES.HOTEL_NIGHT_AUDIT,
      FEATURES.HOTEL_REPORTS_BASIC,
      FEATURES.HOTEL_REPORTS_ADVANCED,
      FEATURES.HOTEL_RESTAURANT_POS,
      FEATURES.HOTEL_INVENTORY,
      FEATURES.HOTEL_EXPENSES,
      FEATURES.HOTEL_BANQUETS,
      FEATURES.HOTEL_MINIBAR,
      FEATURES.HOTEL_RECIPES_BOM,
      FEATURES.HOTEL_ACCOUNTING_GL,
      FEATURES.HOTEL_DYNAMIC_PRICING,
      FEATURES.HOTEL_CHANNEL_MANAGER,
      FEATURES.HOTEL_KEYCARDS,
      FEATURES.HOTEL_CORPORATE_LEDGER,
      FEATURES.HOTEL_CRS,
      FEATURES.HOTEL_LOYALTY,
      FEATURES.HOTEL_POS,
      FEATURES.CORE_CUSTOM_FIELDS,
      FEATURES.CORE_SSO,
      FEATURES.CORE_AUDIT_EXPORT,
      FEATURES.CORE_API_ACCESS,
    ],
    highlights: [
      'Everything in Growth, plus:',
      'Double-Entry General Ledger with Live Trial Balance, P&L & Balance Sheet',
      'Recipe Bill of Materials (BOM) with Automated Kitchen Depletion & Live Margins',
      'Dynamic Pricing Rules Engine (RMS) with Occupancy Surge Multipliers',
      'Two-Way OTA Channel Manager (MakeMyTrip, Booking.com, Agoda, Expedia)',
      'W3C Web Serial RFID Keycard Encoder Hardware Integration (MIFARE 1K)',
      'Corporate City Ledger & B2B Accounts Receivable (30/60/90 Day Aging)',
      'Multi-Property Portfolio Governance & Instant Switching (/super-admin)',
      'Unlimited Rooms, Unlimited Staff Logins, Priority 24/7 SLA',
    ],
  },
];

export const ROLES = [
  'owner',
  'manager',
  'accountant',
  'night_auditor',
  'frontdesk',
  'fb_captain',
  'kitchen',
  'storekeeper',
  'banquet_sales',
  'housekeeping',
  'maintenance',
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Property Owner',
  manager: 'General Manager',
  accountant: 'Accountant & Finance',
  night_auditor: 'Night Auditor',
  frontdesk: 'Front Desk / Reception',
  fb_captain: 'F&B Captain / Restaurant',
  kitchen: 'Executive Chef / Kitchen',
  storekeeper: 'Storekeeper / Purchase',
  banquet_sales: 'Banquets & Events Sales',
  housekeeping: 'Housekeeping',
  maintenance: 'Engineering & Maintenance',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: 'Full ownership over P&L, General Ledger, bank UPI/POS keys, subscriptions & staff roles.',
  manager: 'Runs daily operations, tariffs, Night Audit, channels & departmental staff (no P&L or billing keys).',
  accountant: 'Full access to Finance & Bookkeeping, General Ledger, GST/Tally exports, City Ledger & bank drops.',
  night_auditor: 'Executes daily closing (Night Audit), Flash Reports, and night-shift front desk & folio settlement.',
  frontdesk: 'Handles Room Calendar, check-ins/check-outs, guest KYC/Form C, billing, petty cash drawer & dining.',
  fb_captain: 'Operates Restaurant POS, handheld Captain KOT ordering, dining billing & post-to-room charges.',
  kitchen: 'Manages Kitchen Display (KDS) KOT preparation, Out-of-Stock toggles, recipe BOMs & kitchen wastage.',
  storekeeper: 'Controls Stores Inventory, Purchase Orders, GRN receiving, vendor ledger & daily reorder sheets.',
  banquet_sales: 'Manages Banquets & Wedding Lawns, BEOs, Corporate City Ledger B2B clients & Guest Loyalty offers.',
  housekeeping: 'Updates room cleaning readiness, guest QR service requests, minibar refills & Lost & Found.',
  maintenance: 'Handles Out-of-Order rooms, engineering defect logs, and repair turnaround clearance.',
};

/** Stable action keys shared by API authorization and UI affordance checks. */
export const PERMISSIONS = {
  STAFF_READ: 'staff.read',
  STAFF_INVITE: 'staff.invite',
  STAFF_ASSIGN_ROLE: 'staff.role.assign',
  STAFF_DEACTIVATE: 'staff.deactivate',
  PROPERTY_CREATE: 'property.create',
  ROOM_READ: 'rooms.read',
  ROOM_CONFIGURATION_WRITE: 'rooms.configuration.write',
  ROOM_STATUS_UPDATE: 'rooms.status.update',
  ROOM_MAINTENANCE_MANAGE: 'rooms.maintenance.manage',
  GUEST_READ: 'guests.read',
  GUEST_WRITE: 'guests.write',
  GUEST_DOCUMENT_METADATA_READ: 'guests.documents.metadata.read',
  GUEST_DOCUMENT_WRITE: 'guests.documents.write',
  GUEST_DOCUMENT_IMAGE_READ: 'guests.documents.image.read',
  GUEST_IDENTITY_DECRYPT: 'guests.identity.decrypt',
  RESERVATION_READ: 'reservations.read',
  RESERVATION_WRITE: 'reservations.write',
  RESERVATION_PRICE_OVERRIDE: 'reservations.price.override',
  BILLING_READ: 'billing.read',
  BILLING_CHARGE_POST: 'billing.charge.post',
  BILLING_PAYMENT_COLLECT: 'billing.payment.collect',
  BILLING_INVOICE_ISSUE: 'billing.invoice.issue',
  BILLING_REFUND: 'billing.refund',
  NIGHT_AUDIT_EXECUTE: 'night_audit.execute',
  FORM_C_MANAGE: 'form_c.manage',
  POLICE_REPORT_EXPORT: 'police_report.export',
  CORPORATE_ACCOUNT_MANAGE: 'corporate_account.manage',
  REPORTS_READ: 'reports.read',
  CUSTOM_FIELDS_WRITE: 'custom_fields.write',
  PROPERTY_BANKING_MANAGE: 'property.banking.manage',
  POS_TERMINAL_MANAGE: 'pos.terminal.manage',
  RESTAURANT_VIEW: 'restaurant.view',
  RESTAURANT_ORDER: 'restaurant.order',
  RESTAURANT_MANAGE: 'restaurant.manage',
  RESTAURANT_SETTLE: 'restaurant.settle',
  INVENTORY_VIEW: 'inventory.view',
  INVENTORY_MANAGE: 'inventory.manage',
  MARKETING_VIEW: 'marketing.view',
  MARKETING_MANAGE: 'marketing.manage',
  KEYCARD_MANAGE: 'keycard.manage',
  EXPENSES_VIEW: 'expenses.view',
  EXPENSES_MANAGE: 'expenses.manage',
  BANQUET_VIEW: 'banquet.view',
  BANQUET_MANAGE: 'banquet.manage',
  ACCOUNTING_READ: 'accounting.read',
  ACCOUNTING_MANAGE: 'accounting.manage',
  CASH_DEPOSIT_APPROVE: 'cash_deposit.approve',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: Object.values(PERMISSIONS),
  manager: [
    PERMISSIONS.STAFF_READ, PERMISSIONS.STAFF_INVITE, PERMISSIONS.STAFF_ASSIGN_ROLE, PERMISSIONS.STAFF_DEACTIVATE,
    PERMISSIONS.ROOM_READ, PERMISSIONS.ROOM_CONFIGURATION_WRITE, PERMISSIONS.ROOM_STATUS_UPDATE, PERMISSIONS.ROOM_MAINTENANCE_MANAGE,
    PERMISSIONS.GUEST_READ, PERMISSIONS.GUEST_WRITE, PERMISSIONS.GUEST_DOCUMENT_METADATA_READ, PERMISSIONS.GUEST_DOCUMENT_WRITE,
    PERMISSIONS.GUEST_DOCUMENT_IMAGE_READ, PERMISSIONS.GUEST_IDENTITY_DECRYPT, PERMISSIONS.RESERVATION_READ, PERMISSIONS.RESERVATION_WRITE,
    PERMISSIONS.RESERVATION_PRICE_OVERRIDE, PERMISSIONS.BILLING_READ, PERMISSIONS.BILLING_CHARGE_POST, PERMISSIONS.BILLING_PAYMENT_COLLECT,
    PERMISSIONS.BILLING_INVOICE_ISSUE, PERMISSIONS.BILLING_REFUND, PERMISSIONS.NIGHT_AUDIT_EXECUTE, PERMISSIONS.FORM_C_MANAGE,
    PERMISSIONS.POLICE_REPORT_EXPORT, PERMISSIONS.CORPORATE_ACCOUNT_MANAGE, PERMISSIONS.REPORTS_READ,
    PERMISSIONS.CUSTOM_FIELDS_WRITE,
    PERMISSIONS.POS_TERMINAL_MANAGE,
    PERMISSIONS.RESTAURANT_VIEW, PERMISSIONS.RESTAURANT_ORDER, PERMISSIONS.RESTAURANT_MANAGE, PERMISSIONS.RESTAURANT_SETTLE,
    PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.MARKETING_VIEW, PERMISSIONS.MARKETING_MANAGE,
    PERMISSIONS.KEYCARD_MANAGE,
    PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.BANQUET_VIEW, PERMISSIONS.BANQUET_MANAGE,
    PERMISSIONS.CASH_DEPOSIT_APPROVE,
  ],
  accountant: [
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.RESERVATION_READ,
    PERMISSIONS.GUEST_READ,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.BILLING_INVOICE_ISSUE,
    PERMISSIONS.BILLING_REFUND,
    PERMISSIONS.CORPORATE_ACCOUNT_MANAGE,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.EXPENSES_VIEW,
    PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.BANQUET_VIEW,
    PERMISSIONS.ACCOUNTING_READ,
    PERMISSIONS.ACCOUNTING_MANAGE,
    PERMISSIONS.CASH_DEPOSIT_APPROVE,
  ],
  night_auditor: [
    PERMISSIONS.ROOM_READ, PERMISSIONS.ROOM_STATUS_UPDATE,
    PERMISSIONS.GUEST_READ, PERMISSIONS.GUEST_WRITE, PERMISSIONS.GUEST_DOCUMENT_METADATA_READ,
    PERMISSIONS.RESERVATION_READ, PERMISSIONS.RESERVATION_WRITE,
    PERMISSIONS.BILLING_READ, PERMISSIONS.BILLING_CHARGE_POST, PERMISSIONS.BILLING_PAYMENT_COLLECT,
    PERMISSIONS.BILLING_INVOICE_ISSUE,
    PERMISSIONS.NIGHT_AUDIT_EXECUTE,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.FORM_C_MANAGE, PERMISSIONS.POLICE_REPORT_EXPORT,
    PERMISSIONS.RESTAURANT_VIEW, PERMISSIONS.RESTAURANT_ORDER, PERMISSIONS.RESTAURANT_SETTLE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.KEYCARD_MANAGE,
    PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.BANQUET_VIEW,
  ],
  frontdesk: [
    PERMISSIONS.ROOM_READ, PERMISSIONS.ROOM_STATUS_UPDATE, PERMISSIONS.GUEST_READ, PERMISSIONS.GUEST_WRITE,
    PERMISSIONS.GUEST_DOCUMENT_METADATA_READ, PERMISSIONS.GUEST_DOCUMENT_WRITE, PERMISSIONS.GUEST_IDENTITY_DECRYPT,
    PERMISSIONS.RESERVATION_READ, PERMISSIONS.RESERVATION_WRITE,
    PERMISSIONS.BILLING_READ, PERMISSIONS.BILLING_CHARGE_POST, PERMISSIONS.BILLING_PAYMENT_COLLECT, PERMISSIONS.BILLING_INVOICE_ISSUE,
    PERMISSIONS.FORM_C_MANAGE, PERMISSIONS.POLICE_REPORT_EXPORT,
    PERMISSIONS.RESTAURANT_VIEW, PERMISSIONS.RESTAURANT_ORDER, PERMISSIONS.RESTAURANT_SETTLE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.MARKETING_VIEW,
    PERMISSIONS.KEYCARD_MANAGE,
    PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.BANQUET_VIEW, PERMISSIONS.BANQUET_MANAGE,
  ],
  fb_captain: [
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.RESERVATION_READ,
    PERMISSIONS.RESTAURANT_VIEW,
    PERMISSIONS.RESTAURANT_ORDER,
    PERMISSIONS.RESTAURANT_MANAGE,
    PERMISSIONS.RESTAURANT_SETTLE,
    PERMISSIONS.INVENTORY_VIEW,
  ],
  kitchen: [
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.RESTAURANT_VIEW,
    PERMISSIONS.RESTAURANT_ORDER,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_MANAGE,
  ],
  storekeeper: [
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.RESTAURANT_VIEW,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.EXPENSES_VIEW,
    PERMISSIONS.EXPENSES_MANAGE,
  ],
  banquet_sales: [
    PERMISSIONS.ROOM_READ,
    PERMISSIONS.RESERVATION_READ,
    PERMISSIONS.BANQUET_VIEW,
    PERMISSIONS.BANQUET_MANAGE,
    PERMISSIONS.CORPORATE_ACCOUNT_MANAGE,
    PERMISSIONS.MARKETING_VIEW,
    PERMISSIONS.MARKETING_MANAGE,
    PERMISSIONS.INVENTORY_VIEW,
  ],
  housekeeping: [PERMISSIONS.ROOM_READ, PERMISSIONS.ROOM_STATUS_UPDATE, PERMISSIONS.KEYCARD_MANAGE],
  maintenance: [PERMISSIONS.ROOM_READ, PERMISSIONS.ROOM_STATUS_UPDATE, PERMISSIONS.ROOM_MAINTENANCE_MANAGE],
};

export interface StaffRolePreset {
  id: string;
  label: string;
  badge: string;
  description: string;
  roles: readonly Role[];
}

export const STAFF_ROLE_PRESETS: readonly StaffRolePreset[] = [
  {
    id: 'small_hotel_all_rounder',
    label: '🏨 Small Hotel All-Rounder',
    badge: '6 Roles',
    description: 'Ideal for 5–25 room hotels: Front Desk + Night Audit + Dining + Store Stock + Housekeeping + Maintenance (excludes Owner P&L & Bank Keys).',
    roles: ['frontdesk', 'night_auditor', 'fb_captain', 'storekeeper', 'housekeeping', 'maintenance'],
  },
  {
    id: 'frontdesk_dining_audit',
    label: '🛎️ Reception + Dining + Night Audit',
    badge: '3 Roles',
    description: 'Common mid-size desk setup: Room Check-in/Folios, Restaurant POS & Daily Night Audit.',
    roles: ['frontdesk', 'night_auditor', 'fb_captain'],
  },
  {
    id: 'fnb_kitchen_stores',
    label: '🍽️ F&B + Kitchen + Stores Combo',
    badge: '3 Roles',
    description: 'Restaurant & F&B Lead who also updates Kitchen KOTs, Recipe BOMs & Store Inventory.',
    roles: ['fb_captain', 'kitchen', 'storekeeper'],
  },
  {
    id: 'housekeeping_maintenance',
    label: '🧹 Housekeeping + Maintenance',
    badge: '2 Roles',
    description: 'Handles room cleaning readiness plus reporting/clearing Out-of-Order repair blocks.',
    roles: ['housekeeping', 'maintenance'],
  },
  {
    id: 'banquets_finance',
    label: '💼 Banquets Sales + Accounts',
    badge: '2 Roles',
    description: 'Manages weddings/events, corporate city ledger, GST billing & bookkeeping reconciliation.',
    roles: ['banquet_sales', 'accountant'],
  },
];

export function normalizeRolesList(primaryRole?: Role | string | null, rolesList?: readonly (Role | string)[] | null): Role[] {
  const validSet = new Set<string>(ROLES);
  const out: Role[] = [];
  const pushValid = (r?: Role | string | null) => {
    if (!r) return;
    if (validSet.has(r) && !out.includes(r as Role)) {
      out.push(r as Role);
    }
  };
  pushValid(primaryRole);
  if (Array.isArray(rolesList)) {
    for (const r of rolesList) pushValid(r);
  }
  return out.length > 0 ? out : ['frontdesk'];
}

export function roleHasPermission(roleOrRoles: Role | readonly Role[], permission: Permission) {
  const list: readonly Role[] = Array.isArray(roleOrRoles)
    ? roleOrRoles
    : [roleOrRoles as Role];
  return list.some((r) => ROLE_PERMISSIONS[r]?.includes(permission) ?? false);
}

export function hasAnyRole(userRoleOrRoles: Role | readonly Role[] | undefined | null, allowed: readonly Role[]): boolean {
  if (!userRoleOrRoles) return false;
  const list: readonly Role[] = Array.isArray(userRoleOrRoles)
    ? userRoleOrRoles
    : [userRoleOrRoles as Role];
  return list.some((r) => allowed.includes(r));
}

export interface EntitlementsDto {
  plan: PlanKey | null;
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'none';
  /** true when the account may read but not change data (past due / expired trial) */
  readOnly: boolean;
  features: Partial<Record<FeatureKey, { limit: number | null }>>;
  trialEndsAt?: string | null;
  currentPeriodEnd?: string | null;
  daysRemaining?: number | null;
  isExpiringSoon?: boolean;
}

export interface WorkspaceOption {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  propertyId: string;
  propertyName: string;
  role: Role;
  roles?: Role[];
}

export interface MeDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  roles: Role[];
  tenant: { id: string; slug: string; name: string; vertical: 'hotel' | 'hospital'; currency: string };
  property: {
    id: string;
    name: string;
    timezone: string;
    currency: string;
    defaultCheckInTime?: string;
    defaultCheckOutTime?: string;
    tagline?: string | null;
    contactPhone?: string | null;
  };
  properties: { id: string; name: string; role: Role; roles?: Role[] }[];
  workspaces?: WorkspaceOption[];
}
