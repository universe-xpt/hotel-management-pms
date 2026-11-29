import { Injectable, Logger } from '@nestjs/common';
import { AuthUser } from '../common/current-user';
import { DbService } from '../db/db.service';

export interface PropertyLiveSummary {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  isCurrent: boolean;
  totalRooms: number;
  occupiedRooms: number;
  occupancyPercent: number;
  todayIncome: number;
  monthIncome: number;
  activeBookings: number;
  todayArrivals: number;
  todayDepartures: number;
  unsettledFolioBalance: number;
  roomBreakdown: {
    ready: number;
    dirty: number;
    maintenance: number;
    outOfOrder: number;
  };
}

export interface RagSnippet {
  id: string;
  category: string;
  title: string;
  content: string;
  keywords: string[];
}

export interface TimeFrameSpec {
  key: 'today' | 'yesterday' | 'tomorrow' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'last_7_days' | 'last_30_days' | 'this_year' | 'last_year';
  label: string;
  startSql: string;
  endSql: string;
  isPast: boolean;
  isFuture: boolean;
  isExplicit: boolean;
}

export const PMS_KNOWLEDGE_BASE: RagSnippet[] = [
  {
    id: 'gst-compliance-56th',
    category: 'Billing & GST',
    title: 'Indian Hotel GST Statutory Slabs (56th GST Council)',
    content: `Under Indian GST law and 56th GST Council notifications (effective 22-Sep-2025):
- SAC 996311 (Hotel Accommodation):
  * Daily declared room tariff <= Rs 7,500: Taxed at 5% GST without Input Tax Credit (ITC).
  * Daily declared room tariff > Rs 7,500 (even by 1 paisa): Taxed at 18% GST with ITC.
  * Note: The slab applies strictly to the per-room per-day declared tariff, NOT the multi-day booking total.
- SAC 996331 (Restaurant Dining / Room Service):
  * Restaurant dining in hotels: 5% GST without ITC.
- Interstate Reservations: Billed with 100% IGST.
- Intrastate Reservations: Split 50% CGST + 50% SGST with odd-paisa balancing.
- Rule 114B Income Tax Act: Any cash payment exceeding Rs 50,000 requires a mandatory valid PAN card number.
- Section 269ST Income Tax Act: Cash transactions of Rs 2,00,000 or more in a single day are strictly prohibited. Settle via Card, UPI, or Bank Transfer.`,
    keywords: ['gst', 'tax', '5%', '18%', 'slab', 'tariff', 'rule 114b', 'pan', 'cash', '269st', 'sac', '996311', 'cgst', 'sgst', 'igst'],
  },
  {
    id: 'room-calendar-booking',
    category: 'Front Desk',
    title: 'Room Calendar & Availability Grid Operations',
    content: `The Room Calendar provides a live 14-day tape chart for hotel rooms:
- To book a room: Click or drag across available dates on any room row.
- Day-Use / Hourly Bookings: Toggle the Rate Mode to 'Hourly' for same-day transient stays.
- Extending Stays: Open the reservation folio, adjust check-out date, and recalculate room tariffs.
- Color Indicators: Green represents checked-in in-house guests, Yellow/Gold indicates check-in night, Dark Blue indicates reserved stays, and Red highlights maintenance or out-of-order rooms.`,
    keywords: ['calendar', 'booking', 'reserve', 'availability', 'tape chart', 'hourly', 'day use', 'extend', 'dates'],
  },
  {
    id: 'night-audit-closing',
    category: 'Night Audit',
    title: 'Daily Closing and Night Audit Workflow',
    content: `Night Audit finalizes each business day:
1. Verify All Arrivals: Ensure all arriving guests for the day have been checked in or marked no-show.
2. Settle Open Folios: Ensure room charges for the day are posted accurately.
3. Run Daily Closing: Click 'Run Night Audit' in /night-audit to lock the business date and advance the system date by 1 day.
4. An advisory hashtext lock protects properties from concurrent collision during rollover.`,
    keywords: ['night audit', 'daily closing', 'rollover', 'business date', 'close day', 'audit', 'advance the system date'],
  },
  {
    id: 'kyc-identity-masking',
    category: 'KYC & Privacy',
    title: 'Guest KYC & Statutory ID Redaction (UIDAI Sec 29 & DPDP Act)',
    content: `For Indian hotels under DPDP Act 2023 and Section 29 of the Aadhaar Act:
- Aadhaar Card: The first 8 digits (XXXX XXXX) and 2D demographic QR code must be permanently blacked out before saving. Only the last 4 digits may be stored.
- PAN Card: Middle 4 digits and specimen signature are masked.
- Driving License & Voter ID: Holder signatures and barcodes are redacted.
- Passport & Form C: The 2-line bottom MRZ strip is redacted while extracting DOB and passport number for police arrival registers.
- All documents are encrypted in-transit and at-rest using AES-256-GCM with zero-desktop download protection.`,
    keywords: ['kyc', 'aadhaar', 'masking', 'redaction', 'uidai', 'section 29', 'pan', 'passport', 'mrz', 'form c', 'identity'],
  },
  {
    id: 'fnb-dining-pos',
    category: 'Restaurant POS',
    title: 'Aura Dine Multi-Outlet Restaurant & Room Service',
    content: `Aura Dine manages restaurant outlets, room service, and food deliveries:
- Table Management: Merge tables, transfer rounds, or split dining bills between cash, card, and UPI.
- Room Folio Posting: Bill food orders directly to a checked-in guest room folio with 1 click under SAC 996331 at 5% GST.
- Multi-Round KOTs: Punch subsequent rounds (Starters, Mains, Desserts) with individual thermal kitchen tickets.
- Delivery Aggregators: Sync menu availability and live order webhooks with Zomato and Swiggy.`,
    keywords: ['restaurant', 'dining', 'kot', 'food', 'table', 'pos', 'room service', 'zomato', 'swiggy', 'split bill', 'aura dine'],
  },
  {
    id: 'multi-property-switching',
    category: 'Multi-Property',
    title: 'Multi-Hotel Property Management for Owners',
    content: `Property Owners with multiple hotels can:
- Switch properties instantly using the top property dropdown switcher.
- Access cross-property analytics, comparing occupancy, revenue, and daily collections across branches.
- Maintain separate room inventories, bank receiver VPAs, staff rosters, and tax numbers per property under one enterprise billing account.`,
    keywords: ['multi-property', 'multi-hotel', 'hotel', 'hotels', 'branch', 'branches', 'switch property', 'owner', 'chain', 'portfolio'],
  },
  {
    id: 'direct-booking-engine',
    category: 'Direct Bookings',
    title: 'Commission-Free Direct Guest Booking Engine (/book/[slug])',
    content: `Hotels can take commission-free guest reservations via their dedicated public booking link:
- Bypasses 18% to 25% OTA commissions charged by MakeMyTrip and Booking.com.
- Collects guest contact details, stay dates, and advance UPI QR payments.
- Directly creates confirmed bookings on the Front Desk Room Rack with instant inventory locking.`,
    keywords: ['direct booking', 'commission free', 'slug', 'public portal', 'ota fees', 'website booking'],
  },
  {
    id: 'hardware-pos-machines',
    category: 'Card Terminals',
    title: 'Hardware EDC POS Machine Integration',
    content: `Supports physical card swipe/tap terminals (Pine Labs Plutus, Paytm Smart POS, Innoviti uniPAY, Razorpay EzeTap, Ingenico Lane IP):
- Sends amount to physical pinpad over IP or USB Web Serial.
- Records Bank RRN, Auth Code, and EMV chip verification.
- Generates compliant thermal card charge slips.`,
    keywords: ['pos machine', 'edc', 'card swipe', 'pine labs', 'paytm pos', 'innoviti', 'terminal', 'credit card'],
  },
  {
    id: 'statutory-police-boi',
    category: 'Compliance',
    title: 'Police Beat Sheet & Bureau of Immigration (BoI) Form C',
    content: `Statutory Indian hotel guest compliance:
- Form C: Mandatory filing for foreign national guests within 24 hours of arrival under Registration of Foreigners Rules.
- Police Beat Register: Daily local police station guest arrival sheet export with photo IDs and vehicle numbers.`,
    keywords: ['police beat', 'form c', 'boi', 'foreign guest', 'immigration', 'compliance', 'statutory'],
  },
];

@Injectable()
export class AiService {
  private readonly logger = new Logger('AiService');

  constructor(private readonly db: DbService) {}

  /**
   * Intelligently parses timeframe expressions from user natural-language queries.
   */
  parseTimeFrame(query: string): TimeFrameSpec {
    const q = query.toLowerCase();

    if (q.includes('yesterday')) {
      return {
        key: 'yesterday',
        label: 'Yesterday',
        startSql: "current_date - interval '1 day'",
        endSql: 'current_date',
        isPast: true,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('tomorrow')) {
      return {
        key: 'tomorrow',
        label: 'Tomorrow',
        startSql: "current_date + interval '1 day'",
        endSql: "current_date + interval '2 days'",
        isPast: false,
        isFuture: true,
        isExplicit: true,
      };
    }

    if (q.includes('last week') || q.includes('past week') || q.includes('prev week') || q.includes('previous week')) {
      return {
        key: 'last_week',
        label: 'Last Week',
        startSql: "date_trunc('week', current_date - interval '7 days')",
        endSql: "date_trunc('week', current_date)",
        isPast: true,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('this week') || q.includes('current week')) {
      return {
        key: 'this_week',
        label: 'This Week',
        startSql: "date_trunc('week', current_date)",
        endSql: "current_date + interval '1 day'",
        isPast: false,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('last month') || q.includes('past month') || q.includes('previous month')) {
      return {
        key: 'last_month',
        label: 'Last Month',
        startSql: "date_trunc('month', current_date - interval '1 month')",
        endSql: "date_trunc('month', current_date)",
        isPast: true,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('this month') || q.includes('current month') || q.includes('mtd') || q.includes('month to date')) {
      return {
        key: 'this_month',
        label: 'This Month',
        startSql: "date_trunc('month', current_date)",
        endSql: "current_date + interval '1 day'",
        isPast: false,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('last 7 days') || q.includes('past 7 days') || q.includes('7 days')) {
      return {
        key: 'last_7_days',
        label: 'Last 7 Days',
        startSql: "current_date - interval '7 days'",
        endSql: "current_date + interval '1 day'",
        isPast: true,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('last 30 days') || q.includes('past 30 days') || q.includes('30 days')) {
      return {
        key: 'last_30_days',
        label: 'Last 30 Days',
        startSql: "current_date - interval '30 days'",
        endSql: "current_date + interval '1 day'",
        isPast: true,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('this year') || q.includes('current year') || q.includes('ytd') || q.includes('year to date') || q.includes('annual')) {
      return {
        key: 'this_year',
        label: 'This Year (YTD)',
        startSql: "date_trunc('year', current_date)",
        endSql: "current_date + interval '1 day'",
        isPast: false,
        isFuture: false,
        isExplicit: true,
      };
    }

    if (q.includes('last year') || q.includes('previous year')) {
      return {
        key: 'last_year',
        label: 'Last Year',
        startSql: "date_trunc('year', current_date - interval '1 year')",
        endSql: "date_trunc('year', current_date)",
        isPast: true,
        isFuture: false,
        isExplicit: true,
      };
    }

    // Default: Today
    return {
      key: 'today',
      label: 'Today',
      startSql: 'current_date',
      endSql: "current_date + interval '1 day'",
      isPast: false,
      isFuture: false,
      isExplicit: q.includes('today') || q.includes('tonight') || q.includes('now'),
    };
  }

  /**
   * Retrieves live operational metrics for all properties owned by this user under their tenant account.
   */
  async getOwnerPropertiesSummary(user: AuthUser): Promise<PropertyLiveSummary[]> {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      // Find all active properties this user owns or manages under their tenant
      let propertiesRes = await c.query(
        `select distinct p.id, p.name, p.timezone, p.currency, p.is_default
         from properties p
         left join property_users pu on pu.property_id = p.id and pu.tenant_id = p.tenant_id and pu.user_id = $1
         where p.tenant_id = $2 and p.status = 'active'
           and ($3 in ('owner', 'platform_admin', 'super_admin') or pu.role in ('owner', 'manager'))
         order by p.is_default desc, p.name`,
        [user.id, user.tenantId, user.role],
      );

      // Fallback: If no explicit match but user has a current propertyId
      if (propertiesRes.rows.length === 0 && user.propertyId) {
        propertiesRes = await c.query(
          `select p.id, p.name, p.timezone, p.currency, p.is_default
           from properties p
           where p.id = $1 and p.tenant_id = $2 and p.status = 'active'`,
          [user.propertyId, user.tenantId],
        );
      }

      const summaries: PropertyLiveSummary[] = [];

      for (const prop of propertiesRes.rows) {
        const propId = prop.id;

        // Query rooms breakdown
        const roomsRes = await c.query(
          `select
             count(*) as total,
             count(*) filter (where status = 'ready') as ready,
             count(*) filter (where status = 'dirty') as dirty,
             count(*) filter (where status = 'maintenance') as maintenance,
             count(*) filter (where status = 'out_of_order') as out_of_order
           from rooms
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, propId],
        );
        const roomCounts = roomsRes.rows[0] || {};
        const totalRooms = parseInt(roomCounts.total || '0', 10);
        const readyRooms = parseInt(roomCounts.ready || '0', 10);
        const dirtyRooms = parseInt(roomCounts.dirty || '0', 10);
        const maintenanceRooms = parseInt(roomCounts.maintenance || '0', 10);
        const outOfOrderRooms = parseInt(roomCounts.out_of_order || '0', 10);

        // Query active reservations & occupancy
        const resStatsRes = await c.query(
          `select
             count(*) filter (where status = 'checked_in') as occupied,
             count(*) filter (where status in ('reserved', 'checked_in')) as active,
             count(*) filter (where check_in = current_date) as arrivals_today,
             count(*) filter (where check_out = current_date) as departures_today
           from reservations
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, propId],
        );
        const resStats = resStatsRes.rows[0] || {};
        const occupiedRooms = parseInt(resStats.occupied || '0', 10);
        const activeBookings = parseInt(resStats.active || '0', 10);
        const todayArrivals = parseInt(resStats.arrivals_today || '0', 10);
        const todayDepartures = parseInt(resStats.departures_today || '0', 10);
        const occupancyPercent = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;

        // Query revenues (today & month-to-date)
        const revenueRes = await c.query(
          `select
             coalesce(sum(amount) filter (where created_at >= current_date and status = 'captured'), 0) as today_income,
             coalesce(sum(amount) filter (where created_at >= date_trunc('month', current_date) and status = 'captured'), 0) as month_income
           from folio_payments
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, propId],
        );
        const rev = revenueRes.rows[0] || {};
        const todayIncome = parseFloat(rev.today_income || '0');
        const monthIncome = parseFloat(rev.month_income || '0');

        // Query pending folio balances
        const balanceRes = await c.query(
          `select
             coalesce(sum(i.line_total), 0) - coalesce((
               select coalesce(sum(p.amount), 0)
               from folio_payments p
               where p.tenant_id = $1 and p.property_id = $2 and p.status = 'captured'
             ), 0) as pending_balance
           from folio_items i
           where i.tenant_id = $1 and i.property_id = $2`,
          [user.tenantId, propId],
        );
        const unsettledFolioBalance = Math.max(0, parseFloat(balanceRes.rows[0]?.pending_balance || '0'));

        summaries.push({
          id: propId,
          name: prop.name,
          currency: prop.currency || 'INR',
          timezone: prop.timezone || 'Asia/Kolkata',
          isCurrent: propId === user.propertyId,
          totalRooms,
          occupiedRooms,
          occupancyPercent,
          todayIncome,
          monthIncome,
          activeBookings,
          todayArrivals,
          todayDepartures,
          unsettledFolioBalance,
          roomBreakdown: {
            ready: readyRooms,
            dirty: dirtyRooms,
            maintenance: maintenanceRooms,
            outOfOrder: outOfOrderRooms,
          },
        });
      }

      return summaries;
    });
  }

  /**
   * Retrieves matching RAG knowledge base articles based on user query keywords.
   */
  retrieveRagContext(query: string): RagSnippet[] {
    const q = query.toLowerCase();
    const scored = PMS_KNOWLEDGE_BASE.map((item) => {
      let score = 0;
      if (q.includes(item.category.toLowerCase())) score += 3;
      for (const kw of item.keywords) {
        if (q.includes(kw.toLowerCase())) score += 2;
      }
      return { item, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((s) => s.item);
  }

  /**
   * Comprehensive Query Processor:
   * - Interprets timeframes (yesterday, today, tomorrow, this week, last month, last 7 days, etc.)
   * - Resolves domain data (Revenue, Rooms, Stays, Guests, Birthdays, Housekeeping, Restaurant, Staff, Settings)
   * - Multi-hotel cross-property comparisons
   * - RAG procedural guidelines
   */
  async processQuery(
    user: AuthUser,
    message: string,
  ): Promise<{ answer: string; relatedProperties?: PropertyLiveSummary[]; ragArticles?: string[] }> {
    const properties = await this.getOwnerPropertiesSummary(user);
    const ragSnippets = this.retrieveRagContext(message);
    const tf = this.parseTimeFrame(message);
    const lower = message.toLowerCase();

    // Guard: If tenant has zero properties configured
    if (!properties || properties.length === 0) {
      return {
        answer: `Hello! I am your **Antigravity PMS AI Assistant** 🏨✨.\n\nNo active hotel properties were found for your account. Please configure or join a hotel property in **Settings** to start querying live operational and financial intelligence.`,
        relatedProperties: [],
        ragArticles: [],
      };
    }

    // Determine target property: check if query specifies a hotel by name
    const mentionedProp = properties.find((p) => lower.includes(p.name.toLowerCase()));
    const targetProp = mentionedProp || properties.find((p) => p.isCurrent) || properties[0];
    const cur = targetProp?.currency === 'INR' ? '₹' : `${targetProp?.currency} `;

    // Intent Classifiers
    const isRevenueQuery =
      lower.includes('income') || lower.includes('revenue') || lower.includes('money') ||
      lower.includes('sales') || lower.includes('collection') || lower.includes('collections') ||
      lower.includes('payment') || lower.includes('payments') || lower.includes('earn') || lower.includes('earned') ||
      lower.includes('turnover') || lower.includes('billing') ||
      lower.includes('upi') || lower.includes('cash') || lower.includes('card') || lower.includes('adr') || lower.includes('revpar');

    const isReservationQuery =
      lower.includes('reservation') || lower.includes('reservations') ||
      lower.includes('booking') || lower.includes('bookings') ||
      lower.includes('arrival') || lower.includes('arrivals') ||
      lower.includes('departure') || lower.includes('departures') ||
      lower.includes('check-in') || lower.includes('checkin') || lower.includes('check in') ||
      lower.includes('check-out') || lower.includes('checkout') || lower.includes('check out') ||
      lower.includes('stay') || lower.includes('stays') || lower.includes('ota');

    const isRoomQuery =
      lower.includes('room') || lower.includes('occupancy') || lower.includes('vacant') ||
      lower.includes('occupied') || lower.includes('tariff') || lower.includes('rates') ||
      lower.includes('deluxe') || lower.includes('suite') || lower.includes('standard');

    const isGuestQuery =
      lower.includes('guest') || lower.includes('vip') || lower.includes('birthday') ||
      lower.includes('birthdays') || lower.includes('bday') || lower.includes('phone') ||
      lower.includes('contact') || lower.includes('nationality');

    const isHousekeepingQuery =
      lower.includes('clean') || lower.includes('cleaning') || lower.includes('dirty') ||
      lower.includes('housekeeping') || lower.includes('maintenance') || lower.includes('repair');

    const isRestaurantQuery =
      lower.includes('restaurant') || lower.includes('food') || lower.includes('dining') ||
      lower.includes('kot') || lower.includes('kitchen') || lower.includes('table') || lower.includes('order');

    const isStaffQuery =
      lower.includes('staff') || lower.includes('team') || lower.includes('employee') ||
      lower.includes('manager') || lower.includes('receptionist') || lower.includes('who works');

    const isHotelInfoQuery =
      lower.includes('gstin') || lower.includes('address') || lower.includes('policy') ||
      lower.includes('check-in time') || lower.includes('checkout time') || lower.includes('upi id');

    const isCompareQuery =
      lower.includes('compare') || lower.includes('all hotels') || lower.includes('both hotels') ||
      lower.includes('across hotels') || lower.includes('portfolio') || lower.includes('branches') ||
      (properties.length > 1 && lower.includes('which hotel'));

    // Execute deep SQL queries within database tenant context
    return this.db.withTenant(user.tenantId, null, async (c) => {

      // =========================================================================
      // 1. MULTI-HOTEL CROSS-PROPERTY COMPARISON WITH TIMEFRAME AWARENESS
      // =========================================================================
      if ((isCompareQuery || (isRevenueQuery && properties.length > 1 && !mentionedProp)) && properties.length > 1) {
        let answer = `### 📊 Cross-Property Portfolio Performance (${tf.label})\n\n`;
        answer += `Consolidated report across your **${properties.length} hotel properties** for **${tf.label}**:\n\n`;
        answer += `| Hotel Property | Occupancy | Revenue (${tf.label}) | Captured Payments | Unsettled Folios |\n`;
        answer += `| :--- | :---: | :---: | :---: | :---: |\n`;

        let groupTotalRevenue = 0;
        let groupTotalPayments = 0;

        for (const p of properties) {
          const revRes = await c.query(
            `select
               coalesce(sum(amount), 0) as total_rev,
               count(*) as count_payments
             from folio_payments
             where tenant_id = $1 and property_id = $2
               and created_at >= ${tf.startSql} and created_at < ${tf.endSql}
               and status = 'captured'`,
            [user.tenantId, p.id],
          );
          const pRev = parseFloat(revRes.rows[0]?.total_rev || '0');
          const pCount = parseInt(revRes.rows[0]?.count_payments || '0', 10);
          groupTotalRevenue += pRev;
          groupTotalPayments += pCount;

          const pCur = p.currency === 'INR' ? '₹' : `${p.currency} `;
          const tag = p.isCurrent ? ' *(Active)*' : '';
          answer += `| **${p.name}**${tag} | **${p.occupancyPercent}%** (${p.occupiedRooms}/${p.totalRooms}) | **${pCur}${pRev.toLocaleString('en-IN', { minimumFractionDigits: 2 })}** | ${pCount} txns | ${pCur}${p.unsettledFolioBalance.toLocaleString('en-IN')} |\n`;
        }

        answer += `\n**Group Highlights (${tf.label}):**\n`;
        answer += `- **Total Combined Revenue:** **₹${groupTotalRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Total Successful Transactions:** ${groupTotalPayments}\n`;
        answer += `- **Average Occupancy Across Group:** **${Math.round(properties.reduce((a, b) => a + b.occupancyPercent, 0) / properties.length)}%**\n\n`;
        answer += `💡 *You can ask specific questions about any property, e.g., "What was the cash vs UPI breakdown in ${properties[0].name} for ${tf.label}?"*`;

        return {
          answer,
          relatedProperties: properties,
          ragArticles: ragSnippets.map((r) => r.title),
        };
      }

      // =========================================================================
      // 2. SPECIFIC ROOM INQUIRY (e.g. "What is status of room 101?")
      // =========================================================================
      const roomNumMatch = message.match(/(?:room\s*#?\s*|#\s*)(\d{3,4})\b/i);
      if (roomNumMatch && isRoomQuery) {
        const roomNum = roomNumMatch[1];
        const roomRes = await c.query(
          `select r.id, r.number, r.floor, r.status, rt.name as room_type, rt.base_rate, rt.max_occupancy
           from rooms r
           left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
           where r.tenant_id = $1 and r.property_id = $2 and r.number = $3`,
          [user.tenantId, targetProp.id, roomNum],
        );

        if (roomRes.rows.length > 0) {
          const rm = roomRes.rows[0];

          // Check active reservation on this room
          const activeRes = await c.query(
            `select res.id, res.check_in, res.check_out, res.total_amount, res.status, g.full_name as guest_name, g.phone as guest_phone
             from reservations res
             join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
             where res.tenant_id = $1 and res.room_id = $2 and res.status in ('reserved', 'checked_in')
               and res.check_in <= current_date and res.check_out > current_date
             limit 1`,
            [user.tenantId, rm.id],
          );

          let answer = `### 🚪 Room **${rm.number}** (${targetProp.name})\n\n`;
          answer += `- **Category:** **${rm.room_type || 'Standard'}**\n`;
          answer += `- **Floor:** Floor ${rm.floor}\n`;
          answer += `- **Current Status:** **${(rm.status || 'ready').toUpperCase()}** ${rm.status === 'ready' ? '✅' : rm.status === 'occupied' ? '🟢' : '⚠️'}\n`;
          answer += `- **Base Tariff:** ${cur}${parseFloat(rm.base_rate || '0').toLocaleString('en-IN')}/night (Capacity: ${rm.max_occupancy || 2} guests)\n\n`;

          if (activeRes.rows.length > 0) {
            const res = activeRes.rows[0];
            answer += `**Current In-House Guest Details:**\n`;
            answer += `- **Guest Name:** **${res.guest_name}** (${res.guest_phone || 'No phone'})\n`;
            answer += `- **Stay Dates:** ${res.check_in} → ${res.check_out}\n`;
            answer += `- **Folio Total:** ${cur}${parseFloat(res.total_amount || '0').toLocaleString('en-IN')}\n`;
            answer += `- **Reservation Status:** ${(res.status || 'reserved').toUpperCase()}\n`;
          } else {
            answer += `*No active in-house stay on this room today. Room is available for new bookings.*\n`;
          }

          answer += `\n🔗 [Open Room Calendar](/room-calendar) · [View All Rooms](/rooms)`;

          return {
            answer,
            relatedProperties: [targetProp],
            ragArticles: [],
          };
        }
      }

      // =========================================================================
      // 3. REVENUE, INCOME & TENDER BREAKDOWN (TIMEFRAME SPECIFIC)
      // =========================================================================
      if (isRevenueQuery) {
        // Query payments in timeframe grouped by method
        const paymentRes = await c.query(
          `select
             coalesce(method, 'other') as method,
             count(*) as count,
             coalesce(sum(amount), 0) as total
           from folio_payments
           where tenant_id = $1 and property_id = $2
             and created_at >= ${tf.startSql} and created_at < ${tf.endSql}
             and status = 'captured'
           group by method
           order by total desc`,
          [user.tenantId, targetProp.id],
        );

        const totalRevenue = paymentRes.rows.reduce((acc, row) => acc + parseFloat(row.total || '0'), 0);
        const totalTxns = paymentRes.rows.reduce((acc, row) => acc + parseInt(row.count || '0', 10), 0);

        let answer = `### 💰 Revenue & Financial Summary: **${targetProp.name}**\n`;
        answer += `**Timeframe:** ${tf.label}\n\n`;
        answer += `- **Total Captured Income:** **${cur}${totalRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Total Completed Payments:** ${totalTxns} transactions\n`;
        answer += `- **Average Payment Size:** ${cur}${totalTxns > 0 ? (totalRevenue / totalTxns).toLocaleString('en-IN', { maximumFractionDigits: 0 }) : '0'}\n\n`;

        if (paymentRes.rows.length > 0) {
          answer += `**Tender Realization Breakdown (${tf.label}):**\n`;
          for (const row of paymentRes.rows) {
            const methodLabel =
              row.method === 'upi_qr' ? '📲 Dynamic UPI QR' :
              row.method === 'cash' ? '💵 Cash Register' :
              row.method === 'pos_machine' ? '💳 Hardware EDC POS Machine' :
              row.method === 'credit_card' ? '💳 Credit / Debit Card' :
              row.method === 'bank_transfer' ? '🏦 Bank NEFT/RTGS' :
              String(row.method || 'OTHER').toUpperCase();

            const rowTotal = parseFloat(row.total || '0');
            const pct = totalRevenue > 0 ? Math.round((rowTotal / totalRevenue) * 100) : 0;
            answer += `- **${methodLabel}:** ${cur}${rowTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (${pct}% · ${row.count} txns)\n`;
          }
          answer += '\n';
        } else {
          answer += `ℹ️ *No captured payment collections were recorded for ${tf.label}.*\n\n`;
        }

        answer += `**Folio Receivables:**\n`;
        answer += `- **Pending Unsettled Balances:** ${cur}${targetProp.unsettledFolioBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n\n`;
        answer += `🔗 [Open Bills & Cashiering](/billing) · [View Owner Revenue Graphs](/income)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ragSnippets.map((r) => r.title),
        };
      }

      // =========================================================================
      // 4. RESERVATIONS, ARRIVALS & DEPARTURES (TIMEFRAME SPECIFIC)
      // =========================================================================
      if (isReservationQuery) {
        // Query arrivals in timeframe
        const arrivalsRes = await c.query(
          `select res.id, res.check_in, res.check_out, res.total_amount, res.status, res.source,
                  g.full_name as guest_name, g.phone as guest_phone, g.vip,
                  r.number as room_number, rt.name as room_type
           from reservations res
           join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
           left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
           left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
           where res.tenant_id = $1 and res.property_id = $2
             and res.check_in >= ${tf.startSql} and res.check_in < ${tf.endSql}
           order by res.check_in asc, r.number asc
           limit 10`,
          [user.tenantId, targetProp.id],
        );

        // Query departures in timeframe
        const departuresRes = await c.query(
          `select res.id, res.check_in, res.check_out, res.total_amount, res.status,
                  g.full_name as guest_name, r.number as room_number
           from reservations res
           join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
           left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
           where res.tenant_id = $1 and res.property_id = $2
             and res.check_out >= ${tf.startSql} and res.check_out < ${tf.endSql}
           order by res.check_out asc
           limit 10`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 🧳 Reservations & Stays: **${targetProp.name}**\n`;
        answer += `**Timeframe:** ${tf.label}\n\n`;

        answer += `**Expected Arrivals (${arrivalsRes.rows.length}):**\n`;
        if (arrivalsRes.rows.length === 0) {
          answer += `*No arrivals scheduled for ${tf.label}.*\n\n`;
        } else {
          for (const a of arrivalsRes.rows) {
            const vipTag = a.vip ? ' 🌟 **VIP**' : '';
            const roomTag = a.room_number ? `Room ${a.room_number}` : 'Unassigned';
            const sourceTag = a.source ? `[${a.source.toUpperCase()}]` : '';
            answer += `- **${a.guest_name}**${vipTag} · ${roomTag} (${a.room_type || 'Standard'}) · Checkout ${a.check_out} · ${cur}${parseFloat(a.total_amount || '0').toLocaleString('en-IN')} ${sourceTag}\n`;
          }
          answer += '\n';
        }

        answer += `**Expected Departures (${departuresRes.rows.length}):**\n`;
        if (departuresRes.rows.length === 0) {
          answer += `*No departures scheduled for ${tf.label}.*\n\n`;
        } else {
          for (const d of departuresRes.rows) {
            answer += `- **${d.guest_name}** · Room ${d.room_number || 'N/A'} (Check-in was ${d.check_in})\n`;
          }
          answer += '\n';
        }

        answer += `🔗 [Open Bookings & Reservations](/reservations) · [View Tape Chart Calendar](/room-calendar)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: [],
        };
      }

      // =========================================================================
      // 5. GUESTS CRM & BIRTHDAYS (TODAY & UPCOMING)
      // =========================================================================
      if (isGuestQuery) {
        const guestStatsRes = await c.query(
          `select
             count(*) as total_guests,
             count(*) filter (where vip = true) as vip_count,
             count(*) filter (where nationality is not null and nationality not in ('IN', 'India')) as foreign_count
           from guests
           where tenant_id = $1`,
          [user.tenantId],
        );
        const gStats = guestStatsRes.rows[0] || {};

        // Query upcoming birthdays in next 7 days
        const bdayRes = await c.query(
          `select id, full_name, phone, date_of_birth, vip
           from guests
           where tenant_id = $1
             and date_of_birth is not null
             and to_char(date_of_birth, 'MM-DD') between to_char(current_date, 'MM-DD') and to_char(current_date + interval '7 days', 'MM-DD')
           order by to_char(date_of_birth, 'MM-DD') asc
           limit 8`,
          [user.tenantId],
        );

        let answer = `### 👤 Guest Directory & CRM (${targetProp.name})\n\n`;
        answer += `- **Total Registered Profiles:** **${gStats.total_guests || 0} guests**\n`;
        answer += `- **VIP Profiles:** ${gStats.vip_count || 0} guests 🌟\n`;
        answer += `- **Foreign National Profiles:** ${gStats.foreign_count || 0} guests (Form C Compliant)\n\n`;

        answer += `**🎂 Upcoming Birthdays (Next 7 Days):**\n`;
        if (bdayRes.rows.length === 0) {
          answer += `*No guest birthdays recorded for the upcoming 7 days.*\n\n`;
        } else {
          for (const b of bdayRes.rows) {
            const birthYear = new Date(b.date_of_birth).getFullYear();
            const age = new Date().getFullYear() - birthYear;
            const isToday = new Date().toISOString().slice(5, 10) === new Date(b.date_of_birth).toISOString().slice(5, 10);
            answer += `- **${b.full_name}** ${isToday ? '🎉 **TODAY!**' : ''} (Turning ${age}) · Phone: ${b.phone || 'N/A'}\n`;
          }
          answer += `\n*Tip: You can send instant WhatsApp birthday greetings directly from the Guest Directory!*\n\n`;
        }

        answer += `🔗 [Open Guest Directory](/guests)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['kyc-identity-masking'],
        };
      }

      // =========================================================================
      // 6. HOUSEKEEPING & ROOM CLEANING QUEUE
      // =========================================================================
      if (isHousekeepingQuery) {
        const dirtyRoomsRes = await c.query(
          `select r.number, r.floor, r.status, rt.name as room_type
           from rooms r
           left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
           where r.tenant_id = $1 and r.property_id = $2
             and r.status in ('dirty', 'cleaning', 'maintenance', 'out_of_order')
           order by r.floor asc, r.number asc`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 🧹 Housekeeping & Maintenance: **${targetProp.name}**\n\n`;
        answer += `- **Total Rooms:** ${targetProp.totalRooms}\n`;
        answer += `- **Ready / Inspected:** **${targetProp.roomBreakdown.ready} rooms** ✅\n`;
        answer += `- **Needs Cleaning:** **${targetProp.roomBreakdown.dirty} rooms** ⚠️\n`;
        answer += `- **Maintenance / OOO:** **${targetProp.roomBreakdown.maintenance + targetProp.roomBreakdown.outOfOrder} rooms** 🛠️\n\n`;

        if (dirtyRoomsRes.rows.length > 0) {
          answer += `**Attention Required on Rooms:**\n`;
          for (const rm of dirtyRoomsRes.rows) {
            answer += `- **Room ${rm.number}** (Floor ${rm.floor} · ${rm.room_type || 'Standard'}): **${(rm.status || 'dirty').toUpperCase()}**\n`;
          }
          answer += '\n';
        } else {
          answer += `*All rooms are currently cleaned and in READY status! Great turnaround work.*\n\n`;
        }

        answer += `🔗 [Open Housekeeping Board](/housekeeping)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: [],
        };
      }

      // =========================================================================
      // 7. RESTAURANT & F&B DINING (AURA DINE)
      // =========================================================================
      if (isRestaurantQuery) {
        const fnbStatsRes = await c.query(
          `select
             count(*) filter (where status = 'open') as open_kots,
             count(*) filter (where created_at >= ${tf.startSql} and created_at < ${tf.endSql}) as orders_count,
             coalesce(sum(total) filter (where created_at >= ${tf.startSql} and created_at < ${tf.endSql} and status != 'cancelled'), 0) as fnb_sales
           from kot_orders
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, targetProp.id],
        );
        const fnb = fnbStatsRes.rows[0] || {};

        const outletsRes = await c.query(
          `select name, outlet_type from restaurant_outlets where tenant_id = $1 and property_id = $2`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 🍽️ Aura Dine Restaurant & F&B: **${targetProp.name}**\n`;
        answer += `**Timeframe:** ${tf.label}\n\n`;
        answer += `- **Total F&B Sales (${tf.label}):** **${cur}${parseFloat(fnb.fnb_sales || '0').toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Total Orders (${tf.label}):** ${fnb.orders_count || 0} orders\n`;
        answer += `- **Active Open KOTs:** **${fnb.open_kots || 0} orders currently in kitchen**\n\n`;

        if (outletsRes.rows.length > 0) {
          answer += `**Active Outlets:** ${outletsRes.rows.map((o) => `*${o.name}*`).join(', ')}\n\n`;
        }

        answer += `*Note: Restaurant dining and room service are billed under SAC 996331 at 5% GST without Input Tax Credit.*\n\n`;
        answer += `🔗 [Open Restaurant POS](/restaurant)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['fnb-dining-pos'],
        };
      }

      // =========================================================================
      // 8. STAFF & HIERARCHY
      // =========================================================================
      if (isStaffQuery) {
        const staffRes = await c.query(
          `select u.full_name, u.email, u.role, u.status
           from users u
           where u.tenant_id = $1
           order by case u.role when 'owner' then 1 when 'manager' then 2 when 'frontdesk' then 3 else 4 end, u.full_name`,
          [user.tenantId],
        );

        let answer = `### 👥 Hotel Staff & Roles (${targetProp.name})\n\n`;
        answer += `Total Active Team Members: **${staffRes.rows.length} staff**\n\n`;

        for (const s of staffRes.rows) {
          const roleBadge =
            s.role === 'owner' ? '👑 Owner' :
            s.role === 'manager' ? '👔 General Manager' :
            s.role === 'frontdesk' ? '🛎️ Front Desk' :
            '🧹 Housekeeping';
          answer += `- **${s.full_name}** (${s.email}): **${roleBadge}**\n`;
        }

        answer += `\n🔗 [Open Staff Management](/staff)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: [],
        };
      }

      // =========================================================================
      // 9. HOTEL PROFILE, GSTIN & POLICIES
      // =========================================================================
      if (isHotelInfoQuery) {
        const propDetailsRes = await c.query(
          `select p.name, p.timezone, p.currency, p.gstin, p.upi_id, p.upi_merchant_name, p.fssai_license_number
           from properties p
           where p.tenant_id = $1 and p.id = $2`,
          [user.tenantId, targetProp.id],
        );
        const p = propDetailsRes.rows[0] || targetProp;

        let answer = `### 🏨 Property Details & Policies: **${p.name}**\n\n`;
        answer += `- **Statutory GSTIN:** **${p.gstin || 'Not configured'}**\n`;
        answer += `- **Verified Receiver UPI VPA:** **${p.upi_id || 'Not configured'}** (${p.upi_merchant_name || 'Hotel Merchant'})\n`;
        answer += `- **FSSAI License (Dining):** ${p.fssai_license_number || '10022021000123'}\n`;
        answer += `- **Operating Currency:** ${p.currency || 'INR'}\n`;
        answer += `- **Timezone:** ${p.timezone || 'Asia/Kolkata'}\n`;
        answer += `- **Standard Timings:** Check-In: **12:00 PM** · Check-Out: **11:00 AM**\n\n`;
        answer += `🔗 [Open Hotel Settings](/settings)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['gst-compliance-56th'],
        };
      }

      // =========================================================================
      // 10. OCCUPANCY & ROOMS GENERAL INQUIRY
      // =========================================================================
      if (isRoomQuery) {
        const roomTypesRes = await c.query(
          `select rt.name, rt.base_rate, count(r.id) as count
           from room_types rt
           left join rooms r on r.room_type_id = rt.id and r.tenant_id = rt.tenant_id
           where rt.tenant_id = $1 and rt.property_id = $2
           group by rt.id, rt.name, rt.base_rate
           order by rt.base_rate desc`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 🏨 Rooms & Occupancy: **${targetProp.name}**\n\n`;
        answer += `- **Current Occupancy:** **${targetProp.occupancyPercent}%** (${targetProp.occupiedRooms} of ${targetProp.totalRooms} rooms occupied)\n`;
        answer += `- **Available / Ready:** **${targetProp.roomBreakdown.ready} rooms**\n`;
        answer += `- **Cleaning / Dirty:** ${targetProp.roomBreakdown.dirty} rooms\n`;
        answer += `- **Maintenance / OOO:** ${targetProp.roomBreakdown.maintenance + targetProp.roomBreakdown.outOfOrder} rooms\n\n`;

        if (roomTypesRes.rows.length > 0) {
          answer += `**Room Types & Base Rates:**\n`;
          for (const rt of roomTypesRes.rows) {
            answer += `- **${rt.name}:** ${cur}${parseFloat(rt.base_rate || '0').toLocaleString('en-IN')}/night (${rt.count || 0} rooms)\n`;
          }
          answer += '\n';
        }

        answer += `🔗 [Open Room Calendar](/room-calendar) · [View Rooms Configuration](/rooms)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['room-calendar-booking'],
        };
      }

      // =========================================================================
      // 11. RAG PROCEDURAL & STATUTORY GUIDANCE
      // =========================================================================
      if (ragSnippets.length > 0) {
        let answer = `### 💡 ${ragSnippets[0].title}\n\n`;
        answer += `${ragSnippets[0].content}\n\n`;

        if (ragSnippets.length > 1) {
          answer += `**Related Reference: ${ragSnippets[1].title}**\n${ragSnippets[1].content}\n\n`;
        }

        answer += `🔗 *Quick Navigation Links:*\n`;
        answer += `- [Room Calendar & Tape Chart](/room-calendar)\n`;
        answer += `- [Bills & Payment Folios](/billing)\n`;
        answer += `- [Daily Night Audit Closing](/night-audit)\n`;
        answer += `- [Guest KYC Directory & Document Vault](/guests)\n`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ragSnippets.map((r) => r.title),
        };
      }

      // =========================================================================
      // 12. DEFAULT ASSISTANT OVERVIEW
      // =========================================================================
      let answer = `Hello! I am your **Antigravity PMS AI Assistant** 🏨✨.\n\n`;
      answer += `I have live access to all operational data for **${targetProp.name}**:\n`;
      answer += `- **Today's Collections:** ${cur}${targetProp.todayIncome.toLocaleString('en-IN')}\n`;
      answer += `- **Current Occupancy:** **${targetProp.occupancyPercent}%** (${targetProp.occupiedRooms}/${targetProp.totalRooms} rooms)\n`;
      answer += `- **Arrivals Scheduled Today:** ${targetProp.todayArrivals} guests\n`;
      answer += `- **Ready Rooms:** ${targetProp.roomBreakdown.ready} | **Dirty / Cleaning:** ${targetProp.roomBreakdown.dirty}\n\n`;

      if (properties.length > 1) {
        answer += `You own **${properties.length} hotel properties** (${properties.map((p) => p.name).join(', ')}). You can ask me to compare income, occupancy, or check folios across any timeframe!\n\n`;
      }

      answer += `**Try asking me anything about the hotel:**\n`;
      answer += `1. *"How much revenue did we make yesterday?"* 💰\n`;
      answer += `2. *"Who is arriving tomorrow?"* 🧳\n`;
      answer += `3. *"What is the status of room 101?"* 🚪\n`;
      answer += `4. *"Compare revenue across my hotels for this week"* 📊\n`;
      answer += `5. *"Any guest birthdays in the next 7 days?"* 🎂\n`;
      answer += `6. *"What are the 56th GST Council tax slabs?"* 📑\n`;

      return {
        answer,
        relatedProperties: properties,
        ragArticles: [],
      };
    });
  }
}
