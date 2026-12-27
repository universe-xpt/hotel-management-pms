import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import {
  ApproveStaffRequestInput,
  CreateStaffInput,
  FEATURES,
  approveStaffRequestSchema,
  createStaffSchema,
} from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { Roles } from '../common/roles';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { RequireFeature } from '../entitlements/require-feature';

@Controller('users')
@RequireFeature(FEATURES.CORE_USERS)
@Roles('owner', 'manager')
export class UsersController {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const { rows } = await c.query(
        `select u.id, u.email, u.full_name as "fullName", pu.role,
                coalesce(pu.department, 'Operations') as "department",
                coalesce(pu.shift, 'General') as "shift",
                u.is_active as "isActive",
                pu.created_at as "assignedAt",
                inv.full_name as "invitedByName"
         from users u
         join property_users pu on pu.tenant_id = u.tenant_id and pu.user_id = u.id
         left join users inv on inv.id = pu.invited_by
         where pu.property_id = $1
         order by
           case pu.role
             when 'owner' then 1
             when 'manager' then 2
             when 'accountant' then 3
             when 'frontdesk' then 4
             when 'housekeeping' then 5
             else 6
           end,
           u.full_name asc`,
        [user.propertyId],
      );

      // Caller permissions and allowed delegation roles
      const allowedRoles =
        user.role === 'owner'
          ? ['owner', 'manager', 'accountant', 'frontdesk', 'housekeeping']
          : user.role === 'manager'
          ? ['frontdesk', 'housekeeping']
          : [];

      // Hierarchy Breakdown
      const hierarchy = {
        owners: rows.filter((r) => r.role === 'owner'),
        managers: rows.filter((r) => r.role === 'manager'),
        accountants: rows.filter((r) => r.role === 'accountant'),
        frontdesk: rows.filter((r) => r.role === 'frontdesk'),
        housekeeping: rows.filter((r) => r.role === 'housekeeping'),
      };

      const hasStaffRequests = (
        await c.query(`SELECT to_regclass('public.staff_access_requests') IS NOT NULL AS ok`)
      ).rows[0]?.ok;

      const pendingRequests = hasStaffRequests
        ? (
            await c.query(
              `select id, email, full_name as "fullName", requested_note as "requestedNote", created_at as "createdAt"
               from staff_access_requests
               where property_id = $1 and status = 'pending'
               order by created_at desc`,
              [user.propertyId],
            )
          ).rows
        : [];

      return {
        staff: rows,
        pendingRequests,
        hierarchy,
        callerRole: user.role,
        allowedRoles,
        summary: {
          total: rows.length,
          active: rows.filter((r) => r.isActive).length,
          inactive: rows.filter((r) => !r.isActive).length,
          pendingRequests: pendingRequests.length,
        },
      };
    });
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createStaffSchema)) body: CreateStaffInput,
  ) {
    // 1. Strict Role Delegation Hierarchy Check
    if (user.role === 'manager' && (body.role === 'owner' || body.role === 'manager' || body.role === 'accountant')) {
      throw new ForbiddenException(
        'General Managers are strictly permitted to provision Front Desk and Housekeeping staff only. Contact the Property Owner to appoint Managers, Accountants, or Owners.',
      );
    }

    if (user.role !== 'owner' && user.role !== 'manager') {
      throw new ForbiddenException('You do not have authorization to provision hotel staff.');
    }

    const email = body.email.toLowerCase().trim();
    const rawPassword = body.password || randomBytes(24).toString('hex');
    const passwordHash = await hash(rawPassword, 10);

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // 2. Check user seat limit against subscription plan
      const {
        rows: [{ n }],
      } = await c.query(
        `select count(*)::int as n
         from property_users pu
         join users u on u.id = pu.user_id and u.tenant_id = pu.tenant_id
         where pu.property_id = $1 and u.is_active`,
        [user.propertyId],
      );
      await this.entitlements.assertWithinLimit(user.tenantId, user.propertyId, FEATURES.CORE_USERS, n);

      // 3. Check if user already exists in this tenant
      let targetUserId: string;
      const existingUser = (
        await c.query(`select id from users where tenant_id = $1 and lower(trim(email)) = $2`, [
          user.tenantId,
          email,
        ])
      ).rows[0];

      if (existingUser) {
        targetUserId = existingUser.id;
        // Update full name and ensure account is active when reassigned by owner/manager
        await c.query(`update users set full_name = $1, is_active = true where id = $2`, [
          body.fullName.trim(),
          targetUserId,
        ]);
      } else {
        const { rows } = await c.query(
          `insert into users (tenant_id, email, password_hash, full_name, role)
           values ($1, $2, $3, $4, $5)
           returning id`,
          [user.tenantId, email, passwordHash, body.fullName.trim(), body.role],
        );
        targetUserId = rows[0].id;
      }

      // 4. Attach to current property with department, shift, and invited_by
      await c.query(
        `insert into property_users (tenant_id, property_id, user_id, role, department, shift, invited_by)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (tenant_id, property_id, user_id)
         do update set role = excluded.role, department = excluded.department, shift = excluded.shift`,
        [
          user.tenantId,
          user.propertyId,
          targetUserId,
          body.role,
          body.department || 'Front Office',
          body.shift || 'General',
          user.id,
        ],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.provision',
        entity: 'user',
        entityId: targetUserId,
        meta: {
          role: body.role,
          department: body.department,
          shift: body.shift,
          delegatedByUserId: user.id,
        },
      });

      return {
        id: targetUserId,
        email,
        fullName: body.fullName,
        role: body.role,
        department: body.department,
        shift: body.shift,
      };
    });
  }

  @Patch(':id')
  async updateStaff(
    @CurrentUser() user: AuthUser,
    @Param('id') targetUserId: string,
    @Body()
    body: {
      fullName?: string;
      role?: string;
      department?: string;
      shift?: string;
    },
  ) {
    const validRoles = ['owner', 'manager', 'accountant', 'frontdesk', 'housekeeping'];
    if (body?.role && !validRoles.includes(body.role)) {
      throw new BadRequestException('Invalid role selected.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const targetStaff = (
        await c.query(
          `select pu.role, pu.department, pu.shift, u.full_name as "fullName"
           from property_users pu
           join users u on u.id = pu.user_id
           where pu.property_id = $1 and pu.user_id = $2`,
          [user.propertyId, targetUserId],
        )
      ).rows[0];

      if (!targetStaff) {
        throw new NotFoundException('Staff member not found in this property.');
      }

      if (
        user.role === 'manager' &&
        (['owner', 'manager', 'accountant'].includes(targetStaff.role) ||
          (body.role && ['owner', 'manager', 'accountant'].includes(body.role)))
      ) {
        throw new ForbiddenException(
          'General Managers can only edit Front Desk or Housekeeping roles and cannot promote staff to Owner, Accountant, or Manager.',
        );
      }

      if (user.id === targetUserId && body.role && body.role !== targetStaff.role) {
        throw new BadRequestException('You cannot change your own role.');
      }

      const nextName = body?.fullName?.trim() || targetStaff.fullName;
      const nextRole = body?.role || targetStaff.role;
      const nextDept = body?.department !== undefined ? body.department.trim() || 'Operations' : targetStaff.department;
      const nextShift = body?.shift !== undefined ? body.shift.trim() || 'General' : targetStaff.shift;

      await c.query(`update users set full_name = $1 where id = $2 and tenant_id = $3`, [
        nextName,
        targetUserId,
        user.tenantId,
      ]);
      await c.query(
        `update property_users set role = $1, department = $2, shift = $3 where property_id = $4 and user_id = $5`,
        [nextRole, nextDept, nextShift, user.propertyId, targetUserId],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.update',
        entity: 'user',
        entityId: targetUserId,
        meta: { fullName: nextName, role: nextRole, department: nextDept, shift: nextShift },
      });

      return {
        success: true,
        staff: {
          id: targetUserId,
          fullName: nextName,
          role: nextRole,
          department: nextDept,
          shift: nextShift,
        },
        message: `Updated staff profile for "${nextName}".`,
      };
    });
  }

  @Patch(':id/status')
  async toggleStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') targetUserId: string,
  ) {
    if (user.id === targetUserId) {
      throw new BadRequestException('You cannot deactivate your own account.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // Check target user's role in this property
      const targetStaff = (
        await c.query(
          `select pu.role, u.is_active as "isActive", u.full_name as "fullName"
           from property_users pu
           join users u on u.id = pu.user_id
           where pu.property_id = $1 and pu.user_id = $2`,
          [user.propertyId, targetUserId],
        )
      ).rows[0];

      if (!targetStaff) {
        throw new NotFoundException('Staff member not found in this property.');
      }

      // Role delegation protection:
      if (user.role === 'manager' && (targetStaff.role === 'owner' || targetStaff.role === 'manager' || targetStaff.role === 'accountant')) {
        throw new ForbiddenException(
          'General Managers cannot deactivate Property Owners, Accountants, or fellow Managers.',
        );
      }

      const newStatus = !targetStaff.isActive;
      await c.query(`update users set is_active = $1 where id = $2`, [newStatus, targetUserId]);

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: newStatus ? 'user.activate' : 'user.deactivate',
        entity: 'user',
        entityId: targetUserId,
        meta: { previousStatus: targetStaff.isActive, newStatus },
      });

      return { id: targetUserId, isActive: newStatus, fullName: targetStaff.fullName };
    });
  }

  @Delete(':id')
  async removeStaff(
    @CurrentUser() user: AuthUser,
    @Param('id') targetUserId: string,
  ) {
    if (user.id === targetUserId) {
      throw new BadRequestException('You cannot remove yourself from the property staff.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const targetStaff = (
        await c.query(
          `select pu.role, u.full_name as "fullName"
           from property_users pu
           join users u on u.id = pu.user_id
           where pu.property_id = $1 and pu.user_id = $2`,
          [user.propertyId, targetUserId],
        )
      ).rows[0];

      if (!targetStaff) {
        throw new NotFoundException('Staff member not found in this property.');
      }

      if (user.role === 'manager' && (targetStaff.role === 'owner' || targetStaff.role === 'manager' || targetStaff.role === 'accountant')) {
        throw new ForbiddenException(
          'General Managers cannot remove Property Owners, Accountants, or fellow Managers from the property.',
        );
      }

      await c.query(
        `delete from property_users where tenant_id = $1 and property_id = $2 and user_id = $3`,
        [user.tenantId, user.propertyId, targetUserId],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.unassign',
        entity: 'user',
        entityId: targetUserId,
        meta: { removedStaffRole: targetStaff.role, removedStaffName: targetStaff.fullName },
      });

      return { success: true, removedUserId: targetUserId };
    });
  }

  @Post('requests/:id/approve')
  async approveAccessRequest(
    @CurrentUser() user: AuthUser,
    @Param('id') requestId: string,
    @Body(new ZodPipe(approveStaffRequestSchema)) body: ApproveStaffRequestInput,
  ) {
    if (user.role === 'manager' && (body.role === 'owner' || body.role === 'manager' || body.role === 'accountant')) {
      throw new ForbiddenException(
        'General Managers can only approve requests as Front Desk or Housekeeping. Contact the Property Owner to approve Managers, Accountants, or Owners.',
      );
    }

    if (user.role !== 'owner' && user.role !== 'manager') {
      throw new ForbiddenException('You do not have authorization to approve staff access requests.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const reqRow = (
        await c.query(
          `select id, email, full_name as "fullName"
           from staff_access_requests
           where id = $1 and property_id = $2 and status = 'pending'`,
          [requestId, user.propertyId],
        )
      ).rows[0];

      if (!reqRow) {
        throw new NotFoundException('Pending staff access request not found.');
      }

      const {
        rows: [{ n }],
      } = await c.query(
        `select count(*)::int as n
         from property_users pu
         join users u on u.id = pu.user_id and u.tenant_id = pu.tenant_id
         where pu.property_id = $1 and u.is_active`,
        [user.propertyId],
      );
      await this.entitlements.assertWithinLimit(user.tenantId, user.propertyId, FEATURES.CORE_USERS, n);

      const email = String(reqRow.email).toLowerCase().trim();
      let targetUserId: string;
      const existingUser = (
        await c.query(`select id from users where tenant_id = $1 and lower(trim(email)) = $2`, [
          user.tenantId,
          email,
        ])
      ).rows[0];

      if (existingUser) {
        targetUserId = existingUser.id;
        await c.query(`update users set full_name = $1, is_active = true where id = $2`, [
          reqRow.fullName,
          targetUserId,
        ]);
      } else {
        const randomHash = await hash(randomBytes(24).toString('hex'), 10);
        const inserted = (
          await c.query(
            `insert into users (tenant_id, email, password_hash, full_name, role)
             values ($1, $2, $3, $4, $5)
             returning id`,
            [user.tenantId, email, randomHash, reqRow.fullName, body.role],
          )
        ).rows[0];
        targetUserId = inserted.id;
      }

      await c.query(
        `insert into property_users (tenant_id, property_id, user_id, role, department, shift, invited_by)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (tenant_id, property_id, user_id)
         do update set role = excluded.role, department = excluded.department, shift = excluded.shift`,
        [
          user.tenantId,
          user.propertyId,
          targetUserId,
          body.role,
          body.department || 'Front Office',
          body.shift || 'General',
          user.id,
        ],
      );

      await c.query(
        `update staff_access_requests
         set status = 'approved', assigned_role = $2, reviewed_by = $3, reviewed_at = now()
         where id = $1`,
        [requestId, body.role, user.id],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.request_approve',
        entity: 'staff_access_request',
        entityId: requestId,
        meta: { email, role: body.role, department: body.department, shift: body.shift },
      });

      return {
        success: true,
        message: `Approved ${reqRow.fullName} (${email}) as ${body.role.toUpperCase()}. They can now sign in with Google 1-Click.`,
      };
    });
  }

  @Post('requests/:id/reject')
  async rejectAccessRequest(@CurrentUser() user: AuthUser, @Param('id') requestId: string) {
    if (user.role !== 'owner' && user.role !== 'manager') {
      throw new ForbiddenException('You do not have authorization to reject staff access requests.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `update staff_access_requests
         set status = 'rejected', reviewed_by = $3, reviewed_at = now()
         where id = $1 and property_id = $2 and status = 'pending'
         returning full_name as "fullName", email`,
        [requestId, user.propertyId, user.id],
      );
      if (res.rowCount === 0) {
        throw new NotFoundException('Pending staff access request not found.');
      }
      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.request_reject',
        entity: 'staff_access_request',
        entityId: requestId,
        meta: { email: res.rows[0].email },
      });
      return { success: true, message: `Rejected access request from ${res.rows[0].fullName}.` };
    });
  }
}
