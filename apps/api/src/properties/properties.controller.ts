import { BadRequestException, Body, ConflictException, Controller, Get, HttpException, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { PERMISSIONS } from '@erp/shared';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { EntitlementsService } from '../entitlements/entitlements.service';

const createPropertySchema = z.object({ name: z.string().trim().min(2).max(120) });

const updatePropertySchema = z.object({
  name: z.string().trim().min(2).max(120),
  timezone: z.string().trim().min(2).max(60).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  gstin: z.string().trim().max(15).optional().nullable(),
  fssaiLicenseNumber: z.string().trim().max(20).optional().nullable(),
  defaultCheckInTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  defaultCheckOutTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  tagline: z.string().trim().max(140).optional().nullable(),
  contactPhone: z.string().trim().max(30).optional().nullable(),
});

@Controller('properties')
export class PropertiesController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  @Get('mine')
  listMine(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => (
      await c.query(
        `select p.id, p.name, pu.role
         from property_users pu join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         where pu.user_id = $1 and p.status = 'active' order by p.is_default desc, p.name`,
        [user.id],
      )
    ).rows);
  }

  @Get('current')
  @RequirePermission(PERMISSIONS.ROOM_READ)
  getCurrent(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const row = (
        await c.query(
          `select id, name, timezone, currency, gstin, fssai_license_number as "fssaiLicenseNumber",
                  coalesce(default_check_in_time, '12:00') as "defaultCheckInTime",
                  coalesce(default_check_out_time, '11:00') as "defaultCheckOutTime",
                  tagline, contact_phone as "contactPhone"
           from properties where id = $1 and tenant_id = $2`,
          [user.propertyId, user.tenantId],
        )
      ).rows[0];
      if (!row) throw new ConflictException({ code: 'PROPERTY_UNAVAILABLE', message: 'Active property not found.' });
      return row;
    });
  }

  @Patch('current')
  @RequirePermission(PERMISSIONS.ROOM_CONFIGURATION_WRITE)
  async updateCurrent(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(updatePropertySchema)) body: z.infer<typeof updatePropertySchema>,
  ) {
    const cleanGstin = body.gstin?.trim() ? body.gstin.trim().toUpperCase() : null;
    if (cleanGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)) {
      throw new BadRequestException({ code: 'INVALID_GSTIN', message: 'Enter a valid 15-character GSTIN (e.g. 27AAACG1234F1Z8).' });
    }
    const cleanFssai = body.fssaiLicenseNumber?.trim() || null;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updated = (
        await c.query(
          `update properties
           set name = $3,
               timezone = coalesce($4, timezone),
               currency = coalesce($5, currency),
               gstin = $6,
               fssai_license_number = $7,
               default_check_in_time = coalesce($8, default_check_in_time),
               default_check_out_time = coalesce($9, default_check_out_time),
               tagline = $10,
               contact_phone = $11
           where id = $1 and tenant_id = $2
           returning id, name, timezone, currency, gstin, fssai_license_number as "fssaiLicenseNumber",
                     coalesce(default_check_in_time, '12:00') as "defaultCheckInTime",
                     coalesce(default_check_out_time, '11:00') as "defaultCheckOutTime",
                     tagline, contact_phone as "contactPhone"`,
          [
            user.propertyId,
            user.tenantId,
            body.name,
            body.timezone || null,
            body.currency?.toUpperCase() || null,
            cleanGstin,
            cleanFssai,
            body.defaultCheckInTime || null,
            body.defaultCheckOutTime || null,
            body.tagline?.trim() || null,
            body.contactPhone?.trim() || null,
          ],
        )
      ).rows[0];
      if (!updated) throw new ConflictException({ code: 'PROPERTY_UNAVAILABLE', message: 'Active property not found.' });
      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'property.update',
        entity: 'property',
        entityId: user.propertyId,
        meta: { name: updated.name, gstin: updated.gstin },
      });
      return updated;
    });
  }

  @Post()
  @RequirePermission(PERMISSIONS.PROPERTY_CREATE)
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createPropertySchema)) body: { name: string }) {
    const subscription = await this.entitlements.resolve(user.tenantId, user.propertyId);
    if (subscription.readOnly) {
      throw new HttpException(
        { statusCode: 402, code: 'SUBSCRIPTION_INACTIVE', message: 'Your subscription needs attention. You can view data but not change it.' },
        402,
      );
    }
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const current = (await c.query(
        `select timezone, currency from properties where id = $1`, [user.propertyId],
      )).rows[0];
      if (!current) throw new ConflictException({ code: 'PROPERTY_UNAVAILABLE', message: 'The active property is unavailable.' });

      const property = (await c.query(
        `insert into properties (tenant_id, name, timezone, currency) values ($1,$2,$3,$4) returning id, name`,
        [user.tenantId, body.name, current.timezone, current.currency],
      )).rows[0];

      await c.query(
        `insert into property_users (tenant_id, property_id, user_id, role) values ($1,$2,$3,'owner')`,
        [user.tenantId, property.id, user.id],
      );
      const subscription = (await c.query(
        `select plan_key, status, trial_ends_at, current_period_end
         from property_subscriptions where tenant_id = $1 and property_id = $2`,
        [user.tenantId, user.propertyId],
      )).rows[0];
      await c.query("select set_config('app.property_id', $1, true)", [property.id]);
      if (subscription) {
        await c.query(
          `insert into property_subscriptions (tenant_id, property_id, plan_key, status, trial_ends_at, current_period_end)
           values ($1,$2,$3,$4,$5,$6)`,
          [user.tenantId, property.id, subscription.plan_key, subscription.status, subscription.trial_ends_at, subscription.current_period_end],
        );
      }
      await this.audit.log(c, {
        tenantId: user.tenantId, userId: user.id, action: 'property.create',
        entity: 'property', entityId: property.id, meta: { name: property.name },
      });
      return property;
    });
  }
}
