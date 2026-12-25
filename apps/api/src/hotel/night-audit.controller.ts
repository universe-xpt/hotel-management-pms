import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  Get,
  Post,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { FEATURES, PERMISSIONS } from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { DbService } from '../db/db.service';
import { RequireFeature } from '../entitlements/require-feature';
import { calculateGstTax } from './tax-calculator';
import { postGlJournal, recomputeFolioAndGroupStatus } from './folio-sync';
import { InventoryBomService } from './inventory-bom.service';

@Controller('hotel/night-audit')
@RequireFeature(FEATURES.HOTEL_NIGHT_AUDIT)
export class NightAuditController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly bom: InventoryBomService,
  ) {}

  @Get('status')
  @RequirePermission(PERMISSIONS.NIGHT_AUDIT_EXECUTE)
  async getStatus(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      let bDate = (
        await c.query(
          `SELECT current_business_date::text AS "currentBusinessDate", is_audit_in_progress AS "isAuditInProgress",
                  last_audited_at AS "lastAuditedAt"
           FROM hotel_business_dates WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];

      if (!bDate) {
        await c.query(
          `INSERT INTO hotel_business_dates (tenant_id, property_id, current_business_date)
           VALUES ($1, $2, current_date) ON CONFLICT DO NOTHING`,
          [user.tenantId, user.propertyId],
        );
        bDate = { currentBusinessDate: new Date().toISOString().slice(0, 10), isAuditInProgress: false, lastAuditedAt: null };
      }

      const totalRooms = Number((await c.query(`SELECT count(*)::int AS n FROM rooms WHERE tenant_id = $1 AND property_id = $2 AND coalesce(is_active, true) = true`, [user.tenantId, user.propertyId])).rows[0]?.n ?? 0);
      const inHouseRooms = Number(
        (await c.query(`SELECT count(*)::int AS n FROM reservations WHERE tenant_id = $1 AND property_id = $2 AND status = 'checked_in'`, [user.tenantId, user.propertyId])).rows[0]?.n ?? 0,
      );
      const pendingArrivals = Number(
        (
          await c.query(
            `SELECT count(*)::int AS n FROM reservations WHERE tenant_id = $1 AND property_id = $2 AND status = 'reserved' AND check_in <= $3::date`,
            [user.tenantId, user.propertyId, bDate.currentBusinessDate],
          )
        ).rows[0]?.n ?? 0,
      );
      const pendingDepartures = Number(
        (
          await c.query(
            `SELECT count(*)::int AS n FROM reservations WHERE tenant_id = $1 AND property_id = $2 AND status = 'checked_in' AND check_out <= $3::date`,
            [user.tenantId, user.propertyId, bDate.currentBusinessDate],
          )
        ).rows[0]?.n ?? 0,
      );

      const occupancyRate = totalRooms > 0 ? Math.round((inHouseRooms / totalRooms) * 1000) / 10 : 0;

      let reorderPreview: any = null;
      try {
        const tomorrowForecast = await this.bom.buildReorderForecast(c, user.propertyId, 1);
        reorderPreview = {
          criticalCount: tomorrowForecast.summary.criticalCount,
          orderTonightCount: tomorrowForecast.summary.orderTonightCount,
          itemsNeedingOrderCount: tomorrowForecast.summary.itemsNeedingOrderCount,
          perishablesToOrderCount: tomorrowForecast.summary.perishablesToOrderCount,
          totalEstimatedSpend: tomorrowForecast.summary.totalEstimatedSpend,
        };
      } catch {
        // Non-blocking if migration not yet applied
      }

      return {
        ...bDate,
        totalRooms,
        inHouseRooms,
        pendingArrivals,
        pendingDepartures,
        occupancyRate,
        overdueNoShowsCount: pendingArrivals,
        reorderPreview,
      };
    });
  }

  @Get('schedule-settings')
  @RequirePermission(PERMISSIONS.NIGHT_AUDIT_EXECUTE)
  async getScheduleSettings(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const row = (
        await c.query(
          `SELECT auto_audit_enabled AS "autoAuditEnabled",
                  auto_audit_time AS "autoAuditTime",
                  auto_audit_last_run_at AS "autoAuditLastRunAt"
           FROM hotel_business_dates
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];
      return {
        autoAuditEnabled: row?.autoAuditEnabled ?? false,
        autoAuditTime: row?.autoAuditTime ?? '02:00',
        autoAuditLastRunAt: row?.autoAuditLastRunAt ?? null,
      };
    });
  }

  @Post('schedule-settings')
  @RequirePermission(PERMISSIONS.NIGHT_AUDIT_EXECUTE)
  async updateScheduleSettings(
    @CurrentUser() user: AuthUser,
    @Body() body: { autoAuditEnabled: boolean; autoAuditTime: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await c.query(
        `UPDATE hotel_business_dates
         SET auto_audit_enabled = $3,
             auto_audit_time = coalesce($4, auto_audit_time)
         WHERE tenant_id = $1 AND property_id = $2`,
        [user.tenantId, user.propertyId, !!body.autoAuditEnabled, body.autoAuditTime || '02:00'],
      );
      return { success: true, autoAuditEnabled: !!body.autoAuditEnabled, autoAuditTime: body.autoAuditTime || '02:00' };
    });
  }

  @Get('gate-check')
  @RequirePermission(PERMISSIONS.NIGHT_AUDIT_EXECUTE)
  async getAuditGateCheck(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      let bDateRow = (
        await c.query(
          `SELECT current_business_date::text AS "currentBusinessDate"
           FROM hotel_business_dates WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];
      const businessDate = bDateRow?.currentBusinessDate || new Date().toISOString().slice(0, 10);

      const unassignedArrivals = (
        await c.query(
          `SELECT r.id, r.check_in::text AS "checkIn", p.full_name AS "guestName", p.phone AS "guestPhone",
                  r.room_id AS "roomId", r.total_amount::float8 AS "totalAmount"
           FROM reservations r
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           WHERE r.tenant_id = $1 AND r.property_id = $2
             AND r.status = 'reserved'
             AND r.check_in <= $3::date`,
          [user.tenantId, user.propertyId, businessDate],
        )
      ).rows;

      const openKots = (
        await c.query(
          `SELECT k.id, k.kot_number AS "kotNumber", k.total_amount::float8 AS "totalAmount",
                  ro.name AS "outletName", rt.table_number AS "tableNumber"
           FROM kot_orders k
           JOIN restaurant_outlets ro ON ro.id = k.outlet_id
           LEFT JOIN restaurant_tables rt ON rt.id = k.table_id
           WHERE k.tenant_id = $1 AND k.property_id = $2
             AND k.status IN ('pending', 'preparing', 'ready', 'served')
             AND k.payment_status = 'unpaid'`,
          [user.tenantId, user.propertyId],
        )
      ).rows;

      const pendingDepartures = (
        await c.query(
          `SELECT r.id, r.check_out::text AS "checkOut", rm.number AS "roomNumber",
                  p.full_name AS "guestName"
           FROM reservations r
           JOIN rooms rm ON rm.id = r.room_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           WHERE r.tenant_id = $1 AND r.property_id = $2
             AND r.status = 'checked_in'
             AND r.check_out <= $3::date`,
          [user.tenantId, user.propertyId, businessDate],
        )
      ).rows;

      const canRollForward = unassignedArrivals.length === 0 && openKots.length === 0 && pendingDepartures.length === 0;

      return {
        businessDate,
        canRollForward,
        unassignedArrivalsCount: unassignedArrivals.length,
        unassignedArrivals,
        openKotsCount: openKots.length,
        openKots,
        pendingDeparturesCount: pendingDepartures.length,
        pendingDepartures,
      };
    });
  }

  @Post('execute')
  @RequirePermission(PERMISSIONS.NIGHT_AUDIT_EXECUTE)
  async executeAudit(
    @CurrentUser() user: AuthUser,
    @Body() body?: {
      force?: boolean;
      autoReleaseNoShows?: boolean;
      allowPendingDepartures?: boolean;
      departureOverrideReason?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // 0. PostgreSQL Per-Property Advisory Lock: Preclude concurrent audit runs
      const lockRes = (
        await c.query(`SELECT pg_try_advisory_xact_lock(hashtext('night_audit_' || $1::text)) AS acquired`, [
          user.propertyId,
        ])
      ).rows[0];
      if (!lockRes?.acquired) {
        throw new ConflictException({
          code: 'AUDIT_LOCK_HELD',
          message: 'Night audit is already executing for this property in another active session.',
        });
      }

      // Fetch property timezone
      const propInfo = (
        await c.query(`SELECT timezone FROM properties WHERE tenant_id = $1 AND id = $2`, [
          user.tenantId,
          user.propertyId,
        ])
      ).rows[0];
      const propertyTimezone = propInfo?.timezone || 'Asia/Kolkata';

      let bDateRow = (
        await c.query(
          `SELECT current_business_date::text AS "currentBusinessDate", is_audit_in_progress AS "isAuditInProgress"
           FROM hotel_business_dates WHERE tenant_id = $1 AND property_id = $2 FOR UPDATE`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];

      if (!bDateRow) {
        await c.query(
          `INSERT INTO hotel_business_dates (tenant_id, property_id, current_business_date)
           VALUES ($1, $2, current_date) ON CONFLICT DO NOTHING`,
          [user.tenantId, user.propertyId],
        );
        bDateRow = (
          await c.query(
            `SELECT current_business_date::text AS "currentBusinessDate", is_audit_in_progress AS "isAuditInProgress"
             FROM hotel_business_dates WHERE tenant_id = $1 AND property_id = $2 FOR UPDATE`,
            [user.tenantId, user.propertyId],
          )
        ).rows[0];
      }
      if (bDateRow.isAuditInProgress) {
        throw new BadRequestException({ code: 'AUDIT_IN_PROGRESS', message: 'Night audit is already running' });
      }

      const businessDate = bDateRow.currentBusinessDate;
      let departureOverrideApplied = false;
      let departureOverrideReason: string | null = null;

      // =========================================================================
      // STATUTORY AUDIT GATE (Pre-Roll Validation)
      // Block audit rollover if unassigned arrivals, open KOTs, or departures remain
      // unless force is explicitly set or late departures have manager override.
      // =========================================================================
      if (!body?.force) {
        const unassignedArrivals = (
          await c.query(
            `SELECT r.id, r.check_in::text AS "checkIn", p.full_name AS "guestName", p.phone AS "guestPhone",
                    r.room_id AS "roomId", r.total_amount::float8 AS "totalAmount"
             FROM reservations r
             JOIN guests g ON g.id = r.guest_id
             JOIN parties p ON p.id = g.party_id
             WHERE r.tenant_id = $1 AND r.property_id = $2
               AND r.status = 'reserved'
               AND r.check_in <= $3::date`,
            [user.tenantId, user.propertyId, businessDate],
          )
        ).rows;

        const openKots = (
          await c.query(
            `SELECT k.id, k.kot_number AS "kotNumber", k.total_amount::float8 AS "totalAmount",
                    ro.name AS "outletName", rt.table_number AS "tableNumber"
             FROM kot_orders k
             JOIN restaurant_outlets ro ON ro.id = k.outlet_id
             LEFT JOIN restaurant_tables rt ON rt.id = k.table_id
             WHERE k.tenant_id = $1 AND k.property_id = $2
               AND k.status IN ('pending', 'preparing', 'ready', 'served')
               AND k.payment_status = 'unpaid'`,
            [user.tenantId, user.propertyId],
          )
        ).rows;

        const pendingDepartures = (
          await c.query(
            `SELECT r.id, r.check_out::text AS "checkOut", rm.number AS "roomNumber",
                    p.full_name AS "guestName"
             FROM reservations r
             JOIN rooms rm ON rm.id = r.room_id
             JOIN guests g ON g.id = r.guest_id
             JOIN parties p ON p.id = g.party_id
             WHERE r.tenant_id = $1 AND r.property_id = $2
               AND r.status = 'checked_in'
               AND r.check_out <= $3::date`,
            [user.tenantId, user.propertyId, businessDate],
          )
        ).rows;

        if (unassignedArrivals.length > 0 || openKots.length > 0) {
          throw new BadRequestException({
            code: 'AUDIT_GATE_BLOCKED',
            message: `Night audit gate blocked by pending front-desk or restaurant operations for business date ${businessDate}. Roll forward is blocked until pending items are settled or explicit override is authorized.`,
            blockers: {
              unassignedArrivalsCount: unassignedArrivals.length,
              unassignedArrivals: unassignedArrivals.slice(0, 5),
              openKotsCount: openKots.length,
              openKots: openKots.slice(0, 5),
              pendingDeparturesCount: pendingDepartures.length,
              pendingDepartures: pendingDepartures.slice(0, 5),
            },
          });
        }

        if (pendingDepartures.length > 0) {
          if (body?.allowPendingDepartures && body?.departureOverrideReason?.trim()) {
            departureOverrideApplied = true;
            departureOverrideReason = body.departureOverrideReason.trim();
          } else {
            throw new BadRequestException({
              code: 'AUDIT_GATE_BLOCKED',
              message: `Night audit has ${pendingDepartures.length} pending late departure(s). Late checkouts are permitted with a manager override reason (pass allowPendingDepartures: true and departureOverrideReason).`,
              blockers: {
                unassignedArrivalsCount: 0,
                openKotsCount: 0,
                pendingDeparturesCount: pendingDepartures.length,
                pendingDepartures: pendingDepartures.slice(0, 5),
              },
            });
          }
        }
      }

      await c.query(`UPDATE hotel_business_dates SET is_audit_in_progress = true, audit_started_at = now() WHERE tenant_id = $1 AND property_id = $2`, [
        user.tenantId,
        user.propertyId,
      ]);

      let nextDate: string;
      let log: any;
      let overdueReservations: any[] = [];
      let releasedRooms: string[] = [];
      let totalRooms = 0;
      let roomsOccupied = 0;
      let occupancyRate = 0;
      let roomRevenuePosted = 0;
      let fnbRevenuePosted = 0;
      let taxPosted = 0;
      let adr = 0;
      let revpar = 0;

      try {
        // 1. Find all in-house checked_in reservations
      const checkedInReservations = (
        await c.query(
          `SELECT r.id, r.room_id AS "roomId", coalesce(r.unit_rate, ro.base_rate, 1000)::float8 AS "unitRate", r.rate_mode AS "rateMode", f.id AS "folioId"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           LEFT JOIN reservation_folios f ON f.reservation_id = r.id
           WHERE r.tenant_id = $1 AND r.property_id = $2 AND r.status = 'checked_in'`,
          [user.tenantId, user.propertyId],
        )
      ).rows;

      for (const res of checkedInReservations) {
        let targetFolioId = res.folioId;
        if (!targetFolioId) {
          const newFolio = (
            await c.query(
              `INSERT INTO reservation_folios (tenant_id, property_id, reservation_id, subtotal, tax_total, total)
               VALUES ($1, $2, $3, 0, 0, 0) RETURNING id`,
              [user.tenantId, user.propertyId, res.id],
            )
          ).rows[0];
          targetFolioId = newFolio.id;
        }

        const rate = res.unitRate > 0 ? res.unitRate : 1000;
        const tax = calculateGstTax('ACCOMMODATION', rate, 1, false);

        // Guard against double-charging reservations that already carry full upfront stay tariff items
        const hasUpfrontStayCharge = (
          await c.query(
            `SELECT 1 FROM folio_items
             WHERE folio_id = $1 AND reservation_id = $2
               AND coalesce(status, 'posted') = 'posted'
               AND (charge_type = 'ROOM_CHARGE'
                    OR description IN ('Room charge', 'Hourly room charge')
                    OR description LIKE 'Direct Website Room Charge%'
                    OR description LIKE '%(OTA:%')
             LIMIT 1`,
            [targetFolioId, res.id],
          )
        ).rowCount;

        if ((hasUpfrontStayCharge ?? 0) > 0) {
          roomRevenuePosted += rate;
          taxPosted += tax.taxTotal;
        } else {
          // Precise idempotent insertion keyed on (folio_id, reservation_id, room_id, business_date, charge_type)
          // Multi-room folios have distinct room_ids and post without collision.
          // Status 'posted' ensures only active charges are unique, allowing explicit reversals.
          const insertedItem = (
            await c.query(
              `INSERT INTO folio_items (
                 tenant_id, property_id, folio_id, reservation_id, room_id, business_date, charge_type, status,
                 description, quantity, unit_price, tax_rate, line_total,
                 tax_category_code, hsn_sac, cgst_amount, sgst_amount, igst_amount
               )
               VALUES ($1, $2, $3, $4, $5, $6::date, 'ROOM_NIGHTLY', 'posted', $7, 1, $8, $9, $10, 'ACCOMMODATION', '996311', $11, $12, $13)
               ON CONFLICT (folio_id, reservation_id, room_id, business_date, charge_type)
               WHERE charge_type = 'ROOM_NIGHTLY' AND status = 'posted'
               DO NOTHING
               RETURNING id`,
              [
                user.tenantId,
                user.propertyId,
                targetFolioId,
                res.id,
                res.roomId,
                businessDate,
                `Daily room charge (${businessDate})`,
                rate,
                tax.cgstRate + tax.sgstRate,
                tax.lineTotal,
                tax.cgstAmount,
                tax.sgstAmount,
                tax.igstAmount,
              ],
            )
          ).rows[0];

          // Idempotency guard: Only update folio total and revenue counters if the charge was freshly posted
          if (insertedItem) {
            await recomputeFolioAndGroupStatus(c, targetFolioId);

            roomRevenuePosted += rate;
            taxPosted += tax.taxTotal;
          }
        }
      }

      // 1.5 Automated No-Show Auto-Release: Room Lifecycle Guard
      // Identifies unarrived reservations for today or earlier that were never checked in,
      // marks them as cancelled with audit rationale, releases room keys, and restores rooms to available inventory.
      const overdueReservations = (
        await c.query(
          `SELECT r.id, r.room_id AS "roomId", r.check_in::text AS "checkIn",
                  ro.number AS "roomNumber", p.full_name AS "guestName"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           WHERE r.tenant_id = $1 AND r.property_id = $2
             AND r.status = 'reserved'
             AND r.check_in <= $3::date`,
          [user.tenantId, user.propertyId, businessDate],
        )
      ).rows;

      const releasedRooms: string[] = [];
      for (const noShow of overdueReservations) {
        await c.query(
          `UPDATE reservations
           SET status = 'cancelled'
           WHERE id = $1`,
          [noShow.id],
        );

        await c.query(
          `UPDATE room_keys
           SET status = 'in_slot',
               issued_to_reservation_id = null,
               issued_to_guest_name = null,
               returned_at = now(),
               updated_at = now()
           WHERE issued_to_reservation_id = $1`,
          [noShow.id],
        );

        const activeStays = (
          await c.query(
            `SELECT 1 FROM reservations WHERE room_id = $1 AND status = 'checked_in' LIMIT 1`,
            [noShow.roomId],
          )
        ).rowCount;

        if (!activeStays) {
          const updatedRoom = await c.query(
            `UPDATE rooms SET status = 'available' WHERE id = $1 AND status <> 'maintenance' RETURNING id`,
            [noShow.roomId],
          );
          if ((updatedRoom.rowCount ?? 0) > 0) {
            releasedRooms.push(noShow.roomNumber);
          }
        }

        await this.audit.log(c, {
          tenantId: user.tenantId,
          userId: user.id,
          action: 'reservation.no_show_auto_release',
          entity: 'reservation',
          entityId: noShow.id,
          meta: {
            guestName: noShow.guestName,
            roomNumber: noShow.roomNumber,
            businessDate,
          },
        });
      }

      // 1.6 Snapshot Police Beat Sheet into 6-Year Partitioned Statutory Archive
      const beatSheetGuests = (
        await c.query(
          `SELECT ro.number AS "roomNumber", r.id AS "reservationId", coalesce(rg.guest_id, r.guest_id) AS "guestId",
                  p.full_name AS "guestName", p.phone AS "guestPhone", p.email AS "guestEmail",
                  coalesce(g.nationality, 'Indian') AS "nationality", coalesce(g.id_type, 'AADHAAR') AS "idType",
                  coalesce(g.id_number, 'XXXX') AS "maskedIdNumber",
                  r.check_in AS "checkIn", r.check_out AS "checkOut",
                  not coalesce(rg.is_primary, true) AS "isCompanion",
                  (SELECT p2.full_name FROM guests g2 JOIN parties p2 ON p2.id = g2.party_id WHERE g2.id = r.guest_id) AS "primaryGuestName"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           LEFT JOIN reservation_guests rg ON rg.reservation_id = r.id AND rg.tenant_id = r.tenant_id
           JOIN guests g ON g.id = coalesce(rg.guest_id, r.guest_id)
           JOIN parties p ON p.id = g.party_id
           WHERE r.tenant_id = $1 AND r.property_id = $2
             AND r.status = 'checked_in'`,
          [user.tenantId, user.propertyId],
        )
      ).rows;

      for (const bg of beatSheetGuests) {
        const recordStr = `${user.tenantId}:${user.propertyId}:${businessDate}:${bg.roomNumber}:${bg.guestName}:${bg.checkIn}:${bg.checkOut}`;
        const sha256 = createHash('sha256').update(recordStr).digest('hex');
        await c.query(
          `INSERT INTO statutory_police_beat_archives (
             tenant_id, property_id, report_date, room_number, reservation_id, guest_id,
             full_name, phone, email, nationality, id_proof_type, masked_id_number,
             check_in, expected_check_out, is_companion, primary_guest_name, record_sha256
           )
           VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           ON CONFLICT DO NOTHING`,
          [
            user.tenantId,
            user.propertyId,
            businessDate,
            bg.roomNumber,
            bg.reservationId,
            bg.guestId,
            bg.guestName,
            bg.guestPhone || null,
            bg.guestEmail || null,
            bg.nationality,
            bg.idType,
            bg.maskedIdNumber,
            bg.checkIn,
            bg.checkOut,
            bg.isCompanion,
            bg.primaryGuestName,
            sha256,
          ],
        );
      }

      // 1.7 Enterprise Statutory Document Purge (DPDP Act 2023 / 180-Day Rule)
      const purgedDocs = (
        await c.query(
          `DELETE FROM guest_documents
           WHERE tenant_id = $1
             AND retention_until < NOW()
             AND legal_hold = false
           RETURNING id`,
          [user.tenantId],
        )
      ).rows;

      if (purgedDocs.length > 0) {
        await this.audit.log(c, {
          tenantId: user.tenantId,
          userId: user.id,
          action: 'guest.document.retention_purge',
          entity: 'guest_document',
          entityId: user.tenantId,
          meta: {
            purgedCount: purgedDocs.length,
            businessDate,
            reason: 'Statutory DPDP Act 2023 retention schedule reached without legal hold',
          },
        });
      }

      // 2. Compute summary KPIs including direct Restaurant F&B revenue settled on businessDate
      const fnbSummary = (
        await c.query(
          `SELECT coalesce(sum(k.subtotal), 0)::float8 AS "fnbRevenue",
                  coalesce(sum(k.tax_amount), 0)::float8 AS "fnbTax"
           FROM kot_orders k
           WHERE k.tenant_id = $1 AND k.property_id = $2
             AND k.status = 'settled'
             AND k.payment_status IN ('paid_direct', 'charged_to_room')
             AND coalesce(k.settled_at, k.updated_at, k.created_at)::date = $3::date`,
          [user.tenantId, user.propertyId, businessDate],
        )
      ).rows[0];
      fnbRevenuePosted = Math.round(Number(fnbSummary?.fnbRevenue ?? 0) * 100) / 100;
      const fnbTaxPosted = Math.round(Number(fnbSummary?.fnbTax ?? 0) * 100) / 100;
      taxPosted = Math.round((taxPosted + fnbTaxPosted) * 100) / 100;

      totalRooms = Number((await c.query(`SELECT count(*)::int AS n FROM rooms WHERE tenant_id = $1 AND property_id = $2 AND coalesce(is_active, true) = true`, [user.tenantId, user.propertyId])).rows[0]?.n ?? 0);
      roomsOccupied = checkedInReservations.length;
      occupancyRate = totalRooms > 0 ? Math.round((roomsOccupied / totalRooms) * 10000) / 100 : 0;
      adr = roomsOccupied > 0 ? Math.round((roomRevenuePosted / roomsOccupied) * 100) / 100 : 0;
      revpar = totalRooms > 0 ? Math.round((roomRevenuePosted / totalRooms) * 100) / 100 : 0;

      // 3. Insert into night_audit_logs
      log = (
        await c.query(
          `INSERT INTO night_audit_logs (
             tenant_id, property_id, business_date, rooms_total, rooms_occupied, occupancy_rate,
             total_room_revenue, total_fnb_revenue, total_tax_collected, adr, revpar, executed_by,
             departure_override, departure_override_reason
           )
           VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (tenant_id, property_id, business_date) DO UPDATE
           SET rooms_occupied = excluded.rooms_occupied,
               total_room_revenue = excluded.total_room_revenue,
               total_fnb_revenue = excluded.total_fnb_revenue,
               total_tax_collected = excluded.total_tax_collected,
               adr = excluded.adr,
               revpar = excluded.revpar,
               departure_override = excluded.departure_override,
               departure_override_reason = excluded.departure_override_reason
           RETURNING id, business_date::text AS "businessDate", rooms_occupied AS "roomsOccupied",
                     total_room_revenue::float8 AS "totalRoomRevenue", total_fnb_revenue::float8 AS "totalFnbRevenue",
                     adr::float8, revpar::float8`,
          [
            user.tenantId,
            user.propertyId,
            businessDate,
            totalRooms,
            roomsOccupied,
            occupancyRate,
            roomRevenuePosted,
            fnbRevenuePosted,
            taxPosted,
            adr,
            revpar,
            user.id,
            departureOverrideApplied,
            departureOverrideReason,
          ],
        )
      ).rows[0];

      // Auto-post Night Audit summary GL journal entry if Chart of Accounts exists for property
      const totalDayNetRevenue = Math.round((roomRevenuePosted + fnbRevenuePosted) * 100) / 100;
      if (totalDayNetRevenue > 0) {
        const cgstPart = Math.round((taxPosted / 2) * 100) / 100;
        const sgstPart = Math.round((taxPosted - cgstPart) * 100) / 100;
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'NA',
          voucherDate: businessDate,
          sourceModule: 'NIGHT_AUDIT',
          sourceReferenceId: businessDate,
          narration: `Night Audit Day-End Revenue Closing (${businessDate})`,
          userId: user.id,
          lines: [
            {
              accountCode: '1030',
              debit: Math.round((totalDayNetRevenue + taxPosted) * 100) / 100,
              narration: 'Guest & F&B Receivables Recognized at Night Audit',
            },
            { accountCode: '4010', credit: roomRevenuePosted, narration: 'Daily Room Accommodation Revenue' },
            { accountCode: '4020', credit: fnbRevenuePosted, narration: 'Restaurant & Room Service F&B Revenue' },
            { accountCode: '2010', credit: cgstPart, narration: 'Output CGST Recognized' },
            { accountCode: '2020', credit: sgstPart, narration: 'Output SGST Recognized' },
          ],
        });
      }

        // 4. Roll current business date to next day strictly upon successful close
        nextDate = (
          await c.query(
            `UPDATE hotel_business_dates
             SET current_business_date = current_business_date + interval '1 day',
                 is_audit_in_progress = false,
                 last_audited_by = $3,
                 last_audited_at = now()
             WHERE tenant_id = $1 AND property_id = $2
             RETURNING current_business_date::text AS "newBusinessDate"`,
            [user.tenantId, user.propertyId, user.id],
          )
        ).rows[0].newBusinessDate;
      } catch (err) {
        await c.query(
          `UPDATE hotel_business_dates
           SET is_audit_in_progress = false
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        );
        throw err;
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'night_audit.execute',
        entity: 'night_audit',
        entityId: log.id,
        meta: { closedBusinessDate: businessDate, newBusinessDate: nextDate, roomsOccupied, adr, revpar },
      });

      return {
        message: `Night audit completed for ${businessDate}. Business date rolled to ${nextDate}.${overdueReservations.length > 0 ? ` ${overdueReservations.length} unarrived reservation(s) auto-released as No-Show and returned to inventory.` : ''}`,
        closedBusinessDate: businessDate,
        newBusinessDate: nextDate,
        noShowsAutoReleased: overdueReservations.length,
        releasedRooms,
        kpis: {
          roomsTotal: totalRooms,
          roomsOccupied,
          occupancyRate,
          roomRevenue: roomRevenuePosted,
          fnbRevenue: fnbRevenuePosted,
          taxCollected: taxPosted,
          adr,
          revpar,
        },
      };
    });
  }

  @Get('history')
  @RequirePermission(PERMISSIONS.NIGHT_AUDIT_EXECUTE)
  async getHistory(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return (
        await c.query(
          `SELECT nal.id, nal.business_date::text AS "businessDate", nal.rooms_total AS "roomsTotal",
                  nal.rooms_occupied AS "roomsOccupied", nal.occupancy_rate::float8 AS "occupancyRate",
                  nal.total_room_revenue::float8 AS "totalRoomRevenue",
                  coalesce(nal.total_fnb_revenue, 0)::float8 AS "totalFnbRevenue",
                  nal.total_tax_collected::float8 AS "totalTaxCollected",
                  nal.adr::float8, nal.revpar::float8, nal.created_at AS "completedAt",
                  u.full_name AS "auditorName"
           FROM night_audit_logs nal
           LEFT JOIN users u ON u.id = nal.executed_by
           WHERE nal.tenant_id = $1 AND nal.property_id = $2
           ORDER BY nal.business_date DESC LIMIT 30`,
          [user.tenantId, user.propertyId],
        )
      ).rows;
    });
  }
}
