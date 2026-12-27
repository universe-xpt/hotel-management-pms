import { redirect } from 'next/navigation';
import { FEATURES } from '@erp/shared';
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

  const role = me.role;

  // Role-Based UI Visibility: Only display navigation affordances that the user's role has permission to access
  let featureItems: (NavItem & { feature?: keyof typeof ent.features })[] = [];

  if (role === 'housekeeping' || role === 'maintenance') {
    featureItems = [
      { href: '/housekeeping', label: role === 'maintenance' ? 'Engineering & Maintenance' : 'Housekeeping & Cleaning', icon: 'housekeeping', feature: FEATURES.HOTEL_HOUSEKEEPING, group: 'Front Desk & Operations', tooltip: 'Update room cleaning status, maintenance readiness, resolve guest QR requests, report defects & log Lost & Found.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Read step-by-step SOP manuals and daily operations checklists.' },
    ];
  } else if (role === 'fb_captain') {
    featureItems = [
      { href: '/restaurant', label: 'Restaurant POS & Tables', icon: 'food', feature: FEATURES.HOTEL_RESTAURANT_POS, group: 'Food & Beverage', tooltip: 'Manage dining tables, take KOT orders, split bills, and post dining charges to rooms.' },
      { href: '/restaurant/captain', label: 'Captain Tablet Ordering', icon: 'food', feature: FEATURES.HOTEL_RESTAURANT_POS, group: 'Food & Beverage', tooltip: 'Fast mobile-friendly KOT punching screen for dining floor & bar stewards.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Read step-by-step SOP manuals for dining service & room service billing.' },
    ];
  } else if (role === 'kitchen') {
    featureItems = [
      { href: '/restaurant', label: 'Kitchen Display & KOTs', icon: 'food', feature: FEATURES.HOTEL_RESTAURANT_POS, group: 'Kitchen & Stores', tooltip: 'Track live Kitchen Order Tickets (KOT), update prep status & toggle Out-of-Stock items.' },
      { href: '/inventory', label: 'Kitchen Stock & BOMs', icon: 'inventory', feature: FEATURES.HOTEL_INVENTORY, group: 'Kitchen & Stores', tooltip: 'Check raw material stock, recipe BOMs, log kitchen wastage & view nightly perishable reorder list.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Read kitchen prep, KOT, and BOM inventory manuals.' },
    ];
  } else if (role === 'storekeeper') {
    featureItems = [
      { href: '/inventory', label: 'Stores & Stock Inventory', icon: 'inventory', feature: FEATURES.HOTEL_INVENTORY, group: 'Stores & Procurement', tooltip: 'Manage raw materials, Purchase Orders, GRN stock receipts, wastage & nightly reorder sheets.' },
      { href: '/expenses', label: 'Vendors & Purchases', icon: 'expenses', feature: FEATURES.HOTEL_EXPENSES, group: 'Stores & Procurement', tooltip: 'Manage approved hotel suppliers & procurement expense vouchers.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Read storekeeping, GRN receiving, and vendor purchasing manuals.' },
    ];
  } else if (role === 'banquet_sales') {
    featureItems = [
      { href: '/banquets', label: 'Banquets & Events', icon: 'banquets', feature: FEATURES.HOTEL_BANQUETS, group: 'Events & Sales', tooltip: 'Book marriage halls & party lawns, build BEOs, catering packages & collect advances.' },
      { href: '/corporate', label: 'Corporate & City Ledger', icon: 'corporate', feature: FEATURES.HOTEL_CORPORATE_LEDGER, group: 'Events & Sales', tooltip: 'Manage B2B corporate clients, negotiated limits, and company accounts.' },
      { href: '/marketing', label: 'Guest Loyalty & Offers', icon: 'marketing', feature: FEATURES.HOTEL_LOYALTY, group: 'Events & Sales', tooltip: 'Run WhatsApp promotions, promo codes, and Silver/Gold/Platinum repeat rewards.' },
      { href: '/room-calendar', label: 'Room Availability Calendar', icon: 'room-calendar', feature: FEATURES.HOTEL_TAPE_CHART, group: 'Events & Sales', tooltip: 'View live room inventory for group & wedding room blocks.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Read event sales and corporate contracting guides.' },
    ];
  } else if (role === 'accountant') {
    featureItems = [
      { href: '/income', label: 'Finance & Bookkeeping', icon: 'income', group: 'Accounts & Bookkeeping', tooltip: 'View hotel P&L revenue summary, double-entry General Ledger journals, GST & Tally exports.' },
      { href: '/expenses', label: 'Petty Cash & Expenses', icon: 'expenses', feature: FEATURES.HOTEL_EXPENSES, group: 'Accounts & Bookkeeping', tooltip: 'Audit petty cash expenses, verify shift cash drops to bank, and approve vendor payouts.' },
      { href: '/corporate', label: 'Corporate & City Ledger', icon: 'corporate', feature: FEATURES.HOTEL_CORPORATE_LEDGER, group: 'Accounts & Bookkeeping', tooltip: 'Track B2B company credit accounts, overdue invoices, and batch corporate settlements.' },
      { href: '/billing', label: 'Guest Folios & Invoices', icon: 'billing', feature: FEATURES.HOTEL_BILLING, group: 'Accounts & Bookkeeping', tooltip: 'Review guest folios, GST tax invoices, split-tender payments, and refunds.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Read step-by-step SOP manuals and accounting workflows.' },
    ];
  } else if (role === 'frontdesk' || role === 'night_auditor') {
    featureItems = [
      ...(role === 'night_auditor'
        ? [{ href: '/night-audit', label: 'Daily Closing (Night Audit)', icon: 'night-audit' as const, feature: FEATURES.HOTEL_NIGHT_AUDIT, group: 'Night Audit & Front Office', tooltip: 'Verify pending arrivals/departures, close business date, post room tariffs & download Flash Report.' }]
        : []),
      { href: '/dashboard', label: 'Today at Front Desk', icon: 'today', group: role === 'night_auditor' ? 'Night Audit & Front Office' : 'Front Desk & Operations', tooltip: 'Daily overview of arrivals, departures, in-house rooms, and shift handovers.' },
      { href: '/room-calendar', label: 'Room Calendar', icon: 'room-calendar', feature: FEATURES.HOTEL_TAPE_CHART, group: role === 'night_auditor' ? 'Night Audit & Front Office' : 'Front Desk & Operations', tooltip: 'Visual timeline rack to see availability and drag-create bookings across dates.' },
      { href: '/reservations', label: 'Bookings & Reservations', icon: 'reservations', feature: FEATURES.HOTEL_RESERVATIONS, group: role === 'night_auditor' ? 'Night Audit & Front Office' : 'Front Desk & Operations', tooltip: 'Create bookings, check guests in/out, edit stay dates, or send WhatsApp vouchers.' },
      { href: '/guests', label: 'Guest Directory', icon: 'guests', feature: FEATURES.HOTEL_RESERVATIONS, group: role === 'night_auditor' ? 'Night Audit & Front Office' : 'Front Desk & Operations', tooltip: 'Search past guests, store Aadhaar/Passport ID photos, and export Police C-Form reports.' },
      { href: '/billing', label: 'Bills & Payments', icon: 'billing', feature: FEATURES.HOTEL_BILLING, group: role === 'night_auditor' ? 'Night Audit & Front Office' : 'Front Desk & Operations', tooltip: 'Post extra charges, split payments (QR + Card + Cash), print GST invoices & settle checkout bills.' },
      ...(role === 'frontdesk'
        ? [{ href: '/night-audit', label: 'Daily Closing (Night Audit)', icon: 'night-audit' as const, feature: FEATURES.HOTEL_NIGHT_AUDIT, group: 'Front Desk & Operations', tooltip: 'Close today’s hotel business date, auto-post room rent, and generate daily KPI summaries.' }]
        : []),
      { href: '/housekeeping', label: 'Housekeeping & Cleaning', icon: 'housekeeping', feature: FEATURES.HOTEL_HOUSEKEEPING, group: 'Front Desk & Operations', tooltip: 'Track dirty/clean rooms, inspect turnarounds, fulfill Guest QR requests, and log Lost & Found.' },
      { href: '/restaurant', label: 'Restaurant & Dining', icon: 'food', feature: FEATURES.HOTEL_RESTAURANT_POS, group: 'Front Desk & Operations', tooltip: 'Take dine-in, takeaway, or room-service orders, send Kitchen KOTs, and post bills to guest rooms.' },
      { href: '/banquets', label: 'Banquets & Events', icon: 'banquets', group: 'Front Desk & Operations', tooltip: 'Book marriage halls & party lawns, manage catering per-plate packages, and collect advances.' },
      { href: '/expenses', label: 'Petty Cash & Shift Drop', icon: 'expenses', group: 'Front Desk & Operations', tooltip: 'Record counter cash payouts, manage opening drawer float, and submit shift bank deposits.' },
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Interactive manual explaining every screen and operational workflow.' },
    ];
  } else {
    // General Manager & Property Owner
    featureItems = [
      { href: '/dashboard', label: 'Today at Front Desk', icon: 'today', group: 'Front Desk & Operations', tooltip: 'Daily overview of arrivals, departures, in-house rooms, and shift KPIs.' },
      { href: '/room-calendar', label: 'Room Calendar', icon: 'room-calendar', feature: FEATURES.HOTEL_TAPE_CHART, group: 'Front Desk & Operations', tooltip: 'Visual timeline rack to inspect room occupancy and drag-select dates to book.' },
      { href: '/reservations', label: 'Bookings & Reservations', icon: 'reservations', feature: FEATURES.HOTEL_RESERVATIONS, group: 'Front Desk & Operations', tooltip: 'Manage bookings, walk-ins, check-ins/check-outs, date changes & WhatsApp confirmations.' },
      { href: '/guests', label: 'Guest Directory', icon: 'guests', feature: FEATURES.HOTEL_RESERVATIONS, group: 'Front Desk & Operations', tooltip: 'Search guest profiles, KYC ID scans, VIP tags, and Police / BOI C-Form exports.' },
      { href: '/billing', label: 'Bills & Payments', icon: 'billing', feature: FEATURES.HOTEL_BILLING, group: 'Front Desk & Operations', tooltip: 'Post extra services, collect Cash/UPI/Card/QR splits, print OPERA-style invoices & refunds.' },
      { href: '/night-audit', label: 'Daily Closing (Night Audit)', icon: 'night-audit', feature: FEATURES.HOTEL_NIGHT_AUDIT, group: 'Front Desk & Operations', tooltip: 'Close business day, post nightly tariffs to folios, and view ADR / RevPAR Flash Reports.' },
      { href: '/housekeeping', label: 'Housekeeping & Cleaning', icon: 'housekeeping', feature: FEATURES.HOTEL_HOUSEKEEPING, group: 'Front Desk & Operations', tooltip: 'Manage room readiness, minibar restocks, live Guest QR requests, and Lost & Found.' },
      { href: '/restaurant', label: 'Restaurant & Dining', icon: 'food', feature: FEATURES.HOTEL_RESTAURANT_POS, group: 'Front Desk & Operations', tooltip: 'Run table service, Room Service KOTs, Kitchen Display, and charge-to-room posting.' },
      { href: '/banquets', label: 'Banquets & Events', icon: 'banquets', group: 'Front Desk & Operations', tooltip: 'Manage event hall & lawn bookings, custom menus, catering packages, and GST invoices.' },
      { href: '/expenses', label: 'Petty Cash & Expenses', icon: 'expenses', group: 'Front Desk & Operations', tooltip: 'Manage cash drawer float, daily expense vouchers, vendor payouts, and bank remittance drops.' },
      // Management & Setup Section (Manager & Owner)
      { href: '/inventory', label: 'Stores & Stock Inventory', icon: 'inventory', group: 'Management & Setup', tooltip: 'Track kitchen & housekeeping stock, GRN purchases, wastage, and auto recipe depletion.' },
      { href: '/corporate', label: 'Corporate & City Ledger', icon: 'corporate', group: 'Management & Setup', tooltip: 'Manage corporate Bill-to-Company credit limits, statements, and B2B payment collection.' },
      { href: '/channel-manager', label: 'Online Booking Sites (OTAs)', icon: 'channels', feature: FEATURES.HOTEL_CHANNEL_MANAGER, group: 'Management & Setup', tooltip: 'Connect MakeMyTrip, Booking.com, Agoda, Swiggy & Zomato two-way inventory sync.' },
      { href: '/marketing', label: 'Guest Loyalty & Offers', icon: 'marketing', feature: FEATURES.HOTEL_LOYALTY, group: 'Management & Setup', tooltip: 'Run WhatsApp promotions, promo codes, and automatic Silver/Gold/Platinum repeat rewards.' },
      { href: '/settings', label: 'Hotel Settings', icon: 'settings', group: 'Management & Setup', tooltip: 'Configure rooms, tariffs, restaurant menu, UPI/POS machines, staff roles & Guest QR Portal.' },
      ...(role === 'owner'
        ? [
            { href: '/income', label: 'Finance & Bookkeeping', icon: 'income' as const, group: 'Owner & Business', tooltip: 'Owner P&L dashboard, General Ledger double-entry journals, GST filing & Tally XML export.' },
            { href: '/upgrade', label: 'Subscription Plans', icon: 'plans' as const, group: 'Owner & Business', tooltip: 'Manage your PMS subscription tier, billing invoices, and enabled feature modules.' },
          ]
        : []),
      ...(isPlatformFounder
        ? [
            { href: '/platform-admin', label: 'Platform Founder HQ', icon: 'plans' as const, group: 'Owner & Business', tooltip: 'Super-admin SaaS console for managing all onboarded properties and subscriptions.' },
          ]
        : []),
      { href: '/guide', label: 'Help & Training Guide', icon: 'guide', group: 'Help & Support', tooltip: 'Master guide & Standard Operating Procedures (SOPs) for every hotel role.' },
    ];
  }
  const items = featureItems.map((item) => {
    if (!item.feature || has(item.feature)) return item;
    const { feature: _feature, ...navItem } = item;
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
