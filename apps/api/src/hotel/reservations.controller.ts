import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  AddReservationCompanionInput,
  CreateReservationInput,
  FEATURES,
  PERMISSIONS,
  ReservationStatus,
  UpdateReservationInput,
  addReservationCompanionSchema,
  createGuestSchema,
  createReservationSchema,
  updateReservationSchema,
} from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { hasPermission } from '../common/permissions';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { encryptSensitiveField } from '../common/field-encryption';
import { RequireFeature } from '../entitlements/require-feature';
import { persistGuestIdentityDocument } from './guest-document-validation';
import { calculateGstTax } from './tax-calculator';
import { recomputeFolioAndGroupStatus } from './folio-sync';

/** Allowed status changes. Anything else is rejected, so records can't jump around. */
const TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  reserved: ['checked_in', 'cancelled'],
  checked_in: ['checked_out'],
  checked_out: [],
  cancelled: [],
};
const ROOM_STATUS_AFTER: Partial<Record<ReservationStatus, string>> = { checked_in: 'occupied', checked_out: 'cleaning' };

@Controller('hotel/reservations')
@RequireFeature(FEATURES.HOTEL_RESERVATIONS)
export class ReservationsController {
  constructor(private readonly db: DbService, private readonly audit: AuditService) {}

  @Get()
  @RequirePermission(PERMISSIONS.RESERVATION_READ)
  list(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) =>
      (
        await c.query(
          `select rs.id, rs.status, rs.check_in::text as "checkIn", rs.check_out::text as "checkOut",
                  to_char(rs.check_in_at at time zone coalesce(prop.timezone, 'Asia/Kolkata'), 'HH24:MI') as "checkInTime",
                  to_char(rs.check_out_at at time zone coalesce(prop.timezone, 'Asia/Kolkata'), 'HH24:MI') as "checkOutTime",
                  rs.rate_mode as "rateMode", rs.unit_rate::float8 as "unitRate",
                  rs.total_amount::float8 as "totalAmount", rs.booking_source as "bookingSource",
                  rs.adults, rs.children, rs.special_requests as "specialRequests",
                  ro.id as "roomId", ro.number as "roomNumber",
                  p.full_name as "guestName", p.phone as "guestPhone", g.vip as "guestVip",
                  (select json_agg(json_build_object('id', gp.id, 'name', pp.full_name) order by rg.is_primary desc, pp.full_name) from reservation_guests rg join guests gp on gp.id = rg.guest_id join parties pp on pp.id = gp.party_id where rg.reservation_id = rs.id) as "guests"
           from reservations rs
           join rooms ro on ro.id = rs.room_id
           join properties prop on prop.id = rs.property_id
           join guests g on g.id = rs.guest_id
           join parties p on p.id = g.party_id
           where rs.property_id = $2 and ($1::text is null or rs.status = $1)
           order by rs.check_in desc, rs.created_at desc limit 200`,
          [status ?? null, user.propertyId],
        )
      ).rows,
    );
  }

  private async recomputeFolioTotals(c: any, folioId: string) {
    await recomputeFolioAndGroupStatus(c, folioId);
  }

  @Get(':id')
  @RequirePermission(PERMISSIONS.RESERVATION_READ)
  getOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = (
        await c.query(
          `select rs.id, rs.status, rs.room_id as "roomId", ro.number as "roomNumber", ro.floor as "roomFloor",
                  ro.status as "roomStatus", rt.name as "roomTypeName",
                  coalesce(ro.base_rate, rt.base_rate)::float8 as "roomBaseRate",
                  coalesce(ro.hourly_rate, rt.hourly_rate, coalesce(ro.base_rate, rt.base_rate) / 24.0)::float8 as "roomHourlyRate",
                  rs.guest_id as "guestId", p.full_name as "guestName", p.phone as "guestPhone", p.email as "guestEmail",
                  g.nationality as "guestNationality", g.id_type as "guestIdType", g.vip as "guestVip", g.notes as "guestNotes",
                  rs.check_in::text as "checkIn", rs.check_out::text as "checkOut",
                  to_char(rs.check_in_at at time zone coalesce(prop.timezone, 'Asia/Kolkata'), 'HH24:MI') as "checkInTime",
                  to_char(rs.check_out_at at time zone coalesce(prop.timezone, 'Asia/Kolkata'), 'HH24:MI') as "checkOutTime",
                  rs.check_in_at as "checkInAt", rs.check_out_at as "checkOutAt",
                  rs.rate_mode as "rateMode", rs.unit_rate::float8 as "unitRate",
                  rs.price_override::float8 as "priceOverride", rs.override_reason as "overrideReason",
                  rs.total_amount::float8 as "totalAmount", rs.booking_source as "bookingSource",
                  rs.adults, rs.children, rs.special_requests as "specialRequests",
                  rs.created_at as "createdAt", rs.updated_at as "updatedAt"
           from reservations rs
           join rooms ro on ro.id = rs.room_id
           join room_types rt on rt.id = ro.room_type_id
           join properties prop on prop.id = rs.property_id
           join guests g on g.id = rs.guest_id
           join parties p on p.id = g.party_id
           where rs.id = $1 and rs.property_id = $2`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!res) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reservation not found' });

      const guests = (
        await c.query(
          `select gp.id, pp.full_name as "name", pp.phone, pp.email, gp.vip, gp.id_type as "idType",
                  gp.notes, rg.is_primary as "isPrimary"
           from reservation_guests rg
           join guests gp on gp.id = rg.guest_id
           join parties pp on pp.id = gp.party_id
           where rg.reservation_id = $1
           order by rg.is_primary desc, pp.full_name`,
          [id],
        )
      ).rows;

      const folio = (
        await c.query(
          `select f.id, f.status, f.currency, f.subtotal::float8, f.tax_total::float8 as "taxTotal",
                  f.total::float8,
                  coalesce((select sum(fp.amount) from folio_payments fp where fp.folio_id = f.id), 0)::float8 as "paidTotal",
                  exists(
                    select 1 from tax_invoices ti
                    where ti.tenant_id = f.tenant_id and ti.property_id = f.property_id
                      and ti.folio_id = f.id and ti.invoice_type in ('B2C', 'B2B')
                  ) as "hasIssuedInvoice"
           from reservation_folios f
           where f.reservation_id = $1 and f.property_id = $2
           limit 1`,
          [id, user.propertyId],
        )
      ).rows[0];

      return {
        ...res,
        guests,
        folio: folio
          ? {
              ...folio,
              balance: Math.max(0, Math.round((Number(folio.total) - Number(folio.paidTotal)) * 100) / 100),
            }
          : null,
      };
    });
  }

  @Post()
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createReservationSchema)) b: CreateReservationInput) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      let guestId = b.guestId;
      let createdPrimaryGuestId: string | null = null;
      if (b.newGuest) {
        const g = createGuestSchema.parse(b.newGuest);
        const duplicate = (await c.query(
          `select g.id, p.full_name as "fullName" from guests g join parties p on p.id = g.party_id
           where lower(trim(p.full_name)) = lower(trim($1)) and (
             ($2::text is not null and regexp_replace(coalesce(p.phone,''), '[^0-9]', '', 'g') = regexp_replace($2, '[^0-9]', '', 'g'))
             or ($3::text is not null and lower(trim(p.email)) = lower(trim($3)))
           ) limit 1`, [g.fullName, g.phone ?? null, g.email ?? null],
        )).rows[0];
        if (duplicate) throw new ConflictException({ code: 'POSSIBLE_DUPLICATE_GUEST', guestId: duplicate.id, message: `A matching guest profile already exists for ${duplicate.fullName}. Search and select the existing guest.` });
        const identity = encryptSensitiveField(g.idNumber);
        const party = (await c.query(`insert into parties (tenant_id, full_name, phone, email, custom_fields) values ($1,$2,$3,$4,$5) returning id`, [user.tenantId, g.fullName, g.phone ?? null, g.email ?? null, JSON.stringify(g.customFields ?? {})])).rows[0];
        const guest = (await c.query(`insert into guests (tenant_id, party_id, nationality, id_type, id_number, id_number_ciphertext, id_number_iv, id_number_auth_tag, vip, notes) values ($1,$2,$3,$4,null,$5,$6,$7,$8,$9) returning id`, [user.tenantId, party.id, g.nationality ?? null, g.idType ?? null, identity.ciphertext, identity.iv, identity.authTag, g.vip ?? false, g.notes ?? null])).rows[0];
        guestId = guest.id;
        createdPrimaryGuestId = guest.id;
        await persistGuestIdentityDocument(c, user, guest.id, b.newGuest.identityDocument, this.audit);
      }
      if (!guestId) throw new BadRequestException({ code: 'INVALID_GUEST', message: 'Select or create a guest.' });
      const checkInTime = b.checkInTime ?? '12:00';
      const checkOutTime = b.checkOutTime ?? '11:00';
      if (b.rateMode === 'hourly' && b.checkOut === b.checkIn && checkOutTime <= checkInTime) {
        throw new BadRequestException({ code: 'INVALID_TIME_RANGE', message: 'Hourly check-out must be after check-in.' });
      }
      if ((b.priceOverride !== undefined || b.hourlyRateOverride !== undefined || b.unitRateOverride !== undefined) && !hasPermission(user.role, PERMISSIONS.RESERVATION_PRICE_OVERRIDE)) {
        throw new ForbiddenException({ code: 'PRICE_OVERRIDE_FORBIDDEN', message: 'Only an owner or manager can override reservation pricing.' });
      }

      // Concurrency protection: Lock the room row to prevent simultaneous overlapping allocations
      const roomLock = (
        await c.query(`SELECT id, number FROM rooms WHERE id = $1 AND property_id = $2 FOR UPDATE`, [
          b.roomId,
          user.propertyId,
        ])
      ).rows[0];
      if (!roomLock) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Room not found' });

      // Check for overlapping reserved or checked-in reservations
      const overlap = (
        await c.query(
          `SELECT id FROM reservations
           WHERE room_id = $1 AND status IN ('reserved', 'checked_in')
             AND check_in < $3::date AND check_out > $2::date
           LIMIT 1`,
          [b.roomId, b.checkIn, b.checkOut],
        )
      ).rows[0];
      if (overlap) {
        throw new ConflictException({
          code: 'ROOM_OVERBOOKING_PREVENTED',
          message: `Room ${roomLock.number} is already booked for the selected dates. Please select an available room.`,
        });
      }

      let row;
      try {
        row = (await c.query(
          `with room_rate as (
             select r.id, coalesce(r.hourly_rate, rt.hourly_rate) as hourly_rate,
                    coalesce(r.base_rate, rt.base_rate) as base_rate, prop.timezone
             from rooms r
             join room_types rt on rt.id = r.room_type_id
             join properties prop on prop.id = $13 and prop.tenant_id = r.tenant_id
             where r.id = $3
           ), price as (
             select id,
               case when $7 = 'hourly'
                      then coalesce($14::numeric, $12::numeric, hourly_rate, base_rate / 24.0)
                      else coalesce($14::numeric, base_rate)
               end as unit_rate,
               (case when $7 = 'hourly' then
                      coalesce($14::numeric, $12::numeric, hourly_rate, base_rate / 24.0) *
                      greatest(2, ceil((extract(epoch from (
                        (($5::date + $9::time) at time zone timezone) -
                        (($4::date + $8::time) at time zone timezone)
                      )) / 60.0 - 30.0) / 60.0))
                    else coalesce($14::numeric, base_rate) * greatest(1, ($5::date - $4::date)) end) as calculated
             from room_rate
           )
           insert into reservations (tenant_id, guest_id, room_id, check_in, check_out, check_in_at, check_out_at, rate_mode, unit_rate, price_override, override_reason, total_amount, adults, children, special_requests, created_by)
           select $1, $2, p.id, $4::date, $5::date,
                  (($4::date + $8::time) at time zone rr.timezone),
                  (($5::date + $9::time) at time zone rr.timezone), $7,
                  p.unit_rate,
                  $10, $11, coalesce($10, p.calculated), $15, $16, $17, $6
           from price p join room_rate rr on rr.id = p.id
           returning id, status, check_in::text as "checkIn", check_out::text as "checkOut", check_in_at as "checkInAt", check_out_at as "checkOutAt", rate_mode as "rateMode", unit_rate::float8 as "unitRate", total_amount::float8 as "totalAmount", adults, children, special_requests as "specialRequests"`,
          [user.tenantId, guestId, b.roomId, b.checkIn, b.checkOut, user.id, b.rateMode, checkInTime, checkOutTime, b.priceOverride ?? null, b.overrideReason?.trim() || null, b.hourlyRateOverride ?? null, user.propertyId, b.unitRateOverride ?? null, b.adults ?? 1, b.children ?? 0, b.specialRequests?.trim() || null],
        )).rows[0];
      } catch (err: any) {
        if (err?.code === '23P01') {
          throw new ConflictException({
            code: 'ROOM_OVERBOOKING_PREVENTED',
            message: `Room ${roomLock.number} is already booked for these dates (concurrency conflict prevented by database).`,
          });
        }
        throw err;
      }
      if (!row) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Room not found' });

      const newCompanionIds: string[] = [];
      for (const input of b.newCompanions) {
        const companion = createGuestSchema.parse(input);
        const fullName = companion.fullName.trim();
        if (!fullName) throw new BadRequestException({ code: 'INVALID_GUEST', message: 'A new companion needs a full name.' });

        const duplicate = (await c.query(
          `select g.id, p.full_name as "fullName" from guests g join parties p on p.id = g.party_id
           where lower(trim(p.full_name)) = lower(trim($1)) and (
             ($2::text is not null and regexp_replace(coalesce(p.phone,''), '[^0-9]', '', 'g') = regexp_replace($2, '[^0-9]', '', 'g'))
             or ($3::text is not null and lower(trim(p.email)) = lower(trim($3)))
           ) limit 1`,
          [fullName, companion.phone ?? null, companion.email ?? null],
        )).rows[0];
        if (duplicate) {
          throw new ConflictException({
            code: 'POSSIBLE_DUPLICATE_GUEST',
            guestId: duplicate.id,
            message: `A guest profile already matches ${duplicate.fullName}. Search and add that existing profile instead.`,
          });
        }

        const identity = encryptSensitiveField(companion.idNumber);
        const party = (await c.query(
          `insert into parties (tenant_id, full_name, phone, email, custom_fields)
           values ($1,$2,$3,$4,$5) returning id`,
          [user.tenantId, fullName, companion.phone?.trim() || null, companion.email?.trim() || null, JSON.stringify(companion.customFields ?? {})],
        )).rows[0];
        const guest = (await c.query(
          `insert into guests (tenant_id, party_id, nationality, id_type, id_number, id_number_ciphertext, id_number_iv, id_number_auth_tag, vip, notes)
           values ($1,$2,$3,$4,null,$5,$6,$7,$8,$9) returning id`,
          [user.tenantId, party.id, companion.nationality ?? null, companion.idType ?? null,
            identity.ciphertext, identity.iv, identity.authTag, companion.vip, companion.notes ?? null],
        )).rows[0];
        newCompanionIds.push(guest.id);
        await persistGuestIdentityDocument(c, user, guest.id, input.identityDocument, this.audit);
        await this.audit.log(c, {
          tenantId: user.tenantId, userId: user.id, action: 'guest.create',
          entity: 'guest', entityId: guest.id, meta: { source: 'reservation_companion' },
        });
      }

      const guestIds = [...new Set([guestId, ...(b.guestIds ?? []), ...newCompanionIds])];
      const guestCheck = await c.query(`select id from guests where id = any($1::uuid[])`, [guestIds]);
      if (guestCheck.rowCount !== guestIds.length) throw new BadRequestException({ code: 'INVALID_GUEST', message: 'One or more selected guests were not found in this hotel.' });
      const selectedIds = new Set(guestIds);
      for (const item of b.existingGuestDocuments) {
        if (!selectedIds.has(item.guestId)) throw new BadRequestException({ code: 'INVALID_GUEST_DOCUMENT', message: 'Identity uploads must belong to a guest on this reservation.' });
        await persistGuestIdentityDocument(c, user, item.guestId, item.attachment, this.audit);
      }
      const documentCheck = await c.query(
        `select guest_id from guest_documents where guest_id = any($1::uuid[]) group by guest_id`,
        [guestIds],
      );
      if (documentCheck.rowCount !== guestIds.length) {
        throw new BadRequestException({ code: 'GUEST_ID_REQUIRED', message: 'An identity image is required for every guest on the reservation.' });
      }
      for (const linkedGuestId of guestIds) {
        await c.query(`insert into reservation_guests (tenant_id, reservation_id, guest_id, is_primary) values ($1,$2,$3,$4) on conflict do nothing`, [user.tenantId, row.id, linkedGuestId, linkedGuestId === guestId]);
      }
      await c.query(
        `insert into reservation_folios (tenant_id, property_id, reservation_id, currency, subtotal, total, status)
         select $1, $4, $2, t.currency, $3, $3, 'open' from tenants t where t.id = $1 on conflict (tenant_id, reservation_id) do nothing`,
        [user.tenantId, row.id, row.totalAmount, user.propertyId],
      );
      await c.query(
        `insert into folio_items (tenant_id, property_id, folio_id, reservation_id, room_id, description, quantity, unit_price, line_total)
         select $1, $5, f.id, $2, $6, case when $3 = 'hourly' then 'Hourly room charge' else 'Room charge' end, 1, $4, $4
         from reservation_folios f where f.tenant_id = $1 and f.reservation_id = $2`,
        [user.tenantId, row.id, b.rateMode, row.totalAmount, user.propertyId, b.roomId],
      );
      await this.audit.log(c, { tenantId: user.tenantId, userId: user.id, action: 'reservation.create', entity: 'reservation', entityId: row.id, meta: { roomId: b.roomId, guestIds, checkIn: b.checkIn, checkOut: b.checkOut, rateMode: b.rateMode, priceOverride: b.priceOverride ?? null, hourlyRateOverride: b.hourlyRateOverride ?? null, unitRateOverride: b.unitRateOverride ?? null, overrideReason: b.overrideReason ?? null } });
      return { ...row, guestIds, newGuestId: createdPrimaryGuestId, newCompanionIds };
    });
  }

  @Patch(':id')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  async updateStay(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateReservationSchema)) b: UpdateReservationInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(
          `select r.id, r.status, r.room_id as "roomId", r.check_in::text as "checkIn", r.check_out::text as "checkOut",
                  to_char(r.check_in_at at time zone coalesce(prop.timezone, 'Asia/Kolkata'), 'HH24:MI') as "checkInTime",
                  to_char(r.check_out_at at time zone coalesce(prop.timezone, 'Asia/Kolkata'), 'HH24:MI') as "checkOutTime",
                  r.rate_mode as "rateMode", r.unit_rate::float8 as "unitRate",
                  r.price_override::float8 as "priceOverride", r.override_reason as "overrideReason",
                  r.total_amount::float8 as "totalAmount", r.booking_source as "bookingSource",
                  r.adults, r.children, r.special_requests as "specialRequests",
                  ro.number as "roomNumber",
                  coalesce(ro.base_rate, rt.base_rate)::float8 as "roomBaseRate",
                  coalesce(ro.hourly_rate, rt.hourly_rate, coalesce(ro.base_rate, rt.base_rate) / 24.0)::float8 as "roomHourlyRate",
                  coalesce(prop.timezone, 'Asia/Kolkata') as timezone
           from reservations r
           join rooms ro on ro.id = r.room_id
           join room_types rt on rt.id = ro.room_type_id
           join properties prop on prop.id = r.property_id
           where r.id = $1 and r.property_id = $2
           for update of r`,
          [id, user.propertyId],
        )
      ).rows[0];

      if (!cur) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reservation not found' });

      const financialEditRequested =
        b.checkIn !== undefined ||
        b.checkOut !== undefined ||
        b.checkInTime !== undefined ||
        b.checkOutTime !== undefined ||
        b.rateMode !== undefined ||
        b.unitRateOverride !== undefined;

      if (financialEditRequested && (cur.status === 'checked_out' || cur.status === 'cancelled')) {
        throw new BadRequestException({
          code: 'STAY_LOCKED',
          message: `Cannot modify dates or pricing for a ${cur.status.replace('_', ' ')} reservation.`,
        });
      }

      if (b.unitRateOverride !== undefined && !hasPermission(user.role, PERMISSIONS.RESERVATION_PRICE_OVERRIDE)) {
        throw new ForbiddenException({
          code: 'PRICE_OVERRIDE_FORBIDDEN',
          message: 'Only an owner or manager can set or clear manual rate overrides.',
        });
      }

      const folio = (
        await c.query(
          `select f.id,
                  exists(
                    select 1 from tax_invoices ti
                    where ti.tenant_id = f.tenant_id and ti.property_id = f.property_id
                      and ti.folio_id = f.id and ti.invoice_type in ('B2C', 'B2B')
                  ) as "hasIssuedInvoice"
           from reservation_folios f
           where f.reservation_id = $1 and f.property_id = $2
           for update of f`,
          [id, user.propertyId],
        )
      ).rows[0];

      if (financialEditRequested && folio?.hasIssuedInvoice) {
        throw new BadRequestException({
          code: 'INVOICE_ALREADY_ISSUED',
          message: 'A statutory tax invoice has already been issued for this folio. Process adjustments via a Credit or Debit Note in Billing.',
        });
      }

      const nextCheckIn = b.checkIn ?? cur.checkIn;
      const nextCheckOut = b.checkOut ?? cur.checkOut;
      const nextRateMode = b.rateMode ?? (cur.rateMode as 'nightly' | 'hourly');
      const nextCheckInTime = b.checkInTime === null ? '12:00' : (b.checkInTime ?? cur.checkInTime ?? '12:00');
      const nextCheckOutTime = b.checkOutTime === null ? '11:00' : (b.checkOutTime ?? cur.checkOutTime ?? '11:00');

      if (nextRateMode === 'nightly' && nextCheckOut <= nextCheckIn) {
        throw new BadRequestException({
          code: 'INVALID_DATE_RANGE',
          message: 'Check-out date must be at least 1 night after check-in date.',
        });
      }
      if (
        nextRateMode === 'hourly' &&
        (nextCheckOut < nextCheckIn || (nextCheckOut === nextCheckIn && nextCheckOutTime <= nextCheckInTime))
      ) {
        throw new BadRequestException({
          code: 'INVALID_TIME_RANGE',
          message: 'Hourly check-out must be after check-in.',
        });
      }

      const datesOrModeChanged =
        nextCheckIn !== cur.checkIn ||
        nextCheckOut !== cur.checkOut ||
        nextCheckInTime !== cur.checkInTime ||
        nextCheckOutTime !== cur.checkOutTime ||
        nextRateMode !== cur.rateMode;

      if (datesOrModeChanged) {
        await c.query(`select id from rooms where id = $1 for update`, [cur.roomId]);
        if (nextRateMode === 'nightly') {
          const overlap = (
            await c.query(
              `select id from reservations
               where room_id = $1 and property_id = $2 and id <> $3
                 and status in ('reserved', 'checked_in')
                 and check_in < $5::date and check_out > $4::date
               limit 1`,
              [cur.roomId, user.propertyId, id, nextCheckIn, nextCheckOut],
            )
          ).rows[0];
          if (overlap) {
            throw new ConflictException({
              code: 'ROOM_OVERBOOKING_PREVENTED',
              message: `Room ${cur.roomNumber} has another booking overlapping these dates. Shift rooms or choose free dates.`,
            });
          }
        }
      }

      const roomDefaultUnitRate = nextRateMode === 'hourly' ? cur.roomHourlyRate : cur.roomBaseRate;
      let nextUnitRate = cur.unitRate;
      let nextPriceOverride: number | null = cur.priceOverride;
      let nextOverrideReason: string | null = b.overrideReason !== undefined ? (b.overrideReason?.trim() || null) : cur.overrideReason;

      if (b.unitRateOverride === null) {
        nextUnitRate = roomDefaultUnitRate;
        nextPriceOverride = null;
        nextOverrideReason = null;
      } else if (typeof b.unitRateOverride === 'number') {
        nextUnitRate = b.unitRateOverride;
        nextPriceOverride = null;
        nextOverrideReason = b.overrideReason?.trim() || cur.overrideReason || 'Front desk stay amendment';
      } else if (nextRateMode !== cur.rateMode) {
        nextUnitRate = roomDefaultUnitRate;
        nextPriceOverride = null;
        nextOverrideReason = null;
      } else if (datesOrModeChanged && cur.priceOverride !== null) {
        nextPriceOverride = null;
      }

      let updated;
      try {
        updated = (
          await c.query(
            `with calc as (
               select case when $5 = 'hourly' then
                        $6::numeric * greatest(2, ceil((extract(epoch from (
                          (($4::date + $8::time) at time zone $9) -
                          (($3::date + $7::time) at time zone $9)
                        )) / 60.0 - 30.0) / 60.0))
                      else
                        $6::numeric * greatest(1, ($4::date - $3::date))
                      end as calculated_total
             )
             update reservations r
             set check_in = $3::date,
                 check_out = $4::date,
                 check_in_at = (($3::date + $7::time) at time zone $9),
                 check_out_at = (($4::date + $8::time) at time zone $9),
                 rate_mode = $5,
                 unit_rate = $6,
                 price_override = $10,
                 override_reason = $11,
                 total_amount = coalesce($10, calc.calculated_total),
                 booking_source = $12,
                 adults = $13,
                 children = $14,
                 special_requests = $15,
                 updated_at = now()
             from calc
             where r.id = $1 and r.property_id = $2
             returning r.id, r.status, r.check_in::text as "checkIn", r.check_out::text as "checkOut",
                       to_char(r.check_in_at at time zone $9, 'HH24:MI') as "checkInTime",
                       to_char(r.check_out_at at time zone $9, 'HH24:MI') as "checkOutTime",
                       r.rate_mode as "rateMode", r.unit_rate::float8 as "unitRate",
                       r.price_override::float8 as "priceOverride", r.override_reason as "overrideReason",
                       r.total_amount::float8 as "totalAmount", r.booking_source as "bookingSource",
                       r.adults, r.children, r.special_requests as "specialRequests"`,
            [
              id,
              user.propertyId,
              nextCheckIn,
              nextCheckOut,
              nextRateMode,
              nextUnitRate,
              nextCheckInTime,
              nextCheckOutTime,
              cur.timezone,
              nextPriceOverride,
              nextOverrideReason,
              b.bookingSource ?? cur.bookingSource,
              b.adults ?? cur.adults ?? 1,
              b.children ?? cur.children ?? 0,
              b.specialRequests !== undefined ? (b.specialRequests?.trim() || null) : cur.specialRequests,
            ],
          )
        ).rows[0];
      } catch (err: any) {
        if (err?.code === '23P01') {
          throw new ConflictException({
            code: 'ROOM_OVERBOOKING_PREVENTED',
            message: `Room ${cur.roomNumber} is already booked during the selected dates/times.`,
          });
        }
        throw err;
      }

      // Sync primary room charge item inside the open folio when dates or rate changed
      if (folio && (datesOrModeChanged || b.unitRateOverride !== undefined)) {
        const primaryItem = (
          await c.query(
            `select id, tax_rate::float8 as "taxRate", is_interstate as "isInterstate"
             from folio_items
             where folio_id = $1 and coalesce(status, 'posted') = 'posted'
               and source_line_id is null
               and description in ('Room charge', 'Hourly room charge')
             order by created_at asc
             limit 1`,
            [folio.id],
          )
        ).rows[0];

        if (primaryItem) {
          const itemLabel = nextRateMode === 'hourly' ? 'Hourly room charge' : 'Room charge';
          if (primaryItem.taxRate > 0) {
            const tax = calculateGstTax('ACCOMMODATION', updated.totalAmount, 1, Boolean(primaryItem.isInterstate));
            await c.query(
              `update folio_items
               set description = $2, unit_price = $3, line_total = $4,
                   tax_rate = $5, cgst_amount = $6, sgst_amount = $7, igst_amount = $8
               where id = $1`,
              [
                primaryItem.id,
                itemLabel,
                updated.totalAmount,
                tax.lineTotal,
                tax.cgstRate + tax.sgstRate + tax.igstRate,
                tax.cgstAmount,
                tax.sgstAmount,
                tax.igstAmount,
              ],
            );
          } else {
            await c.query(
              `update folio_items set description = $2, unit_price = $3, line_total = $3 where id = $1`,
              [primaryItem.id, itemLabel, updated.totalAmount],
            );
          }
          await this.recomputeFolioTotals(c, folio.id);
        } else if (Math.abs(updated.totalAmount - cur.totalAmount) >= 0.01) {
          const diff = Math.round((updated.totalAmount - cur.totalAmount) * 100) / 100;
          await c.query(
            `insert into folio_items (tenant_id, property_id, folio_id, reservation_id, room_id, status, description, quantity, unit_price, line_total)
             values ($1, $2, $3, $4, $5, $6, $7, 1, $8, $8)`,
            [
              user.tenantId,
              user.propertyId,
              folio.id,
              id,
              cur.roomId,
              diff < 0 ? 'reversal' : 'posted',
              `Stay Amendment Adjustment (${nextCheckIn} to ${nextCheckOut})`,
              diff,
            ],
          );
          await this.recomputeFolioTotals(c, folio.id);
        }
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'reservation.update',
        entity: 'reservation',
        entityId: id,
        meta: {
          previousCheckIn: cur.checkIn,
          previousCheckOut: cur.checkOut,
          nextCheckIn: updated.checkIn,
          nextCheckOut: updated.checkOut,
          previousTotal: cur.totalAmount,
          nextTotal: updated.totalAmount,
        },
      });

      return updated;
    });
  }

  @Post(':id/companions')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  async addCompanion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(addReservationCompanionSchema)) b: AddReservationCompanionInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = (
        await c.query(`select id, status from reservations where id = $1 and property_id = $2 for update`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!res) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reservation not found' });

      const countRes = await c.query(
        `select count(*)::int as cnt from reservation_guests where reservation_id = $1`,
        [id],
      );
      if ((countRes.rows[0]?.cnt ?? 0) >= 20) {
        throw new BadRequestException({ code: 'MAX_GUESTS_REACHED', message: 'Maximum 20 guests allowed per reservation.' });
      }

      let guestId = b.guestId;
      if (b.newGuest) {
        const g = createGuestSchema.parse(b.newGuest);
        const duplicate = (
          await c.query(
            `select g.id, p.full_name as "fullName" from guests g join parties p on p.id = g.party_id
             where lower(trim(p.full_name)) = lower(trim($1)) and (
               ($2::text is not null and regexp_replace(coalesce(p.phone,''), '[^0-9]', '', 'g') = regexp_replace($2, '[^0-9]', '', 'g'))
               or ($3::text is not null and lower(trim(p.email)) = lower(trim($3)))
             ) limit 1`,
            [g.fullName, g.phone ?? null, g.email ?? null],
          )
        ).rows[0];
        if (duplicate) {
          guestId = duplicate.id;
        } else {
          const identity = encryptSensitiveField(g.idNumber);
          const party = (
            await c.query(
              `insert into parties (tenant_id, full_name, phone, email, custom_fields) values ($1,$2,$3,$4,$5) returning id`,
              [user.tenantId, g.fullName.trim(), g.phone ?? null, g.email ?? null, JSON.stringify(g.customFields ?? {})],
            )
          ).rows[0];
          const guest = (
            await c.query(
              `insert into guests (tenant_id, party_id, nationality, id_type, id_number, id_number_ciphertext, id_number_iv, id_number_auth_tag, date_of_birth, vip, notes)
               values ($1,$2,$3,$4,null,$5,$6,$7,$8,$9,$10) returning id`,
              [
                user.tenantId,
                party.id,
                g.nationality ?? null,
                g.idType ?? null,
                identity.ciphertext,
                identity.iv,
                identity.authTag,
                g.dateOfBirth ?? null,
                g.vip ?? false,
                g.notes ?? null,
              ],
            )
          ).rows[0];
          guestId = guest.id;
        }
      }

      if (!guestId) throw new BadRequestException({ code: 'INVALID_GUEST', message: 'Select or create a companion.' });
      const exists = (await c.query(`select id from guests where id = $1`, [guestId])).rows[0];
      if (!exists) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Guest profile not found.' });

      await c.query(
        `insert into reservation_guests (tenant_id, property_id, reservation_id, guest_id, is_primary)
         values ($1, $2, $3, $4, false)
         on conflict (tenant_id, reservation_id, guest_id) do nothing`,
        [user.tenantId, user.propertyId, id, guestId],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'reservation.companion.add',
        entity: 'reservation',
        entityId: id,
        meta: { guestId },
      });

      return { success: true, guestId };
    });
  }

  @Delete(':id/companions/:guestId')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  async removeCompanion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const link = (
        await c.query(
          `select is_primary as "isPrimary" from reservation_guests where reservation_id = $1 and guest_id = $2`,
          [id, guestId],
        )
      ).rows[0];
      if (!link) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Companion is not linked to this stay.' });
      if (link.isPrimary) {
        throw new BadRequestException({
          code: 'PRIMARY_GUEST_LOCKED',
          message: 'Primary guest cannot be removed from the reservation.',
        });
      }

      await c.query(`delete from reservation_guests where reservation_id = $1 and guest_id = $2 and is_primary = false`, [
        id,
        guestId,
      ]);

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'reservation.companion.remove',
        entity: 'reservation',
        entityId: id,
        meta: { guestId },
      });

      return { success: true };
    });
  }

  // -------------------------------------------------------------
  // Room Shift / Upgrade During Stay
  // -------------------------------------------------------------
  @Post(':id/shift-room')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  async shiftRoom(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { targetRoomId: string; tariffAdjustment?: number; shiftReason?: string },
  ) {
    if (!body.targetRoomId) throw new BadRequestException('Target room is required');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = (
        await c.query(
          `SELECT r.id, r.status, r.room_id AS "currentRoomId", r.check_in::text AS "checkIn", r.check_out::text AS "checkOut",
                  r.check_in_at AS "checkInAt", r.check_out_at AS "checkOutAt", r.rate_mode AS "rateMode",
                  r.property_id AS "propertyId", p.full_name AS "guestName", ro.number AS "currentRoomNumber"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           WHERE r.id = $1 AND r.property_id = $2 FOR UPDATE OF r`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!res) throw new NotFoundException('Reservation not found');
      if (res.status === 'checked_out' || res.status === 'cancelled') {
        throw new BadRequestException('Cannot shift room for a checked-out or cancelled reservation');
      }
      if (res.currentRoomId === body.targetRoomId) {
        throw new BadRequestException('Guest is already assigned to this room');
      }

      const targetRoom = (
        await c.query(`SELECT id, number, status FROM rooms WHERE id = $1 AND property_id = $2 FOR UPDATE`, [
          body.targetRoomId,
          user.propertyId,
        ])
      ).rows[0];
      if (!targetRoom) throw new NotFoundException('Target room not found');
      if (targetRoom.status === 'maintenance') {
        throw new BadRequestException(`Room ${targetRoom.number} is currently under maintenance`);
      }

      const overlap = (
        await c.query(
          `SELECT id FROM reservations
           WHERE room_id = $1 AND property_id = $2 AND status IN ('reserved', 'checked_in') AND id <> $3
             AND (($6 = 'nightly' AND check_in < $5::date AND check_out > $4::date)
               OR (check_in_at < $8 AND check_out_at > $7))
           LIMIT 1`,
          [body.targetRoomId, user.propertyId, id, res.checkIn, res.checkOut, res.rateMode, res.checkInAt, res.checkOutAt],
        )
      ).rows[0];
      if (overlap) {
        throw new ConflictException({
          code: 'ROOM_OVERBOOKING_PREVENTED',
          message: `Room ${targetRoom.number} already has an overlapping reservation for these dates.`,
        });
      }

      try {
        await c.query(`UPDATE reservations SET room_id = $1, updated_at = now() WHERE id = $2`, [body.targetRoomId, id]);
      } catch (err: any) {
        if (err?.code === '23P01') {
          throw new ConflictException({
            code: 'ROOM_OVERBOOKING_PREVENTED',
            message: `Room ${targetRoom.number} already has an overlapping reservation for these dates.`,
          });
        }
        throw err;
      }

      if (res.status === 'checked_in') {
        await c.query(
          `UPDATE rooms SET status = 'cleaning' WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM reservations WHERE room_id = $1 AND status = 'checked_in')`,
          [res.currentRoomId],
        );
        await c.query(`UPDATE rooms SET status = 'occupied' WHERE id = $1`, [body.targetRoomId]);

        // Return keys of previous room and issue available keys of target room
        await c.query(
          `UPDATE room_keys
           SET status = 'in_slot', issued_to_reservation_id = null, issued_to_guest_name = null, returned_at = now(), updated_at = now()
           WHERE issued_to_reservation_id = $1 OR (room_id = $2 AND status = 'issued_to_guest')`,
          [id, res.currentRoomId],
        );
        await c.query(
          `UPDATE room_keys
           SET status = 'issued_to_guest', issued_to_reservation_id = $1, issued_to_guest_name = $2, issued_at = now(), returned_at = null, updated_at = now()
           WHERE room_id = $3 AND status IN ('in_slot', 'with_housekeeping')`,
          [id, res.guestName || 'In-House Guest', body.targetRoomId],
        );
      }

      const adj = Number(body.tariffAdjustment ?? 0);
      if (adj > 0) {
        const folio = (
          await c.query(`SELECT id FROM reservation_folios WHERE reservation_id = $1 AND property_id = $2 LIMIT 1 FOR UPDATE`, [
            id,
            user.propertyId,
          ])
        ).rows[0];
        if (folio) {
          const tax = calculateGstTax('ACCOMMODATION', adj, 1, false);
          await c.query(
            `INSERT INTO folio_items (
               tenant_id, property_id, folio_id, reservation_id, room_id, description, quantity, unit_price,
               tax_rate, line_total, tax_category_code, hsn_sac, cgst_amount, sgst_amount, igst_amount, is_interstate
             )
             VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8, $9, $10, $11, $12, $13, $14, false)`,
            [
              user.tenantId,
              user.propertyId,
              folio.id,
              id,
              body.targetRoomId,
              `Room Shift / Upgrade: Room ${res.currentRoomNumber} → ${targetRoom.number}${body.shiftReason ? ` (${body.shiftReason})` : ''}`,
              adj,
              tax.cgstRate + tax.sgstRate + tax.igstRate,
              tax.lineTotal,
              tax.categoryCode,
              tax.hsnSac,
              tax.cgstAmount,
              tax.sgstAmount,
              tax.igstAmount,
            ],
          );
          await c.query(`UPDATE reservations SET total_amount = total_amount + $2, updated_at = now() WHERE id = $1`, [
            id,
            adj,
          ]);
          await this.recomputeFolioTotals(c, folio.id);
        }
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'reservation.room_shift',
        entity: 'reservation',
        entityId: id,
        meta: { fromRoomId: res.currentRoomId, toRoomId: body.targetRoomId, tariffAdjustment: adj, reason: body.shiftReason || null },
      });

      return { success: true, shiftedToRoom: targetRoom.number };
    });
  }

  // -------------------------------------------------------------
  // Early Check-In / Late Check-Out Policy Surcharge
  // -------------------------------------------------------------
  @Post(':id/policy-charge')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  async postPolicyCharge(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { type: 'early_checkin' | 'late_checkout'; amount: number; notes?: string },
  ) {
    const amt = Number(body.amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new BadRequestException('Amount must be positive');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = (
        await c.query(`SELECT id, room_id AS "roomId" FROM reservations WHERE id = $1 AND property_id = $2`, [id, user.propertyId])
      ).rows[0];
      if (!res) throw new NotFoundException('Reservation not found');

      const folio = (
        await c.query(`SELECT id, status FROM reservation_folios WHERE reservation_id = $1 AND property_id = $2 LIMIT 1 FOR UPDATE`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!folio) throw new NotFoundException('Guest folio not found');
      if (folio.status === 'void') throw new BadRequestException('Cannot post charges to a void folio');

      const label = body.type === 'early_checkin' ? 'Early Check-In Surcharge' : 'Late Check-Out Policy Extension';
      const tax = calculateGstTax('ACCOMMODATION', amt, 1, false);

      await c.query(
        `INSERT INTO folio_items (
           tenant_id, property_id, folio_id, reservation_id, room_id, description, quantity, unit_price,
           tax_rate, line_total, tax_category_code, hsn_sac, cgst_amount, sgst_amount, igst_amount, is_interstate
         )
         VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8, $9, $10, $11, $12, $13, $14, false)`,
        [
          user.tenantId,
          user.propertyId,
          folio.id,
          id,
          res.roomId,
          `${label}${body.notes ? ` (${body.notes})` : ''}`,
          amt,
          tax.cgstRate + tax.sgstRate + tax.igstRate,
          tax.lineTotal,
          tax.categoryCode,
          tax.hsnSac,
          tax.cgstAmount,
          tax.sgstAmount,
          tax.igstAmount,
        ],
      );

      await this.recomputeFolioTotals(c, folio.id);

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'reservation.policy_charge',
        entity: 'reservation',
        entityId: id,
        meta: { type: body.type, amount: amt, lineTotal: tax.lineTotal, notes: body.notes ?? null },
      });

      return { success: true, chargeAdded: tax.lineTotal };
    });
  }

  // -------------------------------------------------------------
  // Mark No-Show & Retain Cancellation Penalty
  // -------------------------------------------------------------
  @Post(':id/no-show')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  async markNoShow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() _body: { retainDeposit?: boolean },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = (
        await c.query(`SELECT id, status, room_id FROM reservations WHERE id = $1 AND property_id = $2 FOR UPDATE`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!res) throw new NotFoundException('Reservation not found');
      if (res.status === 'checked_in' || res.status === 'checked_out' || res.status === 'cancelled') {
        throw new BadRequestException(`Cannot mark a ${res.status.replace('_', ' ')} reservation as no-show`);
      }

      await c.query(
        `UPDATE reservations
         SET status = 'cancelled',
             special_requests = trim(coalesce(special_requests, '') || ' [MARKED NO-SHOW]'),
             updated_at = now()
         WHERE id = $1`,
        [id],
      );

      await c.query(
        `UPDATE rooms SET status = 'available'
         WHERE id = $1 AND status <> 'maintenance'
           AND NOT EXISTS (SELECT 1 FROM reservations WHERE room_id = $1 AND status = 'checked_in')`,
        [res.room_id],
      );

      await c.query(
        `UPDATE room_keys
         SET status = 'in_slot', issued_to_reservation_id = null, issued_to_guest_name = null, returned_at = now(), updated_at = now()
         WHERE issued_to_reservation_id = $1`,
        [id],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'reservation.no_show',
        entity: 'reservation',
        entityId: id,
      });

      return { success: true, message: 'Reservation marked as No-Show and room released for walk-ins' };
    });
  }

  @Post(':id/:action')
  @RequirePermission(PERMISSIONS.RESERVATION_WRITE)
  transition(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('action') action: string,
    @Body() body?: { forceCheckout?: boolean },
  ) {
    const target = ({ 'check-in': 'checked_in', 'check-out': 'checked_out', cancel: 'cancelled' } as Record<string, ReservationStatus>)[action];
    if (!target) throw new NotFoundException();

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(
          `select r.status, r.room_id, r.guest_id as "guestId",
                  greatest(1, (r.check_out - r.check_in))::int as nights,
                  ro.status as "roomStatus", ro.number as "roomNumber"
           from reservations r
           join rooms ro on ro.id = r.room_id
           where r.id = $1 and r.property_id = $2 for update of r`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!cur) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reservation not found' });
      if (!TRANSITIONS[cur.status as ReservationStatus].includes(target)) {
        throw new BadRequestException({ code: 'BAD_TRANSITION', message: `A ${cur.status.replace('_', ' ')} reservation cannot be changed to ${target.replace('_', ' ')}` });
      }
      if (target === 'checked_in' && cur.roomStatus === 'maintenance') {
        throw new BadRequestException({
          code: 'ROOM_MAINTENANCE',
          message: `Room ${cur.roomNumber} is marked under maintenance. Shift the guest to a ready room before check-in.`,
        });
      }

      let folioTotalForLoyalty = 0;
      if (target === 'checked_out') {
        const folioBalanceRow = (
          await c.query(
            `SELECT f.id, coalesce(f.total, 0)::float8 AS total,
                    greatest(0, coalesce(f.total, 0) - coalesce((
                      SELECT sum(fp.amount) FROM folio_payments fp
                      WHERE fp.folio_id = f.id AND fp.status = 'captured'
                    ), 0))::float8 AS "balanceDue"
             FROM reservation_folios f
             WHERE f.reservation_id = $1 AND f.property_id = $2 AND f.status <> 'void'
             LIMIT 1`,
            [id, user.propertyId],
          )
        ).rows[0];

        folioTotalForLoyalty = Number(folioBalanceRow?.total ?? 0);
        const balanceDue = Number(folioBalanceRow?.balanceDue ?? 0);

        const openKotsRow = (
          await c.query(
            `SELECT count(*)::int AS count
             FROM kot_orders
             WHERE reservation_id = $1 AND property_id = $2
               AND status NOT IN ('settled', 'cancelled')
               AND payment_status = 'unpaid'`,
            [id, user.propertyId],
          )
        ).rows[0];
        const openKotsCount = Number(openKotsRow?.count ?? 0);

        if (!body?.forceCheckout && (balanceDue > 0.01 || openKotsCount > 0)) {
          const parts: string[] = [];
          if (balanceDue > 0.01) parts.push(`unsettled folio balance of ₹${balanceDue.toFixed(2)}`);
          if (openKotsCount > 0) parts.push(`${openKotsCount} open unpaid Restaurant/Room-Service KOT(s)`);
          throw new BadRequestException({
            code: 'CHECKOUT_SETTLEMENT_REQUIRED',
            balanceDue,
            openKotsCount,
            message: `Cannot complete check-out: guest has ${parts.join(' and ')}. Settle in Billing/Restaurant first or confirm Express Check-Out override.`,
          });
        }
      }

      await c.query(`update reservations set status = $2, updated_at = now() where id = $1`, [id, target]);
      const roomStatus = ROOM_STATUS_AFTER[target];
      if (roomStatus) {
        if (target === 'checked_out') {
          await c.query(`update rooms set status = 'cleaning' where id = $1 and status <> 'maintenance' and not exists (select 1 from reservations where room_id = $1 and status = 'checked_in')`, [cur.room_id]);
        } else {
          await c.query(`update rooms set status = $2 where id = $1`, [cur.room_id, roomStatus]);
        }
      } else if (target === 'cancelled') {
        await c.query(
          `update rooms set status = 'available'
           where id = $1 and status <> 'maintenance'
             and not exists (select 1 from reservations where room_id = $1 and id <> $2 and status = 'checked_in')`,
          [cur.room_id, id],
        );
      }

      // Real-World Keycard Automation: Sync physical RFID room keys with check-in and check-out
      if (target === 'checked_in') {
        const guestRes = await c.query(
          `select p.full_name as "guestName"
           from reservations r
           join guests g on g.id = r.guest_id
           join parties p on p.id = g.party_id
           where r.id = $1`,
          [id]
        );
        const guestName = guestRes.rows[0]?.guestName || 'In-House Guest';

        await c.query(
          `update room_keys
           set status = 'issued_to_guest',
               issued_to_reservation_id = $1,
               issued_to_guest_name = $2,
               issued_at = now(),
               returned_at = null,
               updated_at = now()
           where room_id = $3 and status in ('in_slot', 'with_housekeeping')`,
          [id, guestName, cur.room_id]
        );

        // Record initial key handover in custody logs
        await c.query(
          `insert into room_key_logs (tenant_id, property_id, key_id, reservation_id, room_number, action, recipient_name, recipient_type, notes)
           select k.tenant_id, k.property_id, k.id, $1, ro.number, 'issued_to_guest', $2, 'primary_guest', 'Initial key issuance upon guest check-in'
           from room_keys k
           join rooms ro on ro.id = k.room_id
           where k.room_id = $3 and k.property_id = $4`,
          [id, guestName, cur.room_id, user.propertyId]
        );
      } else if (target === 'checked_out') {
        await c.query(
          `update room_keys
           set status = 'in_slot',
               issued_to_reservation_id = null,
               issued_to_guest_name = null,
               returned_at = now(),
               updated_at = now()
           where issued_to_reservation_id = $1
              or (room_id = $2 and status = 'issued_to_guest')`,
          [id, cur.room_id]
        );

        await c.query(
          `delete from room_key_logs
           where reservation_id = $1
              or key_id in (select id from room_keys where room_id = $2)`,
          [id, cur.room_id]
        );

        // Auto-earn loyalty points & sync stay history / tier for primary guest on completed checkout
        const earnedPoints = Math.max(50, Math.round(folioTotalForLoyalty / 100));
        const loyaltyRes = await c.query(
          `INSERT INTO guest_loyalty_profiles (
             tenant_id, property_id, guest_id, tier, total_nights, total_spend, points_balance, last_stay_date, updated_at
           )
           VALUES ($1, $2, $3, 'silver', $4, $5, 100 + $6, current_date, now())
           ON CONFLICT (tenant_id, guest_id)
           DO UPDATE SET
             total_nights = guest_loyalty_profiles.total_nights + $4,
             total_spend = guest_loyalty_profiles.total_spend + $5,
             points_balance = guest_loyalty_profiles.points_balance + $6,
             last_stay_date = current_date,
             updated_at = now()
           RETURNING id, points_balance::int AS "pointsBalance", total_spend::float8 AS "totalSpend", tier`,
          [user.tenantId, user.propertyId, cur.guestId, cur.nights, folioTotalForLoyalty, earnedPoints],
        );

        const lp = loyaltyRes.rows[0];
        if (lp) {
          const nextTier =
            lp.pointsBalance >= 4000 || lp.totalSpend >= 200000
              ? 'kohinoor'
              : lp.pointsBalance >= 1500 || lp.totalSpend >= 75000
              ? 'platinum'
              : lp.pointsBalance >= 500 || lp.totalSpend >= 25000
              ? 'gold'
              : lp.tier;

          if (nextTier !== lp.tier) {
            await c.query(`UPDATE guest_loyalty_profiles SET tier = $2, updated_at = now() WHERE id = $1`, [lp.id, nextTier]);
          }
          if (nextTier === 'platinum' || nextTier === 'kohinoor') {
            await c.query(`UPDATE guests SET vip = true WHERE id = $1`, [cur.guestId]);
          }
        }
      } else if (target === 'cancelled') {
        // Only release keys & delete custody logs tied to THIS cancelled reservation
        await c.query(
          `update room_keys
           set status = 'in_slot',
               issued_to_reservation_id = null,
               issued_to_guest_name = null,
               returned_at = now(),
               updated_at = now()
           where issued_to_reservation_id = $1`,
          [id],
        );

        await c.query(
          `delete from room_key_logs where reservation_id = $1`,
          [id],
        );
      }

      await this.audit.log(c, { tenantId: user.tenantId, userId: user.id, action: `reservation.${target}`, entity: 'reservation', entityId: id, meta: target === 'checked_out' ? { forceCheckout: Boolean(body?.forceCheckout) } : undefined });
      return { id, status: target };
    });
  }
}
