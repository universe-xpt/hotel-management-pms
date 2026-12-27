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
  ROLES,
  STAFF_ROLE_PRESETS,
  approveStaffRequestSchema,
  createStaffSchema,
  hasAnyRole,
  normalizeRolesList,
  type Role,
} from '@erp/shared';
import { clearMembershipCache } from '../auth/jwt-auth.guard';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { MANAGER_DELEGATABLE_ROLES, canAssignRole } from '../common/permissions';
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
      const hasRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
          )
        ).rowCount,
      );

      const { rows } = await c.query(
        `select u.id, u.email, u.full_name as "fullName", pu.role,
                ${hasRolesCol ? 'pu.roles,' : ''}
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
             when 'night_auditor' then 4
             when 'frontdesk' then 5
             when 'fb_captain' then 6
             when 'kitchen' then 7
             when 'storekeeper' then 8
             when 'banquet_sales' then 9
             when 'housekeeping' then 10
             when 'maintenance' then 11
             else 12
           end,
           u.full_name asc`,
        [user.propertyId],
      );

      const staffRows = rows.map((r: any) => {
        const normalized = normalizeRolesList(r.role, r.roles);
        return { ...r, role: normalized[0], roles: normalized };
      });

      // Caller permissions and allowed delegation roles
      const callerRoles = user.roles ?? [user.role];
      const allowedRoles = hasAnyRole(callerRoles, ['owner'])
        ? [...ROLES]
        : hasAnyRole(callerRoles, ['manager'])
        ? [...MANAGER_DELEGATABLE_ROLES]
        : [];

      // Hierarchy Breakdown (multi-role staff appear under every department they hold)
      const hierarchy = {
        owners: staffRows.filter((r) => r.roles.includes('owner')),
        managers: staffRows.filter((r) => r.roles.includes('manager')),
        accountants: staffRows.filter((r) => r.roles.includes('accountant')),
        nightAuditors: staffRows.filter((r) => r.roles.includes('night_auditor')),
        frontdesk: staffRows.filter((r) => r.roles.includes('frontdesk')),
        fbCaptains: staffRows.filter((r) => r.roles.includes('fb_captain')),
        kitchen: staffRows.filter((r) => r.roles.includes('kitchen')),
        storekeepers: staffRows.filter((r) => r.roles.includes('storekeeper')),
        banquetSales: staffRows.filter((r) => r.roles.includes('banquet_sales')),
        housekeeping: staffRows.filter((r) => r.roles.includes('housekeeping')),
        maintenance: staffRows.filter((r) => r.roles.includes('maintenance')),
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
        staff: staffRows,
        pendingRequests,
        hierarchy,
        callerRole: user.role,
        callerRoles,
        allowedRoles,
        presets: STAFF_ROLE_PRESETS,
        summary: {
          total: staffRows.length,
          active: staffRows.filter((r) => r.isActive).length,
          inactive: staffRows.filter((r) => !r.isActive).length,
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
    const targetRoles = normalizeRolesList(body.role, body.roles);
    if (!canAssignRole(user.roles ?? [user.role], targetRoles)) {
      throw new ForbiddenException(
        'Only Property Owners can appoint Owners, General Managers, or Accountants. General Managers may appoint operational department staff.',
      );
    }

    const email = body.email.toLowerCase().trim();
    const rawPassword = body.password || randomBytes(24).toString('hex');
    const passwordHash = await hash(rawPassword, 10);

    const created = await this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const hasRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
          )
        ).rowCount,
      );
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
        await c.query(`update users set full_name = $1, is_active = true where id = $2`, [
          body.fullName.trim(),
          targetUserId,
        ]);
      } else {
        const { rows } = await c.query(
          `insert into users (tenant_id, email, password_hash, full_name, role)
           values ($1, $2, $3, $4, $5)
           returning id`,
          [user.tenantId, email, passwordHash, body.fullName.trim(), targetRoles[0]],
        );
        targetUserId = rows[0].id;
      }

      // 4. Attach to current property with primary role, full roles[], department, shift, and invited_by
      if (hasRolesCol) {
        await c.query(
          `insert into property_users (tenant_id, property_id, user_id, role, roles, department, shift, invited_by)
           values ($1, $2, $3, $4, $5::text[], $6, $7, $8)
           on conflict (tenant_id, property_id, user_id)
           do update set role = excluded.role, roles = excluded.roles, department = excluded.department, shift = excluded.shift`,
          [
            user.tenantId,
            user.propertyId,
            targetUserId,
            targetRoles[0],
            targetRoles,
            body.department || 'Front Office',
            body.shift || 'General',
            user.id,
          ],
        );
      } else {
        await c.query(
          `insert into property_users (tenant_id, property_id, user_id, role, department, shift, invited_by)
           values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (tenant_id, property_id, user_id)
           do update set role = excluded.role, department = excluded.department, shift = excluded.shift`,
          [
            user.tenantId,
            user.propertyId,
            targetUserId,
            targetRoles[0],
            body.department || 'Front Office',
            body.shift || 'General',
            user.id,
          ],
        );
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.provision',
        entity: 'user',
        entityId: targetUserId,
        meta: {
          role: targetRoles[0],
          roles: targetRoles,
          department: body.department,
          shift: body.shift,
          delegatedByUserId: user.id,
        },
      });

      return {
        id: targetUserId,
        email,
        fullName: body.fullName,
        role: targetRoles[0],
        roles: targetRoles,
        department: body.department,
        shift: body.shift,
      };
    });
    clearMembershipCache(created.id);
    return created;
  }

  @Patch(':id')
  async updateStaff(
    @CurrentUser() user: AuthUser,
    @Param('id') targetUserId: string,
    @Body()
    body: {
      fullName?: string;
      role?: string;
      roles?: string[];
      department?: string;
      shift?: string;
    },
  ) {
    const validRoles = ROLES as readonly string[];
    if (body?.role && !validRoles.includes(body.role)) {
      throw new BadRequestException('Invalid role selected.');
    }
    if (Array.isArray(body?.roles) && (body.roles.length === 0 || body.roles.some((r) => !validRoles.includes(r)))) {
      throw new BadRequestException('Select at least one valid operational role.');
    }

    const res = await this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const hasRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
          )
        ).rowCount,
      );
      const targetStaff = (
        await c.query(
          `select pu.role, ${hasRolesCol ? 'pu.roles,' : ''} pu.department, pu.shift, u.full_name as "fullName"
           from property_users pu
           join users u on u.id = pu.user_id
           where pu.property_id = $1 and pu.user_id = $2`,
          [user.propertyId, targetUserId],
        )
      ).rows[0];

      if (!targetStaff) {
        throw new NotFoundException('Staff member not found in this property.');
      }

      const existingRoles = normalizeRolesList(targetStaff.role, targetStaff.roles);
      const nextRoles: Role[] =
        Array.isArray(body?.roles) && body.roles.length > 0
          ? normalizeRolesList(body.role ?? body.roles[0], body.roles)
          : body?.role
          ? normalizeRolesList(body.role, [body.role])
          : existingRoles;

      if (
        !canAssignRole(user.roles ?? [user.role], existingRoles) ||
        !canAssignRole(user.roles ?? [user.role], nextRoles)
      ) {
        throw new ForbiddenException(
          'Only Property Owners can edit or promote Owner, Manager, or Accountant accounts.',
        );
      }

      const rolesChanged =
        nextRoles.length !== existingRoles.length ||
        nextRoles.some((r, idx) => r !== existingRoles[idx]);
      if (user.id === targetUserId && rolesChanged) {
        throw new BadRequestException('You cannot change your own roles.');
      }

      const nextName = body?.fullName?.trim() || targetStaff.fullName;
      const nextRole = nextRoles[0];
      const nextDept = body?.department !== undefined ? body.department.trim() || 'Operations' : targetStaff.department;
      const nextShift = body?.shift !== undefined ? body.shift.trim() || 'General' : targetStaff.shift;

      await c.query(`update users set full_name = $1 where id = $2 and tenant_id = $3`, [
        nextName,
        targetUserId,
        user.tenantId,
      ]);
      if (hasRolesCol) {
        await c.query(
          `update property_users set role = $1, roles = $2::text[], department = $3, shift = $4 where property_id = $5 and user_id = $6`,
          [nextRole, nextRoles, nextDept, nextShift, user.propertyId, targetUserId],
        );
      } else {
        await c.query(
          `update property_users set role = $1, department = $2, shift = $3 where property_id = $4 and user_id = $5`,
          [nextRole, nextDept, nextShift, user.propertyId, targetUserId],
        );
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.update',
        entity: 'user',
        entityId: targetUserId,
        meta: { fullName: nextName, role: nextRole, roles: nextRoles, department: nextDept, shift: nextShift },
      });

      return {
        success: true,
        staff: {
          id: targetUserId,
          fullName: nextName,
          role: nextRole,
          roles: nextRoles,
          department: nextDept,
          shift: nextShift,
        },
        message: `Updated staff profile for "${nextName}".`,
      };
    });
    clearMembershipCache(targetUserId);
    return res;
  }

  @Patch(':id/status')
  async toggleStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') targetUserId: string,
  ) {
    if (user.id === targetUserId) {
      throw new BadRequestException('You cannot deactivate your own account.');
    }

    const res = await this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const hasRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
          )
        ).rowCount,
      );
      const targetStaff = (
        await c.query(
          `select pu.role, ${hasRolesCol ? 'pu.roles,' : ''} u.is_active as "isActive", u.full_name as "fullName"
           from property_users pu
           join users u on u.id = pu.user_id
           where pu.property_id = $1 and pu.user_id = $2`,
          [user.propertyId, targetUserId],
        )
      ).rows[0];

      if (!targetStaff) {
        throw new NotFoundException('Staff member not found in this property.');
      }

      const targetRoles = normalizeRolesList(targetStaff.role, targetStaff.roles);
      if (!canAssignRole(user.roles ?? [user.role], targetRoles)) {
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
    clearMembershipCache(targetUserId);
    return res;
  }

  @Delete(':id')
  async removeStaff(
    @CurrentUser() user: AuthUser,
    @Param('id') targetUserId: string,
  ) {
    if (user.id === targetUserId) {
      throw new BadRequestException('You cannot remove yourself from the property staff.');
    }

    const res = await this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const hasRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
          )
        ).rowCount,
      );
      const targetStaff = (
        await c.query(
          `select pu.role, ${hasRolesCol ? 'pu.roles,' : ''} u.full_name as "fullName"
           from property_users pu
           join users u on u.id = pu.user_id
           where pu.property_id = $1 and pu.user_id = $2`,
          [user.propertyId, targetUserId],
        )
      ).rows[0];

      if (!targetStaff) {
        throw new NotFoundException('Staff member not found in this property.');
      }

      const targetRoles = normalizeRolesList(targetStaff.role, targetStaff.roles);
      if (!canAssignRole(user.roles ?? [user.role], targetRoles)) {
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
        meta: { removedStaffRole: targetStaff.role, removedStaffRoles: targetRoles, removedStaffName: targetStaff.fullName },
      });

      return { success: true, removedUserId: targetUserId };
    });
    clearMembershipCache(targetUserId);
    return res;
  }

  @Post('requests/:id/approve')
  async approveAccessRequest(
    @CurrentUser() user: AuthUser,
    @Param('id') requestId: string,
    @Body(new ZodPipe(approveStaffRequestSchema)) body: ApproveStaffRequestInput,
  ) {
    const approvedRoles = normalizeRolesList(body.role, body.roles);
    if (!canAssignRole(user.roles ?? [user.role], approvedRoles)) {
      throw new ForbiddenException(
        'Only Property Owners can approve requests as Owner, Manager, or Accountant. General Managers may approve departmental staff.',
      );
    }

    const res = await this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const hasRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
          )
        ).rowCount,
      );
      const hasReqRolesCol = Boolean(
        (
          await c.query(
            `select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'staff_access_requests' and column_name = 'assigned_roles' limit 1`,
          )
        ).rowCount,
      );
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
            [user.tenantId, email, randomHash, reqRow.fullName, approvedRoles[0]],
          )
        ).rows[0];
        targetUserId = inserted.id;
      }

      if (hasRolesCol) {
        await c.query(
          `insert into property_users (tenant_id, property_id, user_id, role, roles, department, shift, invited_by)
           values ($1, $2, $3, $4, $5::text[], $6, $7, $8)
           on conflict (tenant_id, property_id, user_id)
           do update set role = excluded.role, roles = excluded.roles, department = excluded.department, shift = excluded.shift`,
          [
            user.tenantId,
            user.propertyId,
            targetUserId,
            approvedRoles[0],
            approvedRoles,
            body.department || 'Front Office',
            body.shift || 'General',
            user.id,
          ],
        );
      } else {
        await c.query(
          `insert into property_users (tenant_id, property_id, user_id, role, department, shift, invited_by)
           values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (tenant_id, property_id, user_id)
           do update set role = excluded.role, department = excluded.department, shift = excluded.shift`,
          [
            user.tenantId,
            user.propertyId,
            targetUserId,
            approvedRoles[0],
            body.department || 'Front Office',
            body.shift || 'General',
            user.id,
          ],
        );
      }

      if (hasReqRolesCol) {
        await c.query(
          `update staff_access_requests
           set status = 'approved', assigned_role = $2, assigned_roles = $3::text[], reviewed_by = $4, reviewed_at = now()
           where id = $1`,
          [requestId, approvedRoles[0], approvedRoles, user.id],
        );
      } else {
        await c.query(
          `update staff_access_requests
           set status = 'approved', assigned_role = $2, reviewed_by = $3, reviewed_at = now()
           where id = $1`,
          [requestId, approvedRoles[0], user.id],
        );
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'user.request_approve',
        entity: 'staff_access_request',
        entityId: requestId,
        meta: { email, role: approvedRoles[0], roles: approvedRoles, department: body.department, shift: body.shift },
      });

      return {
        success: true,
        userId: targetUserId,
        message: `Approved ${reqRow.fullName} (${email}) with ${approvedRoles.length} role(s). They can now sign in with Google 1-Click.`,
      };
    });
    clearMembershipCache(res.userId);
    return res;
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
