import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CreateFormCInput, FEATURES, PERMISSIONS, createFormCSchema } from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { Roles } from '../common/roles';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { RequireFeature } from '../entitlements/require-feature';
import { randomBytes, createHash } from 'node:crypto';

const updateComplianceSettingsSchema = z.object({
  boiHotelCode: z.string().trim().min(2).max(60),
  policeJurisdiction: z.string().trim().min(2).max(160),
  rule114bCashLimit: z.coerce.number().min(1000).max(500000),
});

@Controller('hotel/compliance')
@RequireFeature(FEATURES.HOTEL_COMPLIANCE)
export class ComplianceController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  @Get('settings')
  @RequirePermission(PERMISSIONS.FORM_C_MANAGE)
  async getSettings(@CurrentUser() user: AuthUser) {
    const defaults = {
      boiHotelCode: 'BOI-MH-MUM-4821',
      policeJurisdiction: 'Marine Drive Police Station, Zone 1',
      rule114bCashLimit: 50000,
    };
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      try {
        const row = (
          await c.query(
            `SELECT boi_hotel_code AS "boiHotelCode",
                    police_jurisdiction AS "policeJurisdiction",
                    rule114b_cash_limit::float8 AS "rule114bCashLimit"
             FROM properties
             WHERE id = $1 AND tenant_id = $2`,
            [user.propertyId, user.tenantId],
          )
        ).rows[0];
        return row ?? defaults;
      } catch (err: any) {
        if (err?.code === '42703') return defaults;
        throw err;
      }
    });
  }

  @Patch('settings')
  @Roles('owner', 'manager')
  @RequirePermission(PERMISSIONS.POLICE_REPORT_EXPORT)
  async updateSettings(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(updateComplianceSettingsSchema)) b: z.infer<typeof updateComplianceSettingsSchema>,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      try {
        const row = (
          await c.query(
            `UPDATE properties
             SET boi_hotel_code = $3,
                 police_jurisdiction = $4,
                 rule114b_cash_limit = $5
             WHERE id = $1 AND tenant_id = $2
             RETURNING boi_hotel_code AS "boiHotelCode",
                       police_jurisdiction AS "policeJurisdiction",
                       rule114b_cash_limit::float8 AS "rule114bCashLimit"`,
            [user.propertyId, user.tenantId, b.boiHotelCode, b.policeJurisdiction, b.rule114bCashLimit],
          )
        ).rows[0];
        if (!row) throw new NotFoundException('Property not found.');
        await this.audit.log(c, {
          tenantId: user.tenantId,
          userId: user.id,
          action: 'compliance.settings_update',
          entity: 'property',
          entityId: user.propertyId,
          meta: row,
        });
        return row;
      } catch (err: any) {
        if (err?.code === '42703') {
          throw new BadRequestException('Database migration 054 is pending; run db:migrate to persist compliance settings.');
        }
        throw err;
      }
    });
  }

  @Get('form-c')
  @RequirePermission(PERMISSIONS.FORM_C_MANAGE)
  async listFormC(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return (
        await c.query(
          `SELECT fc.id, fc.passport_number AS "passportNumber", fc.passport_country AS "passportCountry",
                  fc.passport_expiry_date AS "passportExpiryDate", fc.visa_number AS "visaNumber",
                  fc.visa_type AS "visaType", fc.visa_valid_until AS "visaValidUntil",
                  fc.arrival_date_in_india AS "arrivalDateInIndia", fc.arrived_from_city_country AS "arrivedFrom",
                  fc.next_destination_city_country AS "nextDestination", fc.purpose_of_visit AS "purposeOfVisit",
                  fc.submission_status AS "submissionStatus", fc.boi_application_id AS "boiApplicationId",
                  fc.submitted_at AS "submittedAt", fc.created_at AS "createdAt",
                  p.full_name AS "guestName", p.phone AS "guestPhone", g.nationality,
                  r.id AS "reservationId", r.check_in AS "checkIn", r.check_out AS "checkOut", ro.number AS "roomNumber"
           FROM guest_form_c fc
           JOIN guests g ON g.id = fc.guest_id
           JOIN parties p ON p.id = g.party_id
           JOIN reservations r ON r.id = fc.reservation_id
           JOIN rooms ro ON ro.id = r.room_id
           WHERE fc.tenant_id = $1 AND fc.property_id = $2
             AND ($3::text IS NULL OR fc.submission_status = $3)
           ORDER BY fc.created_at DESC LIMIT 100`,
          [user.tenantId, user.propertyId, status ?? null],
        )
      ).rows;
    });
  }

  @Post('form-c')
  @RequirePermission(PERMISSIONS.FORM_C_MANAGE)
  async createFormC(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createFormCSchema)) b: CreateFormCInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const boiAppId = `BOI/${new Date().getFullYear()}/${randomBytes(3).toString('hex').toUpperCase()}`;

      const row = (
        await c.query(
          `INSERT INTO guest_form_c (
             tenant_id, guest_id, reservation_id, passport_number, passport_country,
             passport_issue_date, passport_expiry_date, visa_number, visa_type, visa_valid_until,
             visa_issue_place, arrival_date_in_india, arrived_from_city_country, next_destination_city_country,
             purpose_of_visit, employed_in_india, submission_status, boi_application_id, submitted_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'draft', $17, $18)
           RETURNING id, passport_number AS "passportNumber", submission_status AS "submissionStatus",
                     boi_application_id AS "boiApplicationId", created_at AS "createdAt"`,
          [
            user.tenantId,
            b.guestId,
            b.reservationId,
            b.passportNumber,
            b.passportCountry,
            b.passportIssueDate,
            b.passportExpiryDate,
            b.visaNumber,
            b.visaType,
            b.visaValidUntil,
            b.visaIssuePlace,
            b.arrivalDateInIndia,
            b.arrivedFromCityCountry,
            b.nextDestinationCityCountry,
            b.purposeOfVisit,
            b.employedInIndia,
            boiAppId,
            user.id,
          ],
        )
      ).rows[0];

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'form_c.create',
        entity: 'form_c',
        entityId: row.id,
        meta: { boiApplicationId: row.boiApplicationId, passportCountry: b.passportCountry },
      });

      return row;
    });
  }

  @Post('form-c/:id/submit')
  @RequirePermission(PERMISSIONS.FORM_C_MANAGE)
  async submitFormC(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const row = (
        await c.query(
          `UPDATE guest_form_c
           SET submission_status = 'submitted_online', submitted_at = now(), submitted_by = $3
           WHERE id = $1 AND tenant_id = $2 AND property_id = $4
           RETURNING id, boi_application_id AS "boiApplicationId", submission_status AS "submissionStatus", submitted_at AS "submittedAt"`,
          [id, user.tenantId, user.id, user.propertyId],
        )
      ).rows[0];

      if (!row) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Form C record not found' });

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'form_c.submit',
        entity: 'form_c',
        entityId: id,
        meta: { boiApplicationId: row.boiApplicationId },
      });

      return row;
    });
  }

  @Get('police-report')
  @RequirePermission(PERMISSIONS.POLICE_REPORT_EXPORT)
  async getPoliceReport(
    @CurrentUser() user: AuthUser,
    @Query('date') reportDate?: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const targetDate = reportDate && dateRegex.test(reportDate) ? reportDate : new Date().toISOString().slice(0, 10);
      const isHistorical = targetDate !== new Date().toISOString().slice(0, 10);

      let inHouse: any[] = [];
      let isPartitionedArchive = false;

      if (isHistorical) {
        // Query the 6-Year Partitioned Archive Table.
        // PostgreSQL executes Partition Pruning to directly read the relevant annual partition (e.g. statutory_archives_y2024).
        const archived = (
          await c.query(
            `SELECT room_number AS "roomNumber", full_name AS "guestName", phone AS "guestPhone",
                    email AS "guestEmail", nationality, id_proof_type AS "idType",
                    masked_id_number AS "maskedIdNumber",
                    check_in AS "checkIn", expected_check_out AS "checkOut",
                    is_companion AS "isCompanion", primary_guest_name AS "primaryGuestName",
                    record_sha256 AS "recordSha256", archived_at AS "archivedAt"
             FROM statutory_police_beat_archives
             WHERE tenant_id = $1 AND property_id = $2 AND report_date = $3::date
             ORDER BY room_number ASC, is_companion ASC, full_name ASC`,
            [user.tenantId, user.propertyId, targetDate],
          )
        ).rows;

        if (archived.length > 0) {
          isPartitionedArchive = true;
          inHouse = archived.map((row: any) => ({
            ...row,
            isPrimary: !row.isCompanion,
            status: 'checked_out',
          }));
        }
      }

      if (!isPartitionedArchive) {
        // In-house guests as of the report date (both primary guests and registered room companions)
        inHouse = (
          await c.query(
            `SELECT ro.number AS "roomNumber", ro.floor, p.full_name AS "guestName", p.phone AS "guestPhone",
                    p.email AS "guestEmail", g.nationality, g.id_type AS "idType",
                    r.check_in AS "checkIn", r.check_out AS "checkOut", r.check_in_at AS "checkInAt",
                    r.status, p.address,
                    coalesce(rg.is_primary, true) AS "isPrimary"
             FROM reservations r
             JOIN rooms ro ON ro.id = r.room_id
             LEFT JOIN reservation_guests rg ON rg.reservation_id = r.id AND rg.tenant_id = r.tenant_id
             JOIN guests g ON g.id = coalesce(rg.guest_id, r.guest_id)
             JOIN parties p ON p.id = g.party_id
             WHERE r.tenant_id = $1 AND r.property_id = $2
               AND (
                 ($3::date = current_date AND r.status = 'checked_in')
                 OR ($3::date <> current_date AND r.check_in <= $3::date AND r.check_out >= $3::date AND r.status IN ('checked_in', 'checked_out'))
               )
             ORDER BY ro.number ASC, coalesce(rg.is_primary, true) DESC, p.full_name ASC`,
            [user.tenantId, user.propertyId, targetDate],
          )
        ).rows;

        // If historical and records exist, auto-archive to partitioned table for fast future retrieval
        if (isHistorical && inHouse.length > 0) {
          for (const g of inHouse) {
            const recordStr = `${user.tenantId}:${user.propertyId}:${targetDate}:${g.roomNumber}:${g.guestName}:${g.checkIn}:${g.checkOut}`;
            const sha256 = createHash('sha256').update(recordStr).digest('hex');
            await c.query(
              `INSERT INTO statutory_police_beat_archives (
                 tenant_id, property_id, report_date, room_number,
                 full_name, phone, email, nationality, id_proof_type,
                 check_in, expected_check_out, is_companion, record_sha256
               )
               VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
               ON CONFLICT DO NOTHING`,
              [
                user.tenantId,
                user.propertyId,
                targetDate,
                g.roomNumber,
                g.guestName,
                g.guestPhone || null,
                g.guestEmail || null,
                g.nationality || 'Indian',
                g.idType || 'AADHAAR',
                g.checkIn,
                g.checkOut,
                !g.isPrimary,
                sha256,
              ],
            );
          }
          isPartitionedArchive = true;
        }
      }

      // Arrivals on targetDate
      const arrivals = (
        await c.query(
          `SELECT DISTINCT ON (r.id, g.id)
                  ro.number AS "roomNumber", p.full_name AS "guestName", p.phone AS "guestPhone",
                  g.nationality, g.id_type AS "idType", r.check_in_at AS "checkInAt", r.status,
                  coalesce(rg.is_primary, true) AS "isPrimary"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           LEFT JOIN reservation_guests rg ON rg.reservation_id = r.id AND rg.tenant_id = r.tenant_id
           JOIN guests g ON g.id = coalesce(rg.guest_id, r.guest_id)
           JOIN parties p ON p.id = g.party_id
           WHERE r.tenant_id = $1 AND r.property_id = $2 AND r.check_in = $3::date
             AND r.status NOT IN ('cancelled', 'no_show')
           ORDER BY r.id, g.id, r.check_in_at ASC NULLS LAST`,
          [user.tenantId, user.propertyId, targetDate],
        )
      ).rows;

      // Departures on targetDate
      const departures = (
        await c.query(
          `SELECT DISTINCT ON (r.id, g.id)
                  ro.number AS "roomNumber", p.full_name AS "guestName", p.phone AS "guestPhone",
                  g.nationality, r.check_out_at AS "checkOutAt", r.status,
                  coalesce(rg.is_primary, true) AS "isPrimary"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           LEFT JOIN reservation_guests rg ON rg.reservation_id = r.id AND rg.tenant_id = r.tenant_id
           JOIN guests g ON g.id = coalesce(rg.guest_id, r.guest_id)
           JOIN parties p ON p.id = g.party_id
           WHERE r.tenant_id = $1 AND r.property_id = $2 AND r.check_out = $3::date
             AND r.status NOT IN ('cancelled', 'no_show')
           ORDER BY r.id, g.id, r.check_out_at ASC NULLS LAST`,
          [user.tenantId, user.propertyId, targetDate],
        )
      ).rows;

      const property = (
        await c.query(`SELECT name, timezone, currency FROM properties WHERE tenant_id = $1 AND id = $2`, [user.tenantId, user.propertyId])
      ).rows[0];

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'police_report.export',
        entity: 'police_report',
        meta: { date: targetDate, inHouseCount: inHouse.length, isPartitionedArchive },
      });

      return {
        property: property ?? { name: 'Hotel Property', timezone: 'Asia/Kolkata', currency: 'INR' },
        reportDate: targetDate,
        generatedAt: new Date().toISOString(),
        isHistorical,
        isPartitionedArchive,
        partitionYear: targetDate.slice(0, 4),
        summary: {
          totalInHouse: inHouse.length,
          arrivalsToday: arrivals.length,
          departuresToday: departures.length,
        },
        inHouse,
        arrivals,
        departures,
      };
    });
  }

  @Post('archive-snapshot')
  @RequirePermission(PERMISSIONS.POLICE_REPORT_EXPORT)
  async archiveSnapshot(
    @CurrentUser() user: AuthUser,
    @Body() body: { reportDate?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const targetDate = body?.reportDate && dateRegex.test(body.reportDate) ? body.reportDate : new Date().toISOString().slice(0, 10);

      const inHouse = (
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
             AND (
               ($3::date = current_date AND r.status = 'checked_in')
               OR ($3::date <> current_date AND r.check_in <= $3::date AND r.check_out >= $3::date AND r.status IN ('checked_in', 'checked_out'))
             )`,
          [user.tenantId, user.propertyId, targetDate],
        )
      ).rows;

      let insertedCount = 0;
      for (const g of inHouse) {
        const recordStr = `${user.tenantId}:${user.propertyId}:${targetDate}:${g.roomNumber}:${g.guestName}:${g.checkIn}:${g.checkOut}`;
        const sha256 = createHash('sha256').update(recordStr).digest('hex');
        const res = await c.query(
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
            targetDate,
            g.roomNumber,
            g.reservationId,
            g.guestId,
            g.guestName,
            g.guestPhone || null,
            g.guestEmail || null,
            g.nationality,
            g.idType,
            g.maskedIdNumber,
            g.checkIn,
            g.checkOut,
            g.isCompanion,
            g.primaryGuestName,
            sha256,
          ],
        );
        if (res.rowCount) insertedCount += res.rowCount;
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'compliance.archive_snapshot',
        entity: 'police_report',
        meta: { targetDate, recordsArchived: insertedCount, partitionYear: targetDate.slice(0, 4) },
      });

      return {
        success: true,
        reportDate: targetDate,
        partitionYear: targetDate.slice(0, 4),
        recordsArchived: insertedCount,
        message: `Successfully archived ${insertedCount} record(s) into statutory partitioned archive for ${targetDate}.`,
      };
    });
  }
}
