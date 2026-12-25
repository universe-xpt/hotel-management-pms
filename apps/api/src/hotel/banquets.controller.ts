import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PERMISSIONS } from '@erp/shared';
import { AuthUser, CurrentUser } from '../common/current-user';
import { DbService } from '../db/db.service';
import { RequirePermission } from '../common/permission-guard';
import { postGlJournal } from './folio-sync';
import { InventoryBomService } from './inventory-bom.service';

@Controller('hotel/banquets')
export class BanquetsController {
  constructor(
    private readonly db: DbService,
    private readonly bom: InventoryBomService,
  ) {}

  @Get('venues')
  @RequirePermission(PERMISSIONS.BANQUET_VIEW)
  async getVenues(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select id, name, type, max_pax as "maxPax",
                base_rental_rate::float8 as "baseRentalRate",
                amenities, is_active as "isActive", created_at as "createdAt"
         from banquet_venues
         where property_id = $1
         order by name asc`,
        [user.propertyId],
      );
      return res.rows;
    });
  }

  @Post('venues')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async createVenue(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      type: string;
      maxPax: number;
      baseRentalRate: number;
      amenities?: string[];
    },
  ) {
    if (!body?.name?.trim()) throw new BadRequestException('Venue name is required.');
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into banquet_venues (
           tenant_id, property_id, name, type, max_pax, base_rental_rate, amenities
         ) values ($1, $2, $3, $4, $5, $6, $7)
         returning id, name, type, max_pax as "maxPax",
                   base_rental_rate::float8 as "baseRentalRate",
                   amenities, is_active as "isActive"`,
        [
          user.tenantId,
          user.propertyId,
          body.name.trim(),
          body.type || 'BANQUET_HALL',
          Number(body.maxPax) || 100,
          Number(body.baseRentalRate) || 0,
          body.amenities || [],
        ],
      );
      return { success: true, venue: res.rows[0] };
    });
  }

  @Patch('venues/:id')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async updateVenue(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      type?: string;
      maxPax?: number;
      baseRentalRate?: number;
      amenities?: string[];
      isActive?: boolean;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];

      if (body.name) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body.type) {
        params.push(body.type);
        updates.push(`type = $${params.length}`);
      }
      if (body.maxPax !== undefined) {
        params.push(Number(body.maxPax));
        updates.push(`max_pax = $${params.length}`);
      }
      if (body.baseRentalRate !== undefined) {
        params.push(Number(body.baseRentalRate));
        updates.push(`base_rental_rate = $${params.length}`);
      }
      if (body.amenities !== undefined) {
        params.push(body.amenities);
        updates.push(`amenities = $${params.length}`);
      }
      if (body.isActive !== undefined) {
        params.push(body.isActive);
        updates.push(`is_active = $${params.length}`);
      }

      if (!updates.length) throw new BadRequestException('No fields to update.');

      const res = await c.query(
        `update banquet_venues set ${updates.join(', ')} where id = $1 and property_id = $2 returning id, name, is_active as "isActive"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Venue not found.');
      return { success: true, venue: res.rows[0] };
    });
  }

  @Delete('venues/:id')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async deleteVenue(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('targetVenueId') targetQuery?: string,
    @Body() body?: { targetVenueId?: string },
  ) {
    const targetVenueId = (body?.targetVenueId || targetQuery || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const venue = (
        await c.query(`select id, name from banquet_venues where id = $1 and property_id = $2 for update`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!venue) throw new NotFoundException('Venue not found.');

      const upcoming = (
        await c.query(
          `select id, event_name as "eventName", event_date::text as "eventDate"
           from banquet_bookings
           where venue_id = $1 and property_id = $2
             and status in ('TENTATIVE', 'CONFIRMED', 'IN_PROGRESS')
             and event_date >= current_date`,
          [id, user.propertyId],
        )
      ).rows;

      let transferredCount = 0;
      if (upcoming.length > 0 && targetVenueId) {
        if (targetVenueId === id) {
          throw new BadRequestException('Select a different target venue to transfer upcoming events.');
        }
        const target = (
          await c.query(
            `select id, name from banquet_venues where id = $1 and property_id = $2 and is_active = true`,
            [targetVenueId, user.propertyId],
          )
        ).rows[0];
        if (!target) throw new BadRequestException('Target active banquet venue not found.');

        const upd = await c.query(
          `update banquet_bookings
           set venue_id = $3
           where venue_id = $1 and property_id = $2
             and status in ('TENTATIVE', 'CONFIRMED', 'IN_PROGRESS')
             and event_date >= current_date`,
          [id, user.propertyId, targetVenueId],
        );
        transferredCount = upd.rowCount || 0;
      }

      await c.query(`update banquet_venues set is_active = false where id = $1 and property_id = $2`, [
        id,
        user.propertyId,
      ]);

      return {
        success: true,
        transferredCount,
        message:
          transferredCount > 0
            ? `Venue "${venue.name}" deactivated and ${transferredCount} upcoming event(s) transferred.`
            : `Venue "${venue.name}" deactivated.`,
      };
    });
  }

  @Get('bookings')
  @RequirePermission(PERMISSIONS.BANQUET_VIEW)
  async getBookings(
    @CurrentUser() user: AuthUser,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('status') status?: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      let query = `
        select b.id, b.venue_id as "venueId", v.name as "venueName", v.type as "venueType",
               b.booking_number as "bookingNumber", b.event_name as "eventName",
               b.client_name as "clientName", b.client_phone as "clientPhone", b.client_email as "clientEmail",
               b.event_date as "eventDate", b.slot, b.pax_count as "paxCount",
               b.menu_package as "menuPackage", b.rate_per_pax::float8 as "ratePerPax",
               b.hall_rental::float8 as "hallRental", b.decor_av_charges::float8 as "decorAvCharges",
               b.total_amount::float8 as "totalAmount", b.advance_paid::float8 as "advancePaid",
               (b.total_amount - b.advance_paid)::float8 as "balanceDue",
               coalesce(b.advance_payment_mode, 'cash') as "advancePaymentMode",
               b.status, b.special_instructions as "specialInstructions",
               coalesce(b.inventory_deducted, false) as "inventoryDeducted",
               b.created_at as "createdAt"
        from banquet_bookings b
        join banquet_venues v on v.id = b.venue_id
        where b.property_id = $1
      `;
      const params: any[] = [user.propertyId];

      if (startDate) {
        params.push(startDate);
        query += ` and b.event_date >= $${params.length}`;
      }
      if (endDate) {
        params.push(endDate);
        query += ` and b.event_date <= $${params.length}`;
      }
      if (status && status !== 'ALL') {
        params.push(status);
        query += ` and b.status = $${params.length}`;
      }

      query += ` order by b.event_date asc, b.slot asc`;

      const res = await c.query(query, params);
      return res.rows;
    });
  }

  @Post('bookings')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async createBooking(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      venueId: string;
      eventName: string;
      clientName: string;
      clientPhone: string;
      clientEmail?: string;
      eventDate: string;
      slot: 'MORNING' | 'EVENING' | 'FULL_DAY';
      paxCount: number;
      menuPackage: string;
      ratePerPax: number;
      hallRental?: number;
      decorAvCharges?: number;
      advancePaid?: number;
      advancePaymentMode?: string;
      status?: string;
      specialInstructions?: string;
    },
  ) {
    if (!body?.venueId) throw new BadRequestException('Venue selection is required.');
    if (!body?.eventName?.trim()) throw new BadRequestException('Event title/name is required.');
    if (!body?.clientName?.trim()) throw new BadRequestException('Client/Host name is required.');
    if (!body?.clientPhone?.trim()) throw new BadRequestException('Client contact phone is required.');
    if (!body?.eventDate) throw new BadRequestException('Event date is required.');

    const pax = Number(body.paxCount) || 50;
    const ratePerPax = Number(body.ratePerPax) || 0;
    const hallRental = Number(body.hallRental) || 0;
    const decorAvCharges = Number(body.decorAvCharges) || 0;
    const totalAmount = pax * ratePerPax + hallRental + decorAvCharges;
    const advancePaid = Number(body.advancePaid) || 0;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // Check slot conflict on that venue & date
      const conflictRes = await c.query(
        `select id, event_name from banquet_bookings
         where venue_id = $1 and event_date = $2 and status != 'CANCELLED'
           and (slot = $3 or slot = 'FULL_DAY' or $3 = 'FULL_DAY')`,
        [body.venueId, body.eventDate, body.slot || 'EVENING'],
      );
      if (conflictRes.rowCount && conflictRes.rowCount > 0) {
        throw new BadRequestException(
          `Slot conflict: "${conflictRes.rows[0].event_name}" is already booked for this venue and time slot.`,
        );
      }

      const advMode = ['cash', 'upi', 'card', 'bank_transfer'].includes(String(body.advancePaymentMode || 'cash'))
        ? String(body.advancePaymentMode || 'cash')
        : 'cash';

      // Generate collision-safe Booking # using MAX suffix on that date
      const dateStr = body.eventDate.replace(/-/g, '').slice(0, 6);
      const countRes = await c.query(
        `select coalesce(max(nullif(regexp_replace(booking_number, '.*-', ''), '')::int), 0) as max_seq
         from banquet_bookings where property_id = $1 and event_date = $2`,
        [user.propertyId, body.eventDate],
      );
      const seq = Number(countRes.rows[0]?.max_seq || 0) + 1;
      const bookingNumber = `BQT-${dateStr}-${String(seq).padStart(3, '0')}`;

      const res = await c.query(
        `insert into banquet_bookings (
           tenant_id, property_id, venue_id, booking_number, event_name,
           client_name, client_phone, client_email, event_date, slot,
           pax_count, menu_package, rate_per_pax, hall_rental, decor_av_charges,
           total_amount, advance_paid, advance_payment_mode, status, special_instructions
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         returning id, booking_number as "bookingNumber", event_name as "eventName",
                   event_date as "eventDate", slot, pax_count as "paxCount",
                   total_amount::float8 as "totalAmount", advance_paid::float8 as "advancePaid",
                   advance_payment_mode as "advancePaymentMode", status`,
        [
          user.tenantId,
          user.propertyId,
          body.venueId,
          bookingNumber,
          body.eventName.trim(),
          body.clientName.trim(),
          body.clientPhone.trim(),
          body.clientEmail?.trim() || null,
          body.eventDate,
          body.slot || 'EVENING',
          pax,
          body.menuPackage || 'Standard Buffet',
          ratePerPax,
          hallRental,
          decorAvCharges,
          totalAmount,
          advancePaid,
          advMode,
          body.status || 'CONFIRMED',
          body.specialInstructions?.trim() || null,
        ],
      );

      if (advancePaid > 0) {
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'BQT',
          sourceModule: 'BANQUET_ADVANCE',
          sourceReferenceId: res.rows[0].id,
          narration: `Banquet Advance Received: ${bookingNumber} (${body.eventName.trim()})`,
          userId: user.id,
          lines: [
            { accountCode: advMode === 'cash' ? '1010' : '1020', debit: advancePaid, narration: `Advance (${advMode})` },
            { accountCode: '2050', credit: advancePaid, narration: 'Guest & Banquet Retainer Deposit' },
          ],
        });
      }

      return {
        success: true,
        booking: res.rows[0],
        message: `Banquet event ${bookingNumber} booked successfully.`,
      };
    });
  }

  @Patch('bookings/:id')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async updateBooking(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      venueId?: string;
      eventName?: string;
      clientName?: string;
      clientPhone?: string;
      clientEmail?: string | null;
      eventDate?: string;
      slot?: 'MORNING' | 'EVENING' | 'FULL_DAY';
      paxCount?: number;
      menuPackage?: string;
      ratePerPax?: number;
      hallRental?: number;
      decorAvCharges?: number;
      status?: string;
      advancePaid?: number;
      advancePaymentMode?: string;
      specialInstructions?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(
          `SELECT id, venue_id AS "venueId", booking_number AS "bookingNumber",
                  event_name AS "eventName", event_date::text AS "eventDate", slot,
                  menu_package AS "menuPackage",
                  pax_count AS "paxCount", rate_per_pax::float8 AS "ratePerPax",
                  hall_rental::float8 AS "hallRental", decor_av_charges::float8 AS "decorAvCharges",
                  advance_paid::float8 AS "advancePaid", status
           FROM banquet_bookings WHERE id = $1 AND property_id = $2 FOR UPDATE`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!cur) throw new NotFoundException('Banquet booking not found');

      const nextVenueId = body.venueId ?? cur.venueId;
      const nextDate = body.eventDate ?? cur.eventDate;
      const nextSlot = body.slot ?? cur.slot;
      const nextStatus = body.status ?? cur.status;

      // Re-validate venue/date/slot conflict when moving date, slot, venue, or reactivating from CANCELLED
      if (nextStatus !== 'CANCELLED') {
        const conflict = await c.query(
          `SELECT id, event_name FROM banquet_bookings
           WHERE venue_id = $1 AND event_date = $2::date AND id <> $3 AND status <> 'CANCELLED'
             AND (slot = $4 OR slot = 'FULL_DAY' OR $4 = 'FULL_DAY')`,
          [nextVenueId, nextDate, id, nextSlot],
        );
        if ((conflict.rowCount ?? 0) > 0) {
          throw new BadRequestException(
            `Slot conflict: "${conflict.rows[0].event_name}" is already booked for this venue and time slot.`,
          );
        }
      }

      const nextPax = body.paxCount !== undefined ? Number(body.paxCount) : Number(cur.paxCount);
      const nextRate = body.ratePerPax !== undefined ? Number(body.ratePerPax) : Number(cur.ratePerPax);
      const nextHall = body.hallRental !== undefined ? Number(body.hallRental) : Number(cur.hallRental);
      const nextDecor = body.decorAvCharges !== undefined ? Number(body.decorAvCharges) : Number(cur.decorAvCharges);
      const nextTotal = Math.round((nextPax * nextRate + nextHall + nextDecor) * 100) / 100;

      const updates: string[] = [
        `venue_id = $3`,
        `event_date = $4::date`,
        `slot = $5`,
        `pax_count = $6`,
        `rate_per_pax = $7`,
        `hall_rental = $8`,
        `decor_av_charges = $9`,
        `total_amount = $10`,
        `status = $11`,
        `updated_at = now()`,
      ];
      const params: any[] = [
        id,
        user.propertyId,
        nextVenueId,
        nextDate,
        nextSlot,
        nextPax,
        nextRate,
        nextHall,
        nextDecor,
        nextTotal,
        nextStatus,
      ];

      if (body.eventName !== undefined) {
        params.push(body.eventName.trim());
        updates.push(`event_name = $${params.length}`);
      }
      if (body.clientName !== undefined) {
        params.push(body.clientName.trim());
        updates.push(`client_name = $${params.length}`);
      }
      if (body.clientPhone !== undefined) {
        params.push(body.clientPhone.trim());
        updates.push(`client_phone = $${params.length}`);
      }
      if (body.clientEmail !== undefined) {
        params.push(body.clientEmail?.trim() || null);
        updates.push(`client_email = $${params.length}`);
      }
      if (body.menuPackage !== undefined) {
        params.push(body.menuPackage);
        updates.push(`menu_package = $${params.length}`);
      }
      if (body.advancePaid !== undefined) {
        params.push(Number(body.advancePaid));
        updates.push(`advance_paid = $${params.length}`);
      }
      if (body.advancePaymentMode !== undefined && ['cash', 'upi', 'card', 'bank_transfer'].includes(body.advancePaymentMode)) {
        params.push(body.advancePaymentMode);
        updates.push(`advance_payment_mode = $${params.length}`);
      }
      if (body.specialInstructions !== undefined) {
        params.push(body.specialInstructions);
        updates.push(`special_instructions = $${params.length}`);
      }

      const res = await c.query(
        `update banquet_bookings set ${updates.join(', ')} where id = $1 and property_id = $2
         returning id, status, venue_id as "venueId", event_date as "eventDate", slot,
                   pax_count as "paxCount", total_amount::float8 as "totalAmount",
                   advance_paid::float8 as "advancePaid", advance_payment_mode as "advancePaymentMode"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Banquet booking not found');

      // Deduct banquet catering package BOM once when event starts or completes
      if (['IN_PROGRESS', 'COMPLETED'].includes(nextStatus)) {
        await this.bom.deductForBanquetEvent(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          bookingId: id,
          bookingNumber: cur.bookingNumber,
          eventName: body.eventName?.trim() || cur.eventName,
          menuPackage: body.menuPackage || cur.menuPackage,
          paxCount: nextPax,
          staffLabel: `Banquet (${user.role})`,
        });
      }

      // Recognize Banquet revenue in GL when marked COMPLETED
      if (nextStatus === 'COMPLETED' && cur.status !== 'COMPLETED' && nextTotal > 0) {
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'BQC',
          sourceModule: 'BANQUET_COMPLETED',
          sourceReferenceId: id,
          narration: `Banquet Event Revenue Recognized: ${body.eventName?.trim() || cur.eventName}`,
          userId: user.id,
          lines: [
            { accountCode: '1020', debit: nextTotal, narration: 'Banquet Event Settlement' },
            { accountCode: '4030', credit: nextTotal, narration: 'Banquets & Event Hall Rental' },
          ],
        });
      }

      return { success: true, booking: res.rows[0] };
    });
  }

  @Get('bookings/:id/fp')
  @RequirePermission(PERMISSIONS.BANQUET_VIEW)
  async getFunctionProspectus(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const propRes = await c.query(`select name, timezone, currency from properties where id = $1`, [user.propertyId]);
      const property = propRes.rows[0];

      const res = await c.query(
        `select b.*, v.name as venue_name, v.type as venue_type, v.amenities as venue_amenities
         from banquet_bookings b
         join banquet_venues v on v.id = b.venue_id
         where b.id = $1 and b.property_id = $2`,
        [id, user.propertyId],
      );
      if (!res.rowCount) throw new NotFoundException('Banquet booking not found');
      const b = res.rows[0];

      return {
        hotelName: property?.name || 'Hotel Grand Azure',
        bookingNumber: b.booking_number,
        eventName: b.event_name,
        clientName: b.client_name,
        clientPhone: b.client_phone,
        clientEmail: b.client_email,
        venueName: b.venue_name,
        venueType: b.venue_type,
        eventDate: b.event_date,
        slot: b.slot,
        paxCount: b.pax_count,
        menuPackage: b.menu_package,
        ratePerPax: Number(b.rate_per_pax),
        hallRental: Number(b.hall_rental),
        decorAvCharges: Number(b.decor_av_charges),
        totalAmount: Number(b.total_amount),
        advancePaid: Number(b.advance_paid),
        balanceDue: Number(b.total_amount) - Number(b.advance_paid),
        status: b.status,
        specialInstructions: b.special_instructions,
        venueAmenities: b.venue_amenities,
        generatedAt: new Date().toISOString(),
      };
    });
  }

  @Delete('bookings/:id')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async deleteBooking(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(
          `SELECT id, booking_number AS "bookingNumber", status, event_name AS "eventName"
           FROM banquet_bookings WHERE id = $1 AND property_id = $2 FOR UPDATE`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!cur) throw new NotFoundException('Banquet booking not found.');
      if (cur.status === 'COMPLETED') {
        throw new ConflictException(
          `Completed banquet event ${cur.bookingNumber} has posted GL revenue and cannot be deleted. Mark it Cancelled or issue a credit adjustment instead.`,
        );
      }

      await c.query(`DELETE FROM banquet_bookings WHERE id = $1 AND property_id = $2`, [id, user.propertyId]);
      return { success: true, message: `Banquet booking ${cur.bookingNumber} deleted.` };
    });
  }

  // -------------------------------------------------------------
  // Dynamic Banquet Menu Packages CRUD
  // -------------------------------------------------------------

  @Get('packages')
  @RequirePermission(PERMISSIONS.BANQUET_VIEW)
  async getMenuPackages(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `SELECT count(*)::int AS count FROM banquet_menu_packages WHERE property_id = $1`,
        [user.propertyId],
      );
      if (Number(existing.rows[0]?.count ?? 0) === 0) {
        await c.query(
          `INSERT INTO banquet_menu_packages (tenant_id, property_id, name, default_rate, description, sort_order)
           VALUES
             ($1, $2, 'Standard Buffet', 850.00, '3 Starters, 3 Mains, 2 Breads, Dal, Rice & Dessert', 1),
             ($1, $2, 'Royal Awadhi Feast', 1150.00, 'Welcome Drink, 4 Starters, 4 Mains, Biryani, Assorted Breads & 2 Desserts', 2),
             ($1, $2, 'Imperial Mughlai & Continental Spread', 1450.00, 'Live Counters, 5 Starters, 5 Mains, International Desserts & Beverage Bar', 3),
             ($1, $2, 'Cocktail Snacks & Gala Dinner', 1650.00, 'Pass-around Canapes, Grazing Table & Fine-Dining Buffet', 4),
             ($1, $2, 'Custom Corporate Hi-Tea', 450.00, 'Artisanal Coffee/Tea, Cookies, Cutlets & Savoury Sandwiches', 5)
           ON CONFLICT (property_id, name) DO NOTHING`,
          [user.tenantId, user.propertyId],
        );
      }

      return (
        await c.query(
          `SELECT id, name, default_rate::float8 AS "defaultRate", description, is_active AS "isActive", sort_order AS "sortOrder"
           FROM banquet_menu_packages
           WHERE property_id = $1
           ORDER BY sort_order ASC, name ASC`,
          [user.propertyId],
        )
      ).rows;
    });
  }

  @Post('packages')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async createMenuPackage(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; defaultRate: number; description?: string },
  ) {
    const name = (body?.name || '').trim();
    if (!name) throw new BadRequestException('Package name is required.');
    const rate = Math.max(0, Number(body?.defaultRate) || 0);

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dup = await c.query(
        `SELECT 1 FROM banquet_menu_packages WHERE property_id = $1 AND lower(name) = lower($2)`,
        [user.propertyId, name],
      );
      if (dup.rowCount) throw new BadRequestException(`Banquet menu package "${name}" already exists.`);

      const row = (
        await c.query(
          `INSERT INTO banquet_menu_packages (tenant_id, property_id, name, default_rate, description, sort_order)
           VALUES ($1, $2, $3, $4, $5, (SELECT coalesce(max(sort_order), 0) + 1 FROM banquet_menu_packages WHERE property_id = $2))
           RETURNING id, name, default_rate::float8 AS "defaultRate", description, is_active AS "isActive", sort_order AS "sortOrder"`,
          [user.tenantId, user.propertyId, name, rate, body?.description?.trim() || null],
        )
      ).rows[0];
      return { success: true, pkg: row, message: `Package "${row.name}" created.` };
    });
  }

  @Patch('packages/:id')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async updateMenuPackage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { name?: string; defaultRate?: number; description?: string; isActive?: boolean },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body?.name !== undefined && body.name.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body?.defaultRate !== undefined && Number.isFinite(Number(body.defaultRate))) {
        params.push(Math.max(0, Number(body.defaultRate)));
        updates.push(`default_rate = $${params.length}`);
      }
      if (body?.description !== undefined) {
        params.push(body.description.trim() || null);
        updates.push(`description = $${params.length}`);
      }
      if (typeof body?.isActive === 'boolean') {
        params.push(body.isActive);
        updates.push(`is_active = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('No package fields provided.');

      const res = await c.query(
        `UPDATE banquet_menu_packages
         SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $1 AND property_id = $2
         RETURNING id, name, default_rate::float8 AS "defaultRate", description, is_active AS "isActive", sort_order AS "sortOrder"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Banquet package not found.');
      return { success: true, pkg: res.rows[0], message: `Package "${res.rows[0].name}" updated.` };
    });
  }

  @Delete('packages/:id')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async deleteMenuPackage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const countRes = await c.query(
        `SELECT count(*)::int AS count FROM banquet_menu_packages WHERE property_id = $1`,
        [user.propertyId],
      );
      if (Number(countRes.rows[0]?.count ?? 0) <= 1) {
        throw new BadRequestException('Cannot delete the only remaining banquet catering package.');
      }

      const res = await c.query(
        `DELETE FROM banquet_menu_packages WHERE id = $1 AND property_id = $2 RETURNING name`,
        [id, user.propertyId],
      );
      if (!res.rowCount) throw new NotFoundException('Banquet package not found.');
      return { success: true, message: `Package "${res.rows[0].name}" deleted.` };
    });
  }

  @Get('packages/:id/recipes')
  @RequirePermission(PERMISSIONS.BANQUET_VIEW)
  async getPackageRecipes(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) packageId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return (
        await c.query(
          `SELECT r.id, r.raw_material_id AS "rawMaterialId", rm.name AS "materialName",
                  rm.unit AS "storageUnit",
                  r.quantity_per_pax::float8 AS "quantityPerPax",
                  coalesce(r.recipe_unit, rm.unit) AS "recipeUnit"
           FROM banquet_package_recipes r
           JOIN raw_materials rm ON rm.id = r.raw_material_id
           WHERE r.property_id = $1 AND r.package_id = $2
           ORDER BY rm.name ASC`,
          [user.propertyId, packageId],
        )
      ).rows;
    });
  }

  @Post('packages/:id/recipes')
  @RequirePermission(PERMISSIONS.BANQUET_MANAGE)
  async configurePackageRecipes(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) packageId: string,
    @Body()
    body: {
      ingredients: Array<{ rawMaterialId: string; quantityPerPax: number; recipeUnit?: string }>;
    },
  ) {
    if (!Array.isArray(body?.ingredients)) {
      throw new BadRequestException('Ingredients array is required.');
    }
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await c.query(`DELETE FROM banquet_package_recipes WHERE property_id = $1 AND package_id = $2`, [
        user.propertyId,
        packageId,
      ]);
      for (const ing of body.ingredients) {
        if (!ing.rawMaterialId || Number(ing.quantityPerPax) <= 0) continue;
        await c.query(
          `INSERT INTO banquet_package_recipes (
             tenant_id, property_id, package_id, raw_material_id, quantity_per_pax, recipe_unit
           ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            user.tenantId,
            user.propertyId,
            packageId,
            ing.rawMaterialId,
            Number(ing.quantityPerPax),
            ing.recipeUnit?.trim() || null,
          ],
        );
      }
      return { success: true, count: body.ingredients.length, message: 'Banquet package BOM saved.' };
    });
  }
}
