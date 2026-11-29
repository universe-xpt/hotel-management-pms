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

export const PMS_KNOWLEDGE_BASE: RagSnippet[] = [
  {
    id: 'gst-compliance-56th',
    category: 'Billing & GST',
    title: 'Indian Hotel GST Statutory Slabs (56th GST Council)',
    content: `Under Indian GST law and 56th GST Council notifications (effective 22-Sep-2025):
- SAC 996311 (Hotel Accommodation):
  * Daily declared room tariff <= Rs 7,500: Taxed at 5% GST without Input Tax Credit (ITC).
  * Daily declared room tariff > Rs 7,500 (even by 1 paisa): Taxed at 18% GST with ITC.
  * Note: The slab applies to the per-room per-day tariff, not the cumulative stay total.
- SAC 996331 (Restaurant Dining / Room Service):
  * Restaurant dining in hotels: 5% GST without ITC.
- Interstate Reservations: Billed with 100% IGST.
- Intrastate Reservations: Split 50% CGST + 50% SGST with odd-paisa balancing.
- Rule 114B Income Tax Act: Any cash payment exceeding Rs 50,000 requires a mandatory valid PAN card number.
- Section 269ST Income Tax Act: Cash transactions of Rs 2,00,000 or more in a single day are strictly prohibited. Settle via Card, UPI, or Bank Transfer.`,
    keywords: ['gst', 'tax', '5%', '18%', 'slab', 'tariff', 'rule 114b', 'pan', 'cash', '269st', 'sac', '996311'],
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
    keywords: ['calendar', 'booking', 'reserve', 'availability', 'tape chart', 'hourly', 'day use', 'extend'],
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
    keywords: ['night audit', 'daily closing', 'rollover', 'business date', 'close day', 'audit'],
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
- All documents are encrypted in-transit and at-rest using AES-256-GCM.`,
    keywords: ['kyc', 'aadhaar', 'masking', 'redaction', 'uidai', 'section 29', 'pan', 'passport', 'mrz', 'form c'],
  },
  {
    id: 'fnb-dining-pos',
    category: 'Restaurant POS',
    title: 'Aura Dine Multi-Outlet Restaurant & Room Service',
    content: `Aura Dine manages restaurant outlets, room service, and food deliveries:
- Table Management: Merge tables, transfer rounds, or split dining bills between cash, card, and UPI.
- Room Folio Posting: Bill food orders directly to a checked-in guest room folio with 1 click.
- Delivery Aggregators: Sync menu availability and live order webhooks with Zomato and Swiggy.`,
    keywords: ['restaurant', 'dining', 'kot', 'food', 'table', 'pos', 'room service', 'zomato', 'swiggy'],
  },
  {
    id: 'multi-property-switching',
    category: 'Multi-Property',
    title: 'Multi-Hotel Property Management for Owners',
    content: `Property Owners with multiple hotels can:
- Switch properties instantly using the top property dropdown switcher.
- Access cross-property analytics, comparing occupancy, revenue, and daily collections across branches.
- Maintain separate room inventories, bank receiver VPAs, staff rosters, and tax numbers per property under one enterprise billing account.`,
    keywords: ['multi-property', 'multi-hotel', 'hotel', 'hotels', 'branch', 'branches', 'switch property', 'owner', 'chain'],
  },
];

@Injectable()
export class AiService {
  private readonly logger = new Logger('AiService');

  constructor(private readonly db: DbService) {}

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
      if (q.includes(item.title.toLowerCase())) score += 4;
      for (const kw of item.keywords) {
        if (q.includes(kw)) score += 2;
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
   * Processes an incoming user prompt, combining live cross-property data and RAG context.
   */
  async processQuery(
    user: AuthUser,
    message: string,
  ): Promise<{ answer: string; relatedProperties?: PropertyLiveSummary[]; ragArticles?: string[] }> {
    const properties = await this.getOwnerPropertiesSummary(user);
    const ragSnippets = this.retrieveRagContext(message);
    const lower = message.toLowerCase();

    // Check if user is asking for multi-property income/revenue/occupancy comparison
    const isAskingRevenue = lower.includes('income') || lower.includes('revenue') || lower.includes('money') || lower.includes('earnings') || lower.includes('collection') || lower.includes('sales');
    const isAskingOccupancy = lower.includes('occupancy') || lower.includes('occupied') || lower.includes('rooms') || lower.includes('vacancy');
    const isAskingComparison = lower.includes('compare') || lower.includes('all hotels') || lower.includes('both') || lower.includes('other hotel') || lower.includes('across');
    const isAskingArrivals = lower.includes('arrival') || lower.includes('check-in') || lower.includes('departure') || lower.includes('leaving');

    // 1. Specific Property Search (e.g. "What is income of Grand Azure?")
    const mentionedProp = properties.find((p) => lower.includes(p.name.toLowerCase()));

    if (mentionedProp && (isAskingRevenue || isAskingOccupancy || isAskingArrivals)) {
      const cur = mentionedProp.currency === 'INR' ? '₹' : `${mentionedProp.currency} `;
      let answer = `### 🏨 Live Overview: **${mentionedProp.name}**\n\n`;

      if (isAskingRevenue) {
        answer += `- **Today's Revenue:** **${cur}${mentionedProp.todayIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Month-to-Date Income:** **${cur}${mentionedProp.monthIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
        answer += `- **Unsettled Balances:** ${cur}${mentionedProp.unsettledFolioBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n\n`;
      }

      if (isAskingOccupancy) {
        answer += `- **Occupancy Rate:** **${mentionedProp.occupancyPercent}%** (${mentionedProp.occupiedRooms} / ${mentionedProp.totalRooms} rooms occupied)\n`;
        answer += `- **Rooms Ready:** ${mentionedProp.roomBreakdown.ready} | **Dirty / Cleaning:** ${mentionedProp.roomBreakdown.dirty} | **Maintenance:** ${mentionedProp.roomBreakdown.maintenance}\n\n`;
      }

      if (isAskingArrivals) {
        answer += `- **Arrivals Scheduled Today:** ${mentionedProp.todayArrivals} guests\n`;
        answer += `- **Departures Scheduled Today:** ${mentionedProp.todayDepartures} guests\n`;
        answer += `- **Active In-House Bookings:** ${mentionedProp.activeBookings}\n\n`;
      }

      answer += `💡 *Tip: You can switch to **${mentionedProp.name}** anytime from the property selector at the top.*`;

      return {
        answer,
        relatedProperties: [mentionedProp],
        ragArticles: ragSnippets.map((r) => r.title),
      };
    }

    // 2. Cross-Property Multi-Hotel Comparison (when user asks for all hotels or comparison)
    if (isAskingComparison || (isAskingRevenue && properties.length > 1) || (isAskingOccupancy && properties.length > 1)) {
      const totalMonthIncome = properties.reduce((acc, p) => acc + p.monthIncome, 0);
      const totalTodayIncome = properties.reduce((acc, p) => acc + p.todayIncome, 0);
      const totalRoomsAll = properties.reduce((acc, p) => acc + p.totalRooms, 0);
      const totalOccupiedAll = properties.reduce((acc, p) => acc + p.occupiedRooms, 0);
      const avgOccupancy = totalRoomsAll > 0 ? Math.round((totalOccupiedAll / totalRoomsAll) * 100) : 0;

      let answer = `### 📊 Cross-Property Multi-Hotel Performance\n\n`;
      answer += `Here is the consolidated live operational summary across your **${properties.length} properties**:\n\n`;

      answer += `| Hotel Property | Occupancy | Today's Income | Month-to-Date Revenue | Status |\n`;
      answer += `| :--- | :---: | :---: | :---: | :---: |\n`;

      for (const p of properties) {
        const cur = p.currency === 'INR' ? '₹' : `${p.currency} `;
        const tag = p.isCurrent ? ' *(Active)*' : '';
        answer += `| **${p.name}**${tag} | **${p.occupancyPercent}%** (${p.occupiedRooms}/${p.totalRooms}) | ${cur}${p.todayIncome.toLocaleString('en-IN')} | **${cur}${p.monthIncome.toLocaleString('en-IN')}** | ${p.roomBreakdown.dirty > 0 ? `⚠️ ${p.roomBreakdown.dirty} dirty` : '✅ All Ready'} |\n`;
      }

      answer += `\n**Consolidated Group Portfolio:**\n`;
      answer += `- **Total Combined Group Revenue (MTD):** **₹${totalMonthIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
      answer += `- **Today's Total Collections:** **₹${totalTodayIncome.toLocaleString('en-IN', { minimumFractionDigits: 2 })}**\n`;
      answer += `- **Overall Portfolio Occupancy:** **${avgOccupancy}%** (${totalOccupiedAll} of ${totalRoomsAll} total rooms)\n\n`;
      answer += `You can ask me specific questions about any of these properties, e.g., *"How many rooms are dirty in ${properties[0]?.name}?"* or *"What is our ADR?"*`;

      return {
        answer,
        relatedProperties: properties,
        ragArticles: ragSnippets.map((r) => r.title),
      };
    }

    // 3. RAG / PMS Feature Guidance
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
        relatedProperties: properties.filter((p) => p.isCurrent),
        ragArticles: ragSnippets.map((r) => r.title),
      };
    }

    // 4. Default / General Hospitality Assistant Greeting
    const currentProp = properties.find((p) => p.isCurrent) || properties[0];
    const cur = currentProp?.currency === 'INR' ? '₹' : `${currentProp?.currency} `;

    let answer = `Hello! I am your **Antigravity PMS AI Assistant** 🏨✨.\n\n`;
    answer += `Currently assisting at **${currentProp?.name || 'Hotel'}**:\n`;
    if (currentProp) {
      answer += `- **Today's Income:** ${cur}${currentProp.todayIncome.toLocaleString('en-IN')}\n`;
      answer += `- **Current Occupancy:** ${currentProp.occupancyPercent}% (${currentProp.occupiedRooms}/${currentProp.totalRooms} rooms)\n`;
      answer += `- **Arrivals Scheduled Today:** ${currentProp.todayArrivals} guests\n\n`;
    }

    if (properties.length > 1) {
      answer += `You own **${properties.length} hotel properties**. You can ask me anytime to compare income, view occupancy, or check folios for **${properties.map((p) => p.name).join(', ')}**!\n\n`;
    }

    answer += `**What would you like to explore?**\n`;
    answer += `1. *"Compare revenue across all my hotels"* 📊\n`;
    answer += `2. *"What are the 56th GST tax slab rules?"* 📑\n`;
    answer += `3. *"How do I complete the night audit?"* 🌙\n`;
    answer += `4. *"How to mask Aadhaar and Passport MRZ?"* 🛡️\n`;

    return {
      answer,
      relatedProperties: properties,
      ragArticles: [],
    };
  }
}
