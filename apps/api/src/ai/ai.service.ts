import { Injectable, Logger } from '@nestjs/common';
import { AuthUser } from '../common/current-user';
import { DbService } from '../db/db.service';
import { ChatHistoryMessage, generateLlmReply, resolveLlmConfig } from './llm-chat';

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
  {
    id: 'inventory-stock-management',
    category: 'Stores & Stock',
    title: 'Stores, Raw Materials & Kitchen Inventory Management',
    content: `Stores & Inventory manages kitchen raw materials, guest toiletries, linen, and cleaning supplies:
- Raw Materials & SKUs: Track current stock, minimum alert thresholds, unit costs, and storage locations (Main Store, Kitchen Store).
- Automatic Recipe Depletion: When an order is dispatched in the kitchen, recipes automatically deduct raw materials (rice, paneer, butter, etc.).
- Critical Alerts: Items with current stock at or below minimum alert stock are flagged for reorder.
- Departments: Grocery, Dairy & Perishables, Meat & Poultry, Spices & Condiments, Beverages & Bar, Housekeeping & Toiletries, Linen & Bedding, Cleaning & Sanitizers.`,
    keywords: ['inventory', 'stock', 'raw material', 'raw materials', 'materials', 'supplies', 'stores', 'reorder', 'low stock', 'out of stock', 'linen', 'toiletries', 'soap', 'grocery', 'skus'],
  },
  {
    id: 'petty-cash-expenses',
    category: 'Finance & Expenses',
    title: 'Front Desk Petty Cash & Operational Expenses',
    content: `Hotels manage day-to-day cash drawer outflows and operational expenditures:
- Expense Vouchers: Record diesel for generator sets, kitchen perishables, guest laundry, municipal utilities, and property repairs.
- Payment Modes: Front Desk Cash Drawer, UPI, Bank NEFT/RTGS, Company Card.
- Reconciliation: Petty cash outflows are cross-verified during daily Night Audit closing.`,
    keywords: ['expense', 'expenses', 'petty cash', 'spending', 'spent', 'voucher', 'cash drawer', 'diesel', 'repairs', 'utilities', 'payout'],
  },
  {
    id: 'banquet-event-management',
    category: 'Banquets & Events',
    title: 'Banquet Halls, Event Lawns & Conference Venues',
    content: `Banquet and venue booking operations:
- Venues: Banquet Halls, Open Lawns, Boardrooms, Rooftop Terraces, Conference Centers.
- Booking Slots: Morning, Evening, or Full Day packages.
- Packages: Per-pax catering menu packages (Veg/Non-Veg buffets) plus venue hall rentals and advance deposits.`,
    keywords: ['banquet', 'banquets', 'hall', 'venue', 'lawn', 'wedding', 'conference', 'meeting', 'event', 'events', 'pax', 'catering'],
  },
  {
    id: 'channel-manager-sync',
    category: 'Channel Manager',
    title: 'Two-Way OTA Channel Manager Synchronization',
    content: `Two-way automated channel synchronization for online booking platforms:
- Supported Channels: MakeMyTrip, Booking.com, Agoda, Expedia, Airbnb.
- Live Two-Way Sync: Automatically pushes room rates, minimum stay restrictions, and live room availability.
- Automated Ingestion: New bookings made on OTAs instantly reserve the room on the PMS calendar without double-booking risk.`,
    keywords: ['channel manager', 'ota', 'otas', 'makemytrip', 'booking.com', 'agoda', 'expedia', 'rates push', 'inventory sync', 'sync'],
  },
  {
    id: 'keycard-management',
    category: 'Keycards & Access',
    title: 'Smart Keycards & RFID Door Lock Access',
    content: `Digital keycard encoding and physical room key custody management:
- RFID Encoders: Program contactless smart cards for guest stay dates with automatic checkout expiry.
- Custody Tracking: Logs key issuance to guests, returns to front desk slots, housekeeping master keys, and lost key audits.`,
    keywords: ['keycard', 'keycards', 'rfid', 'door lock', 'room key', 'physical key', 'keys', 'encoder', 'key custody'],
  },
  {
    id: 'corporate-city-ledger',
    category: 'Corporate Accounts',
    title: 'Corporate Accounts & B2B City Ledger Credit',
    content: `Manage corporate clients and company billing accounts:
- Credit Limits: Set authorized credit limits and credit periods (e.g. 30 days) for corporate partners.
- City Ledger Billing: Post room stays and banquets to corporate accounts with B2B GST tax invoices.
- Aging & Receivables: Track outstanding corporate balances and payment settlements.`,
    keywords: ['corporate', 'company', 'companies', 'city ledger', 'b2b', 'credit limit', 'credit period', 'receivables', 'corporate account'],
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

        // Query rooms breakdown (matching shared ROOM_STATUSES: available, cleaning, occupied, maintenance)
        const roomsRes = await c.query(
          `select
             count(*) as total,
             count(*) filter (where status in ('available', 'ready')) as ready,
             count(*) filter (where status in ('cleaning', 'dirty')) as dirty,
             count(*) filter (where status = 'occupied') as occupied,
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
        const roomsOccupied = parseInt(roomCounts.occupied || '0', 10);

        // Query active reservations & occupancy in property's timezone
        const tz = prop.timezone || 'Asia/Kolkata';
        const resStatsRes = await c.query(
          `select
             count(*) filter (where status = 'checked_in') as occupied,
             count(*) filter (where status in ('reserved', 'checked_in')) as active,
             count(*) filter (where check_in = (now() at time zone $3)::date) as arrivals_today,
             count(*) filter (where check_out = (now() at time zone $3)::date) as departures_today
           from reservations
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, propId, tz],
        );
        const resStats = resStatsRes.rows[0] || {};
        const occupiedRooms = Math.max(roomsOccupied, parseInt(resStats.occupied || '0', 10));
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
  private isSmallTalk(message: string): boolean {
    const clean = message.toLowerCase().replace(/[^\w\s]/g, '').trim();
    if (!clean) return true;
    const smallTalkPatterns = [
      /^(hi|hii|hello|hey|heyy|hola|namaste|yo|sup|good morning|good afternoon|good evening|morning|evening)$/,
      /^(how are you|how r u|whats up|what is up|how is it going)$/,
      /^(thanks|thank you|thx|ty|ok|okay|cool|great|nice|awesome|got it|bye|goodbye|see you)$/,
      /^(who are you|what are you|what can you do|help|help me|menu|commands)$/,
    ];
    return smallTalkPatterns.some((re) => re.test(clean));
  }

  private buildSmallTalkReply(message: string, targetProp: PropertyLiveSummary, cur: string): string {
    const clean = message.toLowerCase().replace(/[^\w\s]/g, '').trim();
    if (/^(thanks|thank you|thx|ty|ok|okay|cool|great|nice|awesome|got it)$/.test(clean)) {
      return `You're welcome! Let me know anytime if you need live updates for **${targetProp.name}** — like room availability, today's arrivals, or revenue.`;
    }
    if (/^(bye|goodbye|see you)$/.test(clean)) {
      return `Goodbye! I'm right here whenever you need anything for **${targetProp.name}**.`;
    }
    if (/^(how are you|how r u|whats up|what is up|how is it going)$/.test(clean)) {
      return (
        `Doing great, thanks for asking! Everything is connected and live for **${targetProp.name}**.\n\n` +
        `Right now, **${targetProp.roomBreakdown.ready} of ${targetProp.totalRooms} rooms** are ready/available (${targetProp.occupancyPercent}% occupied) and today's collections are **${cur}${targetProp.todayIncome.toLocaleString('en-IN')}**.\n\n` +
        `What would you like to check?`
      );
    }
    return (
      `Hi! 👋 I'm your **Hotel PMS Assistant** for **${targetProp.name}**.\n\n` +
      `Right now you have **${targetProp.roomBreakdown.ready} rooms available (ready)** out of ${targetProp.totalRooms} total rooms.\n\n` +
      `You can ask me things in plain English, like:\n` +
      `- *"How many rooms are available?"*\n` +
      `- *"Who is arriving today?"*\n` +
      `- *"What is today's revenue?"*\n` +
      `- *"Any low stock items in inventory?"*`
    );
  }

  private extractSearchTerms(message: string): string[] {
    const stopWords = new Set([
      'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
      'who', 'what', 'when', 'where', 'why', 'how', 'which', 'this', 'that', 'with', 'from', 'they', 'have',
      'has', 'been', 'will', 'would', 'could', 'should', 'tell', 'show', 'give', 'find', 'list', 'get', 'fetch',
      'about', 'info', 'details', 'detail', 'data', 'whole', 'full', 'entire', 'guest', 'guests', 'room', 'rooms',
      'hotel', 'property', 'available', 'booked', 'booking', 'bookings', 'reservation', 'reservations', 'stay',
      'stays', 'check', 'status', 'please', 'name', 'named', 'called', 'like', 'know', 'many', 'much', 'there',
    ]);
    return message
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stopWords.has(w))
      .slice(0, 6);
  }

  private async fetchFullDatabaseContext(
    user: AuthUser,
    targetProp: PropertyLiveSummary,
    message: string,
    cur: string,
  ): Promise<string> {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      try {
        const searchTerms = this.extractSearchTerms(message);
        const searchPatterns = searchTerms.map((t) => `%${t}%`);

        const [roomsRes, guestsRes, matchedGuestsRes, reservationsRes, staffRes, stockRes] = await Promise.all([
          c.query(
            `select r.number, r.floor, r.status, rt.name as room_type, rt.base_rate
             from rooms r
             left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
             where r.tenant_id = $1 and r.property_id = $2
             order by r.floor asc, r.number asc`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select p.full_name, p.phone, p.email, g.vip, g.nationality,
                    latest.status as stay_status, latest.check_in, latest.check_out, latest.room_number
             from guests g
             join parties p on p.id = g.party_id and p.tenant_id = g.tenant_id
             left join lateral (
               select res.status, res.check_in, res.check_out, r.number as room_number
               from reservations res
               left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
               where res.tenant_id = g.tenant_id and res.guest_id = g.id
               order by res.created_at desc
               limit 1
             ) latest on true
             where g.tenant_id = $1
             order by g.vip desc, g.created_at desc
             limit 100`,
            [user.tenantId],
          ),
          searchPatterns.length > 0
            ? c.query(
                `select p.full_name, p.phone, p.email, g.vip, g.nationality,
                        latest.status as stay_status, latest.check_in, latest.check_out, latest.room_number
                 from guests g
                 join parties p on p.id = g.party_id and p.tenant_id = g.tenant_id
                 left join lateral (
                   select res.status, res.check_in, res.check_out, r.number as room_number
                   from reservations res
                   left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
                   where res.tenant_id = g.tenant_id and res.guest_id = g.id
                   order by res.created_at desc
                   limit 1
                 ) latest on true
                 where g.tenant_id = $1
                   and (p.full_name ilike any($2::text[]) or coalesce(p.phone, '') ilike any($2::text[]) or coalesce(p.email, '') ilike any($2::text[]))
                 limit 20`,
                [user.tenantId, searchPatterns],
              )
            : Promise.resolve({ rows: [] as any[] }),
          c.query(
            `select res.status, res.check_in, res.check_out, res.booking_source, res.total_amount,
                    p.full_name as guest_name, r.number as room_number
             from reservations res
             join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
             join parties p on p.id = g.party_id and p.tenant_id = g.tenant_id
             left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
             where res.tenant_id = $1 and res.property_id = $2
             order by res.created_at desc
             limit 30`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select full_name, role, email from users where tenant_id = $1 order by full_name asc limit 25`,
            [user.tenantId],
          ),
          c.query(
            `select name, current_stock, minimum_alert_stock
             from raw_materials
             where tenant_id = $1 and property_id = $2 and current_stock <= minimum_alert_stock
             limit 15`,
            [user.tenantId, targetProp.id],
          ),
        ]);

        const sections: string[] = [];

        if (roomsRes.rows.length > 0) {
          sections.push(
            `Rooms (${roomsRes.rows.length}):\n` +
              roomsRes.rows
                .map(
                  (r) =>
                    `- Room ${r.number} (Floor ${r.floor}, ${r.room_type || 'Standard'}, ${cur}${parseFloat(r.base_rate || '0')}/night): ${r.status}`,
                )
                .join('\n'),
          );
        }

        if (matchedGuestsRes.rows.length > 0) {
          sections.push(
            `Matching Guests Found:\n` +
              matchedGuestsRes.rows
                .map((g) => {
                  const stay = g.stay_status
                    ? `Stay: ${g.stay_status}${g.room_number ? ` (Room ${g.room_number})` : ''} ${g.check_in ? String(g.check_in).slice(0, 10) : ''} to ${g.check_out ? String(g.check_out).slice(0, 10) : ''}`
                    : 'No stays yet';
                  return `- ${g.full_name}${g.vip ? ' [VIP]' : ''} | Phone: ${g.phone || 'N/A'} | ${stay}`;
                })
                .join('\n'),
          );
        }

        if (guestsRes.rows.length > 0) {
          sections.push(
            `Guest Directory (${guestsRes.rows.length} guests):\n` +
              guestsRes.rows
                .map((g) => {
                  const stay = g.stay_status
                    ? `${g.stay_status}${g.room_number ? ` Rm ${g.room_number}` : ''}`
                    : 'No stay';
                  return `- ${g.full_name}${g.vip ? ' [VIP]' : ''} (${g.phone || 'No phone'}, ${stay})`;
                })
                .join('\n'),
          );
        }

        if (reservationsRes.rows.length > 0) {
          sections.push(
            `Recent/Active Reservations (${reservationsRes.rows.length}):\n` +
              reservationsRes.rows
                .map(
                  (res) =>
                    `- ${res.guest_name} | Rm ${res.room_number || 'Unassigned'} | ${res.status} | ${String(res.check_in).slice(0, 10)} to ${String(res.check_out).slice(0, 10)} | ${cur}${parseFloat(res.total_amount || '0')} (${res.booking_source || 'direct'})`,
                )
                .join('\n'),
          );
        }

        if (staffRes.rows.length > 0) {
          sections.push(
            `Staff (${staffRes.rows.length}): ` +
              staffRes.rows.map((s) => `${s.full_name} (${s.role})`).join(', '),
          );
        }

        if (stockRes.rows.length > 0) {
          sections.push(
            `Low/Out-of-Stock Items: ` +
              stockRes.rows.map((i) => `${i.name} (${i.current_stock}/${i.minimum_alert_stock})`).join(', '),
          );
        }

        const [pnlRes, weeklyTrendRes, expenseCatRes] = await Promise.all([
          c.query(
            `select
               (select coalesce(sum(amount), 0) from folio_payments where tenant_id = $1 and property_id = $2 and status = 'captured' and created_at >= date_trunc('week', current_date)) as rev_this_week,
               (select coalesce(sum(amount), 0) from folio_payments where tenant_id = $1 and property_id = $2 and status = 'captured' and created_at >= date_trunc('week', current_date) - interval '7 days' and created_at < date_trunc('week', current_date)) as rev_last_week,
               (select coalesce(sum(amount), 0) from folio_payments where tenant_id = $1 and property_id = $2 and status = 'captured' and created_at >= date_trunc('month', current_date)) as rev_this_month,
               (select coalesce(sum(amount), 0) from folio_payments where tenant_id = $1 and property_id = $2 and status = 'captured' and created_at >= date_trunc('month', current_date) - interval '1 month' and created_at < date_trunc('month', current_date)) as rev_last_month,
               (select coalesce(sum(amount), 0) from hotel_expenses where tenant_id = $1 and property_id = $2 and expense_date >= date_trunc('week', current_date)::date) as exp_this_week,
               (select coalesce(sum(amount), 0) from hotel_expenses where tenant_id = $1 and property_id = $2 and expense_date >= (date_trunc('week', current_date) - interval '7 days')::date and expense_date < date_trunc('week', current_date)::date) as exp_last_week,
               (select coalesce(sum(amount), 0) from hotel_expenses where tenant_id = $1 and property_id = $2 and expense_date >= date_trunc('month', current_date)::date) as exp_this_month,
               (select coalesce(sum(amount), 0) from hotel_expenses where tenant_id = $1 and property_id = $2 and expense_date >= (date_trunc('month', current_date) - interval '1 month')::date and expense_date < date_trunc('month', current_date)::date) as exp_last_month`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `with weeks as (
               select generate_series(
                 date_trunc('week', current_date) - interval '3 weeks',
                 date_trunc('week', current_date),
                 interval '1 week'
               )::date as wk_start
             )
             select
               to_char(w.wk_start, 'YYYY-MM-DD') as week_start,
               coalesce((select sum(amount) from folio_payments fp where fp.tenant_id = $1 and fp.property_id = $2 and fp.status = 'captured' and fp.created_at >= w.wk_start and fp.created_at < w.wk_start + interval '7 days'), 0) as revenue,
               coalesce((select sum(amount) from hotel_expenses he where he.tenant_id = $1 and he.property_id = $2 and he.expense_date >= w.wk_start and he.expense_date < w.wk_start + 7), 0) as expenses,
               (select count(*) from reservations r where r.tenant_id = $1 and r.property_id = $2 and r.check_in >= w.wk_start and r.check_in < w.wk_start + 7 and r.status != 'cancelled') as bookings
             from weeks w
             order by w.wk_start asc`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select category, coalesce(sum(amount), 0) as total
             from hotel_expenses
             where tenant_id = $1 and property_id = $2
               and expense_date >= (current_date - interval '30 days')::date
             group by category
             order by total desc`,
            [user.tenantId, targetProp.id],
          ),
        ]);

        const pnl = pnlRes.rows[0] || {};
        const revTW = parseFloat(pnl.rev_this_week || '0');
        const expTW = parseFloat(pnl.exp_this_week || '0');
        const revLW = parseFloat(pnl.rev_last_week || '0');
        const expLW = parseFloat(pnl.exp_last_week || '0');
        const revTM = parseFloat(pnl.rev_this_month || '0');
        const expTM = parseFloat(pnl.exp_this_month || '0');
        const revLM = parseFloat(pnl.rev_last_month || '0');
        const expLM = parseFloat(pnl.exp_last_month || '0');

        sections.push(
          `Financial P&L Summary:\n` +
            `- This Week: Revenue ${cur}${revTW}, Expenses ${cur}${expTW}, Net Profit ${cur}${revTW - expTW}\n` +
            `- Last Week: Revenue ${cur}${revLW}, Expenses ${cur}${expLW}, Net Profit ${cur}${revLW - expLW}\n` +
            `- This Month: Revenue ${cur}${revTM}, Expenses ${cur}${expTM}, Net Profit ${cur}${revTM - expTM}\n` +
            `- Last Month: Revenue ${cur}${revLM}, Expenses ${cur}${expLM}, Net Profit ${cur}${revLM - expLM}`,
        );

        if (weeklyTrendRes.rows.length > 0) {
          sections.push(
            `Last 4 Weeks Trend (Week Start | Revenue | Expenses | Net Profit | Bookings):\n` +
              weeklyTrendRes.rows
                .map((w) => {
                  const r = parseFloat(w.revenue || '0');
                  const e = parseFloat(w.expenses || '0');
                  return `- Week of ${w.week_start}: Rev ${cur}${r}, Exp ${cur}${e}, Net ${cur}${r - e}, Bookings: ${w.bookings}`;
                })
                .join('\n'),
          );
        }

        if (expenseCatRes.rows.length > 0) {
          sections.push(
            `Last 30 Days Expense Breakdown: ` +
              expenseCatRes.rows.map((e) => `${e.category}: ${cur}${parseFloat(e.total || '0')}`).join(', '),
          );
        }

        const [tablesRes, menuRes, kotRes, banquetsRes, corpRes] = await Promise.all([
          c.query(
            `select t.table_number, t.capacity, t.status, o.name as outlet_name
             from restaurant_tables t
             join restaurant_outlets o on o.id = t.outlet_id
             where t.tenant_id = $1 and t.property_id = $2
             order by t.table_number asc`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select m.name, m.price, m.food_type, m.is_available, mc.name as category
             from menu_items m
             join menu_categories mc on mc.id = m.category_id
             where m.tenant_id = $1 and m.property_id = $2
             order by mc.sort_order asc, m.name asc`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select k.kot_number, k.order_type, k.status, k.total_amount, k.guest_name,
                    rt.table_number, r.number as room_number
             from kot_orders k
             left join restaurant_tables rt on rt.id = k.table_id
             left join rooms r on r.id = k.room_id
             where k.tenant_id = $1 and k.property_id = $2
             order by k.created_at desc
             limit 20`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select b.event_name, b.client_name, b.event_date, b.slot, b.pax_count, v.name as venue_name
             from banquet_bookings b
             join banquet_venues v on v.id = b.venue_id
             where b.tenant_id = $1 and b.property_id = $2
             order by b.event_date asc
             limit 10`,
            [user.tenantId, targetProp.id],
          ),
          c.query(
            `select company_name, credit_limit, current_balance
             from corporate_accounts
             where tenant_id = $1 and property_id = $2 and is_active = true
             limit 15`,
            [user.tenantId, targetProp.id],
          ),
        ]);

        if (tablesRes.rows.length > 0) {
          sections.push(
            `Restaurant Tables (${tablesRes.rows.length}): ` +
              tablesRes.rows.map((t) => `${t.table_number} (${t.capacity} seats, ${t.status}, ${t.outlet_name})`).join(', '),
          );
        }

        if (menuRes.rows.length > 0) {
          sections.push(
            `Kitchen Menu & Dish Prices (${menuRes.rows.length} dishes):\n` +
              menuRes.rows
                .map((m) => `- ${m.name} (${m.category}, ${m.food_type}): ${cur}${parseFloat(m.price || '0')}${m.is_available ? '' : ' [Unavailable]'}`)
                .join('\n'),
          );
        }

        if (kotRes.rows.length > 0) {
          sections.push(
            `Kitchen KOT Orders (${kotRes.rows.length}):\n` +
              kotRes.rows
                .map(
                  (k) =>
                    `- ${k.kot_number} (${k.order_type}, ${k.status}): ${cur}${parseFloat(k.total_amount || '0')}${k.table_number ? ` · Table ${k.table_number}` : ''}${k.room_number ? ` · Room ${k.room_number}` : ''}${k.guest_name ? ` · ${k.guest_name}` : ''}`,
                )
                .join('\n'),
          );
        }

        if (banquetsRes.rows.length > 0) {
          sections.push(
            `Banquet Bookings (${banquetsRes.rows.length}): ` +
              banquetsRes.rows
                .map((b) => `${b.event_name} at ${b.venue_name} (${String(b.event_date).slice(0, 10)}, ${b.slot}, ${b.pax_count} pax, client: ${b.client_name})`)
                .join('; '),
          );
        }

        if (corpRes.rows.length > 0) {
          sections.push(
            `Corporate Accounts: ` +
              corpRes.rows
                .map((ca) => `${ca.company_name} (Limit: ${cur}${parseFloat(ca.credit_limit || '0')}, Balance: ${cur}${parseFloat(ca.current_balance || '0')})`)
                .join(', '),
          );
        }

        return sections.join('\n\n');
      } catch (err: any) {
        this.logger.warn(`fetchFullDatabaseContext partial fallback: ${err?.message || err}`);
        return '';
      }
    });
  }

  private buildLlmSystemPrompt(
    properties: PropertyLiveSummary[],
    targetProp: PropertyLiveSummary,
    ragSnippets: RagSnippet[],
    fullDbContext?: string,
    sqlDataContext?: string,
  ): string {
    const propertyLines = properties
      .map((p) => {
        const cur = p.currency === 'INR' ? '₹' : `${p.currency} `;
        return (
          `- ${p.name}${p.isCurrent ? ' (Active)' : ''}: ` +
          `${p.roomBreakdown.ready} ready/available, ${p.occupiedRooms} occupied, ` +
          `${p.roomBreakdown.dirty} dirty/cleaning, ${p.roomBreakdown.maintenance + p.roomBreakdown.outOfOrder} maintenance/OOO ` +
          `(Total: ${p.totalRooms}, Occupancy: ${p.occupancyPercent}%). ` +
          `Today arrivals: ${p.todayArrivals}, departures: ${p.todayDepartures}, active bookings: ${p.activeBookings}. ` +
          `Today income: ${cur}${p.todayIncome}, month income: ${cur}${p.monthIncome}, unsettled folios: ${cur}${p.unsettledFolioBalance}.`
        );
      })
      .join('\n');

    const ragContext =
      ragSnippets.length > 0
        ? `\nRelevant PMS Knowledge:\n${ragSnippets.map((r) => `- ${r.title}: ${r.content}`).join('\n')}`
        : '';

    const fullDbSection = fullDbContext
      ? `\nLive Database Records (${targetProp.name}):\n${fullDbContext}`
      : '';

    const sqlSection = sqlDataContext
      ? `\nAdditional Query Result:\n${sqlDataContext}`
      : '';

    return (
      `You are "Robo Ask", a friendly, concise, ChatGPT-style AI assistant inside a Hotel Management ERP / PMS.\n` +
      `Active property: ${targetProp.name}.\n\n` +
      `Live Property Metrics:\n${propertyLines}` +
      `${fullDbSection}${ragContext}${sqlSection}\n\n` +
      `Rules:\n` +
      `1. For greetings ("hi", "hello", etc.) or casual chat, reply warmly and briefly like ChatGPT without dumping stats unless asked.\n` +
      `2. For hotel questions (guests, guest list, specific guest names like "Virat Kohli", rooms, reservations, revenue, stock, staff, GST, etc.), answer accurately using ONLY the Live Property Metrics, Live Database Records, and Additional Query Result above. Never invent names or numbers.\n` +
      `3. If asked for a full list (e.g. all guests, all rooms), list every matching record from Live Database Records clearly.\n` +
      `4. Respond naturally and concisely. Do NOT use markdown headings (###), markdown tables (|---|), or "Direct Module Shortcuts" lists. Use plain sentences, **bold** for key names/numbers, and simple "- " bullet points when listing items.`
    );
  }

  async processQuery(
    user: AuthUser,
    message: string,
    history?: ChatHistoryMessage[],
  ): Promise<{ answer: string; relatedProperties?: PropertyLiveSummary[]; ragArticles?: string[] }> {
    const properties = await this.getOwnerPropertiesSummary(user);
    const ragSnippets = this.retrieveRagContext(message);

    if (!properties || properties.length === 0) {
      return {
        answer: `Hello! I am your **Hotel PMS AI Assistant** 🏨.\n\nNo active hotel properties were found for your account. Please configure or join a hotel property in **Settings** to start querying live operational data.`,
        relatedProperties: [],
        ragArticles: [],
      };
    }

    const lower = message.toLowerCase();
    const mentionedProp = properties.find((p) => lower.includes(p.name.toLowerCase()));
    const targetProp = mentionedProp || properties.find((p) => p.isCurrent) || properties[0];
    const cur = targetProp?.currency === 'INR' ? '₹' : `${targetProp?.currency} `;
    const smallTalk = this.isSmallTalk(message);

    const hasLlm = resolveLlmConfig() !== null;
    if (hasLlm) {
      const [fullDbContext, ruleResult] = smallTalk
        ? ['', null]
        : await Promise.all([
            this.fetchFullDatabaseContext(user, targetProp, message, cur),
            this.executeRuleBasedQuery(user, message, properties, ragSnippets, targetProp, mentionedProp, cur),
          ]);

      const systemPrompt = this.buildLlmSystemPrompt(
        properties,
        targetProp,
        ragSnippets,
        fullDbContext,
        ruleResult?.answer,
      );
      const llmReply = await generateLlmReply({
        systemPrompt,
        userMessage: message,
        history,
      });
      if (llmReply) {
        return {
          answer: llmReply,
          relatedProperties: ruleResult?.relatedProperties || [targetProp],
          ragArticles: ruleResult?.ragArticles || ragSnippets.map((r) => r.title),
        };
      }
      if (ruleResult) return ruleResult;
    }

    if (smallTalk) {
      return {
        answer: this.buildSmallTalkReply(message, targetProp, cur),
        relatedProperties: [targetProp],
        ragArticles: [],
      };
    }

    return this.executeRuleBasedQuery(user, message, properties, ragSnippets, targetProp, mentionedProp, cur);
  }

  private async executeRuleBasedQuery(
    user: AuthUser,
    message: string,
    properties: PropertyLiveSummary[],
    ragSnippets: RagSnippet[],
    targetProp: PropertyLiveSummary,
    mentionedProp: PropertyLiveSummary | undefined,
    cur: string,
  ): Promise<{ answer: string; relatedProperties?: PropertyLiveSummary[]; ragArticles?: string[] }> {
    const tf = this.parseTimeFrame(message);
    const lower = message.toLowerCase();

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

    const isStockQuery =
      lower.includes('stock') || lower.includes('inventory') || lower.includes('raw material') ||
      lower.includes('materials') || lower.includes('supplies') || lower.includes('linen') ||
      lower.includes('amenities') || lower.includes('toiletries') || lower.includes('soap') ||
      lower.includes('shampoo') || lower.includes('reorder') || lower.includes('out of stock') ||
      lower.includes('low stock') || lower.includes('restock') || lower.includes('grocery') ||
      lower.includes('store') || lower.includes('stores') || lower.includes('sku') || lower.includes('skus');

    const isExpenseQuery =
      lower.includes('expense') || lower.includes('expenses') || lower.includes('petty cash') ||
      lower.includes('spending') || lower.includes('spent') || lower.includes('payout') ||
      lower.includes('voucher') || lower.includes('disbursement') || lower.includes('diesel') ||
      lower.includes('genset') || lower.includes('cost') || lower.includes('costs');

    const isBanquetQuery =
      lower.includes('banquet') || lower.includes('banquets') || lower.includes('venue') ||
      lower.includes('venues') || lower.includes('lawn') || lower.includes('boardroom') ||
      lower.includes('conference') || lower.includes('wedding') || lower.includes('event') ||
      lower.includes('events') || lower.includes('pax') || lower.includes('catering');

    const isChannelManagerQuery =
      lower.includes('channel') || lower.includes('channels') || lower.includes('ota') ||
      lower.includes('otas') || lower.includes('makemytrip') || lower.includes('mmt') ||
      lower.includes('booking.com') || lower.includes('agoda') || lower.includes('expedia') ||
      lower.includes('airbnb') || lower.includes('sync') || lower.includes('rates push');

    const isCorporateQuery =
      lower.includes('corporate') || lower.includes('company') || lower.includes('companies') ||
      lower.includes('city ledger') || lower.includes('credit limit') || lower.includes('credit period') ||
      lower.includes('b2b');

    const isKeycardQuery =
      lower.includes('keycard') || lower.includes('keycards') || lower.includes('rfid') ||
      lower.includes('physical key') || lower.includes('room key') || lower.includes('keys') ||
      lower.includes('key custody') || lower.includes('encoder') || lower.includes('door lock');

    const isInvoiceQuery =
      lower.includes('invoice') || lower.includes('invoices') || lower.includes('bill') ||
      lower.includes('bills') || lower.includes('tax invoice') || lower.includes('b2b invoice') ||
      lower.includes('einvoice') || lower.includes('e-invoice') || lower.includes('irn');

    const isNightAuditQuery =
      lower.includes('night audit') || lower.includes('daily closing') ||
      lower.includes('close day') || lower.includes('rollover') || lower.includes('business date');

    const isDashboardQuery =
      lower.includes('dashboard') || lower.includes('front desk') || lower.includes('frontdesk') ||
      lower.includes('live board') || lower.includes('room board') || lower.includes('live room') ||
      lower.includes('floor') || lower.includes('floors') || lower.includes('overview') ||
      lower.includes('ready to sell') || lower.includes('due out') || lower.includes('full info') ||
      lower.includes('overall') || lower.includes('summary of hotel') || lower.includes('all data');

    // Execute deep SQL queries within database tenant context
    return this.db.withTenant(user.tenantId, null, async (c) => {
      try {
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
      // 2. FULL DASHBOARD & FRONT DESK LIVE OPERATIONS
      // =========================================================================
      if (isDashboardQuery) {
        const tz = targetProp.timezone || 'Asia/Kolkata';
        const roomBoardRes = await c.query(
          `select r.id, r.number, r.floor, r.status, rt.name as room_type, rt.base_rate,
                  res.id as active_res_id, g.full_name as guest_name
           from rooms r
           left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
           left join reservations res on res.room_id = r.id and res.tenant_id = r.tenant_id
             and res.status = 'checked_in'
             and res.check_in <= (now() at time zone $3)::date
             and res.check_out > (now() at time zone $3)::date
           left join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
           where r.tenant_id = $1 and r.property_id = $2
           order by r.floor asc, r.number asc`,
          [user.tenantId, targetProp.id, tz],
        );

        const floorsMap = new Map<number, any[]>();
        for (const rm of roomBoardRes.rows) {
          const fl = rm.floor ?? 1;
          if (!floorsMap.has(fl)) floorsMap.set(fl, []);
          floorsMap.get(fl)!.push(rm);
        }

        const arrivalsRes = await c.query(
          `select res.id, res.check_in, res.check_out, res.total_amount, res.status,
                  coalesce(res.booking_source, 'direct') as source,
                  g.full_name as guest_name, g.phone as guest_phone, g.vip,
                  r.number as room_number, rt.name as room_type
           from reservations res
           join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
           left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
           left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
           where res.tenant_id = $1 and res.property_id = $2
             and res.check_in = (now() at time zone $3)::date and res.status in ('reserved', 'checked_in')
           order by r.number asc
           limit 8`,
          [user.tenantId, targetProp.id, tz],
        );

        const departuresRes = await c.query(
          `select res.id, res.check_in, res.check_out, res.total_amount, res.status,
                  g.full_name as guest_name, r.number as room_number
           from reservations res
           join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
           left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
           where res.tenant_id = $1 and res.property_id = $2
             and res.check_out = (now() at time zone $3)::date and res.status = 'checked_in'
           order by r.number asc
           limit 8`,
          [user.tenantId, targetProp.id, tz],
        );

        const stockPulseRes = await c.query(
          `select
             count(*) as total_items,
             count(*) filter (where current_stock <= minimum_alert_stock and current_stock > 0) as low_stock,
             count(*) filter (where current_stock = 0) as out_of_stock
           from raw_materials
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, targetProp.id],
        );
        const sp = stockPulseRes.rows[0] || {};
        const lowStock = parseInt(sp.low_stock || '0', 10);
        const outOfStock = parseInt(sp.out_of_stock || '0', 10);

        const todayStr = new Intl.DateTimeFormat('en-IN', {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
          timeZone: tz,
        }).format(new Date());

        let answer = `### 📊 Live Front Desk Dashboard: **${targetProp.name}**\n`;
        answer += `**Date:** ${todayStr} · ${tz}\n\n`;

        answer += `#### 🏨 Key Operational Metrics:\n`;
        answer += `- **Live Occupancy:** **${targetProp.occupancyPercent}% Full** (${targetProp.occupiedRooms} / ${targetProp.totalRooms} Rooms occupied)\n`;
        answer += `- **Expected Arrivals Today:** **${targetProp.todayArrivals} guests** (${arrivalsRes.rows.length} scheduled check-ins)\n`;
        answer += `- **Expected Departures Today:** **${targetProp.todayDepartures} guests** (Due-outs to settle & inspect)\n`;
        answer += `- **Ready to Sell:** **${targetProp.roomBreakdown.ready} rooms** (${targetProp.roomBreakdown.dirty} in cleaning · ${targetProp.roomBreakdown.maintenance + targetProp.roomBreakdown.outOfOrder} maintenance)\n\n`;

        if (arrivalsRes.rows.length > 0) {
          answer += `**Scheduled Arrivals Today:**\n`;
          for (const a of arrivalsRes.rows) {
            const vipTag = a.vip ? ' 🌟 **VIP**' : '';
            const roomTag = a.room_number ? `Room ${a.room_number}` : 'Unassigned';
            answer += `- **${a.guest_name}**${vipTag} · ${roomTag} (${a.room_type || 'Standard'}) · Checkout ${a.check_out} · ${cur}${parseFloat(a.total_amount || '0').toLocaleString('en-IN')}\n`;
          }
          answer += '\n';
        }

        if (departuresRes.rows.length > 0) {
          answer += `**Expected Departures Today:**\n`;
          for (const d of departuresRes.rows) {
            answer += `- **${d.guest_name}** · Room ${d.room_number || 'N/A'}\n`;
          }
          answer += '\n';
        }

        if (floorsMap.size > 0) {
          answer += `#### 🚪 Floor-by-Floor Live Room Board:\n`;
          const sortedFloors = Array.from(floorsMap.keys()).sort((a, b) => a - b);
          for (const fl of sortedFloors) {
            const rms = floorsMap.get(fl)!;
            const fReady = rms.filter((r) => r.status === 'available' || r.status === 'ready').length;
            const fOcc = rms.filter((r) => r.status === 'occupied').length;
            const fClean = rms.filter((r) => r.status === 'cleaning' || r.status === 'dirty').length;
            answer += `**Floor ${fl} (${rms.length} Rooms Total · ${fReady} Ready · ${fOcc} Occupied · ${fClean} Cleaning):**\n`;
            for (const r of rms) {
              const st = (r.status || 'available').toLowerCase();
              const badge =
                st === 'occupied' ? `🟢 OCCUPIED (${r.guest_name || 'Guest'})` :
                st === 'cleaning' || st === 'dirty' ? '🧹 CLEANING' :
                st === 'maintenance' || st === 'out_of_order' ? '🛠️ MAINTENANCE' :
                '✅ READY';
              answer += `- Room **${r.number}** (${r.room_type || 'Standard'}): ${badge} · ${cur}${parseFloat(r.base_rate || '0').toLocaleString('en-IN')}/night\n`;
            }
            answer += '\n';
          }
        }

        answer += `#### 💰 Financial & Stores Pulse:\n`;
        answer += `- **Today's Collections:** ${cur}${targetProp.todayIncome.toLocaleString('en-IN')}\n`;
        answer += `- **Unsettled Folio Balance:** ${cur}${targetProp.unsettledFolioBalance.toLocaleString('en-IN')}\n`;
        const stockTag = outOfStock > 0 ? `🚨 ${outOfStock} items OUT OF STOCK` : lowStock > 0 ? `⚠️ ${lowStock} items low` : `✅ Adequate`;
        answer += `- **Store Inventory:** ${stockTag}\n\n`;

        answer += `🔗 **Quick Actions:**\n`;
        answer += `- [Open Live Dashboard](/dashboard) · [Room Calendar & Tape Chart](/room-calendar)\n`;
        answer += `- [New Reservation](/reservations#new-reservation) · [Bills & Cashiering](/billing) · [Contingency Sheet (PDF)](/api/hotel/contingency-sheet)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['room-calendar-booking'],
        };
      }

      // =========================================================================
      // 3. SPECIFIC ROOM INQUIRY (e.g. "What is status of room 101?")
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
          `select res.id, res.check_in, res.check_out, res.total_amount, res.status,
                  coalesce(res.booking_source, 'direct') as source,
                  g.full_name as guest_name, g.phone as guest_phone, g.vip,
                  r.number as room_number, rt.name as room_type
           from reservations res
           join guests g on g.id = res.guest_id and g.tenant_id = res.tenant_id
           left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
           left join room_types rt on rt.id = r.room_type_id and rt.tenant_id = r.tenant_id
           where res.tenant_id = $1 and res.property_id = $2
             and res.check_in >= (${tf.startSql})::date and res.check_in < (${tf.endSql})::date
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
             and res.check_out >= (${tf.startSql})::date and res.check_out < (${tf.endSql})::date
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
            const sourceTag = a.source ? `[${String(a.source).toUpperCase()}]` : '';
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
          `select g.id, p.full_name, p.phone, g.date_of_birth, g.vip
           from guests g
           join parties p on p.id = g.party_id and p.tenant_id = g.tenant_id
           where g.tenant_id = $1
             and g.date_of_birth is not null
             and to_char(g.date_of_birth, 'MM-DD') between to_char(current_date, 'MM-DD') and to_char(current_date + interval '7 days', 'MM-DD')
           order by to_char(g.date_of_birth, 'MM-DD') asc
           limit 8`,
          [user.tenantId],
        );

        const searchTerms = this.extractSearchTerms(message);
        const searchPatterns = searchTerms.map((t) => `%${t}%`);
        const guestListRes = await c.query(
          `select p.full_name, p.phone, p.email, g.vip,
                  latest.status as stay_status, latest.room_number
           from guests g
           join parties p on p.id = g.party_id and p.tenant_id = g.tenant_id
           left join lateral (
             select res.status, r.number as room_number
             from reservations res
             left join rooms r on r.id = res.room_id and r.tenant_id = res.tenant_id
             where res.tenant_id = g.tenant_id and res.guest_id = g.id
             order by res.created_at desc
             limit 1
           ) latest on true
           where g.tenant_id = $1
             ${searchPatterns.length > 0 ? `and (p.full_name ilike any($2::text[]) or coalesce(p.phone, '') ilike any($2::text[]))` : ''}
           order by g.vip desc, g.created_at desc
           limit 50`,
          searchPatterns.length > 0 ? [user.tenantId, searchPatterns] : [user.tenantId],
        );

        let answer = `### 👤 Guest Directory & CRM (${targetProp.name})\n\n`;
        answer += `- **Total Registered Profiles:** **${gStats.total_guests || 0} guests**\n`;
        answer += `- **VIP Profiles:** ${gStats.vip_count || 0} guests 🌟\n`;
        answer += `- **Foreign National Profiles:** ${gStats.foreign_count || 0} guests (Form C Compliant)\n\n`;

        if (guestListRes.rows.length > 0) {
          answer += `**Guest Profiles (${guestListRes.rows.length}):**\n`;
          for (const g of guestListRes.rows) {
            const stay = g.stay_status ? ` · ${g.stay_status}${g.room_number ? ` (Room ${g.room_number})` : ''}` : '';
            answer += `- **${g.full_name}**${g.vip ? ' 🌟' : ''} · ${g.phone || 'No phone'}${stay}\n`;
          }
          answer += '\n';
        }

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
      // 11. STOCK & STORE INVENTORY (Raw Materials, Groceries, Housekeeping, Linen)
      // =========================================================================
      if (isStockQuery) {
        const stockStatsRes = await c.query(
          `select
             count(*) as total_items,
             count(*) filter (where current_stock <= minimum_alert_stock and current_stock > 0) as low_stock_items,
             count(*) filter (where current_stock = 0) as out_of_stock_items,
             coalesce(sum(current_stock * cost_per_unit), 0) as total_valuation
           from raw_materials
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, targetProp.id],
        );
        const sStats = stockStatsRes.rows[0] || {};
        const totalItems = parseInt(sStats.total_items || '0', 10);
        const lowStockCount = parseInt(sStats.low_stock_items || '0', 10);
        const outOfStockCount = parseInt(sStats.out_of_stock_items || '0', 10);
        const totalValuation = parseFloat(sStats.total_valuation || '0');

        const categoriesRes = await c.query(
          `select category, count(*) as count, coalesce(sum(current_stock * cost_per_unit), 0) as cat_valuation
           from raw_materials
           where tenant_id = $1 and property_id = $2
           group by category
           order by count desc`,
          [user.tenantId, targetProp.id],
        );

        const criticalItemsRes = await c.query(
          `select name, category, unit, current_stock, minimum_alert_stock, cost_per_unit
           from raw_materials
           where tenant_id = $1 and property_id = $2
           order by (current_stock <= minimum_alert_stock) desc, current_stock asc
           limit 10`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 📦 Store & Stock Inventory: **${targetProp.name}**\n\n`;
        answer += `- **Total Tracked SKUs / Items:** **${totalItems} items**\n`;
        answer += `- **Total Stock Valuation:** **${cur}${totalValuation.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Critical Out of Stock:** **${outOfStockCount} items** ${outOfStockCount > 0 ? '🚨' : '✅'}\n`;
        answer += `- **Low Stock Warning:** **${lowStockCount} items below reorder threshold** ${lowStockCount > 0 ? '⚠️' : '✅'}\n\n`;

        if (categoriesRes.rows.length > 0) {
          answer += `**Inventory Categories:**\n`;
          for (const cat of categoriesRes.rows) {
            answer += `- **${cat.category}:** ${cat.count} items (${cur}${parseFloat(cat.cat_valuation || '0').toLocaleString('en-IN', { maximumFractionDigits: 0 })})\n`;
          }
          answer += '\n';
        }

        if (criticalItemsRes.rows.length > 0) {
          answer += `**Live Stock Levels:**\n`;
          for (const item of criticalItemsRes.rows) {
            const stockNum = parseFloat(item.current_stock || '0');
            const alertNum = parseFloat(item.minimum_alert_stock || '0');
            const isOut = stockNum === 0;
            const isLow = stockNum <= alertNum;
            const badge = isOut ? '🚨 **OUT OF STOCK**' : isLow ? '⚠️ **LOW STOCK**' : '✅ In Stock';
            answer += `- **${item.name}** (${item.category}): **${stockNum} ${item.unit}** (Min: ${alertNum} ${item.unit}) · ${badge}\n`;
          }
          answer += '\n';
        } else {
          answer += `*No stock items currently recorded in inventory. You can add materials in Stores & Inventory.*\n\n`;
        }

        answer += `🔗 [Open Stores & Stock Inventory](/inventory) · [View Kitchen & Recipes](/restaurant)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['inventory-stock-management'],
        };
      }

      // =========================================================================
      // 12. EXPENSES & PETTY CASH (Cash Drawer, Utilities, Diesel, Repairs)
      // =========================================================================
      if (isExpenseQuery) {
        const expenseStatsRes = await c.query(
          `select
             count(*) as count,
             coalesce(sum(amount), 0) as total_expenses,
             coalesce(sum(amount) filter (where payment_mode = 'CASH_DRAWER'), 0) as cash_expenses,
             coalesce(sum(amount) filter (where payment_mode = 'UPI'), 0) as upi_expenses
           from hotel_expenses
           where tenant_id = $1 and property_id = $2
             and expense_date >= (${tf.startSql})::date and expense_date <= (${tf.endSql})::date`,
          [user.tenantId, targetProp.id],
        );
        const exp = expenseStatsRes.rows[0] || {};
        const totalExp = parseFloat(exp.total_expenses || '0');
        const countExp = parseInt(exp.count || '0', 10);

        const catRes = await c.query(
          `select category, count(*) as count, coalesce(sum(amount), 0) as total
           from hotel_expenses
           where tenant_id = $1 and property_id = $2
             and expense_date >= (${tf.startSql})::date and expense_date <= (${tf.endSql})::date
           group by category
           order by total desc`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 💸 Operational Expenses & Petty Cash: **${targetProp.name}**\n`;
        answer += `**Timeframe:** ${tf.label}\n\n`;
        answer += `- **Total Recorded Expenses:** **${cur}${totalExp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}** (${countExp} vouchers)\n`;
        answer += `- **Front Desk Cash Drawer Outflow:** ${cur}${parseFloat(exp.cash_expenses || '0').toLocaleString('en-IN')}\n`;
        answer += `- **Bank / UPI Outflow:** ${cur}${parseFloat(exp.upi_expenses || '0').toLocaleString('en-IN')}\n\n`;

        if (catRes.rows.length > 0) {
          answer += `**Expense Categories (${tf.label}):**\n`;
          for (const c of catRes.rows) {
            const formattedCat = c.category.replace(/_/g, ' ');
            answer += `- **${formattedCat}:** ${cur}${parseFloat(c.total || '0').toLocaleString('en-IN', { minimumFractionDigits: 2 })} (${c.count} vouchers)\n`;
          }
          answer += '\n';
        } else {
          answer += `*No operational expenses recorded for ${tf.label}.*\n\n`;
        }

        answer += `🔗 [Open Petty Cash & Expenses](/expenses)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['petty-cash-expenses'],
        };
      }

      // =========================================================================
      // 13. BANQUETS & EVENT VENUES (Halls, Lawns, Boardrooms, Weddings)
      // =========================================================================
      if (isBanquetQuery) {
        const venuesRes = await c.query(
          `select name, type, max_pax, base_rental_rate, is_active
           from banquet_venues
           where tenant_id = $1 and property_id = $2
           order by max_pax desc`,
          [user.tenantId, targetProp.id],
        );

        const bookingsRes = await c.query(
          `select bb.booking_number, bb.event_name, bb.client_name, bb.event_date, bb.slot, bb.pax_count, bb.hall_rental,
                  bv.name as venue_name
           from banquet_bookings bb
           join banquet_venues bv on bv.id = bb.venue_id and bv.tenant_id = bb.tenant_id
           where bb.tenant_id = $1 and bb.property_id = $2
             and bb.event_date >= current_date
           order by bb.event_date asc
           limit 5`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 🏛️ Banquets & Event Venues: **${targetProp.name}**\n\n`;
        answer += `- **Total Event Venues:** **${venuesRes.rows.length} venues**\n`;
        answer += `- **Upcoming Confirmed Events:** ${bookingsRes.rows.length} bookings scheduled\n\n`;

        if (venuesRes.rows.length > 0) {
          answer += `**Venues & Capacity:**\n`;
          for (const v of venuesRes.rows) {
            answer += `- **${v.name}** (${v.type.replace(/_/g, ' ')}): Capacity **${v.max_pax} pax** · Base Rental: ${cur}${parseFloat(v.base_rental_rate || '0').toLocaleString('en-IN')}\n`;
          }
          answer += '\n';
        }

        if (bookingsRes.rows.length > 0) {
          answer += `**Upcoming Banquet Events:**\n`;
          for (const b of bookingsRes.rows) {
            answer += `- **${b.event_name}** (${b.venue_name}): ${b.event_date} (${b.slot}) · ${b.pax_count} pax · Client: **${b.client_name}**\n`;
          }
          answer += '\n';
        }

        answer += `🔗 [Open Banquets & Events](/banquets)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['banquet-event-management'],
        };
      }

      // =========================================================================
      // 14. CHANNEL MANAGER & OTAs (MakeMyTrip, Booking.com, Agoda)
      // =========================================================================
      if (isChannelManagerQuery) {
        const channelsRes = await c.query(
          `select channel_key, channel_name, is_active, sync_mode, commission_rate, last_sync_status, last_sync_at
           from ota_channels
           where tenant_id = $1 and property_id = $2
           order by channel_name asc`,
          [user.tenantId, targetProp.id],
        );

        const otaBookingsRes = await c.query(
          `select booking_source, count(*) as count, coalesce(sum(total_amount), 0) as total_revenue
           from reservations
           where tenant_id = $1 and property_id = $2
             and booking_source != 'direct'
           group by booking_source
           order by total_revenue desc`,
          [user.tenantId, targetProp.id],
        );

        let answer = `### 🌐 OTA Channel Manager: **${targetProp.name}**\n\n`;
        answer += `- **Integrated Channels:** MakeMyTrip, Booking.com, Agoda, Expedia, Airbnb\n`;
        const activeCount = channelsRes.rows.filter((ch) => ch.is_active).length;
        answer += `- **Active Connections:** **${activeCount} of 5 channels active**\n\n`;

        if (channelsRes.rows.length > 0) {
          answer += `**Channel Status & Sync Health:**\n`;
          for (const ch of channelsRes.rows) {
            const statusTag = ch.is_active ? (ch.last_sync_status === 'success' ? '🟢 Active & Synced' : '🟡 Active (Sync Idle)') : '⚪ Disabled';
            answer += `- **${ch.channel_name}:** ${statusTag} (Commission: ${ch.commission_rate}% · Mode: ${ch.sync_mode})\n`;
          }
          answer += '\n';
        }

        if (otaBookingsRes.rows.length > 0) {
          answer += `**Reservations by Channel:**\n`;
          for (const ob of otaBookingsRes.rows) {
            answer += `- **${ob.booking_source.toUpperCase()}:** ${ob.count} bookings (${cur}${parseFloat(ob.total_revenue || '0').toLocaleString('en-IN')})\n`;
          }
          answer += '\n';
        }

        answer += `🔗 [Open Channel Manager](/channel-manager)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['channel-manager-sync'],
        };
      }

      // =========================================================================
      // 15. CORPORATE & CITY LEDGER (B2B Corporate Clients & Credit)
      // =========================================================================
      if (isCorporateQuery) {
        const corpRes = await c.query(
          `select company_name, gstin, contact_person, contact_phone, credit_limit, current_balance, credit_period_days, is_active
           from corporate_accounts
           where tenant_id = $1 and property_id = $2
           order by current_balance desc
           limit 8`,
          [user.tenantId, targetProp.id],
        );

        const totalBalance = corpRes.rows.reduce((acc, row) => acc + parseFloat(row.current_balance || '0'), 0);
        const totalCreditLimit = corpRes.rows.reduce((acc, row) => acc + parseFloat(row.credit_limit || '0'), 0);

        let answer = `### 🏢 Corporate & City Ledger: **${targetProp.name}**\n\n`;
        answer += `- **Registered Corporate Accounts:** **${corpRes.rows.length} companies**\n`;
        answer += `- **Total City Ledger Outstanding:** **${cur}${totalBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Total Authorized Credit Limit:** ${cur}${totalCreditLimit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n\n`;

        if (corpRes.rows.length > 0) {
          answer += `**Corporate Client Balances:**\n`;
          for (const c of corpRes.rows) {
            answer += `- **${c.company_name}** (GSTIN: ${c.gstin || 'N/A'}): Outstanding **${cur}${parseFloat(c.current_balance || '0').toLocaleString('en-IN')}** / Limit ${cur}${parseFloat(c.credit_limit || '0').toLocaleString('en-IN')} (${c.credit_period_days} days credit)\n`;
          }
          answer += '\n';
        }

        answer += `🔗 [Open Corporate & City Ledger](/corporate)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['corporate-city-ledger'],
        };
      }

      // =========================================================================
      // 16. KEYCARDS & ROOM ACCESS (RFID, Encoders, Key Custody)
      // =========================================================================
      if (isKeycardQuery) {
        const keysRes = await c.query(
          `select
             count(*) as total_keys,
             count(*) filter (where status = 'issued_to_guest') as issued_keys,
             count(*) filter (where status = 'in_slot') as in_slot_keys,
             count(*) filter (where status = 'with_housekeeping') as housekeeping_keys,
             count(*) filter (where status = 'lost') as lost_keys
           from room_keys
           where tenant_id = $1 and property_id = $2`,
          [user.tenantId, targetProp.id],
        );
        const kStats = keysRes.rows[0] || {};

        let answer = `### 🔑 Room Keys & Keycard Management: **${targetProp.name}**\n\n`;
        answer += `- **Total Tracked Keys / Cards:** **${kStats.total_keys || 0} keys**\n`;
        answer += `- **Issued to In-House Guests:** **${kStats.issued_keys || 0} keys** 🟢\n`;
        answer += `- **Available in Front Desk Key Slots:** **${kStats.in_slot_keys || 0} keys** ✅\n`;
        answer += `- **With Housekeeping Staff:** ${kStats.housekeeping_keys || 0} keys\n`;
        answer += `- **Reported Lost / Missing:** ${kStats.lost_keys || 0} keys ${parseInt(kStats.lost_keys || '0', 10) > 0 ? '⚠️' : ''}\n\n`;
        answer += `🔗 [Open Keycard & Door Access](/keycards)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['keycard-management'],
        };
      }

      // =========================================================================
      // 17. INVOICES, BILLING & STATUTORY INVOICES
      // =========================================================================
      if (isInvoiceQuery) {
        const invoiceStatsRes = await c.query(
          `select
             count(*) as total_invoices,
             coalesce(sum(grand_total), 0) as total_invoiced_amount,
             count(*) filter (where gstin is not null and gstin != '') as b2b_invoices,
             count(*) filter (where gstin is null or gstin = '') as b2c_invoices
           from invoices
           where tenant_id = $1 and property_id = $2
             and created_at >= ${tf.startSql} and created_at < ${tf.endSql}`,
          [user.tenantId, targetProp.id],
        );
        const inv = invoiceStatsRes.rows[0] || {};

        let answer = `### 📑 Invoices & Cashiering: **${targetProp.name}**\n`;
        answer += `**Timeframe:** ${tf.label}\n\n`;
        answer += `- **Total Invoices Issued (${tf.label}):** **${inv.total_invoices || 0} invoices**\n`;
        answer += `- **Total Invoiced Amount:** **${cur}${parseFloat(inv.total_invoiced_amount || '0').toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **B2B Tax Invoices (with GSTIN):** ${inv.b2b_invoices || 0} invoices\n`;
        answer += `- **B2C Consumer Invoices:** ${inv.b2c_invoices || 0} invoices\n`;
        answer += `- **Unsettled Pending Folios:** **${cur}${targetProp.unsettledFolioBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n\n`;
        answer += `🔗 [Open Bills & Cashiering](/billing)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['gst-compliance-56th'],
        };
      }

      // =========================================================================
      // 18. NIGHT AUDIT & DAILY CLOSING
      // =========================================================================
      if (isNightAuditQuery) {
        let answer = `### 🌙 Daily Closing & Night Audit: **${targetProp.name}**\n\n`;
        answer += `- **Current Property Timezone:** ${targetProp.timezone}\n`;
        answer += `- **Today's Collections Recorded:** ${cur}${targetProp.todayIncome.toLocaleString('en-IN')}\n`;
        answer += `- **Unsettled Balances Pending:** ${cur}${targetProp.unsettledFolioBalance.toLocaleString('en-IN')}\n`;
        answer += `- **Occupancy Today:** ${targetProp.occupancyPercent}% (${targetProp.occupiedRooms}/${targetProp.totalRooms} rooms)\n\n`;
        answer += `**Night Audit Execution Steps:**\n`;
        answer += `1. Post all pending restaurant KOTs and laundry charges to guest folios.\n`;
        answer += `2. Reconcile front desk cash register and EDC machine settlements.\n`;
        answer += `3. Navigate to **Daily Closing (Night Audit)** and click *"Run Night Audit"*.\n`;
        answer += `4. System posts room room tariffs, GST taxes, locks financial ledgers, and advances business date.\n\n`;
        answer += `🔗 [Open Daily Closing (Night Audit)](/night-audit)`;

        return {
          answer,
          relatedProperties: [targetProp],
          ragArticles: ['night-audit-closing'],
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
      // 20. DYNAMIC 360-DEGREE HOTEL OPERATIONAL INTELLIGENCE PULSE
      // =========================================================================
      // Live store inventory pulse
      const stockSummaryRes = await c.query(
        `select
           count(*) as total_items,
           count(*) filter (where current_stock <= minimum_alert_stock and current_stock > 0) as low_stock,
           count(*) filter (where current_stock = 0) as out_of_stock
         from raw_materials
         where tenant_id = $1 and property_id = $2`,
        [user.tenantId, targetProp.id],
      );
      const stockSummary = stockSummaryRes.rows[0] || {};
      const totalStockItems = parseInt(stockSummary.total_items || '0', 10);
      const lowStockCount = parseInt(stockSummary.low_stock || '0', 10);
      const outOfStockCount = parseInt(stockSummary.out_of_stock || '0', 10);

      // Live kitchen orders pulse
      const kotSummaryRes = await c.query(
        `select count(*) as open_kots
         from kot_orders
         where tenant_id = $1 and property_id = $2 and status = 'open'`,
        [user.tenantId, targetProp.id],
      );
      const openKots = parseInt(kotSummaryRes.rows[0]?.open_kots || '0', 10);

      // Upcoming birthdays in next 7 days
      const bdaysRes = await c.query(
        `select full_name
         from guests
         where tenant_id = $1 and date_of_birth is not null
           and to_char(date_of_birth, 'MM-DD') between to_char(current_date, 'MM-DD') and to_char(current_date + interval '7 days', 'MM-DD')
         limit 3`,
        [user.tenantId],
      );

      let answer = `### 🏨 Live Operational Snapshot: **${targetProp.name}**\n\n`;
      answer += `**Financial & Cashiering:**\n`;
      answer += `- **Today's Captured Collections:** **${cur}${targetProp.todayIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
      answer += `- **Month-to-Date Revenue:** ${cur}${targetProp.monthIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n`;
      answer += `- **Pending Unsettled Folios:** ${cur}${targetProp.unsettledFolioBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n\n`;

      answer += `**Rooms & Front Desk Operations:**\n`;
      answer += `- **Current Occupancy:** **${targetProp.occupancyPercent}%** (${targetProp.occupiedRooms}/${targetProp.totalRooms} rooms occupied)\n`;
      answer += `- **Ready / Inspected Rooms:** ${targetProp.roomBreakdown.ready} rooms ✅\n`;
      answer += `- **Cleaning / Dirty Queue:** ${targetProp.roomBreakdown.dirty} rooms ${targetProp.roomBreakdown.dirty > 0 ? '⚠️' : ''}\n`;
      answer += `- **Arrivals Scheduled Today:** ${targetProp.todayArrivals} guests · **Departures:** ${targetProp.todayDepartures} guests\n\n`;

      answer += `**Stores, Inventory & Dining:**\n`;
      const stockBadge =
        outOfStockCount > 0 ? `🚨 **${outOfStockCount} items OUT OF STOCK**` :
        lowStockCount > 0 ? `⚠️ **${lowStockCount} items below minimum alert level**` :
        `✅ All ${totalStockItems} items adequately stocked`;
      answer += `- **Store Inventory:** ${stockBadge}\n`;
      answer += `- **Aura Dine Kitchen:** ${openKots > 0 ? `🍳 **${openKots} active orders currently in kitchen**` : '✅ All KOT orders fulfilled'}\n\n`;

      if (bdaysRes.rows.length > 0) {
        answer += `🎂 **Upcoming Guest Birthdays:** ${bdaysRes.rows.map((b) => b.full_name).join(', ')} (Next 7 days)\n\n`;
      }

      if (properties.length > 1) {
        answer += `🏢 **Multi-Hotel Intelligence:** You own **${properties.length} properties** (${properties.map((p) => p.name).join(', ')}). Ask me anytime to compare income or operations across your portfolio!\n\n`;
      }

      answer += `🔗 **Direct Module Shortcuts:**\n`;
      answer += `- [Room Calendar & Tape Chart](/room-calendar) · [Bills & Folios](/billing) · [Store & Stock Inventory](/inventory)\n`;
      answer += `- [Restaurant POS & Kitchen](/restaurant) · [Housekeeping Board](/housekeeping) · [Petty Cash Expenses](/expenses)\n`;
      answer += `- [Banquets & Venues](/banquets) · [OTA Channel Manager](/channel-manager) · [Corporate Accounts](/corporate)\n\n`;
      answer += `💡 *Ask me any operational question (e.g. "what is current stock", "yesterday revenue", "who is arriving tomorrow", "status of room 101", "low stock items").*`;

      return {
        answer,
        relatedProperties: properties,
        ragArticles: [],
      };
    } catch (err: any) {
      this.logger.error(`Error processing AI query "${message}":`, err?.stack || err);
      return {
        answer: `### 🏨 Live Operational Snapshot: **${targetProp.name}**\n\n` +
          `I have live access to your property operations:\n` +
          `- **Today's Collections:** ${cur}${targetProp.todayIncome.toLocaleString('en-IN')}\n` +
          `- **Current Occupancy:** **${targetProp.occupancyPercent}%** (${targetProp.occupiedRooms}/${targetProp.totalRooms} rooms)\n` +
          `- **Arrivals Scheduled Today:** ${targetProp.todayArrivals} guests · **Departures:** ${targetProp.todayDepartures} guests\n\n` +
          `🔗 **Module Shortcuts:**\n` +
          `- [Room Calendar](/room-calendar) · [Bills & Folios](/billing) · [Store & Stock Inventory](/inventory)\n` +
          `- [Reservations & Stays](/reservations) · [Housekeeping](/housekeeping) · [Restaurant POS](/restaurant)\n\n` +
          `*Tip: Try rephrasing your inquiry (e.g. "who is arriving tomorrow", "what is current stock", "yesterday revenue").*`,
        relatedProperties: [targetProp],
        ragArticles: ragSnippets.map((r) => r.title),
      };
    }
  });
  }
}
