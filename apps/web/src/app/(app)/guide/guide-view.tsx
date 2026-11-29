'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

interface GuideViewProps {
  userRole: string;
  userEmail: string;
  userName: string;
  tenantSlug: string;
  propertyName: string;
  isPlatformFounder: boolean;
}

export function GuideView({
  userRole,
  userEmail,
  userName,
  tenantSlug,
  propertyName,
  isPlatformFounder,
}: GuideViewProps) {
  // Determine default tab based on the active user's authenticated access level
  const initialTab = useMemo(() => {
    if (isPlatformFounder) return 'founder';
    if (userRole === 'owner') return 'owner';
    if (userRole === 'manager') return 'manager';
    if (userRole === 'housekeeping') return 'housekeeping';
    return 'frontdesk';
  }, [userRole, isPlatformFounder]);

  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [pageRoleFilter, setPageRoleFilter] = useState<string>('all');

  // Complete modern route inventory
  const allPages = [
    {
      route: '/dashboard',
      name: "Today's Front Desk",
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'The operational nerve center of the hotel. Live visual room rack grouped by floor with real-time status pills (Available, Occupied, Cleaning, Maintenance). Shows expected arrivals, departures, and sellable inventory.',
      actions: ['Instant walk-in check-in', 'Monitor live occupancy %', 'Track floor turnover status', 'Access quick folio billing'],
      icon: '📋',
    },
    {
      route: '/tape-chart',
      name: 'Room Booking Calendar',
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Interactive multi-day visual calendar timeline with responsive drag-to-select booking across mobile, tablet, and desktop. Shows continuous reservation ribbons color-coded by channel (Walk-In, MMT, Booking.com, Agoda, Corporate). Connects directly to guest bills.',
      actions: ['Drag-to-select stay dates & instant booking', 'Multi-day room availability overview', 'Inspect booking ribbons by booking site', '1-click jump to guest bill'],
      icon: '📅',
    },
    {
      route: '/reservations',
      name: 'Bookings & Reservations',
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Complete booking ledger. Handles advance direct reservations, walk-ins, hourly day-use stays, cancellations, and stay modifications.',
      actions: ['Create new booking', 'Modify stay dates', 'Cancel reservation with audit log', 'Filter by stay status'],
      icon: '🛎️',
    },
    {
      route: '/rooms',
      name: 'Rooms & Floors',
      badge: 'Front Office',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Physical room and rate setup. Configure floors, room categories (Deluxe, Suite, Standard), room tariffs, and maximum guest capacities.',
      actions: ['Add room types and base tariffs', 'Configure individual room numbers', 'Set hourly day-use rates', 'Inspect floor capacity distribution'],
      icon: '🚪',
    },
    {
      route: '/guests',
      name: 'Guest Directory & Profiles',
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Centralized guest identity vault with zero-desktop AES-256-GCM encryption, free client-side UIDAI Section 29 Aadhaar masking, Passport MRZ parser, automatic DOB extraction, and 1-click WhatsApp birthday greetings.',
      actions: ['Search guest profiles', 'Client-side Aadhaar & MRZ redaction', 'Verify encrypted ID proofs', 'Send 1-click WhatsApp birthday greetings', 'Inspect lifetime spend and stay count'],
      icon: '👤',
    },
    {
      route: '/billing',
      name: 'Bills & Payments',
      badge: 'Finance & GST',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Comprehensive billing with 56th GST Council statutory slabs (5% <= ₹7,500; 18% > ₹7,500 under SAC 996311 with odd-paisa balancing), payment collection, hardware POS EDC card machine integration, dynamic UPI QR codes with countdown timer, 1-click WhatsApp tax invoice dispatch, and receiver bank configuration.',
      actions: ['Hardware POS machine card swipe/tap settlement', 'Dynamic UPI scan-to-pay QR generator', 'Thermal charge slip generation & printing', 'Receiver UPI ID configuration', '1-click WhatsApp GST invoice dispatch'],
      icon: '💳',
    },
    {
      route: '/book/[slug]',
      name: 'Direct Guest Booking Engine',
      badge: 'Distribution & Direct',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Commission-free, mobile-first public booking portal for guests. Bypasses 18-25% OTA commissions. Guests view real-time availability, select stay dates, enter guest particulars, and confirm reservations instantly with direct advance UPI deposits.',
      actions: ['0% commission direct reservations', 'Public mobile-responsive stay booking', 'Instant advance UPI QR deposit flow', 'Direct injection into Room Calendar'],
      icon: '🏨',
    },
    {
      route: '/restaurant',
      name: 'Restaurant & Dining',
      badge: 'Dining & Kitchen',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Touch dining POS operating in both Hotel Integrated Mode and Standalone Restaurant Mode. Features table floor plan with sections, table shifting, table merging, multi-round order punching, split billing (2-5 ways), phone CRM diner lookup, 80mm ESC/POS thermal printing, live Kitchen Display System (KDS), and 1-click "Charge to Room" under 5% F&B GST.',
      actions: ['Touch-screen table floor plan ordering', 'Table shifting & large party merging', 'Punch subsequent round orders (R2, R3)', 'Equal 2-5 way split billing engine', 'Standalone diner CRM lookup by mobile', '80mm ESC/POS thermal receipt & bill printing', 'Kitchen Display System (KDS) live chef queue', '1-click Charge to Room Bill at 5% GST'],
      icon: '🍽️',
    },
    {
      route: '/keycards',
      name: 'Room Keys & Locks',
      badge: 'Front Office & Security',
      minRole: 'frontdesk',
      rolesAllowed: ['housekeeping', 'frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Dual-system enterprise key management. Features a visual wooden brass key rack for physical key possession tracking (In Slot, Issued to Guest, With Housekeeping, Lost), direct W3C Web Serial RFID MIFARE 1K card encoder bridge for electronic door locks, and contactless QR mobile guest passes.',
      actions: ['Visual brass key tag pigeonhole rack', 'Pair USB RFID writer via Web Serial API', 'Encode MIFARE 1K/Ultralight contactless smart keys', 'Issue digital QR contactless mobile guest pass', 'Automatic key de-provisioning on checkout'],
      icon: '🔑',
    },
    {
      route: '/night-audit',
      name: 'Night Audit & Manager KPIs',
      badge: 'Finance & Operations',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Automated end-of-day rollover engine. Advances operational business date, posts daily room charges to active folios, reconciles cashier drawers, and computes RevPAR, ADR, and occupancy metrics.',
      actions: ['Execute 1-click Night Audit rollover', 'Generate Daily Manager Revenue Report', 'Reconcile room statuses', 'Track historical ADR & RevPAR trends'],
      icon: '🌙',
    },
    {
      route: '/compliance',
      name: 'Statutory BoI & Police Beat',
      badge: 'Statutory Compliance',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Mandatory Indian statutory compliance engine. Direct Bureau of Immigration (BoI) Form C filing for foreign national guests within 24 hours of arrival, and daily local police beat station register export.',
      actions: ['File BoI Form C for foreign passports', 'Export daily police station beat register', 'Enforce Section 269ST cash compliance', 'Validate guest PAN under Rule 114B'],
      icon: '⚖️',
    },
    {
      route: '/housekeeping',
      name: 'Housekeeping Board',
      badge: 'Operations',
      minRole: 'housekeeping',
      rolesAllowed: ['housekeeping', 'frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Real-time room turnover board. Floor attendants mark rooms from Cleaning to Inspected to Available once turned down, prioritizing expected arrivals.',
      actions: ['Update room cleaning status', 'Flag rooms under maintenance', 'Prioritize turnover for incoming guests', 'Log room inspection notes'],
      icon: '🧹',
    },
    {
      route: '/channel-manager',
      name: 'OTA Channel Manager & ARI',
      badge: 'Distribution',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Two-way integration engine for MakeMyTrip, Booking.com, Agoda, Expedia, and Airbnb. Synchronizes live inventory, rates, and availability (ARI) and ingests incoming OTA bookings automatically.',
      actions: ['Manage OTA channel credentials', 'Simulate live OTA booking ingestion', 'Push real-time ARI availability', 'Inspect webhook sync audit logs'],
      icon: '🌐',
    },
    {
      route: '/marketing',
      name: 'Guest Follow-Up & Loyalty CRM',
      badge: 'Marketing & CRM',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Luxury hotel marketing automation. Sends automated post-checkout WhatsApp review requests (Google Reviews & TripAdvisor), manages guest loyalty tiers, tracks VIP preferences, and dispatches repeat booking campaigns.',
      actions: ['1-click WhatsApp Google review outreach', 'Track lifetime guest spend & nights', 'Log guest preferences (pillows, floor, dietary)', 'Broadcast targeted seasonal promotions'],
      icon: '💬',
    },
    {
      route: '/staff',
      name: 'Staff & Hierarchy Delegation',
      badge: 'HQ & Governance',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Enterprise multi-tier organizational tree. Enforces delegation hierarchy: Owners appoint GMs, and GMs provision Front Desk and Housekeeping staff. Supports shift assignments and account credential toggles.',
      actions: ['Appoint General Managers', 'Provision Front Desk & Housekeeping logins', 'Assign staff to morning/evening/night shifts', 'Enforce role delegation boundaries'],
      icon: '👥',
    },
    {
      route: '/income',
      name: 'Owner Income & Revenue Analytics',
      badge: 'Executive & Admin',
      minRole: 'owner',
      rolesAllowed: ['owner', 'founder'],
      desc: 'Confidential executive financial intelligence system. Provides interactive P&L analytics, rolling daily, weekly, monthly, quarterly, 6-month, and annual turnover, interactive SVG revenue graphs, USALI departmental breakdown, and tax compliance auditing.',
      actions: ['Audit daily, monthly, and annual gross vs net income', 'Interactive SVG revenue timeline graphs', 'USALI Rooms vs F&B vs Ancillary split', 'Track OTA commissions vs Direct bookings', '1-click Print Board Pack P&L Statement'],
      icon: '📈',
    },
    {
      route: '/super-admin',
      name: 'Multi-Hotel Portfolio Console',
      badge: 'HQ & Governance',
      minRole: 'owner',
      rolesAllowed: ['owner', 'founder'],
      desc: 'Centralized chain-level management for multi-hotel owners. Switch context between different hotels in your portfolio (e.g. Mumbai Palace vs Ganges), review aggregate key counts, and provision new property branches.',
      actions: ['Switch between hotel properties in 1 click', 'Inspect multi-hotel capacity and rooms', 'Add additional hotel properties to organization'],
      icon: '🏢',
    },
    ...(isPlatformFounder
      ? [
          {
            route: '/platform-admin',
            name: 'SaaS Founder HQ & Revenue',
            badge: 'Platform Super-Admin',
            minRole: 'founder',
            rolesAllowed: ['founder'],
            desc: 'Central SaaS command center for the software founder and operations team. Tracks Monthly Recurring Revenue (MRR), ARR, lifetime software earnings, all client hotels, subscription plan switcher, and churn retention ledger.',
            actions: ['Monitor platform MRR & ARR', 'Manage client hotel subscriptions', 'Clean-slate hotel onboarding', 'Track churned hotels & reasons'],
            icon: '⚡',
          },
        ]
      : []),
    {
      route: '/upgrade',
      name: 'Plans & Subscription Billing',
      badge: 'Executive & Admin',
      minRole: 'owner',
      rolesAllowed: ['owner', 'founder'],
      desc: 'View current hospitality tier (Starter, Growth, Enterprise Chain) and feature entitlements. Includes automated subscription expiration pop-up reminders, 24-hour snooze options, and renewal management.',
      actions: ['Inspect plan room and user limits', 'Review unlocked ERP features', 'Request tier upgrades', 'Manage renewal and grace periods'],
      icon: '💎',
    },
    {
      route: '/ai-assistant',
      name: 'AI Assistant & Multi-Hotel Intelligence',
      badge: 'Global Assistant',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Floating AI copilot (✨ Ask AI) equipped with a deterministic statutory RAG knowledge base. Allows multi-property owners to compare live income, occupancy, and check-in metrics across all hotels they own from within any property.',
      actions: ['Cross-property revenue comparison', 'Live occupancy and arrival metrics', '56th GST Council slab guidance', 'Night audit closing workflows'],
      icon: '🤖',
    },
  ];

  // Filter pages by role if requested
  const filteredPages = useMemo(() => {
    if (pageRoleFilter === 'all') return allPages;
    return allPages.filter((p) => p.rolesAllowed.includes(pageRoleFilter));
  }, [allPages, pageRoleFilter]);

  const roleMeta: Record<string, { label: string; badgeCls: string; icon: string; desc: string }> = {
    founder: {
      label: 'SaaS Platform Founder & Staff',
      badgeCls: 'bg-primary text-primary-foreground border-slate-700',
      icon: '⚡',
      desc: 'Master software administrator governing platform subscription MRR/ARR, tenant lifecycles, and cloud operations.',
    },
    owner: {
      label: 'Hotel Property Owner / Director',
      badgeCls: 'bg-amber-100 text-amber-950 border-amber-300',
      icon: '👑',
      desc: 'Asset owner overseeing hotel P&L profitability, multi-hotel property switching, and leadership delegation.',
    },
    manager: {
      label: 'General Manager (GM) / Operations Lead',
      badgeCls: 'bg-blue-100 text-blue-950 border-blue-300',
      icon: '👔',
      desc: 'Operational director managing staff shifts, OTA channel distribution, night audit reconciliation, and guest delight.',
    },
    frontdesk: {
      label: 'Front Desk Executive & Cashier',
      badgeCls: 'bg-emerald-100 text-emerald-950 border-emerald-300',
      icon: '🛎️',
      desc: 'Reception agent operating live check-ins, tape chart allocations, cashiering with Indian GST, and BoI Form C.',
    },
    housekeeping: {
      label: 'Housekeeping & Floor Attendant',
      badgeCls: 'bg-teal-100 text-teal-950 border-teal-300',
      icon: '🧹',
      desc: 'Turndown and room maintenance specialist managing room cleaning states and priority arrivals turnover.',
    },
  };

  const currentRoleKey = isPlatformFounder ? 'founder' : userRole;
  const currentMeta = roleMeta[currentRoleKey] ?? roleMeta.frontdesk;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="border-b border-border/80 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold uppercase tracking-wider text-foreground/90 shadow-2xs">
              Standard Operating Procedures (SOP)
            </span>
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {propertyName}
            </span>
          </div>

          {/* Active User Access Level Chip */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-semibold">Your Access Level:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black uppercase tracking-wider shadow-2xs ${currentMeta.badgeCls}`}
            >
              <span>{currentMeta.icon}</span>
              <span>{currentMeta.label}</span>
            </span>
          </div>
        </div>

        <h1 className="mt-3 font-display text-3xl font-black tracking-tight text-foreground sm:text-4xl">
          Hospitality ERP Master Guide &amp; SOP Handbook
        </h1>
        <p className="mt-2 text-sm sm:text-base font-normal text-muted-foreground max-w-4xl leading-relaxed">
          Official operational procedures and module permissions tailored to your authenticated access level. Use this manual to execute daily workflows, train hotel staff, and uphold statutory compliance.
        </p>
      </div>

      {/* Role-Based Access Awareness Card */}
      <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-lg">{currentMeta.icon}</span>
            <h3 className="text-base font-black text-foreground font-display">
              Logged in as {userName} ({currentMeta.label})
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
            {currentMeta.desc} The handbook below highlights procedures authorized for your role while allowing you to inspect subordinate staff workflows for cross-departmental coordination.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab(currentRoleKey)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary text-primary-foreground px-4 py-2 text-xs font-bold shadow-xs hover:opacity-90 transition-all cursor-pointer"
          >
            <span>Jump to My Role SOP ({currentMeta.label.split(' ')[0]})</span>
            <span>➔</span>
          </button>
        </div>
      </div>

      {/* Modern Segmented Navigation Tabs */}
      <div className="rounded-2xl border border-border bg-card p-1.5 shadow-2xs inline-flex flex-wrap items-center gap-1.5 max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('pages')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeTab === 'pages'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
          }`}
        >
          📖 Which Page is For What ({allPages.length} Modules)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('matrix')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeTab === 'matrix'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
          }`}
        >
          🔐 Role Permissions Matrix
        </button>

        {isPlatformFounder && (
          <button
            type="button"
            onClick={() => setActiveTab('founder')}
            className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
              activeTab === 'founder'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
            }`}
          >
            ⚡ SaaS Platform Founder SOP
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('owner')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeTab === 'owner'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
          }`}
        >
          👑 Hotel Owner &amp; Director SOP
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('manager')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeTab === 'manager'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
          }`}
        >
          👔 General Manager (GM) SOP
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('frontdesk')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeTab === 'frontdesk'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
          }`}
        >
          🛎️ Front Desk &amp; Cashiering SOP
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('housekeeping')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
            activeTab === 'housekeeping'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40 font-semibold'
          }`}
        >
          🧹 Housekeeping &amp; Turndown SOP
        </button>
      </div>

      {/* ========================================================= */}
      {/* TAB 1: Which Page is For What (Module Directory) */}
      {/* ========================================================= */}
      {activeTab === 'pages' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm font-medium text-foreground/90">
              Browse modules below or filter by access level to see which pages each staff member can operate:
            </p>

            {/* Filter by Role */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-500">Filter:</span>
              {[
                { key: 'all', label: 'All Modules' },
                { key: 'frontdesk', label: 'Front Desk' },
                { key: 'housekeeping', label: 'Housekeeping' },
                { key: 'manager', label: 'GM' },
                { key: 'owner', label: 'Owner Only' },
              ].map((rf) => (
                <button
                  key={rf.key}
                  type="button"
                  onClick={() => setPageRoleFilter(rf.key)}
                  className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
                    pageRoleFilter === rf.key
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'bg-card border border-border text-foreground/80 hover:bg-muted/50 hover:text-foreground'
                  }`}
                >
                  {rf.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredPages.map((p) => {
              const isAllowedForMe = p.rolesAllowed.includes(currentRoleKey);
              const targetHref = p.route.includes('[slug]')
                ? p.route.replace('[slug]', tenantSlug || 'grand-azure')
                : p.route;
              const isExternalOrPublic = p.route.includes('[slug]');
              return (
                <Link
                  key={p.route}
                  href={targetHref}
                  target={isExternalOrPublic ? '_blank' : undefined}
                  rel={isExternalOrPublic ? 'noopener noreferrer' : undefined}
                  className={`group flex flex-col justify-between rounded-3xl border p-6 transition-all duration-200 ${
                    isAllowedForMe
                      ? 'border-border bg-card shadow-xs hover:border-primary hover:shadow-md'
                      : 'border-border/70 bg-muted/20 opacity-80'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-3xl">{p.icon}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-lg bg-muted border border-border text-foreground px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider shadow-2xs">
                          {p.badge}
                        </span>
                        {isAllowedForMe ? (
                          <span className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            ✓ Unlocked
                          </span>
                        ) : (
                          <span className="rounded-lg bg-muted border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                            🔒 Higher Tier
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="mt-4 font-display text-lg font-black text-foreground group-hover:text-primary transition-colors">
                      {p.name}
                    </h3>
                    <p className="mt-0.5 text-xs font-mono text-primary font-bold">
                      {p.route.includes('[slug]') ? `/book/${tenantSlug || 'grand-azure'}` : p.route}
                    </p>
                    <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">{p.desc}</p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-border space-y-2">
                    <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                      Key Capabilities:
                    </p>
                    <ul className="text-xs text-foreground space-y-1">
                      {p.actions.map((act, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <span className="text-emerald-600 font-black">✓</span>
                          <span className="font-medium">{act}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: Role Permissions Matrix */}
      {/* ========================================================= */}
      {activeTab === 'matrix' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-foreground">
              Role-Based Access Control (RBAC) Authority Matrix
            </h2>
            <p className="mt-1 text-sm text-muted-foreground leading-relaxed font-normal">
              Every operation and route is enforced cryptographically at the PostgreSQL Row Level Security (RLS) layer and verified on the server via NestJS Guards.
            </p>
          </div>

          <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-muted/40 border-b border-border font-black uppercase tracking-wider text-foreground/90">
                  <tr>
                    <th className="px-5 py-3.5">ERP Module / Operational Capability</th>
                    <th className="px-4 py-3.5 text-center">Housekeeping</th>
                    <th className="px-4 py-3.5 text-center">Front Desk</th>
                    <th className="px-4 py-3.5 text-center">General Manager</th>
                    <th className="px-4 py-3.5 text-center">Hotel Owner</th>
                    <th className="px-4 py-3.5 text-center bg-primary text-primary-foreground">SaaS Founder</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-foreground">
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Room Turnover &amp; Cleaning Statuses (`/housekeeping`)</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A (Platform)</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Live Rack &amp; Front Desk Arrivals (`/dashboard`)</td>
                    <td className="px-4 py-3 text-center text-slate-400">View Only</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Gantt Tape Chart Drag-to-Select (`/tape-chart`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Cashiering, Folios &amp; GST Invoicing (`/billing`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Dynamic Scan-to-Pay NPCI UPI QR &amp; WhatsApp Invoicing</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr className="bg-indigo-50/40">
                    <td className="px-5 py-3 font-bold text-indigo-950">
                      Hardware POS Terminal (EDC) Integration &amp; Charge Slips
                    </td>
                    <td className="px-4 py-3 text-center text-rose-500 font-bold">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-bold">Operate &amp; Swipe</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access (Manage)</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access (Manage)</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A (Property Hardware)</td>
                  </tr>
                  <tr className="bg-amber-50/50">
                    <td className="px-5 py-3 font-bold text-amber-950">
                      Configure Receiver UPI ID / Bank VPA (Settlement Authority)
                    </td>
                    <td className="px-4 py-3 text-center text-rose-500 font-bold">Locked</td>
                    <td className="px-4 py-3 text-center text-slate-500 font-semibold">🔒 Read-Only</td>
                    <td className="px-4 py-3 text-center text-slate-500 font-semibold">🔒 Read-Only</td>
                    <td className="px-4 py-3 text-center text-amber-800 font-black">👑 Owner Exclusive (403 Gated)</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A (Property Bank)</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Direct Guest Booking Engine (`/book/[slug]`)</td>
                    <td className="px-4 py-3 text-center text-slate-500 font-semibold">View Only</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-emerald-600 font-bold">Live Portal</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">BoI Form C Foreign Registration (`/compliance`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">OTA Channel Manager &amp; Sync (`/channel-manager`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-slate-400">View Only</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Night Audit Rollover &amp; Manager KPIs (`/night-audit`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-slate-400">View Only</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Staff Hierarchy &amp; Shifts Management (`/staff`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">FD &amp; HK Only</td>
                    <td className="px-4 py-3 text-center text-emerald-700 font-black">Full Hierarchy</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Owner Income &amp; P&amp;L Intelligence (`/income`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-amber-700 font-black">👑 Owner Only</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Multi-Hotel Portfolio Switcher (`/super-admin`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-amber-700 font-black">👑 Owner Only</td>
                    <td className="px-4 py-3 text-center bg-slate-50 text-slate-400">N/A</td>
                  </tr>
                  <tr className="bg-slate-50/80">
                    <td className="px-5 py-3 font-bold text-indigo-950">SaaS Platform Founder HQ (MRR) (`/platform-admin`)</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-500 font-bold">Locked (Customer)</td>
                    <td className="px-4 py-3 text-center bg-slate-900 text-emerald-400 font-black">⚡ Founder Only</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: SaaS Platform Founder SOP (Strictly Founder Only) */}
      {/* ========================================================= */}
      {activeTab === 'founder' && isPlatformFounder && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="rounded-3xl border border-slate-900 bg-slate-950 text-white p-6 sm:p-7 shadow-lg">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-0.5 text-xs font-black uppercase tracking-wider">
                Internal Console Only
              </span>
            </div>
            <h2 className="mt-2 font-display text-xl sm:text-2xl font-black text-white">
              SaaS Platform Founder &amp; Operations Command SOP
            </h2>
            <p className="mt-1 text-sm text-slate-300 leading-relaxed font-normal">
              Confidential operational procedures for managing your software company: tracking monthly recurring revenue (MRR), ARR, onboarding client hotels, managing subscription statuses, and monitoring churn.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  Procedure 1: Monitoring Software Recurring Revenue (MRR &amp; ARR)
                </h3>
                <Link href="/platform-admin" className="text-xs font-bold text-indigo-600 hover:underline">
                  Open Founder HQ ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Navigate to <strong className="text-foreground">/platform-admin</strong>.</li>
                <li>• Inspect top-level cards: <strong className="text-foreground">Monthly Recurring Revenue (MRR)</strong> (sum of all active monthly client fees: Starter ₹1,999, Growth ₹5,999, Enterprise ₹19,999) and <strong className="text-foreground">Annual Run-Rate (ARR)</strong>.</li>
                <li>• Review <strong className="text-foreground">Lifetime Platform Income</strong> which reconciles all historical Razorpay / bank invoices collected in the platform ledger.</li>
                <li>• Monitor <strong className="text-foreground">SaaS Net Churn %</strong> to measure retention across client hotel properties.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  Procedure 2: Client Subscription Management &amp; Tier Changes
                </h3>
                <Link href="/platform-admin" className="text-xs font-bold text-indigo-600 hover:underline">
                  Client Directory ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• In the Client Directory table, search by hotel organization name, code, or owner email.</li>
                <li>• Use the <strong className="text-foreground">Plan Switcher dropdown</strong> to upgrade a hotel (e.g. from Growth ₹5,999 to Enterprise ₹19,999) when their room volume or multi-property cluster expands.</li>
                <li>• If an invoice payment is past due or a client pauses operations, click <strong className="text-rose-700 font-bold">Suspend</strong> to lock operational writes while preserving their data.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  Procedure 3: Fresh-Start Clean Slate Onboarding for New Clients
                </h3>
                <Link href="/onboard" className="text-xs font-bold text-emerald-700 hover:underline">
                  Open Self-Service Onboarding ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Direct prospective hoteliers to the public onboarding wizard at <strong className="text-foreground">/onboard</strong>.</li>
                <li>• Choose between <strong className="text-foreground">Option A: Clean Blank Slate (0 Rooms)</strong> (starts with 0 dummy bookings and 0 dummy rooms for custom property configurations) or <strong className="text-foreground">Option B: Quick Starter Inventory</strong>.</li>
                <li>• Onboarding automatically creates the PostgreSQL tenant, property context, initial subscription invoice, and logs the hotel owner into their dashboard immediately.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 4: Hotel Owner & Director SOP */}
      {/* ========================================================= */}
      {activeTab === 'owner' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="rounded-3xl border border-amber-200 bg-amber-50/70 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-amber-950">
              Hotel Property Owner &amp; Managing Director SOP
            </h2>
            <p className="mt-1 text-sm text-amber-900 leading-relaxed font-medium">
              Standard Operating Procedures for hotel asset owners, directors, and hospitality group investors overseeing financial yield, multi-hotel switching, and leadership delegation.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 1: Confidential Hotel Income &amp; P&amp;L Analytics
                </h3>
                <Link href="/income" className="text-xs font-bold text-amber-900 hover:underline">
                  Open Owner Income ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Navigate to <strong className="text-foreground">/income</strong> (restricted strictly to Property Owners).</p>
                <p>• Select time horizons: <strong className="text-foreground">Daily, Weekly (7d), Monthly (30d), Quarterly (3m), 6 Months, 1 Year, Annual Financial Year (FY), or Custom Date Range</strong>.</p>
                <p>• Audit USALI revenue departments: Rooms gross/net revenue vs Food &amp; Beverage (F&amp;B) vs Ancillary services (Spa/Laundry).</p>
                <p>• Review hotel health KPIs: <strong className="text-foreground">Average Daily Rate (ADR)</strong>, <strong className="text-foreground">Revenue Per Available Room (RevPAR)</strong>, and Occupancy %.</p>
                <p>• Click <strong className="text-foreground">"Print Board Pack"</strong> to produce a formal formatted P&amp;L statement for your chartered accountant or investor review.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 2: Multi-Hotel Property Cluster Switching
                </h3>
                <Link href="/super-admin" className="text-xs font-bold text-amber-900 hover:underline">
                  Open Multi-Hotel Console ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• If you own multiple hotels (e.g. Vikram Singhania owning Heritage Haveli Jaipur and Lakeview Resort Udaipur), open <strong className="text-foreground">/super-admin</strong>.</p>
                <p>• Click <strong className="text-foreground">"Switch to Hotel"</strong> on any property card.</p>
                <p>• The entire ERP instantly switches to that hotel property with zero data contamination.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 3: Appointing Leadership &amp; Delegating Operational Roles
                </h3>
                <Link href="/staff" className="text-xs font-bold text-amber-900 hover:underline">
                  Open Staff Hierarchy ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Open <strong className="text-foreground">/staff</strong>.</p>
                <p>• Appoint your <strong className="text-foreground">General Manager (GM)</strong> who will direct day-to-day front desk and housekeeping teams.</p>
                <p>• Owners retain supreme administrative authority to reset staff passwords, reassign roles, and configure property room rates at <strong className="text-foreground">/rooms</strong>.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-amber-300 bg-amber-50/40 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-amber-200 text-amber-950 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                    Owner Exclusive
                  </span>
                  <h3 className="font-display text-lg font-black text-foreground">
                    SOP 4: Receiver UPI ID &amp; Bank Settlement VPA Configuration
                  </h3>
                </div>
                <Link href="/billing" className="text-xs font-bold text-amber-950 hover:underline">
                  Open Billing &amp; UPI Settings ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Open <strong className="text-foreground">/billing</strong>. Notice the top banner showing the active receiving Virtual Payment Address (VPA) and registered merchant name.</p>
                <p>• Click <strong className="text-foreground">"Configure Receiving Account"</strong> to open the secure banking modal.</p>
                <p>• Enter your official hotel bank UPI ID (e.g. <code className="bg-white px-1.5 py-0.5 rounded border border-amber-200 text-amber-900 font-bold font-mono">tajhotels@icici</code> or <code className="bg-white px-1.5 py-0.5 rounded border border-amber-200 text-amber-900 font-bold font-mono">hotelier@okhdfcbank</code>) and registered trade merchant name.</p>
                <p>• <strong className="text-amber-950 font-bold">Cryptographic Access Guard:</strong> Only users with the <strong className="text-foreground">Owner</strong> role are permitted to execute this update. General Managers, Front Desk Receptionists, and Housekeeping staff have read-only visibility and receive a strict <code className="bg-rose-100 text-rose-800 px-1 py-0.5 rounded font-mono text-xs font-bold">403 Forbidden</code> error if attempting changes. This guarantees complete protection against unauthorized diversion of hotel cashiering and direct booking deposits.</p>
                <p>• Once saved, this VPA immediately updates the dynamic NPCI QR codes across cashiering folios and powers the public direct guest booking engine.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 5: General Manager SOP */}
      {/* ========================================================= */}
      {activeTab === 'manager' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="rounded-3xl border border-blue-200 bg-blue-50/70 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-blue-950">
              General Manager (GM) &amp; Operations Lead SOP
            </h2>
            <p className="mt-1 text-sm text-blue-900 leading-relaxed font-medium">
              Operational handbook for General Managers overseeing staff shifts, OTA rate parity, end-of-day night audit, and guest relationship management.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  GM SOP 1: Morning Briefing &amp; Live Room Rack Review
                </h3>
                <Link href="/dashboard" className="text-xs font-bold text-blue-800 hover:underline">
                  Open Today's Board ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• At 08:00 hrs, open <strong className="text-foreground">/dashboard</strong> to inspect expected arrivals, departures, and current occupancy %.</li>
                <li>• Verify floor turndown statuses with the Executive Housekeeper on <strong className="text-foreground">/housekeeping</strong>.</li>
                <li>• Inspect <strong className="text-foreground">/tape-chart</strong> to spot vacant room gaps across the upcoming 7–14 days and coordinate with revenue staff.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  GM SOP 2: OTA Distribution &amp; Two-Way Channel Parity
                </h3>
                <Link href="/channel-manager" className="text-xs font-bold text-blue-800 hover:underline">
                  Open Channel Manager ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Open <strong className="text-foreground">/channel-manager</strong> to verify connection status for MakeMyTrip, Agoda, and Booking.com.</li>
                <li>• Push real-time ARI (Availability, Rates &amp; Inventory) updates when room rates or minimum stay requirements change.</li>
                <li>• Review channel sync logs to ensure zero overbooking or rate disparity.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  GM SOP 3: Night Audit Supervision &amp; Revenue Reconciliation
                </h3>
                <Link href="/night-audit" className="text-xs font-bold text-blue-800 hover:underline">
                  Open Night Audit ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Supervise the 1-click Night Audit rollover at 23:59 hrs on <strong className="text-foreground">/night-audit</strong>.</li>
                <li>• Review room rate postings, cash drawer balancing, and the Daily Manager Flash Report with ADR, RevPAR, and total revenue.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-blue-200 bg-blue-50/40 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-100 text-blue-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                    Direct Distribution
                  </span>
                  <h3 className="font-display text-lg font-black text-foreground">
                    GM SOP 4: Direct Guest Booking Engine &amp; 0% Commission Distribution
                  </h3>
                </div>
                <Link href={`/book/${tenantSlug}`} className="text-xs font-bold text-blue-900 hover:underline">
                  View Public Booking Engine ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Deploy your property's branded public direct booking link (<code className="bg-white px-1.5 py-0.5 rounded border border-blue-200 text-blue-900 font-mono text-xs font-bold">/book/{tenantSlug}</code>) on Google My Business, hotel official Instagram/WhatsApp, and marketing campaigns.</li>
                <li>• <strong className="text-blue-950 font-bold">Zero Commission Advantage:</strong> Direct bookings retain 100% of room tariff, bypassing the 18% to 25% commissions extracted by Online Travel Agencies (OTAs).</li>
                <li>• Incoming direct guest reservations instantly inject into the Front Desk Room Rack (<strong className="text-foreground">/tape-chart</strong>) and reserve real inventory, eliminating double-booking risk automatically.</li>
                <li>• Guests provide advance deposits directly to the hotel's verified UPI receiving VPA, securing immediate liquidity.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-indigo-200 bg-indigo-50/40 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-indigo-100 text-indigo-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                    Hardware POS Fleet
                  </span>
                  <h3 className="font-display text-lg font-black text-foreground">
                    GM SOP 5: Hardware POS Machine Management &amp; Counter Allocation
                  </h3>
                </div>
                <Link href="/billing" className="text-xs font-bold text-indigo-900 hover:underline">
                  Manage POS Machines ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• On <strong className="text-foreground">/billing</strong>, click <strong className="text-foreground">"POS Machines"</strong> to review the connected hardware terminals across Front Desk, Concierge, and F&amp;B outlets.</li>
                <li>• Connect standard Indian EDC terminals: <strong className="text-foreground">Pine Labs Plutus</strong>, <strong className="text-foreground">Paytm Smart POS</strong>, <strong className="text-foreground">Razorpay POS (EzeTap)</strong>, <strong className="text-foreground">Innoviti uniPAY</strong>, or <strong className="text-foreground">Direct USB Serial Cable</strong>.</li>
                <li>• Use the <strong className="text-foreground">"Test Ping"</strong> button to verify network latency (typically 12–25ms) before high-volume check-in hours.</li>
                <li>• Set default POS machines for specific workstation counters to streamline one-click cashier dispatch.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 6: Front Desk & Cashiering SOP */}
      {/* ========================================================= */}
      {activeTab === 'frontdesk' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-emerald-950">
              Front Desk &amp; Cashiering SOP (Guest Lifecycle)
            </h2>
            <p className="mt-1 text-sm text-emerald-900 leading-relaxed font-medium">
              Standard operating procedures for receptionists, front desk supervisors, and cashier executives from reservation creation to check-out and tax invoicing.
            </p>
          </div>

          <div className="relative pl-10 sm:pl-12 space-y-6 before:absolute before:bottom-3 before:left-4 before:top-3 before:w-0.5 before:bg-slate-200">
            {/* Step 1 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                1
              </div>
              <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-foreground">
                    Interactive Drag-to-Select Booking on Tape Chart
                  </h3>
                  <Link href="/tape-chart" className="text-xs font-bold text-emerald-700 hover:underline">
                    Open Tape Chart ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• When a guest calls or arrives for a walk-in, navigate to <strong className="text-foreground">/tape-chart</strong>.</p>
                  <p>• Click and drag across the desired check-in to check-out dates on any room row. The system displays a floating summary pill (e.g. <em>"Room 201 · Nov 6 → Nov 9 · 3 Nights"</em>).</p>
                  <p>• Click <strong>"Book Selected Dates"</strong> to jump directly into the reservation form with room and dates pre-filled.</p>
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                2
              </div>
              <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-foreground">
                    Identity Verification &amp; Statutory BoI Form C
                  </h3>
                  <Link href="/compliance" className="text-xs font-bold text-emerald-700 hover:underline">
                    Open Compliance ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Request government ID. For Indian citizens, record Aadhaar (the ERP automatically masks everything except the last 4 digits per UIDAI compliance).</p>
                  <p>• <strong className="text-rose-900 font-bold">Foreign National Statutory Duty:</strong> If the guest carries a foreign passport, immediately open <strong className="text-foreground">/compliance</strong> and file the <strong className="text-foreground">Bureau of Immigration (BoI) Form C</strong> within 24 hours of arrival.</p>
                  <p>• Click <strong>"Check-In Guest"</strong>. Room switches from <span className="bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded text-xs font-bold">Ready</span> to <span className="bg-blue-100 text-blue-900 px-2 py-0.5 rounded text-xs font-bold">Occupied</span>.</p>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                3
              </div>
              <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-foreground">
                    Cashiering, Dual-Slab GST &amp; Section 269ST Cash Guard
                  </h3>
                  <Link href="/billing" className="text-xs font-bold text-emerald-700 hover:underline">
                    Open Cashiering ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• At checkout, open the reservation folio on <strong className="text-foreground">/billing</strong>.</p>
                  <p>• Review automatic Indian GST calculation: <strong className="text-foreground">12%</strong> if tariff &le; ₹7,500; <strong className="text-foreground">18%</strong> if tariff &gt; ₹7,500 under SAC Code <code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">996311</code>.</p>
                  <p>• <strong className="text-rose-900 font-bold">Section 269ST Enforcement:</strong> The ERP automatically blocks cash payments equal to or exceeding ₹2,00,000 per guest per stay. For cash &gt; ₹50,000, Rule 114B PAN validation is mandatory.</p>
                  <p>• Click <strong>"Issue GST Tax Invoice"</strong> and mark <strong>"Check-Out"</strong>.</p>
                </div>
              </div>
            </div>

            {/* Step 4 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                4
              </div>
              <div className="rounded-3xl border border-emerald-300 bg-emerald-50/30 p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Zero Friction
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Dynamic NPCI Scan-to-Pay UPI QR &amp; Instant Settlement
                    </h3>
                  </div>
                  <Link href="/billing" className="text-xs font-bold text-emerald-700 hover:underline">
                    Open Folio QR ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• In the guest folio settlement modal on <strong className="text-foreground">/billing</strong>, select <strong className="text-foreground">UPI / QR Code</strong>.</p>
                  <p>• The system instantly computes the remaining balance and renders a real-time, tamper-proof **NPCI-compliant UPI QR code** embedded with the hotel's verified VPA, merchant name, exact rupees amount, and transaction reference.</p>
                  <p>• A live 10-minute security countdown prevents double submission. Guest scans with Google Pay, PhonePe, Paytm, CRED, or BHIM.</p>
                  <p>• Once guest completes payment, enter the 12-digit bank UTR reference number and click <strong className="text-emerald-950 font-bold">"Record UPI Settlement"</strong>.</p>
                </div>
              </div>
            </div>

            {/* Step 5 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                5
              </div>
              <div className="rounded-3xl border border-border bg-card p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Guest Delight
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Automated WhatsApp GST Tax Invoice &amp; Folio Dispatch
                    </h3>
                  </div>
                  <Link href="/billing" className="text-xs font-bold text-emerald-700 hover:underline">
                    WhatsApp Folio ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• On any settled guest folio or issued invoice, click the <strong className="text-emerald-900 font-bold">"WhatsApp Invoice"</strong> button.</p>
                  <p>• The ERP instantly prepares and launches a direct WhatsApp Web/app message addressed to the guest's mobile phone number.</p>
                  <p>• Message includes verified hotel property branding, invoice number, room number, total amount paid, and direct link for paperless tax invoice storage.</p>
                </div>
              </div>
            </div>

            {/* Step 6 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                6
              </div>
              <div className="rounded-3xl border border-indigo-300 bg-indigo-50/30 p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-indigo-100 text-indigo-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      EDC Hardware
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Hardware POS EDC Terminal Card &amp; Contactless Tap Settlement
                    </h3>
                  </div>
                  <Link href="/billing" className="text-xs font-bold text-indigo-700 hover:underline">
                    Open POS Settlement ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• When settling a folio via card, select <strong className="text-foreground">POS Machine (Connected EDC Terminal)</strong>.</p>
                  <p>• Select your counter machine (e.g. Pine Labs Plutus, Paytm Smart POS, or Innoviti uniPAY).</p>
                  <p>• Click <strong className="text-indigo-950 font-bold">"Send to POS Machine"</strong>. The physical terminal immediately wakes up and displays the exact invoice amount.</p>
                  <p>• Guest dips their EMV chip card (RuPay / Visa / Mastercard / Amex) or taps contactless NFC, then enters their PIN on the physical pinpad.</p>
                  <p>• The terminal transmits the 12-digit Bank RRN and Authorization Code back into the ERP, automatically settling the folio and generating a thermal charge slip for customer signature and records.</p>
                </div>
              </div>
            </div>

            {/* Step 7 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                7
              </div>
              <div className="rounded-3xl border border-amber-300 bg-amber-50/30 p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Aura Dine POS
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      F&amp;B Restaurant KOT &amp; 1-Click &quot;Charge to Room Folio&quot;
                    </h3>
                  </div>
                  <Link href="/restaurant" className="text-xs font-bold text-amber-700 hover:underline">
                    Open Restaurant POS ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• <strong className="text-foreground">Dual Operating Mode:</strong> Use the top switcher to toggle between <strong className="text-foreground">🏨 Hotel Integrated Mode</strong> (queries checked-in guests for direct room folio charging) and <strong className="text-amber-950 font-bold">🍽️ Standalone POS Mode</strong> (pure walk-in diners, mobile phone CRM, Swiggy/Zomato takeaway, and cash/card POS).</p>
                  <p>• <strong className="text-foreground">Adding &amp; Managing Tables:</strong> On the <strong className="text-foreground">&quot;Floor Plan Tables&quot;</strong> tab, click <strong className="text-amber-950 font-bold">&quot;+ Add Table&quot;</strong> to configure tables (e.g., T-01, T-02, Terrace-04) with covers/capacity and zone sections (<strong className="text-foreground">Main AC Hall, Open Terrace, Poolside Deck, Bar &amp; Lounge, Private Dining</strong>). Vacant tables feature quick-action buttons to Edit (<code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">✏️</code>) or Remove (<code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">🗑️</code>).</p>
                  <p>• <strong className="text-foreground">Floor Zones, Shifts &amp; Merges:</strong> Filter by section. Click <strong className="text-foreground">&quot;Shift ➔&quot;</strong> to move active orders between tables, or <strong className="text-foreground">&quot;Merge 🔗&quot;</strong> to combine adjacent tables for large family or corporate banquets into a single master check.</p>
                  <p>• <strong className="text-foreground">On-the-Fly Menu &amp; Dish Creation:</strong> Click <strong className="text-foreground">&quot;+ Add Dish&quot;</strong> or <strong className="text-foreground">&quot;+ Category&quot;</strong> directly on the POS Counter tab to instantly expand your digital catalog with dietary tags (Veg 🟢, Non-Veg 🔴, Egg 🟡), SAC 996331, and 5% GST.</p>
                  <p>• <strong className="text-foreground">Subsequent KOT Rounds:</strong> Click <strong className="text-amber-950 font-bold">&quot;+ Round&quot;</strong> on any occupied table to fire Round 2 (Mains) or Round 3 (Desserts) to the kitchen (<code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">KOT-101-R2</code>) while keeping the table bill consolidated.</p>
                  <p>• <strong className="text-foreground">Split Billing Engine:</strong> Settle dining checks split 2 to 5 ways with independent payment methods (e.g., Split 1 via Cash, Split 2 via Scan-to-Pay UPI QR, Split 3 via EDC POS Card, and Split 4 charged to Room Folio).</p>
                  <p>• <strong className="text-foreground">Swiggy &amp; Zomato Online Delivery Hub &amp; Live API Integration:</strong> Centralized incoming orders feed from Swiggy, Zomato, and direct web ordering. Incoming orders trigger an audible double-tone chime and an <strong className="text-orange-950 font-bold">Accept / Reject Pop-up Modal</strong> with full diner address, cooking instructions, 1-click rejection reasons, and prep timers (15m, 20m, 25m, 30m, 45m). Once accepted, the order transitions to the active kitchen &amp; rider tracking box with <code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">📦 Food Ready &amp; Packed</code> alerts and thermal KOT printing. Click <strong className="text-foreground">&quot;⚙️ API &amp; Webhook Credentials&quot;</strong> to view live webhook URLs and enter merchant RIDs.</p>
                  <p>• <strong className="text-foreground">Live Item 86&apos;ing &amp; Multi-Station Kitchen Routing:</strong> Instantly toggle dishes out-of-stock (<code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">🔴 86 (Out)</code>) across dine-in, Swiggy, and Zomato in 1 click. Route orders automatically to department KDS screens (<strong className="text-foreground">🔥 Tandoor Station, 🍳 Main Curry, 🍸 Bar Counter, 🥗 Pantry &amp; Bakery</strong>).</p>
                  <p>• <strong className="text-foreground">Cashier Shifts &amp; Day-End Z-Report:</strong> Declare shift starting cash float, aggregate multi-tender collections (Cash, UPI, Card, Swiggy, Zomato, Room charges), audit cash drawer variance, and print official 80mm ESC/POS Day-End Z-Reports.</p>
                  <p>• <strong className="text-foreground">80mm ESC/POS Thermal Printing:</strong> Generates kitchen order slips (<code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">KotPrintModal</code>) and official customer tax bills (<code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">BillPrintModal</code>) with FSSAI, GSTIN, and 5% F&amp;B GST breakdown under SAC <code className="bg-slate-100 px-1 py-0.5 font-mono text-xs">996331</code>.</p>
                </div>
              </div>
            </div>

            {/* Step 8 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white shadow-xs">
                8
              </div>
              <div className="rounded-3xl border border-sky-300 bg-sky-50/30 p-6 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-sky-100 text-sky-900 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Key Hardware
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Brass Key Rack Management &amp; RFID Card Encoding Bridge
                    </h3>
                  </div>
                  <Link href="/keycards" className="text-xs font-bold text-sky-700 hover:underline">
                    Open Keycards ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• On guest arrival, navigate to <strong className="text-foreground">/keycards</strong>.</p>
                  <p>• <strong className="text-foreground">Heritage Brass Keys:</strong> Check the visual wooden pigeonhole rack. When handing the physical key tag to the guest, click <strong className="text-sky-950 font-bold">&quot;Hand to Guest&quot;</strong> to link possession to the active reservation.</p>
                  <p>• <strong className="text-foreground">RFID Electronic Locks:</strong> Connect any USB RFID reader via Web Serial API. Click <strong className="text-sky-950 font-bold">&quot;Encode New Keycard&quot;</strong> to write checkout expiry to MIFARE smart cards or issue digital QR mobile passes for contactless keyless entry.</p>
                  <p>• Upon checkout on <strong className="text-foreground">/billing</strong>, keys are returned to slot in 1 click, de-provisioning room access immediately.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 7: Housekeeping & Turndown SOP */}
      {/* ========================================================= */}
      {activeTab === 'housekeeping' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="rounded-3xl border border-teal-200 bg-teal-50/70 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-teal-950">
              Housekeeping &amp; Turndown SOP
            </h2>
            <p className="mt-1 text-sm text-teal-900 leading-relaxed font-medium">
              Standard Operating Procedures for floor attendants and housekeeping supervisors to transition room statuses and ensure pristine rooms for arriving guests.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  Room Status State Machine Transitions
                </h3>
                <Link href="/housekeeping" className="text-xs font-bold text-teal-800 hover:underline">
                  Open Housekeeping Board ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>1. When a guest checks out, the room status automatically flips to <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded text-xs font-bold">Cleaning</span>.</p>
                <p>2. The floor attendant performs linen change, sanitation, and replenishment of bathroom amenities.</p>
                <p>3. Once cleaned, the supervisor inspects the room and updates status to <span className="bg-blue-100 text-blue-900 px-2 py-0.5 rounded text-xs font-bold">Inspected</span>.</p>
                <p>4. Once fully approved, the room status is updated to <span className="bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded text-xs font-bold">Available (Ready)</span>, making it immediately sellable to front desk agents.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <h3 className="font-display text-lg font-black text-foreground">
                Maintenance &amp; Out of Order Protocols
              </h3>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• If plumbing, HVAC, or electrical issues occur, mark the room as <span className="bg-rose-100 text-rose-900 px-2 py-0.5 rounded text-xs font-bold">Maintenance</span> on <strong className="text-foreground">/housekeeping</strong>.</p>
                <p>• Maintenance rooms are automatically removed from sellable inventory on the Front Desk Tape Chart and OTA channels to prevent double booking.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-teal-200 bg-teal-50/40 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-black text-foreground">
                  Physical Brass Key &amp; Service Key Tag Protocol
                </h3>
                <Link href="/keycards" className="text-xs font-bold text-teal-800 hover:underline">
                  Open Key Rack ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• When attending to a vacant or cleaning room, collect the room key from the front desk key rack (<strong className="text-foreground">/keycards</strong>).</p>
                <p>• Ensure the key status reflects <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded text-xs font-bold">With Housekeeping</span> during turndown.</p>
                <p>• After servicing, return the key to its slot so receptionists can immediately issue it to incoming check-in guests.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
