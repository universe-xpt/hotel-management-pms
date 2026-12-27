import { redirect } from 'next/navigation';
import { FEATURES, hasAnyRole, type Role } from '@erp/shared';
import { AppShell } from '@/components/app-shell';
import type { NavItem } from '@/components/nav';
import { getEntitlements, getMe } from '@/lib/api';
import { createProperty, logout, selectProperty } from '../login/actions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let me: Awaited<ReturnType<typeof getMe>>;
  let ent: Awaited<ReturnType<typeof getEntitlements>>;
  try {
    [me, ent] = await Promise.all([getMe(), getEntitlements()]);
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    redirect('/login?error=' + encodeURIComponent('Your session has ended. Please sign in again.'));
  }
  const has = (feature: keyof typeof ent.features) => !!ent.features[feature];
  const isPlatformFounder =
    me.tenant.slug === 'platform-hq' ||
    me.email === 'founder@antigravity-erp.com' ||
    me.email === 'ops@antigravity-erp.com';

  const userRoles = me.roles && me.roles.length > 0 ? me.roles : [me.role];
  const hasRole = (...allowed: Role[]) => hasAnyRole(userRoles, allowed);

  // Additive Role-Based Navigation: merges every assigned department role seamlessly into one menu
  type CandidateNavItem = NavItem & { feature?: keyof typeof ent.features; allow: boolean };
  const candidateItems: CandidateNavItem[] = [
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor'),
      href: '/dashboard',
      label: 'Today at Front Desk',
      icon: 'today',
      group: 'Front Desk & Operations',
      tooltip: 'Daily overview of arrivals, departures, in-house rooms, and shift handovers.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor', 'banquet_sales'),
      href: '/room-calendar',
      label: hasRole('owner', 'manager', 'frontdesk', 'night_auditor') ? 'Room Calendar' : 'Room Availability Calendar',
      icon: 'room-calendar',
      feature: FEATURES.HOTEL_TAPE_CHART,
      group: 'Front Desk & Operations',
      tooltip: 'Visual timeline rack to inspect room availability and drag-select dates to book.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor'),
      href: '/reservations',
      label: 'Bookings & Reservations',
      icon: 'reservations',
      feature: FEATURES.HOTEL_RESERVATIONS,
      group: 'Front Desk & Operations',
      tooltip: 'Create bookings, walk-ins, check-ins/check-outs, stay changes & WhatsApp vouchers.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor'),
      href: '/guests',
      label: 'Guest Directory',
      icon: 'guests',
      feature: FEATURES.HOTEL_RESERVATIONS,
      group: 'Front Desk & Operations',
      tooltip: 'Search guest profiles, store KYC Aadhaar/Passport ID photos & export Police Form C.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor', 'accountant'),
      href: '/billing',
      label: hasRole('owner', 'manager', 'frontdesk', 'night_auditor') ? 'Bills & Payments' : 'Guest Folios & Invoices',
      icon: 'billing',
      feature: FEATURES.HOTEL_BILLING,
      group: 'Front Desk & Operations',
      tooltip: 'Post charges, split payments (QR + Card + Cash), print GST invoices & process refunds.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor'),
      href: '/night-audit',
      label: 'Daily Closing (Night Audit)',
      icon: 'night-audit',
      feature: FEATURES.HOTEL_NIGHT_AUDIT,
      group: 'Front Desk & Operations',
      tooltip: 'Close hotel business date, auto-post nightly room rent & download Flash Reports.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'housekeeping', 'maintenance'),
      href: '/housekeeping',
      label: hasRole('maintenance') && !hasRole('housekeeping', 'frontdesk', 'manager', 'owner')
        ? 'Engineering & Maintenance'
        : 'Housekeeping & Cleaning',
      icon: 'housekeeping',
      feature: FEATURES.HOTEL_HOUSEKEEPING,
      group: 'Front Desk & Operations',
      tooltip: 'Update room cleaning readiness, maintenance blocks, Guest QR requests & Lost & Found.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor', 'fb_captain', 'kitchen'),
      href: '/restaurant',
      label: hasRole('kitchen') && !hasRole('owner', 'manager', 'frontdesk', 'fb_captain')
        ? 'Kitchen Display & KOTs'
        : 'Restaurant & Dining',
      icon: 'food',
      feature: FEATURES.HOTEL_RESTAURANT_POS,
      group: 'Food & Beverage',
      tooltip: 'Manage dining tables, Kitchen KOT queue, Out-of-Stock toggles & room-service posting.',
    },
    {
      allow: hasRole('fb_captain'),
      href: '/restaurant/captain',
      label: 'Captain Tablet Ordering',
      icon: 'food',
      feature: FEATURES.HOTEL_RESTAURANT_POS,
      group: 'Food & Beverage',
      tooltip: 'Fast mobile-friendly KOT punching screen for dining floor & bar stewards.',
    },
    {
      allow: hasRole('owner', 'manager', 'frontdesk', 'night_auditor', 'banquet_sales'),
      href: '/banquets',
      label: 'Banquets & Events',
      icon: 'banquets',
      feature: FEATURES.HOTEL_BANQUETS,
      group: 'Events & Corporate',
      tooltip: 'Book wedding lawns & event halls, catering packages, BEOs & collect advances.',
    },
    {
      allow: hasRole('owner', 'manager', 'accountant', 'banquet_sales'),
      href: '/corporate',
      label: 'Corporate & City Ledger',
      icon: 'corporate',
      feature: FEATURES.HOTEL_CORPORATE_LEDGER,
      group: 'Events & Corporate',
      tooltip: 'Manage corporate Bill-to-Company credit accounts, invoices & batch settlements.',
    },
    {
      allow: hasRole('owner', 'manager', 'banquet_sales'),
      href: '/marketing',
      label: 'Guest Loyalty & Offers',
      icon: 'marketing',
      feature: FEATURES.HOTEL_LOYALTY,
      group: 'Events & Corporate',
      tooltip: 'Run WhatsApp promotions, promo codes & Silver/Gold/Platinum repeat rewards.',
    },
    {
      allow: hasRole('owner', 'manager', 'storekeeper', 'kitchen'),
      href: '/inventory',
      label: 'Stores & Stock Inventory',
      icon: 'inventory',
      feature: FEATURES.HOTEL_INVENTORY,
      group: 'Stores & Finance',
      tooltip: 'Track raw materials, Recipe BOMs, Purchase Orders, GRNs & nightly reorder sheets.',
    },
    {
      allow: hasRole('owner', 'manager', 'accountant', 'frontdesk', 'night_auditor', 'storekeeper'),
      href: '/expenses',
      label: hasRole('storekeeper') && !hasRole('owner', 'manager', 'accountant', 'frontdesk', 'night_auditor')
        ? 'Vendors & Purchases'
        : 'Petty Cash & Expenses',
      icon: 'expenses',
      feature: FEATURES.HOTEL_EXPENSES,
      group: 'Stores & Finance',
      tooltip: 'Manage drawer float, expense vouchers, approved vendors & shift cash drops.',
    },
    {
      allow: hasRole('owner', 'accountant'),
      href: '/income',
      label: 'Finance & Bookkeeping',
      icon: 'income',
      group: 'Stores & Finance',
      tooltip: 'Owner P&L dashboard, General Ledger double-entry journals, GST & Tally exports.',
    },
    {
      allow: hasRole('owner', 'manager'),
      href: '/channel-manager',
      label: 'Online Booking Sites (OTAs)',
      icon: 'channels',
      feature: FEATURES.HOTEL_CHANNEL_MANAGER,
      group: 'Management & Setup',
      tooltip: 'Connect MakeMyTrip, Booking.com, Agoda, Swiggy & Zomato two-way sync.',
    },
    {
      allow: hasRole('owner', 'manager'),
      href: '/settings',
      label: 'Hotel Settings',
      icon: 'settings',
      group: 'Management & Setup',
      tooltip: 'Configure rooms, tariffs, dining menu, UPI/POS machines, staff roles & Guest QR Portal.',
    },
    {
      allow: hasRole('owner'),
      href: '/upgrade',
      label: 'Subscription Plans',
      icon: 'plans',
      group: 'Owner & Business',
      tooltip: 'Manage your PMS subscription tier, billing invoices & enabled feature modules.',
    },
    {
      allow: isPlatformFounder,
      href: '/platform-admin',
      label: 'Platform Founder HQ',
      icon: 'plans',
      group: 'Owner & Business',
      tooltip: 'Super-admin SaaS console for managing all onboarded properties and subscriptions.',
    },
    {
      allow: true,
      href: '/guide',
      label: 'Help & Training Guide',
      icon: 'guide',
      group: 'Help & Support',
      tooltip: 'Master guide & Standard Operating Procedures (SOPs) for every hotel role.',
    },
  ];

  const seenHref = new Set<string>();
  const featureItems = candidateItems.filter((item) => {
    if (!item.allow || seenHref.has(item.href)) return false;
    seenHref.add(item.href);
    return true;
  });

  const items = featureItems.map((item) => {
    if (!item.feature || has(item.feature)) return item;
    const { feature: _feature, allow: _allow, ...navItem } = item;
    return { ...navItem, href: `/upgrade?feature=${encodeURIComponent(item.feature)}`, locked: true };
  });

  return (
    <AppShell
      tenantId={me.tenant.id}
      property={me.property}
      properties={me.properties}
      workspaces={me.workspaces}
      fullName={me.fullName}
      role={me.role}
      roles={userRoles}
      plan={ent.plan}
      readOnly={ent.readOnly}
      items={items}
      selectProperty={selectProperty}
      createProperty={createProperty}
      logout={logout}
    >
      {children}
    </AppShell>
  );
}
