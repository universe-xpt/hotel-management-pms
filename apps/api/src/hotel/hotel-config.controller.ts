import {
  BadRequestException,
  Body,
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
import { RequirePermission } from '../common/permission-guard';
import { DbService } from '../db/db.service';

const DEFAULT_ANCILLARY = [
  { name: 'Extra Bed / Rollaway Mattress', categoryCode: 'ACCOMMODATION', sacCode: '996311', gstRate: 5, defaultPrice: 850, description: 'Per-night extra bed with linen setup' },
  { name: 'Airport / Railway Transfer', categoryCode: 'OTHER', sacCode: '996412', gstRate: 5, defaultPrice: 1500, description: 'Private sedan pickup or drop service' },
  { name: 'Late Checkout Charge', categoryCode: 'ACCOMMODATION', sacCode: '996311', gstRate: 5, defaultPrice: 1200, description: 'Extended stay beyond standard checkout time' },
  { name: 'Express Laundry & Steam Press', categoryCode: 'LAUNDRY', sacCode: '999712', gstRate: 18, defaultPrice: 350, description: 'Same-day wash, iron & garment fold' },
  { name: 'Ayurvedic Spa & Wellness (60 min)', categoryCode: 'SPA', sacCode: '999721', gstRate: 18, defaultPrice: 2200, description: 'Full body relaxation massage session' },
  { name: 'Early Check-in Fee', categoryCode: 'ACCOMMODATION', sacCode: '996311', gstRate: 5, defaultPrice: 1000, description: 'Room allocation prior to standard check-in' },
];

const DEFAULT_LOOKUPS_BY_KIND: Record<string, Array<{ code: string; label: string; icon: string; description: string }>> = {
  department: [
    { code: 'front_office', label: 'Front Office', icon: '🛎️', description: 'Reception, check-ins, guest relations & cashiering' },
    { code: 'main_kitchen', label: 'Main Kitchen', icon: '🍳', description: 'Hot kitchen & room service preparation' },
    { code: 'banquet_kitchen', label: 'Banquet Kitchen', icon: '🎉', description: 'Large events, conference & wedding catering' },
    { code: 'bar_lounge', label: 'Bar & Lounge', icon: '🍸', description: 'Beverages, mocktails & spirits counter' },
    { code: 'housekeeping', label: 'Housekeeping', icon: '🧹', description: 'Room cleaning, linen, laundry & amenities' },
    { code: 'accounts', label: 'Accounts & Finance', icon: '💼', description: 'Audit, GL bookkeeping & vendor settlements' },
    { code: 'maintenance', label: 'Engineering & Maintenance', icon: '🔧', description: 'Plumbing, electrical, HVAC & DG power' },
  ],
  shift: [
    { code: 'morning', label: 'Morning Shift', icon: '🌅', description: '07:00 AM - 03:30 PM' },
    { code: 'evening', label: 'Evening Shift', icon: '🌇', description: '03:00 PM - 11:30 PM' },
    { code: 'night', label: 'Night Shift', icon: '🌙', description: '11:00 PM - 07:30 AM' },
    { code: 'general', label: 'General', icon: '🕒', description: '09:30 AM - 06:30 PM / Split' },
  ],
  storage_location: [
    { code: 'main_store', label: 'Main Store', icon: '📦', description: 'Central dry pantry & bulk inventory' },
    { code: 'cold_room', label: 'Cold Room & Chiller', icon: '❄️', description: 'Dairy, meats, frozen & perishables' },
    { code: 'hk_linen_store', label: 'Housekeeping Store', icon: '🧺', description: 'Towels, amenities, guest toiletries & chemicals' },
    { code: 'bar_cellar', label: 'Bar Cellar', icon: '🍾', description: 'Beverages, syrups & bottled stock' },
  ],
  inventory_unit: [
    { code: 'kg', label: 'kg (Kilograms)', icon: '⚖️', description: 'Weight in kilograms' },
    { code: 'litres', label: 'litres (Litres)', icon: '🧴', description: 'Volume in litres' },
    { code: 'pcs', label: 'pcs (Pieces)', icon: '🔢', description: 'Individual countable units' },
    { code: 'packets', label: 'packets (Packs)', icon: '🛍️', description: 'Sealed sachets or packets' },
    { code: 'bottles', label: 'bottles', icon: '🍾', description: 'Bottled items' },
    { code: 'grams', label: 'grams (g)', icon: '🧂', description: 'Spices & fine weights' },
    { code: 'boxes', label: 'boxes', icon: '📦', description: 'Cartons & bulk boxes' },
    { code: 'tins', label: 'tins (Cans)', icon: '🥫', description: 'Tinned & canned supplies' },
  ],
  lost_found_locker: [
    { code: 'locker_a', label: 'Housekeeping Locker A', icon: '🔐', description: 'Standard guest lost articles' },
    { code: 'front_desk_safe', label: 'Front Desk Safe (Valuables)', icon: '🛡️', description: 'Jewellery, cash, passports & electronics' },
    { code: 'luggage_room', label: 'Bell Desk Luggage Room', icon: '🧳', description: 'Large bags & left-behind suitcases' },
  ],
  concierge_request: [
    { code: 'clean_towels', label: 'Clean Room & Fresh Towels', icon: '🧹', description: 'Housekeeping room refresh & towel change' },
    { code: 'mineral_water', label: '2x Mineral Water Bottles', icon: '💧', description: 'Complimentary bottled drinking water' },
    { code: 'iron_board', label: 'Iron & Ironing Board', icon: '👔', description: 'Delivered to your room within 10 mins' },
    { code: 'luggage_assist', label: 'Bellboy Luggage Assistance', icon: '🧳', description: 'Porter assistance for bags & checkout' },
    { code: 'wakeup_call', label: 'Morning Wake-Up Call', icon: '⏰', description: 'Courtesy call from Reception desk' },
  ],
};

const VALID_KINDS = Object.keys(DEFAULT_LOOKUPS_BY_KIND);

@Controller('hotel/config')
export class HotelConfigController {
  constructor(private readonly db: DbService) {}

  // =========================================================================
  // ANCILLARY SERVICES & FOLIO RATE CARD CRUD
  // =========================================================================

  @Get('ancillary-services')
  @RequirePermission(PERMISSIONS.ROOM_READ)
  async listAncillaryServices(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cnt = Number(
        (await c.query(`SELECT count(*)::int AS n FROM ancillary_services WHERE property_id = $1`, [user.propertyId])).rows[0]?.n ?? 0,
      );
      if (cnt === 0) {
        let sort = 1;
        for (const s of DEFAULT_ANCILLARY) {
          await c.query(
            `INSERT INTO ancillary_services (tenant_id, property_id, name, category_code, sac_code, gst_rate, default_price, description, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (property_id, name) DO NOTHING`,
            [user.tenantId, user.propertyId, s.name, s.categoryCode, s.sacCode, s.gstRate, s.defaultPrice, s.description, sort++],
          );
        }
      }

      return (
        await c.query(
          `SELECT id, name, category_code AS "categoryCode", sac_code AS "sacCode",
                  gst_rate::float8 AS "gstRate", default_price::float8 AS "defaultPrice",
                  description, is_active AS "isActive", sort_order AS "sortOrder"
           FROM ancillary_services
           WHERE property_id = $1
           ORDER BY sort_order ASC, name ASC`,
          [user.propertyId],
        )
      ).rows;
    });
  }

  @Post('ancillary-services')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async createAncillaryService(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      categoryCode?: string;
      sacCode?: string;
      gstRate?: number;
      defaultPrice?: number;
      description?: string;
    },
  ) {
    const name = (body?.name || '').trim();
    if (!name) throw new BadRequestException('Service item name is required.');
    const price = Math.max(0, Number(body?.defaultPrice) || 0);
    const gstRate = Math.max(0, Number(body?.gstRate ?? 18));

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dup = await c.query(
        `SELECT 1 FROM ancillary_services WHERE property_id = $1 AND lower(name) = lower($2)`,
        [user.propertyId, name],
      );
      if (dup.rowCount) throw new BadRequestException(`Service "${name}" already exists.`);

      const row = (
        await c.query(
          `INSERT INTO ancillary_services (tenant_id, property_id, name, category_code, sac_code, gst_rate, default_price, description, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, (SELECT coalesce(max(sort_order), 0) + 1 FROM ancillary_services WHERE property_id = $2))
           RETURNING id, name, category_code AS "categoryCode", sac_code AS "sacCode",
                     gst_rate::float8 AS "gstRate", default_price::float8 AS "defaultPrice",
                     description, is_active AS "isActive", sort_order AS "sortOrder"`,
          [
            user.tenantId,
            user.propertyId,
            name,
            body?.categoryCode?.trim() || 'OTHER',
            body?.sacCode?.trim() || '996331',
            gstRate,
            price,
            body?.description?.trim() || null,
          ],
        )
      ).rows[0];
      return { success: true, service: row, message: `Added service "${row.name}".` };
    });
  }

  @Patch('ancillary-services/:id')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async updateAncillaryService(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      name?: string;
      categoryCode?: string;
      sacCode?: string;
      gstRate?: number;
      defaultPrice?: number;
      description?: string;
      isActive?: boolean;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body?.name !== undefined && body.name.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body?.categoryCode !== undefined && body.categoryCode.trim()) {
        params.push(body.categoryCode.trim());
        updates.push(`category_code = $${params.length}`);
      }
      if (body?.sacCode !== undefined && body.sacCode.trim()) {
        params.push(body.sacCode.trim());
        updates.push(`sac_code = $${params.length}`);
      }
      if (body?.gstRate !== undefined && Number.isFinite(Number(body.gstRate))) {
        params.push(Math.max(0, Number(body.gstRate)));
        updates.push(`gst_rate = $${params.length}`);
      }
      if (body?.defaultPrice !== undefined && Number.isFinite(Number(body.defaultPrice))) {
        params.push(Math.max(0, Number(body.defaultPrice)));
        updates.push(`default_price = $${params.length}`);
      }
      if (body?.description !== undefined) {
        params.push(body.description.trim() || null);
        updates.push(`description = $${params.length}`);
      }
      if (typeof body?.isActive === 'boolean') {
        params.push(body.isActive);
        updates.push(`is_active = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('No service fields provided to update.');

      const res = await c.query(
        `UPDATE ancillary_services
         SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $1 AND property_id = $2
         RETURNING id, name, category_code AS "categoryCode", sac_code AS "sacCode",
                   gst_rate::float8 AS "gstRate", default_price::float8 AS "defaultPrice",
                   description, is_active AS "isActive", sort_order AS "sortOrder"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Service rate card item not found.');
      return { success: true, service: res.rows[0], message: `Updated service "${res.rows[0].name}".` };
    });
  }

  @Delete('ancillary-services/:id')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async deleteAncillaryService(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `DELETE FROM ancillary_services WHERE id = $1 AND property_id = $2 RETURNING name`,
        [id, user.propertyId],
      );
      if (!res.rowCount) throw new NotFoundException('Service rate card item not found.');
      return { success: true, message: `Removed service "${res.rows[0].name}".` };
    });
  }

  // =========================================================================
  // UNIFIED PROPERTY LOOKUPS CRUD
  // (Departments, Shifts, Storage Locations, Units, L&F Lockers, Concierge Requests)
  // =========================================================================

  @Get('lookups')
  @RequirePermission(PERMISSIONS.ROOM_READ)
  async listLookups(@CurrentUser() user: AuthUser, @Query('kind') kind?: string) {
    if (kind && !VALID_KINDS.includes(kind)) {
      throw new BadRequestException(`Invalid lookup kind "${kind}".`);
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const kindsToSeed = kind ? [kind] : VALID_KINDS;
      for (const k of kindsToSeed) {
        const cnt = Number(
          (await c.query(`SELECT count(*)::int AS n FROM property_lookups WHERE property_id = $1 AND kind = $2`, [user.propertyId, k])).rows[0]?.n ?? 0,
        );
        if (cnt === 0) {
          let sort = 1;
          for (const d of DEFAULT_LOOKUPS_BY_KIND[k]) {
            await c.query(
              `INSERT INTO property_lookups (tenant_id, property_id, kind, code, label, icon, description, sort_order)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (property_id, kind, code) DO NOTHING`,
              [user.tenantId, user.propertyId, k, d.code, d.label, d.icon, d.description, sort++],
            );
          }
        }
      }

      return (
        await c.query(
          `SELECT id, kind, code, label, icon, description, sort_order AS "sortOrder", is_active AS "isActive"
           FROM property_lookups
           WHERE property_id = $1 AND ($2::text IS NULL OR kind = $2)
           ORDER BY kind ASC, sort_order ASC, label ASC`,
          [user.propertyId, kind || null],
        )
      ).rows;
    });
  }

  @Post('lookups')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async createLookup(
    @CurrentUser() user: AuthUser,
    @Body() body: { kind: string; label: string; code?: string; icon?: string; description?: string },
  ) {
    const kind = (body?.kind || '').trim();
    if (!VALID_KINDS.includes(kind)) throw new BadRequestException(`Invalid lookup kind "${kind}".`);
    const label = (body?.label || '').trim();
    if (!label) throw new BadRequestException('Option label is required.');
    const code = (body?.code || label)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `opt_${Date.now()}`;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dup = await c.query(
        `SELECT 1 FROM property_lookups WHERE property_id = $1 AND kind = $2 AND (code = $3 OR lower(label) = lower($4))`,
        [user.propertyId, kind, code, label],
      );
      if (dup.rowCount) throw new BadRequestException(`Option "${label}" already exists.`);

      const row = (
        await c.query(
          `INSERT INTO property_lookups (tenant_id, property_id, kind, code, label, icon, description, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, (SELECT coalesce(max(sort_order), 0) + 1 FROM property_lookups WHERE property_id = $2 AND kind = $3))
           RETURNING id, kind, code, label, icon, description, sort_order AS "sortOrder", is_active AS "isActive"`,
          [user.tenantId, user.propertyId, kind, code, label, (body?.icon || '•').trim() || '•', body?.description?.trim() || null],
        )
      ).rows[0];
      return { success: true, item: row, message: `Added "${row.label}".` };
    });
  }

  @Patch('lookups/:id')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async updateLookup(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { label?: string; icon?: string; description?: string; isActive?: boolean },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(`SELECT id, kind, code, label FROM property_lookups WHERE id = $1 AND property_id = $2 FOR UPDATE`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!cur) throw new NotFoundException('Lookup option not found.');

      const nextLabel = body?.label?.trim() || cur.label;
      const res = await c.query(
        `UPDATE property_lookups
         SET label = $3,
             icon = coalesce($4, icon),
             description = case when $5 then $6::text else description end,
             is_active = coalesce($7, is_active),
             updated_at = now()
         WHERE id = $1 AND property_id = $2
         RETURNING id, kind, code, label, icon, description, sort_order AS "sortOrder", is_active AS "isActive"`,
        [
          id,
          user.propertyId,
          nextLabel,
          body?.icon?.trim() || null,
          body?.description !== undefined,
          body?.description?.trim() || null,
          body?.isActive ?? null,
        ],
      );

      // Cascade label renames to connected tables seamlessly
      if (nextLabel !== cur.label) {
        if (cur.kind === 'storage_location') {
          await c.query(
            `UPDATE raw_materials SET storage_location = $2 WHERE property_id = $1 AND storage_location = $3`,
            [user.propertyId, nextLabel, cur.label],
          );
        } else if (cur.kind === 'lost_found_locker') {
          await c.query(
            `UPDATE lost_and_found_items SET storage_location = $2 WHERE property_id = $1 AND storage_location = $3`,
            [user.propertyId, nextLabel, cur.label],
          );
        } else if (cur.kind === 'department') {
          await c.query(
            `UPDATE property_users SET department = $2 WHERE property_id = $1 AND department = $3`,
            [user.propertyId, nextLabel, cur.label],
          );
        } else if (cur.kind === 'shift') {
          await c.query(
            `UPDATE property_users SET shift = $2 WHERE property_id = $1 AND shift = $3`,
            [user.propertyId, nextLabel, cur.label],
          );
        }
      }

      return { success: true, item: res.rows[0], message: `Updated "${res.rows[0].label}".` };
    });
  }

  @Delete('lookups/:id')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async deleteLookup(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body?: { targetLabel?: string },
    @Query('targetLabel') queryTarget?: string,
  ) {
    const targetLabel = (body?.targetLabel || queryTarget || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(`SELECT id, kind, code, label FROM property_lookups WHERE id = $1 AND property_id = $2 FOR UPDATE`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!cur) throw new NotFoundException('Lookup option not found.');

      const cnt = Number(
        (await c.query(`SELECT count(*)::int AS n FROM property_lookups WHERE property_id = $1 AND kind = $2`, [user.propertyId, cur.kind])).rows[0]?.n ?? 0,
      );
      if (cnt <= 1) throw new BadRequestException('Cannot delete the only remaining option.');

      if (targetLabel && targetLabel !== cur.label) {
        if (cur.kind === 'storage_location') {
          await c.query(`UPDATE raw_materials SET storage_location = $2 WHERE property_id = $1 AND storage_location = $3`, [user.propertyId, targetLabel, cur.label]);
        } else if (cur.kind === 'lost_found_locker') {
          await c.query(`UPDATE lost_and_found_items SET storage_location = $2 WHERE property_id = $1 AND storage_location = $3`, [user.propertyId, targetLabel, cur.label]);
        } else if (cur.kind === 'department') {
          await c.query(`UPDATE property_users SET department = $2 WHERE property_id = $1 AND department = $3`, [user.propertyId, targetLabel, cur.label]);
        } else if (cur.kind === 'shift') {
          await c.query(`UPDATE property_users SET shift = $2 WHERE property_id = $1 AND shift = $3`, [user.propertyId, targetLabel, cur.label]);
        }
      }

      await c.query(`DELETE FROM property_lookups WHERE id = $1 AND property_id = $2`, [id, user.propertyId]);
      return { success: true, message: `Removed "${cur.label}".` };
    });
  }

  // =========================================================================
  // LIVE GUEST QR SERVICE REQUESTS (Connected to Guest Portal & Housekeeping)
  // =========================================================================

  @Get('guest-requests')
  @RequirePermission(PERMISSIONS.ROOM_READ)
  async listGuestRequests(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) =>
      (
        await c.query(
          `SELECT id, room_number AS "roomNumber", guest_name AS "guestName",
                  request_title AS "requestTitle", category, notes, status,
                  assigned_to AS "assignedTo", resolved_at AS "resolvedAt", created_at AS "createdAt"
           FROM guest_service_requests
           WHERE property_id = $1
           ORDER BY CASE status WHEN 'pending' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END, created_at DESC
           LIMIT 100`,
          [user.propertyId],
        )
      ).rows,
    );
  }

  @Post('guest-requests')
  @RequirePermission(PERMISSIONS.ROOM_READ)
  async createGuestRequest(
    @CurrentUser() user: AuthUser,
    @Body() body: { roomNumber: string; guestName?: string; requestTitle: string; category?: string; notes?: string },
  ) {
    if (!body?.roomNumber?.trim() || !body?.requestTitle?.trim()) {
      throw new BadRequestException('Room number and request title are required.');
    }
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const row = (
        await c.query(
          `INSERT INTO guest_service_requests (tenant_id, property_id, room_number, guest_name, request_title, category, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, room_number AS "roomNumber", guest_name AS "guestName",
                     request_title AS "requestTitle", category, notes, status, created_at AS "createdAt"`,
          [
            user.tenantId,
            user.propertyId,
            body.roomNumber.trim(),
            body.guestName?.trim() || null,
            body.requestTitle.trim(),
            body.category?.trim() || 'housekeeping',
            body.notes?.trim() || null,
          ],
        )
      ).rows[0];
      return { success: true, request: row };
    });
  }

  @Patch('guest-requests/:id')
  @RequirePermission(PERMISSIONS.ROOM_STATUS_UPDATE)
  async updateGuestRequest(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { status?: 'pending' | 'in_progress' | 'completed'; assignedTo?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const nextStatus = body?.status;
      if (nextStatus && !['pending', 'in_progress', 'completed'].includes(nextStatus)) {
        throw new BadRequestException('Invalid status.');
      }
      const res = await c.query(
        `UPDATE guest_service_requests
         SET status = coalesce($3, status),
             assigned_to = coalesce($4, assigned_to),
             resolved_at = CASE WHEN $3 = 'completed' THEN now() ELSE resolved_at END
         WHERE id = $1 AND property_id = $2
         RETURNING id, room_number AS "roomNumber", request_title AS "requestTitle", status, assigned_to AS "assignedTo"`,
        [id, user.propertyId, nextStatus || null, body?.assignedTo?.trim() || null],
      );
      if (!res.rowCount) throw new NotFoundException('Guest service request not found.');
      return { success: true, request: res.rows[0] };
    });
  }

  @Delete('guest-requests/:id')
  @RequirePermission(PERMISSIONS.ROOM_STATUS_UPDATE)
  async deleteGuestRequest(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(`DELETE FROM guest_service_requests WHERE id = $1 AND property_id = $2`, [id, user.propertyId]);
      if (!res.rowCount) throw new NotFoundException('Guest service request not found.');
      return { success: true };
    });
  }

  // =========================================================================
  // AUTHENTICATED LIVE PREVIEW FOR /guest-portal WHEN VIEWED BY STAFF
  // =========================================================================

  @Get('concierge-preview/:roomNumber')
  @RequirePermission(PERMISSIONS.ROOM_READ)
  async getConciergePreview(@CurrentUser() user: AuthUser, @Param('roomNumber') roomNumber: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const prop = (
        await c.query(
          `SELECT id, name, currency, tagline, contact_phone AS "contactPhone",
                  default_check_in_time AS "defaultCheckInTime", default_check_out_time AS "defaultCheckOutTime"
           FROM properties WHERE id = $1 AND tenant_id = $2`,
          [user.propertyId, user.tenantId],
        )
      ).rows[0];
      const tenantSlug = (await c.query(`SELECT slug FROM tenants WHERE id = $1`, [user.tenantId])).rows[0]?.slug || '';

      const stay = (
        await c.query(
          `SELECT r.id, p.full_name AS "guestName", ro.number AS "roomNumber"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           WHERE r.property_id = $1 AND ro.number = $2 AND r.status = 'checked_in'
           ORDER BY r.check_in_at DESC LIMIT 1`,
          [user.propertyId, roomNumber],
        )
      ).rows[0];

      const catRes = await c.query(`SELECT id, name FROM menu_categories WHERE property_id = $1 ORDER BY sort_order ASC, name ASC`, [user.propertyId]);
      const itemRes = await c.query(
        `SELECT id, category_id AS "categoryId", name, description, price::float8, food_type AS "foodType"
         FROM menu_items WHERE property_id = $1 AND is_available = true AND coalesce(is_out_of_stock, false) = false
         ORDER BY name ASC`,
        [user.propertyId],
      );
      const catNameById = new Map(catRes.rows.map((r: any) => [r.id, r.name]));
      const menuItems = itemRes.rows.map((it: any) => ({
        id: it.id,
        name: it.name,
        category: catNameById.get(it.categoryId) || 'Dining',
        price: Number(it.price),
        isVeg: it.foodType === 'veg',
        description: it.description || '',
      }));

      const requests = (
        await c.query(
          `SELECT id, code, label, icon, description FROM property_lookups
           WHERE property_id = $1 AND kind = 'concierge_request' AND is_active = true
           ORDER BY sort_order ASC, label ASC`,
          [user.propertyId],
        )
      ).rows;

      return {
        tenantSlug,
        hotelName: prop?.name || 'Hotel Property',
        tagline: prop?.tagline || 'In-Room Digital Concierge & Dining',
        currency: prop?.currency || 'INR',
        defaultCheckInTime: prop?.defaultCheckInTime || '12:00',
        defaultCheckOutTime: prop?.defaultCheckOutTime || '11:00',
        roomNumber,
        hasActiveStay: Boolean(stay),
        guestName: stay?.guestName || null,
        menuItems,
        quickRequests: requests,
      };
    });
  }
}
