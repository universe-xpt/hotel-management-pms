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

interface GuideModuleCard {
  route: string;
  displayRoute?: string;
  name: string;
  badge: string;
  minRole: string;
  rolesAllowed: string[];
  desc: string;
  actions: string[];
  icon: string;
  external?: boolean;
  noNavigation?: boolean;
}

export function GuideView({
  userRole,
  userEmail: _userEmail,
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
    if (userRole === 'housekeeping' || userRole === 'maintenance') return 'housekeeping';
    return 'frontdesk';
  }, [userRole, isPlatformFounder]);

  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [pageRoleFilter, setPageRoleFilter] = useState<string>('all');

  // Complete, verified module inventory matching live routes & permissions
  const allPages: GuideModuleCard[] = [
    {
      route: '/dashboard',
      name: "Today's Front Desk",
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Live operational command board. Displays KPI pulse cards, filterable floor-by-floor room grid (Available, Occupied, Cleaning, Maintenance), expected arrivals/departures, and onboarding progress.',
      actions: [
        'Instant walk-in check-in & folio shortcut',
        'Filter live room grid by status',
        'Monitor live occupancy % and turnover',
        'Track arrivals, in-house, and departures',
      ],
      icon: '📋',
    },
    {
      route: '/room-calendar',
      name: 'Room Booking Calendar',
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Interactive multi-day room availability matrix with drag-to-select booking across desktop, tablet, and mobile. Shows channel-coded reservation bars (Walk-In, Direct, MMT, Booking.com, Agoda, Corporate) and jump controls with CustomDatePicker.',
      actions: [
        'Drag-to-select stay dates & instant booking',
        'Jump dates with custom calendar & -1W/+1W shortcuts',
        'Inspect bookings color-coded by OTA/direct channel',
        '1-click jump to guest reservation or folio bill',
      ],
      icon: '📅',
    },
    {
      route: '/reservations',
      name: 'Bookings & Reservations',
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Complete reservation ledger supporting nightly, hourly day-use (2-hour minimum + 30-min grace), advance direct, and walk-in bookings using CustomDatePicker and CustomTimePicker, audit-logged manual tariff overrides, and WhatsApp confirmation vouchers.',
      actions: [
        'Create nightly, walk-in, or hourly day-use bookings',
        'Select dates & 24h times via custom calendar/clock UI',
        'Apply audit-logged manual rate overrides',
        'Send WhatsApp booking vouchers & manage cancellations',
      ],
      icon: '🛎️',
    },
    {
      route: '/guests',
      name: 'Guest Directory & KYC Vault',
      badge: 'Front Office',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'AES-256-GCM encrypted guest vault with client-side OCR DOB/ID extraction, UIDAI Section 29 8-digit Aadhaar/VID masking & auto-redaction modal, Passport MRZ parsing, Bulk CSV Import, Legal Hold, and 1-click WhatsApp birthday greetings.',
      actions: [
        'Client-side OCR Aadhaar (8-digit mask) & Passport redaction',
        'Pick DOB quickly via CustomDatePicker Month/Year grid',
        'Bulk import guest profiles from CSV',
        'Forensic document viewer with Legal Hold & birthday alerts',
      ],
      icon: '👤',
    },
    {
      route: '/billing',
      name: 'Bills & Payments',
      badge: 'Finance & GST',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Full cashiering folio engine compliant with 56th GST Council slabs (5% <= ₹7,500 without ITC; 18% > ₹7,500 under SAC 996311), Section 269ST/Rule 114B cash guards, Corporate City Ledger settlement, Hardware POS EDC integration, dynamic NPCI UPI QR, WhatsApp GST invoices, and statutory exports.',
      actions: [
        'Settle via UPI QR, EDC Card POS, Cash, or City Ledger',
        'Export GSTR-1 JSON & Tally XML statutory packs',
        'Configure Owner-exclusive Receiver Bank UPI VPA',
        'Dispatch 1-click WhatsApp tax invoices & print folios',
      ],
      icon: '💳',
    },
    {
      route: '/restaurant',
      name: 'Restaurant & Dining POS',
      badge: 'Dining & Kitchen',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Multi-outlet touch POS supporting Hotel Integrated Mode (charge to room bill at 5% F&B GST) and Standalone POS Mode. Includes Floor Plan zones, Table Shifting/Merging, Multi-round KOTs, 2–5 way Split Billing, Kitchen Orders Screen (KDS), Kitchen Ingredients & Stock (1-click Out-of-Stock toggle), Swiggy/Zomato webhook hub, Shift Z-Report, and 80mm thermal printing.',
      actions: [
        'Manage multiple dining outlets & floor zone tables',
        'Shift/merge tables, fire +Round KOTs & 2–5 way split bills',
        'Track Kitchen KDS queues, Recipe BOM stock & Out-of-Stock toggles',
        'Accept/reject Swiggy & Zomato orders + close Cashier Z-Report',
      ],
      icon: '🍽️',
    },
    {
      route: '/restaurant/captain',
      name: 'Captain Handheld POS',
      badge: 'Dining & Kitchen',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Mobile-first waiter and captain tableside ordering workspace designed for phones and iPad Mini handhelds. Fires instant kitchen KOT rounds and syncs straight to main POS and guest folios.',
      actions: [
        'Fast mobile table selection & menu search',
        'Fire tableside KOTs directly to Kitchen stations',
        'Track live occupied tables & running order rounds',
      ],
      icon: '📱',
    },
    {
      route: '/banquets',
      name: 'Banquets & Events',
      badge: 'Events & MICE',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Manage wedding receptions, corporate conferences, lawns, and halls. Tracks Morning/Evening/Full-Day session slots, per-pax menu packages, hall rental, decor/AV billing, advance/balance ledgers, and Function Prospectus (BEO) generation.',
      actions: [
        'Book halls & lawns via CustomDatePicker & slot selector',
        'Auto-calculate pax catering + hall rental + decor totals',
        'Track advance deposits & pending balance due',
        'Generate & print Function Prospectus / Banquet Event Order (BEO)',
      ],
      icon: '🎉',
    },
    {
      route: '/expenses',
      name: 'Petty Cash & Expenses',
      badge: 'Finance & Cash',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Daily operational petty cash voucher register for housekeeping supplies, repairs & maintenance, kitchen local purchases, utilities, and staff payouts with category & vendor reconciliation.',
      actions: [
        'Record front desk & operational petty cash vouchers',
        'Categorize expenses by vendor & cost head',
        'Monitor net petty cash balance & daily cash outflows',
      ],
      icon: '🧾',
    },
    {
      route: '/housekeeping',
      name: 'Housekeeping & Lost & Found',
      badge: 'Operations',
      minRole: 'housekeeping',
      rolesAllowed: ['housekeeping', 'frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Mobile-ready attendant board for 1-tap room turnaround (Cleaning → Inspected → Available), Do Not Disturb (DND) toggling, Maintenance defect ticketing, attendant dropdown assignment, and the Lost & Found Register.',
      actions: [
        '1-tap room turnaround & DND status toggles',
        'Select attendants from live staff dropdown (no typing)',
        'Flag & resolve room maintenance defect tickets',
        'Log & claim items in the Lost & Found Register',
      ],
      icon: '🧹',
    },
    {
      route: '/keycards',
      name: 'Room Keys & Locks',
      badge: 'Front Office & Security',
      minRole: 'frontdesk',
      rolesAllowed: ['housekeeping', 'frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Dual-mode key control supporting visual brass key rack tracking (In Slot, Issued to Guest, With Housekeeping, Lost), W3C Web Serial RFID MIFARE smart-card encoding, and contactless QR mobile guest passes.',
      actions: [
        'Manage physical brass key slots & custody state',
        'Pair USB RFID encoder via Web Serial API',
        'Issue digital QR mobile guest passes',
        'Revoke room key access immediately on checkout',
      ],
      icon: '🔑',
    },
    {
      route: '/compliance',
      name: 'Statutory BoI & Police Beat',
      badge: 'Statutory Compliance',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Mandatory Indian statutory compliance portal for filing Bureau of Immigration (BoI) Form C for foreign passport holders within 24 hours of check-in and exporting daily local Police Station Beat Registers.',
      actions: [
        'Submit BoI Form C for foreign national arrivals',
        'Generate daily local Police Beat register exports',
        'Audit Section 269ST cash limits & Rule 114B PAN rules',
      ],
      icon: '⚖️',
    },
    {
      route: '/night-audit',
      name: 'Daily Closing (Night Audit)',
      badge: 'Finance & Operations',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Idempotent end-of-day rollover engine. Advances business date, posts nightly room tariffs to active folios, reconciles cashier collections, and produces the Daily Manager Flash Report (ADR, RevPAR, Occupancy).',
      actions: [
        'Run 1-click end-of-day Night Audit rollover',
        'Post nightly accommodation charges idempotently',
        'Audit daily ADR, RevPAR & cashier settlement summary',
      ],
      icon: '🌙',
    },
    {
      route: '/inventory',
      name: 'Stores & Stock Inventory',
      badge: 'Management & Setup',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Centralized hotel stores and raw materials ledger. Tracks stock quantities, minimum reorder alerts, inventory categories, GRN purchase receipts, and Recipe BOM deductions tied to Kitchen Stock.',
      actions: [
        'Track raw material quantities & low-stock alerts',
        'Record purchase receipts & department stock issues',
        'Manage inventory categories & kitchen BOM links',
      ],
      icon: '📦',
    },
    {
      route: '/corporate',
      name: 'Corporate & City Ledger',
      badge: 'Management & B2B',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'B2B corporate company & travel agent ledger. Configures GSTIN profiles, negotiated corporate room tariffs, City Ledger credit limits, master folio transfers, and 30/60/90-day Accounts Receivable aging.',
      actions: [
        'Manage corporate & travel agent GSTIN accounts',
        'Track City Ledger outstanding AR & credit aging',
        'Accept Corporate Direct Billing in guest folios',
      ],
      icon: '🏢',
    },
    {
      route: '/channel-manager',
      name: 'Online Booking Sites (OTAs)',
      badge: 'Distribution',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Two-way OTA integration hub for MakeMyTrip, Booking.com, Agoda, Expedia, and Airbnb. Pushes live Availability, Rates & Inventory (ARI) updates and ingests OTA reservations with webhook audit logs.',
      actions: [
        'Configure OTA channel credentials & rate plans',
        'Push real-time ARI inventory updates',
        'Ingest OTA bookings & audit webhook sync logs',
      ],
      icon: '🌐',
    },
    {
      route: '/marketing',
      name: 'Guest Loyalty & Offers',
      badge: 'Marketing & CRM',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Guest retention & loyalty engine. Dispatches post-checkout WhatsApp review requests (Google Reviews & TripAdvisor), tracks Bronze-to-Kohinoor loyalty tiers, tailored guest preferences, and promotional campaigns.',
      actions: [
        'Dispatch 1-click WhatsApp Google/TripAdvisor review requests',
        'Manage guest loyalty tiers & tailored VIP preferences',
        'Broadcast targeted WhatsApp & email promo campaigns',
      ],
      icon: '💬',
    },
    {
      route: '/settings',
      name: 'Hotel Settings Hub',
      badge: 'Management & Setup',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Unified property control panel for Light/Dark appearance & accent color, rooms & tariffs, key system mode, restaurant outlets/menu/BOM, dynamic pricing rules, vendors, inventory categories, OTAs, Chart of Accounts, Night Audit schedule, concierge config, and staff setup.',
      actions: [
        'Customize Light/Dark mode & brand accent color',
        'Configure dynamic pricing rules, minibar & Recipe BOM',
        'Manage Chart of Accounts, vendors, OTAs & Night Audit schedule',
      ],
      icon: '⚙️',
    },
    {
      route: '/rooms',
      name: 'Rooms & Floors',
      badge: 'Property Setup',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Dedicated room inventory and tariff manager. Configure floor numbers, room types, nightly and hourly rates, max guest capacities, and bulk import rooms via CSV.',
      actions: [
        'Create room categories, nightly & hourly tariffs',
        'Add & assign rooms across property floors',
        'Bulk import room inventory via CSV',
      ],
      icon: '🚪',
    },
    {
      route: '/staff',
      name: 'Staff & Hierarchy Delegation',
      badge: 'HQ & Governance',
      minRole: 'manager',
      rolesAllowed: ['manager', 'owner', 'founder'],
      desc: 'Hierarchical team management enforcing role boundaries: Owners appoint General Managers, and GMs provision Front Desk & Housekeeping staff with Morning/Evening/Night shifts.',
      actions: [
        'Appoint GMs (Owner) and Front Desk / Housekeeping staff',
        'Assign shifts & manage active login access',
        'Enforce strict PostgreSQL & NestJS role boundaries',
      ],
      icon: '👥',
    },
    {
      route: '/income',
      name: 'Income, GL & Balance Sheet',
      badge: 'Executive & Finance',
      minRole: 'owner',
      rolesAllowed: ['owner', 'founder'],
      desc: 'Owner-exclusive financial command center combining USALI revenue analytics (Daily to Annual/Custom Date Range, ADR, RevPAR, Board Pack P&L print) with an integrated Double-Entry General Ledger (Chart of Accounts, Trial Balance, P&L Statement, and Certified Balance Sheet).',
      actions: [
        'Audit rolling gross/net revenue, ADR & RevPAR charts',
        'Inspect USALI Rooms vs F&B vs Ancillary & OTA split',
        'Review live Trial Balance, P&L & Certified Balance Sheet',
        'Print executive Board Pack financial statements',
      ],
      icon: '📈',
    },
    {
      route: '/super-admin',
      name: 'Multi-Hotel Portfolio Console',
      badge: 'HQ & Governance',
      minRole: 'owner',
      rolesAllowed: ['owner', 'founder'],
      desc: 'Multi-property management console for hospitality owners running multiple branches. Switch active property context cleanly with strict tenant isolation or add new hotel properties.',
      actions: [
        'Switch between owned hotel properties in 1 click',
        'Review room counts & status across branches',
        'Provision additional hotel properties',
      ],
      icon: '🏛️',
    },
    {
      route: '/upgrade',
      name: 'Plans & Subscription Billing',
      badge: 'Executive & Billing',
      minRole: 'owner',
      rolesAllowed: ['owner', 'founder'],
      desc: 'Compare Starter, Growth, and Enterprise Chain SaaS plans, review unlocked ERP feature entitlements, upgrade online via Razorpay Checkout, and view SaaS GST tax invoices.',
      actions: [
        'Inspect active plan limits & feature matrix',
        'Upgrade plan tiers via Razorpay Checkout',
        'View & download SaaS subscription invoices',
      ],
      icon: '💎',
    },
    ...(isPlatformFounder
      ? [
          {
            route: '/platform-admin',
            name: 'SaaS Founder HQ & Revenue',
            badge: 'Platform Super-Admin',
            minRole: 'founder',
            rolesAllowed: ['founder'],
            desc: 'Internal SaaS founder console tracking platform MRR, ARR, lifetime software revenue, client hotel directory, subscription tier switching, suspensions, and churn tracking.',
            actions: [
              'Monitor platform MRR, ARR & lifetime earnings',
              'Switch client hotel plans or suspend delinquent accounts',
              'Track clean-slate onboarding & retention churn',
            ],
            icon: '⚡',
          },
        ]
      : []),
    {
      route: '/profile',
      name: 'My Account & Preferences',
      badge: 'Personal Profile',
      minRole: 'housekeeping',
      rolesAllowed: ['housekeeping', 'frontdesk', 'manager', 'owner', 'founder'],
      desc: 'View your signed-in identity, role permissions summary, active hotel property context, and session controls.',
      actions: [
        'Verify active user identity & role assignment',
        'Confirm currently selected hotel property context',
      ],
      icon: '🪪',
    },
    {
      route: '/book/[slug]',
      displayRoute: `/book/${tenantSlug || 'hotel'}`,
      name: 'Direct Guest Booking Engine',
      badge: 'Public Portal',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Commission-free public reservation portal for direct guests. Displays live room availability, uses CustomDatePicker check-in/out selection, computes GST, collects advance UPI QR deposits, and injects stays straight into Room Calendar.',
      actions: [
        'Accept 0% commission direct guest reservations',
        'Collect advance UPI deposits to hotel receiving VPA',
        'Auto-sync bookings directly into /room-calendar',
      ],
      icon: '🏨',
      external: true,
    },
    {
      route: '/guest-portal',
      displayRoute: '/guest-portal · /guest/room-service/[room] · /scan-id/[id]',
      name: 'Guest QR Concierge & Room Service',
      badge: 'Guest Portals',
      minRole: 'frontdesk',
      rolesAllowed: ['frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Suite of guest-facing QR portals: In-Room Guest Concierge (Wi-Fi, hotel timings, towel/housekeeping requests), QR Room Service ordering straight to Kitchen KDS & Room Folio, and mobile camera KYC Scan-ID bridge.',
      actions: [
        'Order in-room dining straight to Kitchen KDS & folio',
        'Share Wi-Fi credentials, breakfast timings & towels',
        'Scan guest ID documents via mobile camera bridge',
      ],
      icon: '🛎️',
      external: true,
    },
    {
      route: '#ask-ai',
      displayRoute: '✨ Ask AI (Floating Copilot on All Pages)',
      name: 'AI Assistant & 360° Live RAG',
      badge: 'Global Copilot',
      minRole: 'housekeeping',
      rolesAllowed: ['housekeeping', 'frontdesk', 'manager', 'owner', 'founder'],
      desc: 'Always-available floating AI assistant (bottom-right ✨ Ask AI button). Supports natural-language timeframe queries across live rooms, arrivals, folios, stock, petty cash expenses, banquets, OTAs, corporate ledger, keycards, statutory GST/Audit guidance, and multi-hotel comparisons.',
      actions: [
        'Ask natural-language timeframe revenue & occupancy questions',
        'Query live floor room status, stock, expenses & banquets',
        'Compare performance across multi-hotel owner branches',
        'Get instant 56th GST, BoI Form C & Night Audit SOP help',
      ],
      icon: '🤖',
      noNavigation: true,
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
      badgeCls: 'bg-primary text-primary-foreground border-primary/40',
      icon: '⚡',
      desc: 'Master software administrator governing platform subscription MRR/ARR, tenant lifecycles, and cloud operations.',
    },
    owner: {
      label: 'Hotel Property Owner / Director',
      badgeCls: 'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30',
      icon: '👑',
      desc: 'Asset owner overseeing hotel P&L profitability, Double-Entry GL/Balance Sheet, multi-hotel switching, Receiver VPA banking, and leadership delegation.',
    },
    manager: {
      label: 'General Manager (GM) / Operations Lead',
      badgeCls: 'bg-blue-100 text-blue-950 border-blue-300 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30',
      icon: '👔',
      desc: 'Operational director managing staff shifts, OTA distribution, Night Audit, Stores Inventory, Corporate City Ledger, Loyalty CRM, and Settings Hub.',
    },
    frontdesk: {
      label: 'Front Desk Executive & Cashier',
      badgeCls: 'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
      icon: '🛎️',
      desc: 'Reception agent operating live check-ins, Room Calendar, Reservations, Encrypted KYC, Cashiering with 56th GST, Restaurant POS, Banquets, Petty Cash, Keys, and BoI Form C.',
    },
    housekeeping: {
      label: 'Housekeeping & Floor Attendant',
      badgeCls: 'bg-teal-100 text-teal-950 border-teal-300 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/30',
      icon: '🧹',
      desc: 'Turndown and room maintenance specialist managing cleaning states, DND status, Maintenance defect tickets, Lost & Found Register, and physical room keys.',
    },
  };

  const currentRoleKey = isPlatformFounder ? 'founder' : userRole;
  const currentMeta = roleMeta[currentRoleKey] ?? roleMeta.frontdesk;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="border-b border-border/80 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold uppercase tracking-wider text-foreground/90 shadow-2xs">
              Standard Operating Procedures (SOP)
            </span>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {propertyName}
            </span>
          </div>

          {/* Active User Access Level Chip */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground font-semibold">Your Access Level:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black uppercase tracking-wider shadow-2xs ${currentMeta.badgeCls}`}
            >
              <span>{currentMeta.icon}</span>
              <span>{currentMeta.label}</span>
            </span>
          </div>
        </div>

        <h1 className="mt-3 font-display text-2xl font-black tracking-tight text-foreground sm:text-4xl">
          Hospitality ERP Master Guide &amp; SOP Handbook
        </h1>
        <p className="mt-2 text-sm sm:text-base font-normal text-muted-foreground max-w-4xl leading-relaxed">
          Official operational handbook reflecting all live PMS modules, role permissions, custom calendar/clock controls, 56th GST Council tax rules, and departmental workflows.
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
            {currentMeta.desc} Use the tabs below to inspect every active module, the RBAC permission matrix, or your role-specific SOPs.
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
      <div className="rounded-2xl border border-border bg-card p-1.5 shadow-2xs flex flex-wrap items-center gap-1.5 w-full sm:inline-flex sm:w-auto max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('pages')}
          className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
          className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
            className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
          className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
          className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
          className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
          className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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
              Browse all live modules below or filter by access level to see what each role operates:
            </p>

            {/* Filter by Role */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-muted-foreground">Filter:</span>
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
                  className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer ${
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

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredPages.map((p) => {
              const isAllowedForMe = p.rolesAllowed.includes(currentRoleKey);
              const targetHref = p.route.includes('[slug]')
                ? p.route.replace('[slug]', tenantSlug || 'grand-azure')
                : p.route;
              const isExternalOrPublic = !!p.external;
              const cardClassName = `group flex flex-col justify-between rounded-3xl border p-5 sm:p-6 transition-all duration-200 ${
                isAllowedForMe
                  ? 'border-border bg-card shadow-xs hover:border-primary hover:shadow-md'
                  : 'border-border/70 bg-muted/20 opacity-80'
              }`;

              const cardBody = (
                <>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-3xl">{p.icon}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-lg bg-muted border border-border text-foreground px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider shadow-2xs">
                          {p.badge}
                        </span>
                        {isAllowedForMe ? (
                          <span className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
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
                    <p className="mt-0.5 text-xs font-mono text-primary font-bold break-all">
                      {p.displayRoute || targetHref}
                    </p>
                    <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">{p.desc}</p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-border space-y-2">
                    <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                      Key Capabilities:
                    </p>
                    <ul className="text-xs text-foreground space-y-1">
                      {p.actions.map((act, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black shrink-0">✓</span>
                          <span className="font-medium">{act}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              );

              if (p.noNavigation) {
                return (
                  <div key={p.route} className={cardClassName}>
                    {cardBody}
                  </div>
                );
              }

              return (
                <Link
                  key={p.route}
                  href={targetHref}
                  target={isExternalOrPublic ? '_blank' : undefined}
                  rel={isExternalOrPublic ? 'noopener noreferrer' : undefined}
                  className={cardClassName}
                >
                  {cardBody}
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
              Permissions across all modules are enforced at the Next.js route layer, NestJS Role Guards, and PostgreSQL Row Level Security (RLS).
            </p>
          </div>

          <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs sm:text-sm">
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
                <tbody className="divide-y divide-border font-medium text-foreground">
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Room Turnover, DND, Maintenance &amp; Lost/Found (`/housekeeping`)</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A (Platform)</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Live Rack &amp; Front Desk Arrivals (`/dashboard`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Room Booking Calendar Drag-to-Select (`/room-calendar`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Reservations &amp; Encrypted KYC Vault (`/reservations`, `/guests`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Cashiering, 56th GST, UPI QR, GSTR-1 &amp; Tally XML (`/billing`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr className="bg-indigo-50/40 dark:bg-indigo-500/10">
                    <td className="px-5 py-3 font-bold text-indigo-950 dark:text-indigo-200">
                      Hardware POS Terminal (EDC) Integration &amp; Charge Slips
                    </td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400 font-bold">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-bold">Operate &amp; Swipe</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access (Manage)</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access (Manage)</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A (Property Hardware)</td>
                  </tr>
                  <tr className="bg-amber-50/50 dark:bg-amber-500/10">
                    <td className="px-5 py-3 font-bold text-amber-950 dark:text-amber-200">
                      Configure Receiver UPI ID / Bank VPA (Settlement Authority)
                    </td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400 font-bold">Locked</td>
                    <td className="px-4 py-3 text-center text-muted-foreground font-semibold">🔒 Read-Only</td>
                    <td className="px-4 py-3 text-center text-muted-foreground font-semibold">🔒 Read-Only</td>
                    <td className="px-4 py-3 text-center text-amber-800 dark:text-amber-300 font-black">👑 Owner Exclusive (403 Gated)</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A (Property Bank)</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Restaurant POS, KDS, Kitchen Stock &amp; Captain POS (`/restaurant`, `/restaurant/captain`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Banquets &amp; Events + Petty Cash (`/banquets`, `/expenses`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Room Keys Rack, RFID Encoder &amp; BoI Form C (`/keycards`, `/compliance`)</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-semibold">Keys Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Stores Stock &amp; Corporate City Ledger (`/inventory`, `/corporate`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-muted-foreground">Billing City Ledger</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">OTA Channels, Loyalty CRM &amp; Settings Hub (`/channel-manager`, `/marketing`, `/settings`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Night Audit Rollover &amp; Staff Delegation (`/night-audit`, `/staff`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Audit + FD/HK Staff</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Hierarchy</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Direct Guest Booking &amp; QR Concierge (`/book/[slug]`, `/guest-portal`)</td>
                    <td className="px-4 py-3 text-center text-muted-foreground">View Only</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center text-emerald-700 dark:text-emerald-400 font-black">Full Access</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-emerald-600 dark:text-emerald-400 font-bold">Live Portal</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-3 font-bold text-foreground">Owner Income, Double-Entry GL, Multi-Hotel &amp; Plans (`/income`, `/super-admin`, `/upgrade`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-amber-800 dark:text-amber-300 font-black">👑 Owner Only</td>
                    <td className="px-4 py-3 text-center bg-muted/40 text-muted-foreground">N/A</td>
                  </tr>
                  <tr className="bg-muted/30">
                    <td className="px-5 py-3 font-bold text-indigo-950 dark:text-indigo-200">SaaS Platform Founder HQ (MRR) (`/platform-admin`)</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400">Locked</td>
                    <td className="px-4 py-3 text-center text-rose-600 dark:text-rose-400 font-bold">Locked (Customer)</td>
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
              Confidential operational procedures for managing SaaS recurring revenue (MRR/ARR), onboarding client hotels, managing subscription tiers, and monitoring retention.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  Procedure 1: Monitoring Software Recurring Revenue (MRR &amp; ARR)
                </h3>
                <Link href="/platform-admin" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
                  Open Founder HQ ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Navigate to <strong className="text-foreground">/platform-admin</strong>.</li>
                <li>• Inspect top-level cards: <strong className="text-foreground">Monthly Recurring Revenue (MRR)</strong> (Starter ₹1,999, Growth ₹5,999, Enterprise ₹19,999) and <strong className="text-foreground">Annual Run-Rate (ARR)</strong>.</li>
                <li>• Review <strong className="text-foreground">Lifetime Platform Income</strong> reconciling collected Razorpay / bank platform invoices and monitor <strong className="text-foreground">SaaS Net Churn %</strong>.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  Procedure 2: Client Subscription Management &amp; Tier Changes
                </h3>
                <Link href="/platform-admin" className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
                  Client Directory ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Search client tenants by organization name, code, or owner email in the Client Directory table.</li>
                <li>• Use the <strong className="text-foreground">Plan Switcher dropdown</strong> to upgrade plans as a property adds rooms, banquets, corporate City Ledger, or multiple branches.</li>
                <li>• Click <strong className="text-rose-700 dark:text-rose-400 font-bold">Suspend</strong> on overdue or paused tenants to freeze operational writes while retaining historical data safely.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  Procedure 3: Clean-Slate Self-Service Onboarding
                </h3>
                <Link href="/onboard" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                  Open Self-Service Onboarding ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Direct hoteliers to <strong className="text-foreground">/onboard</strong> to provision their tenant and primary property.</li>
                <li>• Supports <strong className="text-foreground">Clean Blank Slate (0 Rooms)</strong> or starter room categories, then tracks setup via the auto-hiding <strong className="text-foreground">Day 1 Hotel Launch Checklist</strong> on <strong className="text-foreground">/dashboard</strong>.</li>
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
          <div className="rounded-3xl border border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-amber-950 dark:text-amber-200">
              Hotel Property Owner &amp; Managing Director SOP
            </h2>
            <p className="mt-1 text-sm text-amber-900 dark:text-amber-100/80 leading-relaxed font-medium">
              Standard Operating Procedures for hotel owners and directors governing Income &amp; Double-Entry GL accounting, multi-hotel switching, Receiver VPA bank setup, SaaS upgrades, and executive AI analytics.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 1: Confidential Income Analytics, Double-Entry GL &amp; Balance Sheet
                </h3>
                <Link href="/income" className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline">
                  Open Owner Income ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Navigate to <strong className="text-foreground">/income</strong> (strictly gated to Property Owners).</p>
                <p>• Filter across <strong className="text-foreground">Daily, Weekly, Monthly, Quarterly, 6 Months, 1 Year, Financial Year, or Custom Date Range</strong> using <strong className="text-foreground">CustomDatePicker</strong>.</p>
                <p>• Audit USALI Rooms vs F&amp;B vs Banquets &amp; Ancillary split, ADR, RevPAR, OTA commission vs Direct share, and GSTR-1 tax summary.</p>
                <p>• Review live <strong className="text-foreground">Double-Entry General Ledger</strong> outputs: <strong className="text-foreground">Trial Balance, Profit &amp; Loss Statement, and Certified Balance Sheet</strong>, or click <strong className="text-foreground">&quot;Print Board Pack&quot;</strong>.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 2: Multi-Hotel Property Switching &amp; Portfolio AI Queries
                </h3>
                <Link href="/super-admin" className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline">
                  Open Multi-Hotel Console ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Switch between owned hotels directly from the sidebar/header property switcher or via <strong className="text-foreground">/super-admin</strong>.</p>
                <p>• Use <strong className="text-foreground">✨ Ask AI</strong> from any page to compare live revenue, occupancy, and arrivals across all properties in your organization.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 3: Leadership Delegation &amp; Subscription Plan Management
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/staff" className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline">
                    Staff Hierarchy ➔
                  </Link>
                  <Link href="/upgrade" className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline">
                    Plans &amp; Razorpay ➔
                  </Link>
                </div>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Appoint General Managers on <strong className="text-foreground">/staff</strong> and configure room tariffs via <strong className="text-foreground">/rooms</strong> or <strong className="text-foreground">/settings</strong>.</p>
                <p>• Review plan entitlements, upgrade tiers via <strong className="text-foreground">Razorpay Checkout</strong>, and download SaaS GST invoices on <strong className="text-foreground">/upgrade</strong>.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-amber-300 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-500/10 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-amber-200 text-amber-950 dark:bg-amber-500/25 dark:text-amber-200 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                    Owner Exclusive
                  </span>
                  <h3 className="font-display text-lg font-black text-foreground">
                    SOP 4: Receiver UPI ID &amp; Bank Settlement VPA Configuration
                  </h3>
                </div>
                <Link href="/billing" className="text-xs font-bold text-amber-900 dark:text-amber-300 hover:underline">
                  Open Billing &amp; UPI Settings ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• On <strong className="text-foreground">/billing</strong> (or <strong className="text-foreground">/settings</strong>), click <strong className="text-foreground">&quot;Quick Edit UPI ID&quot; / &quot;Configure Receiving Account&quot;</strong> to set your official merchant VPA.</p>
                <p>• Example VPAs: <code className="bg-muted px-1.5 py-0.5 rounded border border-border text-foreground font-bold font-mono">hotel@icici</code> or <code className="bg-muted px-1.5 py-0.5 rounded border border-border text-foreground font-bold font-mono">property@okhdfcbank</code>.</p>
                <p>• <strong className="text-amber-950 dark:text-amber-300 font-bold">Cryptographic Access Guard:</strong> Only the <strong className="text-foreground">Owner</strong> role can modify receiving bank VPAs; GMs and Front Desk have read-only visibility and receive a <code className="bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300 px-1 py-0.5 rounded font-mono text-xs font-bold">403 Forbidden</code> guard on write attempts.</p>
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
          <div className="rounded-3xl border border-blue-200 bg-blue-50/70 dark:border-blue-500/30 dark:bg-blue-500/10 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-blue-950 dark:text-blue-200">
              General Manager (GM) &amp; Operations Lead SOP
            </h2>
            <p className="mt-1 text-sm text-blue-900 dark:text-blue-100/80 leading-relaxed font-medium">
              Operational handbook for General Managers overseeing daily room yield, OTA channel parity, Stores Inventory &amp; Kitchen BOM, Corporate City Ledger, Night Audit, Loyalty CRM, and Property Settings.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  GM SOP 1: Morning Briefing, Live Rack &amp; Room Calendar Review
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/dashboard" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    Today&apos;s Board ➔
                  </Link>
                  <Link href="/room-calendar" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    Room Calendar ➔
                  </Link>
                </div>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• At 08:00 hrs, inspect <strong className="text-foreground">/dashboard</strong> for occupancy %, arrivals, departures, and any Maintenance rooms.</li>
                <li>• Verify turnover priorities and unresolved Maintenance tickets or Lost &amp; Found items on <strong className="text-foreground">/housekeeping</strong>.</li>
                <li>• Review upcoming 7–14 day room allocations and direct/OTA booking mix on <strong className="text-foreground">/room-calendar</strong>.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  GM SOP 2: OTA Channels, Direct Booking Engine &amp; Corporate City Ledger
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/channel-manager" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    OTAs ➔
                  </Link>
                  <Link href="/corporate" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    City Ledger ➔
                  </Link>
                </div>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Push real-time ARI updates to MakeMyTrip, Booking.com, Agoda, Expedia &amp; Airbnb from <strong className="text-foreground">/channel-manager</strong> and monitor webhook logs.</li>
                <li>• Share your 0%-commission direct booking link (<code className="bg-muted px-1.5 py-0.5 rounded border border-border text-foreground font-mono text-xs font-bold">/book/{tenantSlug}</code>) to bypass 18–25% OTA commissions.</li>
                <li>• On <strong className="text-foreground">/corporate</strong>, maintain negotiated B2B tariffs, GSTIN billing profiles, and monitor 30/60/90-day City Ledger AR balances.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  GM SOP 3: Stores Inventory, Night Audit, Loyalty CRM &amp; Settings Hub
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/inventory" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    Inventory ➔
                  </Link>
                  <Link href="/night-audit" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    Night Audit ➔
                  </Link>
                  <Link href="/marketing" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    Loyalty CRM ➔
                  </Link>
                  <Link href="/settings" className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">
                    Settings Hub ➔
                  </Link>
                </div>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• Audit low-stock raw materials and Kitchen Recipe BOM consumption on <strong className="text-foreground">/inventory</strong>.</li>
                <li>• Run 1-click daily closing at 23:59 hrs on <strong className="text-foreground">/night-audit</strong> and review ADR, RevPAR, and total daily revenue.</li>
                <li>• Use <strong className="text-foreground">/marketing</strong> for post-checkout Google/TripAdvisor review outreach and seasonal WhatsApp/email promo broadcasts.</li>
                <li>• Configure dynamic pricing rules, outlets, vendors, Chart of Accounts, auto-close time, and Light/Dark theme inside <strong className="text-foreground">/settings</strong>.</li>
              </ul>
            </div>

            <div className="rounded-3xl border border-indigo-200 bg-indigo-50/40 dark:border-indigo-500/30 dark:bg-indigo-500/10 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-100 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                    Hardware POS Fleet
                  </span>
                  <h3 className="font-display text-lg font-black text-foreground">
                    GM SOP 4: Hardware POS EDC Terminal Management &amp; Ask AI Checks
                  </h3>
                </div>
                <Link href="/billing" className="text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:underline">
                  Manage POS Machines ➔
                </Link>
              </div>
              <ul className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <li>• On <strong className="text-foreground">/billing</strong>, manage connected EDC terminals (<strong className="text-foreground">Pine Labs Plutus, Paytm Smart POS, Razorpay EzeTap, Innoviti, USB Serial</strong>) and run pre-shift <strong className="text-foreground">Test Ping</strong> latency checks.</li>
                <li>• Query <strong className="text-foreground">✨ Ask AI</strong> anytime for live stock levels, today&apos;s petty cash spend, upcoming banquets, or OTA sync status.</li>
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
          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-emerald-950 dark:text-emerald-200">
              Front Desk &amp; Cashiering SOP (Guest Lifecycle)
            </h2>
            <p className="mt-1 text-sm text-emerald-900 dark:text-emerald-100/80 leading-relaxed font-medium">
              Step-by-step SOPs for receptionists and cashiers covering booking calendar allocation, encrypted KYC &amp; Form C, 56th GST cashiering, UPI/EDC/City Ledger settlements, Restaurant POS, Banquets, Petty Cash, and Keycards.
            </p>
          </div>

          <div className="relative pl-10 sm:pl-12 space-y-6 before:absolute before:bottom-3 before:left-4 before:top-3 before:w-0.5 before:bg-border">
            {/* Step 1 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                1
              </div>
              <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-foreground">
                    Booking on Room Calendar &amp; Custom Date/Time Reservations
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href="/room-calendar" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      Room Calendar ➔
                    </Link>
                    <Link href="/reservations" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      Reservations ➔
                    </Link>
                  </div>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Open <strong className="text-foreground">/room-calendar</strong> and drag across check-in to check-out dates on any room row to pre-fill a reservation.</p>
                  <p>• On <strong className="text-foreground">/reservations</strong>, pick Check-in/out dates via <strong className="text-foreground">CustomDatePicker</strong> and 24-hour times via <strong className="text-foreground">CustomTimePicker</strong> (supports nightly stays &amp; hourly stays with 2h minimum and 30-min grace).</p>
                  <p>• Share confirmation details instantly via the <strong className="text-foreground">WhatsApp Voucher</strong> modal.</p>
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                2
              </div>
              <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-foreground">
                    Encrypted KYC Verification, OCR Masking &amp; BoI Form C
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href="/guests" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      Guest Directory ➔
                    </Link>
                    <Link href="/compliance" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      Compliance ➔
                    </Link>
                  </div>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Register guests on <strong className="text-foreground">/guests</strong> (or via Bulk CSV Import). Client-side OCR auto-extracts DOB &amp; ID type and masks the first 8 Aadhaar/VID digits per UIDAI Section 29 before AES-256-GCM encryption.</p>
                  <p>• <strong className="text-rose-700 dark:text-rose-400 font-bold">Foreign National Statutory Duty:</strong> File <strong className="text-foreground">Bureau of Immigration (BoI) Form C</strong> on <strong className="text-foreground">/compliance</strong> within 24 hours of arrival.</p>
                  <p>• Upon arrival, click <strong className="text-foreground">&quot;Check-In Guest&quot;</strong> so room state transitions from <span className="bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300 px-2 py-0.5 rounded text-xs font-bold">Ready</span> to <span className="bg-blue-100 text-blue-900 dark:bg-blue-500/20 dark:text-blue-300 px-2 py-0.5 rounded text-xs font-bold">Occupied</span>.</p>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                3
              </div>
              <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-foreground">
                    Cashiering, 56th GST Council Slabs, City Ledger &amp; Statutory Exports
                  </h3>
                  <Link href="/billing" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                    Open Cashiering ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• At checkout, open the guest folio on <strong className="text-foreground">/billing</strong>.</p>
                  <p>• Verify automatic 56th GST Council slabs under SAC <code className="bg-muted px-1 py-0.5 rounded font-mono text-xs">996311</code>: <strong className="text-foreground">5%</strong> (2.5% CGST + 2.5% SGST, without ITC) when tariff &le; ₹7,500; <strong className="text-foreground">18%</strong> (9% CGST + 9% SGST, with ITC) when tariff &gt; ₹7,500.</p>
                  <p>• <strong className="text-rose-700 dark:text-rose-400 font-bold">Section 269ST &amp; Rule 114B Guard:</strong> Cash settlements &ge; ₹2,00,000 per stay are blocked automatically, and cash &gt; ₹50,000 requires PAN verification.</p>
                  <p>• Settle corporate guests cleanly via <strong className="text-foreground">Corporate Direct Billing (City Ledger)</strong>, and download <strong className="text-foreground">GSTR-1 JSON</strong> / <strong className="text-foreground">Tally XML</strong> packs directly from the top bar.</p>
                </div>
              </div>
            </div>

            {/* Step 4 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                4
              </div>
              <div className="rounded-3xl border border-emerald-300 bg-emerald-50/30 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      UPI QR &amp; WhatsApp
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Dynamic NPCI Scan-to-Pay QR &amp; WhatsApp GST Invoice Dispatch
                    </h3>
                  </div>
                  <Link href="/billing" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                    Open Folio QR ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Select <strong className="text-foreground">UPI / QR Code</strong> in folio settlement to render an exact-amount NPCI QR linked to the Owner&apos;s verified VPA with a live 10-minute timer, then record the 12-digit UTR.</p>
                  <p>• Use <strong className="text-foreground">&quot;WhatsApp Invoice&quot;</strong> on settled folios to send branded tax invoice details straight to the guest&apos;s phone.</p>
                </div>
              </div>
            </div>

            {/* Step 5 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                5
              </div>
              <div className="rounded-3xl border border-indigo-300 bg-indigo-50/30 dark:border-indigo-500/30 dark:bg-indigo-500/10 p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-100 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      EDC Hardware
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Hardware POS EDC Card &amp; Contactless Tap Settlement
                    </h3>
                  </div>
                  <Link href="/billing" className="text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:underline">
                    Open POS Settlement ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Choose <strong className="text-foreground">POS Machine (Connected EDC Terminal)</strong>, pick the desk terminal, and click <strong className="text-foreground">&quot;Send to POS Machine&quot;</strong>.</p>
                  <p>• Once the guest completes chip/NFC tap and PIN, the ERP captures the Bank RRN &amp; Auth Code and produces a printable thermal charge slip.</p>
                </div>
              </div>
            </div>

            {/* Step 6 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                6
              </div>
              <div className="rounded-3xl border border-amber-300 bg-amber-50/30 dark:border-amber-500/30 dark:bg-amber-500/10 p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Aura Dine &amp; Captain
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Restaurant POS, Captain Handheld, KDS &amp; QR Room Service
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href="/restaurant" className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline">
                      Restaurant POS ➔
                    </Link>
                    <Link href="/restaurant/captain" className="text-xs font-bold text-amber-800 dark:text-amber-300 hover:underline">
                      Captain Mode ➔
                    </Link>
                  </div>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Switch outlets (<strong className="text-foreground">+ Add</strong> / <strong className="text-foreground">Outlets</strong>) and toggle <strong className="text-foreground">Hotel Integrated</strong> vs <strong className="text-foreground">Standalone POS</strong> mode.</p>
                  <p>• Manage Floor Zones &amp; Tables (<strong className="text-foreground">Shift ➔</strong>, <strong className="text-foreground">Merge 🔗</strong>), fire <strong className="text-foreground">+ Round</strong> KOTs, split checks 2–5 ways, and post charges to Guest Room Folios at 5% F&amp;B GST (SAC <code className="bg-muted px-1 py-0.5 rounded font-mono text-xs">996331</code>).</p>
                  <p>• Operate <strong className="text-foreground">Captain Handheld Mode</strong> (<code className="bg-muted px-1 py-0.5 rounded font-mono text-xs">/restaurant/captain</code>), accept/reject Swiggy &amp; Zomato orders with prep timers, mark out-of-stock items in Kitchen Stock, track Kitchen KDS stations, and close Cashier Shift Z-Reports.</p>
                </div>
              </div>
            </div>

            {/* Step 7 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                7
              </div>
              <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-purple-100 text-purple-900 dark:bg-purple-500/20 dark:text-purple-300 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Events &amp; Cash Desk
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Banquets / Events (BEO) &amp; Petty Cash Expense Vouchers
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href="/banquets" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      Banquets ➔
                    </Link>
                    <Link href="/expenses" className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      Petty Cash ➔
                    </Link>
                  </div>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• On <strong className="text-foreground">/banquets</strong>, book lawns &amp; halls using <strong className="text-foreground">CustomDatePicker</strong>, select Morning/Evening/Full-Day slots, track advances, and generate the <strong className="text-foreground">Function Prospectus (BEO)</strong>.</p>
                  <p>• Log shift petty cash disbursements on <strong className="text-foreground">/expenses</strong> with expense category and vendor details to keep cash drawers balanced at handover.</p>
                </div>
              </div>
            </div>

            {/* Step 8 */}
            <div className="relative">
              <div className="absolute -left-10 sm:-left-12 top-0 grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-xs">
                8
              </div>
              <div className="rounded-3xl border border-sky-300 bg-sky-50/30 dark:border-sky-500/30 dark:bg-sky-500/10 p-5 sm:p-6 shadow-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-300 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                      Key Hardware
                    </span>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Brass Key Rack, Web Serial RFID Encoder &amp; QR Passes
                    </h3>
                  </div>
                  <Link href="/keycards" className="text-xs font-bold text-sky-700 dark:text-sky-300 hover:underline">
                    Open Keycards ➔
                  </Link>
                </div>
                <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-1.5">
                  <p>• Issue physical brass keys (<strong className="text-foreground">&quot;Hand to Guest&quot;</strong>), encode RFID MIFARE smart cards via USB Web Serial, or generate digital QR guest passes on <strong className="text-foreground">/keycards</strong>.</p>
                  <p>• Return keys to slot or de-provision cards immediately upon guest checkout.</p>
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
          <div className="rounded-3xl border border-teal-200 bg-teal-50/70 dark:border-teal-500/30 dark:bg-teal-500/10 p-6 sm:p-7 shadow-xs">
            <h2 className="font-display text-xl sm:text-2xl font-black text-teal-950 dark:text-teal-200">
              Housekeeping, Maintenance &amp; Lost &amp; Found SOP
            </h2>
            <p className="mt-1 text-sm text-teal-900 dark:text-teal-100/80 leading-relaxed font-medium">
              Standard Operating Procedures for floor attendants and housekeeping supervisors using mobile room turnaround, DND flags, maintenance defect tickets, and the Lost &amp; Found Register.
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 1: Room Turnaround States, DND Flag &amp; Attendant Selection
                </h3>
                <Link href="/housekeeping" className="text-xs font-bold text-teal-700 dark:text-teal-300 hover:underline">
                  Open Housekeeping Board ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>1. Checkout rooms flip automatically to <span className="bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 px-2 py-0.5 rounded text-xs font-bold">Cleaning</span>; toggle <span className="bg-purple-100 text-purple-900 dark:bg-purple-500/20 dark:text-purple-300 px-2 py-0.5 rounded text-xs font-bold">DND</span> when occupied guests request privacy.</p>
                <p>2. Select the assigned attendant directly from the <strong className="text-foreground">Attendant Name dropdown</strong> (populated from active property staff) before logging turnaround.</p>
                <p>3. Advance status from <span className="bg-blue-100 text-blue-900 dark:bg-blue-500/20 dark:text-blue-300 px-2 py-0.5 rounded text-xs font-bold">Inspected</span> to <span className="bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300 px-2 py-0.5 rounded text-xs font-bold">Available (Ready)</span> so rooms become immediately sellable at Reception.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-border bg-card p-6 sm:p-7 shadow-sm space-y-3">
              <h3 className="font-display text-lg font-black text-foreground">
                SOP 2: Maintenance Ticket Logging &amp; Lost &amp; Found Register
              </h3>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• <strong className="text-foreground">Maintenance Defects:</strong> Click the maintenance button on any room card to file a <span className="bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-300 px-2 py-0.5 rounded text-xs font-bold">Maintenance</span> defect modal (plumbing, HVAC, electrical). Maintenance rooms are withheld from sellable inventory until repaired &amp; certified clean.</p>
                <p>• <strong className="text-foreground">Lost &amp; Found Register:</strong> Switch to the <strong className="text-foreground">Lost &amp; Found</strong> tab on <strong className="text-foreground">/housekeeping</strong> to log found items with Room/Location, Category, Safe Locker location, and <strong className="text-foreground">Finder Name</strong> chosen from the floor-attendant dropdown.</p>
              </div>
            </div>

            <div className="rounded-3xl border border-teal-200 bg-teal-50/40 dark:border-teal-500/30 dark:bg-teal-500/10 p-6 sm:p-7 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-black text-foreground">
                  SOP 3: Physical Brass Key &amp; Service Key Tag Protocol
                </h3>
                <Link href="/keycards" className="text-xs font-bold text-teal-700 dark:text-teal-300 hover:underline">
                  Open Key Rack ➔
                </Link>
              </div>
              <div className="text-xs sm:text-sm text-foreground/90 leading-relaxed space-y-2">
                <p>• Collect the service key on <strong className="text-foreground">/keycards</strong> and ensure rack state reflects <span className="bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 px-2 py-0.5 rounded text-xs font-bold">With Housekeeping</span> during servicing.</p>
                <p>• Return keys promptly to the pigeonhole rack once inspection completes.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
