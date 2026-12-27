import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomInt } from 'node:crypto';
import { compare, hash, hashSync } from 'bcryptjs';
import { normalizeRolesList, type MeDto, type Role } from '@erp/shared';
import type { UpdateOwnProfileInput } from '@erp/shared';
import type { RequestEmailChangeInput } from '@erp/shared';
import type { ActivateAccountInput, ChangePasswordInput, RequestPasswordResetInput, ResendActivationInput, ResetPasswordInput } from '@erp/shared';
import { DbService } from '../db/db.service';
import { AuditService } from '../audit/audit.service';
import { env } from '../config';
import { createEmailChangeToken, emailVerificationUrl, hashEmailChangeToken } from './email-verification';
import { verifyGoogleIdToken } from './google-token';
import { accountActivationUrl, isEmailConfigured, sendTransactionalEmail } from './mailer';

// Compared against when the account is unknown, so response time does not reveal whether it exists.
const DUMMY_HASH = hashSync('not-a-real-password', 10);

interface ResolvedWorkspace {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  userId: string;
  email: string;
  fullName: string;
  passwordHash: string;
  authVersion: number;
  propertyId: string;
  propertyName: string;
  isDefault: boolean;
  role: Role;
  roles: Role[];
}

@Injectable()
export class AuthService {
  constructor(private readonly db: DbService, private readonly jwt: JwtService, private readonly audit: AuditService) {}

  private async hasRolesArrayColumn(): Promise<boolean> {
    try {
      const res = await this.db.query(
        `select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
      );
      return Number(res.rowCount ?? 0) > 0;
    } catch {
      return false;
    }
  }

  private async resolveIdentitiesByEmail(email: string, optionalTenantSlug?: string): Promise<ResolvedWorkspace[]> {
    const cleanEmail = email.toLowerCase().trim();
    const cleanSlug = optionalTenantSlug?.toLowerCase().trim() || undefined;

    const hasResolverFn = (
      await this.db.query(`select to_regprocedure('public.resolve_login_identities(text)') is not null as ok`)
    ).rows[0]?.ok;

    if (hasResolverFn) {
      const { rows } = await this.db.query(
        `select * from resolve_login_identities($1)`,
        [cleanEmail],
      );
      const mapped: ResolvedWorkspace[] = rows.map((r: any) => {
        const normalized = normalizeRolesList(r.role, r.roles);
        return {
          tenantId: r.tenant_id,
          tenantSlug: r.tenant_slug,
          tenantName: r.tenant_name,
          userId: r.user_id,
          email: r.email,
          fullName: r.full_name,
          passwordHash: r.password_hash,
          authVersion: r.auth_version,
          propertyId: r.property_id,
          propertyName: r.property_name,
          isDefault: Boolean(r.is_default),
          role: normalized[0],
          roles: normalized,
        };
      });
      return cleanSlug ? mapped.filter((r) => String(r.tenantSlug).toLowerCase() === cleanSlug) : mapped;
    }

    const hasRolesCol = await this.hasRolesArrayColumn();
    const tenantsRes = cleanSlug
      ? await this.db.query(`select id, slug, name from tenants where slug = $1 and status = 'active'`, [cleanSlug])
      : await this.db.query(`select id, slug, name from tenants where status = 'active' order by created_at asc`);

    const results: ResolvedWorkspace[] = [];
    for (const t of tenantsRes.rows) {
      const rows = await this.db.withTenant(t.id, null, async (c) => (
        await c.query(
          `select u.id as "userId", u.email, u.full_name as "fullName", u.password_hash as "passwordHash",
                  u.auth_version as "authVersion", pu.role, ${hasRolesCol ? 'pu.roles,' : ''} p.id as "propertyId", p.name as "propertyName",
                  p.is_default as "isDefault"
           from users u
           join property_users pu on pu.tenant_id = u.tenant_id and pu.user_id = u.id
           join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
           where lower(trim(u.email)) = $1 and u.is_active and p.status = 'active'
           order by p.is_default desc, p.created_at asc`,
          [cleanEmail],
        )
      ).rows);

      for (const r of rows) {
        const normalized = normalizeRolesList(r.role, r.roles);
        results.push({
          tenantId: t.id,
          tenantSlug: t.slug,
          tenantName: t.name,
          userId: r.userId,
          email: r.email,
          fullName: r.fullName,
          passwordHash: r.passwordHash,
          authVersion: r.authVersion,
          propertyId: r.propertyId,
          propertyName: r.propertyName,
          isDefault: Boolean(r.isDefault),
          role: normalized[0],
          roles: normalized,
        });
      }
    }
    return results;
  }

  private async issueLoginOrSelection(workspaces: ResolvedWorkspace[], loginMethod: string) {
    // Deduplicate by (tenantId, propertyId)
    const seen = new Set<string>();
    const unique: ResolvedWorkspace[] = [];
    for (const w of workspaces) {
      const key = `${w.tenantId}:${w.propertyId}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(w);
      }
    }

    if (unique.length === 1) {
      const chosen = unique[0];
      await this.db.withTenant(chosen.tenantId, chosen.propertyId, async (c) => {
        await this.audit.log(c, {
          tenantId: chosen.tenantId,
          userId: chosen.userId,
          action: loginMethod,
          entity: 'user',
          entityId: chosen.userId,
          meta: { propertyId: chosen.propertyId, email: chosen.email },
        }).catch(() => undefined);
      });
      return {
        token: await this.issueToken(chosen.userId, chosen.tenantId, chosen.propertyId, chosen.authVersion),
        tenantSlug: chosen.tenantSlug,
        email: chosen.email,
        fullName: chosen.fullName,
        role: chosen.role,
        roles: chosen.roles,
      };
    }

    const selectionToken = await this.jwt.signAsync(
      {
        purpose: 'workspace_select',
        email: unique[0].email,
        options: unique.map((w) => ({ tid: w.tenantId, pid: w.propertyId, uid: w.userId })),
      },
      { expiresIn: '10m' },
    );

    return {
      requiresHotelSelection: true,
      selectionToken,
      email: unique[0].email,
      fullName: unique[0].fullName,
      hotels: unique.map((w) => ({
        tenantId: w.tenantId,
        tenantSlug: w.tenantSlug,
        tenantName: w.tenantName,
        propertyId: w.propertyId,
        propertyName: w.propertyName,
        role: w.role,
        roles: w.roles,
      })),
    };
  }

  async login(email: string, password: string, optionalTenantSlug?: string) {
    const fail = () => new UnauthorizedException({ code: 'BAD_CREDENTIALS', message: 'Check your email and password' });
    const candidates = await this.resolveIdentitiesByEmail(email, optionalTenantSlug);

    if (candidates.length === 0) {
      await compare(password, DUMMY_HASH);
      throw fail();
    }

    // Verify password once per unique (tenantId, userId)
    const verifiedUserKeys = new Set<string>();
    const checkedUsers = new Set<string>();
    for (const c of candidates) {
      const uKey = `${c.tenantId}:${c.userId}`;
      if (checkedUsers.has(uKey)) continue;
      checkedUsers.add(uKey);
      if (await compare(password, c.passwordHash)) {
        verifiedUserKeys.add(uKey);
      }
    }

    const matched = candidates.filter((c) => verifiedUserKeys.has(`${c.tenantId}:${c.userId}`));
    if (matched.length === 0) throw fail();

    return this.issueLoginOrSelection(matched, 'user.login_password');
  }

  async selectWorkspace(selectionToken: string, tenantId: string, propertyId: string) {
    let payload: { purpose?: string; email?: string; options?: { tid: string; pid: string; uid: string }[] };
    try {
      payload = await this.jwt.verifyAsync(selectionToken);
    } catch {
      throw new UnauthorizedException({ code: 'SELECTION_EXPIRED', message: 'Hotel selection expired. Please sign in again.' });
    }
    if (payload.purpose !== 'workspace_select' || !Array.isArray(payload.options)) {
      throw new UnauthorizedException({ code: 'INVALID_SELECTION', message: 'Invalid hotel selection session.' });
    }

    const allowed = payload.options.find((o) => o.tid === tenantId && o.pid === propertyId);
    if (!allowed) {
      throw new UnauthorizedException({ code: 'WORKSPACE_NOT_ALLOWED', message: 'You do not have access to that hotel.' });
    }

    const hasRolesCol = await this.hasRolesArrayColumn();
    const verified = await this.db.withTenant(tenantId, propertyId, async (c) => (
      await c.query(
        `select u.id, u.email, u.full_name as "fullName", u.auth_version as "authVersion", t.slug as "tenantSlug", pu.role${hasRolesCol ? ', pu.roles' : ''}
         from property_users pu
         join users u on u.tenant_id = pu.tenant_id and u.id = pu.user_id
         join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         join tenants t on t.id = pu.tenant_id
         where pu.user_id = $1 and pu.property_id = $2 and u.is_active and p.status = 'active' and t.status = 'active'`,
        [allowed.uid, propertyId],
      )
    ).rows[0]);

    if (!verified) {
      throw new UnauthorizedException({ code: 'PROPERTY_ACCESS_DENIED', message: 'Access to that hotel is inactive or revoked.' });
    }

    const verifiedRoles = normalizeRolesList(verified.role, verified.roles);
    return {
      token: await this.issueToken(verified.id, tenantId, propertyId, verified.authVersion),
      tenantSlug: verified.tenantSlug,
      email: verified.email,
      fullName: verified.fullName,
      role: verifiedRoles[0],
      roles: verifiedRoles,
    };
  }

  async switchWorkspace(user: { id: string; tenantId: string; propertyId: string }, targetTenantId: string, targetPropertyId: string) {
    const callerEmail = await this.db.withTenant(user.tenantId, user.propertyId, async (c) => (
      await c.query(`select email from users where id = $1 and is_active`, [user.id])
    ).rows[0]?.email);
    if (!callerEmail) {
      throw new UnauthorizedException({ code: 'BAD_TOKEN', message: 'Your session has expired. Sign in again.' });
    }

    const workspaces = await this.resolveIdentitiesByEmail(callerEmail);
    const chosen = workspaces.find((w) => w.tenantId === targetTenantId && w.propertyId === targetPropertyId);
    if (!chosen) {
      throw new UnauthorizedException({ code: 'PROPERTY_ACCESS_DENIED', message: 'You do not have access to that hotel.' });
    }

    return {
      token: await this.issueToken(chosen.userId, chosen.tenantId, chosen.propertyId, chosen.authVersion),
      tenantSlug: chosen.tenantSlug,
      email: chosen.email,
      fullName: chosen.fullName,
      role: chosen.role,
      roles: chosen.roles,
    };
  }

  async selectProperty(userId: string, tenantId: string, propertyId: string) {
    const hasRolesCol = await this.hasRolesArrayColumn();
    const member = await this.db.withTenant(tenantId, propertyId, async (c) => (
      await c.query(
        `select pu.role, ${hasRolesCol ? 'pu.roles,' : ''} u.auth_version, t.slug as "tenantSlug"
         from property_users pu
         join users u on u.tenant_id = pu.tenant_id and u.id = pu.user_id
         join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         join tenants t on t.id = pu.tenant_id
         where pu.user_id = $1 and pu.property_id = $2 and u.is_active and p.status = 'active'`,
        [userId, propertyId],
      )
    ).rows[0]);
    if (!member) throw new UnauthorizedException({ code: 'PROPERTY_ACCESS_DENIED', message: 'You do not have access to that property' });
    const memberRoles = normalizeRolesList(member.role, member.roles);
    return {
      token: await this.issueToken(userId, tenantId, propertyId, member.auth_version),
      tenantSlug: member.tenantSlug,
      role: memberRoles[0],
      roles: memberRoles,
    };
  }

  async me(userId: string, tenantId: string, propertyId: string): Promise<MeDto> {
    const hasRolesCol = await this.hasRolesArrayColumn();
    return this.db.withTenant(tenantId, propertyId, async (c) => {
      const row = (await c.query(
        `select u.id, u.email, u.full_name, u.phone, pu.role, ${hasRolesCol ? 'pu.roles,' : ''} t.id as tid, t.slug, t.name, t.vertical, t.currency,
                p.id as property_id, p.name as property_name, p.timezone as property_timezone, p.currency as property_currency,
                coalesce(p.default_check_in_time, '12:00') as default_check_in_time,
                coalesce(p.default_check_out_time, '11:00') as default_check_out_time,
                p.tagline as property_tagline,
                p.contact_phone as property_contact_phone
         from users u
         join tenants t on t.id = u.tenant_id
         join property_users pu on pu.tenant_id = u.tenant_id and pu.user_id = u.id and pu.property_id = $2
         join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         where u.id = $1 and u.is_active`,
        [userId, propertyId],
      )).rows[0];
      if (!row) throw new UnauthorizedException({ code: 'BAD_TOKEN', message: 'Your session has expired. Sign in again' });

      const properties = (await c.query(
        `select p.id, p.name, pu.role${hasRolesCol ? ', pu.roles' : ''}
         from property_users pu join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         where pu.user_id = $1 and p.status = 'active' order by p.is_default desc, p.name`,
        [userId],
      )).rows.map((pRow: any) => {
        const pRoles = normalizeRolesList(pRow.role, pRow.roles);
        return { id: pRow.id, name: pRow.name, role: pRoles[0], roles: pRoles };
      });

      const allWorkspaces = await this.resolveIdentitiesByEmail(row.email);
      const seenWs = new Set<string>();
      const workspaces = allWorkspaces
        .filter((w) => {
          const k = `${w.tenantId}:${w.propertyId}`;
          if (seenWs.has(k)) return false;
          seenWs.add(k);
          return true;
        })
        .map((w) => ({
          tenantId: w.tenantId,
          tenantSlug: w.tenantSlug,
          tenantName: w.tenantName,
          propertyId: w.propertyId,
          propertyName: w.propertyName,
          role: w.role,
          roles: w.roles,
        }));

      const activeRoles = normalizeRolesList(row.role, row.roles);
      return {
        id: row.id, email: row.email, fullName: row.full_name, phone: row.phone, role: activeRoles[0], roles: activeRoles,
        tenant: { id: row.tid, slug: row.slug, name: row.name, vertical: row.vertical, currency: row.currency },
        property: {
          id: row.property_id,
          name: row.property_name,
          timezone: row.property_timezone,
          currency: row.property_currency,
          defaultCheckInTime: row.default_check_in_time,
          defaultCheckOutTime: row.default_check_out_time,
          tagline: row.property_tagline,
          contactPhone: row.property_contact_phone,
        },
        properties,
        workspaces,
      };
    });
  }

  async updateOwnProfile(userId: string, tenantId: string, propertyId: string, profile: UpdateOwnProfileInput) {
    return this.db.withTenant(tenantId, propertyId, async (c) => {
      const result = await c.query(
        `update users set full_name = $3, phone = $4
         where id = $1 and tenant_id = $2 and is_active
         returning id, email, full_name as "fullName", phone`,
        [userId, tenantId, profile.fullName, profile.phone ?? null],
      );
      const row = result.rows[0];
      if (!row) throw new UnauthorizedException({ code: 'BAD_TOKEN', message: 'Your session has expired. Sign in again' });
      await this.audit.log(c, {
        tenantId,
        userId,
        action: 'user.profile.update',
        entity: 'user',
        entityId: userId,
        meta: { fields: ['fullName', 'phone'] },
      });
      return row;
    });
  }

  async requestEmailChange(userId: string, tenantId: string, propertyId: string, input: RequestEmailChangeInput) {
    if (!isEmailConfigured()) {
      throw new ServiceUnavailableException({ code: 'EMAIL_NOT_CONFIGURED', message: 'Email verification is not configured. Set BREVO_API_KEY (or RESEND_API_KEY) and EMAIL_FROM on the API, then try again.' });
    }

    const { token, tokenHash } = createEmailChangeToken();
    const account = await this.db.withTenant(tenantId, propertyId, async (c) => {
      const user = (await c.query(
        `select email, password_hash, full_name from users where tenant_id = $1 and id = $2 and is_active`,
        [tenantId, userId],
      )).rows[0];
      if (!user || !(await compare(input.currentPassword, user.password_hash))) {
        throw new UnauthorizedException({ code: 'CURRENT_PASSWORD_INVALID', message: 'Your current password is incorrect.' });
      }
      if (user.email.toLowerCase() === input.newEmail) {
        throw new BadRequestException({ code: 'EMAIL_UNCHANGED', message: 'Enter a different email address.' });
      }

      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`${tenantId}:${input.newEmail}`]);
      const existing = (await c.query(
        `select 1 from users where tenant_id = $1 and lower(email) = $2 and id <> $3 limit 1`,
        [tenantId, input.newEmail, userId],
      )).rowCount;
      if (existing) throw new ConflictException({ code: 'EMAIL_IN_USE', message: 'That email is already used by another account in this hotel.' });

      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`email-change-user:${tenantId}:${userId}`]);
      await c.query(`delete from user_email_change_tokens where tenant_id = $1 and user_id = $2`, [tenantId, userId]);
      await c.query(
        `insert into user_email_change_tokens (token_hash, tenant_id, user_id, new_email, expires_at)
         values ($1, $2, $3, $4, now() + interval '30 minutes')`,
        [tokenHash, tenantId, userId, input.newEmail],
      );
      await this.audit.log(c, {
        tenantId,
        userId,
        action: 'user.email.change_requested',
        entity: 'user',
        entityId: userId,
        meta: { field: 'email' },
      });
      return { fullName: user.full_name };
    });

    try {
      await sendTransactionalEmail({
        to: input.newEmail,
        toName: account.fullName,
        subject: 'Verify your new hotel account email',
        html: `<p>Hello ${escapeHtml(account.fullName)},</p><p>Confirm this address to use it to sign in to your hotel account. This link expires in 30 minutes.</p><p><a href="${escapeHtml(emailVerificationUrl(env.appBaseUrl, token))}">Verify email address</a></p><p>If you did not request this change, you can ignore this email. Your sign-in email will remain unchanged.</p>`,
      });
    } catch (err) {
      console.error('[AuthService] Failed to dispatch email verification:', err);
      await this.db.query(`delete from user_email_change_tokens where token_hash = $1`, [tokenHash]).catch(() => undefined);
      throw new ServiceUnavailableException({ code: 'EMAIL_DELIVERY_FAILED', message: 'We could not send the verification email. Check the email service configuration and try again.' });
    }

    return { message: `Verification link sent to ${input.newEmail}. Your sign-in email changes only after you verify it.` };
  }

  async verifyEmailChange(token: string) {
    const tokenHash = hashEmailChangeToken(token);
    const challenge = (await this.db.query<{
      tenant_id: string; user_id: string; new_email: string;
    }>(`select tenant_id, user_id, new_email from user_email_change_tokens where token_hash = $1`, [tokenHash])).rows[0];
    if (!challenge) throw invalidEmailToken();

    return this.db.withTenant(challenge.tenant_id, null, async (c) => {
      const current = (await c.query(
        `select new_email, expires_at, consumed_at from user_email_change_tokens where token_hash = $1 for update`,
        [tokenHash],
      )).rows[0];
      if (!current || current.consumed_at || new Date(current.expires_at).getTime() <= Date.now()) throw invalidEmailToken();

      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`${challenge.tenant_id}:${current.new_email}`]);
      const conflict = (await c.query(
        `select 1 from users where tenant_id = $1 and lower(email) = lower($2) and id <> $3 limit 1`,
        [challenge.tenant_id, current.new_email, challenge.user_id],
      )).rowCount;
      if (conflict) throw new ConflictException({ code: 'EMAIL_IN_USE', message: 'That email is now used by another account. Request a new verification link.' });

      const propertyId = (await c.query(
        `select pu.property_id from property_users pu join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         where pu.tenant_id = $1 and pu.user_id = $2 and p.status = 'active'
         order by p.is_default desc, p.created_at asc limit 1`,
        [challenge.tenant_id, challenge.user_id],
      )).rows[0]?.property_id;
      if (!propertyId) throw invalidEmailToken();

      const updated = await c.query(
        `update users set email = lower($3) where tenant_id = $1 and id = $2 and is_active returning id`,
        [challenge.tenant_id, challenge.user_id, current.new_email],
      );
      if (!updated.rowCount) throw invalidEmailToken();
      await c.query(`update user_email_change_tokens set consumed_at = now() where token_hash = $1`, [tokenHash]);
      await c.query(`delete from user_email_change_tokens where tenant_id = $1 and user_id = $2 and token_hash <> $3`, [challenge.tenant_id, challenge.user_id, tokenHash]);
      await this.audit.log(c, {
        tenantId: challenge.tenant_id,
        userId: challenge.user_id,
        action: 'user.email.verify',
        entity: 'user',
        entityId: challenge.user_id,
        meta: { field: 'email', propertyId },
      });
      return { message: 'Email address verified. You can now sign in with your new email address.' };
    });
  }

  async changeOwnPassword(userId: string, tenantId: string, propertyId: string, input: ChangePasswordInput) {
    return this.db.withTenant(tenantId, propertyId, async (c) => {
      const user = (await c.query(
        `select password_hash from users where tenant_id = $1 and id = $2 and is_active for update`,
        [tenantId, userId],
      )).rows[0];
      if (!user || !(await compare(input.currentPassword, user.password_hash))) {
        throw new UnauthorizedException({ code: 'CURRENT_PASSWORD_INVALID', message: 'Your current password is incorrect.' });
      }
      if (await compare(input.newPassword, user.password_hash)) {
        throw new BadRequestException({ code: 'PASSWORD_UNCHANGED', message: 'Choose a password you have not used for this account.' });
      }
      const passwordHash = await hash(input.newPassword, 12);
      await c.query(
        `update users set password_hash = $3, auth_version = auth_version + 1 where tenant_id = $1 and id = $2`,
        [tenantId, userId, passwordHash],
      );
      await c.query(`delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2`, [tenantId, userId]);
      await this.audit.log(c, {
        tenantId,
        userId,
        action: 'user.password.change',
        entity: 'user',
        entityId: userId,
        meta: { sessionsRevoked: true },
      });
      return { message: 'Password changed. Sign in again with your new password.' };
    });
  }

  async requestPasswordReset(input: RequestPasswordResetInput) {
    if (!isEmailConfigured()) {
      throw new ServiceUnavailableException({ code: 'EMAIL_NOT_CONFIGURED', message: 'Password recovery email is not configured. Contact your hotel administrator.' });
    }
    const candidates = await this.resolveIdentitiesByEmail(input.email, input.tenant);
    const primary = candidates[0];
    if (!primary) return { message: 'If an active account matches that email, a password reset link will be sent.' };

    const { token, tokenHash } = createEmailChangeToken();
    const account = await this.db.withTenant(primary.tenantId, null, async (c) => {
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`password-reset-user:${primary.tenantId}:${primary.userId}`]);
      await c.query(`delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2`, [primary.tenantId, primary.userId]);
      await c.query(
        `insert into user_password_reset_tokens (token_hash, tenant_id, user_id, expires_at)
         values ($1, $2, $3, now() + interval '30 minutes')`,
        [tokenHash, primary.tenantId, primary.userId],
      );
      await this.audit.log(c, { tenantId: primary.tenantId, userId: primary.userId, action: 'user.password.reset_requested', entity: 'user', entityId: primary.userId, meta: {} });
      return { id: primary.userId, email: primary.email, fullName: primary.fullName };
    });

    if (account) {
      try {
        await sendTransactionalEmail({
          to: account.email,
          toName: account.fullName,
          subject: 'Reset your hotel account password',
          html: `<p>Hello ${escapeHtml(account.fullName)},</p><p>Use the secure link below to reset your hotel account password. It expires in 30 minutes. If you did not request this, you can ignore this email.</p><p><a href="${escapeHtml(passwordResetUrl(env.appBaseUrl, token))}">Reset password</a></p>`,
        });
      } catch (err) {
        console.error('[AuthService] Failed to dispatch password reset email:', err);
        await this.db.query(`delete from user_password_reset_tokens where token_hash = $1`, [tokenHash]).catch(() => undefined);
        throw new ServiceUnavailableException({ code: 'EMAIL_DELIVERY_FAILED', message: 'We could not send a reset email. Try again later or contact your hotel administrator.' });
      }
    }
    return { message: 'If an active account matches that email, a password reset link will be sent.' };
  }

  async resetPassword(input: ResetPasswordInput) {
    const tokenHash = hashEmailChangeToken(input.token);
    const challenge = (await this.db.query<{ tenant_id: string; user_id: string }>(
      `select tenant_id, user_id from user_password_reset_tokens where token_hash = $1`, [tokenHash],
    )).rows[0];
    if (!challenge) throw invalidPasswordToken();

    const newHash = await hash(input.newPassword, 12);
    const verifiedEmail = await this.db.withTenant(challenge.tenant_id, null, async (c) => {
      const current = (await c.query(
        `select expires_at, consumed_at from user_password_reset_tokens where token_hash = $1 for update`, [tokenHash],
      )).rows[0];
      if (!current || current.consumed_at || new Date(current.expires_at).getTime() <= Date.now()) throw invalidPasswordToken();
      const user = (await c.query(`select id, email from users where tenant_id = $1 and id = $2 and is_active`, [challenge.tenant_id, challenge.user_id])).rows[0];
      if (!user) throw invalidPasswordToken();
      await c.query(
        `update users set password_hash = $3, auth_version = auth_version + 1 where tenant_id = $1 and id = $2`,
        [challenge.tenant_id, challenge.user_id, newHash],
      );
      await c.query(`update user_password_reset_tokens set consumed_at = now() where token_hash = $1`, [tokenHash]);
      await c.query(`delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2 and token_hash <> $3`, [challenge.tenant_id, challenge.user_id, tokenHash]);
      await this.audit.log(c, {
        tenantId: challenge.tenant_id,
        userId: challenge.user_id,
        action: 'user.password.reset',
        entity: 'user',
        entityId: challenge.user_id,
        meta: { sessionsRevoked: true },
      });
      return String(user.email);
    });

    // Keep password login in sync across all active hotel workspaces assigned to the same verified email
    const allWorkspaces = await this.resolveIdentitiesByEmail(verifiedEmail);
    const syncedUsers = new Set<string>([`${challenge.tenant_id}:${challenge.user_id}`]);
    for (const w of allWorkspaces) {
      const key = `${w.tenantId}:${w.userId}`;
      if (syncedUsers.has(key)) continue;
      syncedUsers.add(key);
      await this.db.withTenant(w.tenantId, null, async (c) => {
        await c.query(
          `update users set password_hash = $3, auth_version = auth_version + 1 where tenant_id = $1 and id = $2 and is_active`,
          [w.tenantId, w.userId, newHash],
        );
        await this.audit.log(c, {
          tenantId: w.tenantId,
          userId: w.userId,
          action: 'user.password.reset_synced',
          entity: 'user',
          entityId: w.userId,
          meta: { syncedAcrossWorkspaces: true },
        }).catch(() => undefined);
      });
    }

    return { message: 'Password reset. Sign in with your new password.' };
  }

  /**
   * Activates a newly registered owner account (or finishes first-time password setup)
   * using the 24-hour one-time token emailed during signup or issued on first Google login.
   */
  async activateAccount(input: ActivateAccountInput) {
    const tokenHash = hashEmailChangeToken(input.token);
    const challenge = (await this.db.query<{ tenant_id: string; user_id: string }>(
      `select tenant_id, user_id from user_password_reset_tokens where token_hash = $1`,
      [tokenHash],
    )).rows[0];
    if (!challenge) throw invalidActivationToken();

    const newHash = await hash(input.newPassword, 12);
    return this.db.withTenant(challenge.tenant_id, null, async (c) => {
      const current = (await c.query(
        `select expires_at, consumed_at from user_password_reset_tokens where token_hash = $1 for update`,
        [tokenHash],
      )).rows[0];
      if (!current || current.consumed_at || new Date(current.expires_at).getTime() <= Date.now()) {
        throw invalidActivationToken();
      }
      const user = (await c.query(
        `select id, email, is_active, auth_version from users where tenant_id = $1 and id = $2`,
        [challenge.tenant_id, challenge.user_id],
      )).rows[0];
      if (!user) throw invalidActivationToken();

      const updated = (await c.query(
        `update users
         set password_hash = $3, is_active = true, auth_version = auth_version + 1
         where tenant_id = $1 and id = $2
         returning auth_version`,
        [challenge.tenant_id, challenge.user_id, newHash],
      )).rows[0];
      await c.query(`update user_password_reset_tokens set consumed_at = now() where token_hash = $1`, [tokenHash]);
      await c.query(
        `delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2 and token_hash <> $3`,
        [challenge.tenant_id, challenge.user_id, tokenHash],
      );

      const prop = (await c.query(
        `select p.id, t.slug, pu.role
         from property_users pu
         join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
         join tenants t on t.id = pu.tenant_id
         where pu.tenant_id = $1 and pu.user_id = $2 and p.status = 'active'
         order by p.is_default desc, p.created_at asc limit 1`,
        [challenge.tenant_id, challenge.user_id],
      )).rows[0];

      await this.audit.log(c, {
        tenantId: challenge.tenant_id,
        userId: challenge.user_id,
        action: user.is_active ? 'user.password.initial_setup' : 'user.account.activated',
        entity: 'user',
        entityId: challenge.user_id,
        meta: { method: 'activation_link' },
      });

      return {
        message: 'Account activated and password created. Sign in with your email and password or Google.',
        email: user.email,
        tenantSlug: prop?.slug ?? null,
        role: prop?.role ?? 'owner',
        token: prop
          ? await this.issueToken(challenge.user_id, challenge.tenant_id, prop.id, updated.auth_version)
          : undefined,
      };
    });
  }

  /**
   * Re-sends the 24-hour account activation & password setup link.
   * Never discloses whether an email address exists.
   */
  async resendActivationEmail(input: ResendActivationInput) {
    if (!isEmailConfigured()) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_NOT_CONFIGURED',
        message: 'Email delivery is not configured yet. Set BREVO_API_KEY (or RESEND_API_KEY) and EMAIL_FROM on the API server, or sign in with Google 1-Click to activate.',
      });
    }

    const genericMsg = 'If an account awaiting activation or password setup matches that email, a fresh link has been sent.';
    const cleanSlug = input.tenant?.toLowerCase().trim() || undefined;
    const tenantsRes = cleanSlug
      ? await this.db.query(`select id, name, slug from tenants where slug = $1 and status = 'active'`, [cleanSlug])
      : await this.db.query(`select id, name, slug from tenants where status = 'active' order by created_at desc`);

    for (const tenant of tenantsRes.rows) {
      const target = await this.db.withTenant(tenant.id, null, async (c) => {
        const user = (await c.query(
          `select u.id, u.email, u.full_name, u.is_active
           from users u
           where u.tenant_id = $1 and lower(trim(u.email)) = $2
             and (
               not u.is_active
               or exists (
                 select 1 from user_password_reset_tokens rt
                 where rt.tenant_id = u.tenant_id and rt.user_id = u.id and rt.consumed_at is null
               )
             )
           limit 1`,
          [tenant.id, input.email],
        )).rows[0];
        if (!user) return null;

        await c.query('select pg_advisory_xact_lock(hashtext($1))', [`activation-user:${tenant.id}:${user.id}`]);
        await c.query(`delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2`, [tenant.id, user.id]);
        const { token, tokenHash } = createEmailChangeToken();
        await c.query(
          `insert into user_password_reset_tokens (token_hash, tenant_id, user_id, expires_at)
           values ($1, $2, $3, now() + interval '24 hours')`,
          [tokenHash, tenant.id, user.id],
        );
        return { user, token, tokenHash };
      });

      if (target) {
        try {
          const activateLink = accountActivationUrl(env.appBaseUrl, target.token);
          await sendTransactionalEmail({
            to: target.user.email,
            toName: target.user.full_name,
            subject: `Activate your ${tenant.name} account & create your password`,
            html: buildActivationEmailHtml({
              fullName: target.user.full_name,
              hotelName: tenant.name,
              tenantSlug: tenant.slug,
              activateLink,
            }),
          });
        } catch (err) {
          console.error('[AuthService] Failed to resend activation email:', err);
          await this.db.query(`delete from user_password_reset_tokens where token_hash = $1`, [target.tokenHash]).catch(() => undefined);
          throw new ServiceUnavailableException({
            code: 'EMAIL_DELIVERY_FAILED',
            message: 'We could not send the activation email right now. Please try again later or sign in with Google 1-Click.',
          });
        }
        break;
      }
    }

    return { message: genericMsg };
  }

  /**
   * Lets a Google-verified owner dismiss the first-time password prompt and continue straight to the dashboard.
   */
  async skipPasswordSetup(userId: string, tenantId: string) {
    return this.db.withTenant(tenantId, null, async (c) => {
      await c.query(
        `delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2 and consumed_at is null`,
        [tenantId, userId],
      );
      return { ok: true };
    });
  }

  async sendEmailOtp(email: string, optionalTenantSlug?: string) {
    const candidates = await this.resolveIdentitiesByEmail(email, optionalTenantSlug);
    const primary = candidates[0];
    if (!primary) {
      throw new BadRequestException({
        code: 'USER_NOT_FOUND',
        message: 'No active staff or owner account found with that email address.',
      });
    }

    // Rate limiting: maximum 3 requests within 10 minutes
    const recentCount = (
      await this.db.query(
        `select count(*)::int as count from email_login_otps
         where lower(trim(email)) = $1 and created_at > now() - interval '10 minutes'`,
        [primary.email.toLowerCase().trim()],
      )
    ).rows[0]?.count ?? 0;

    if (recentCount >= 3) {
      throw new BadRequestException({
        code: 'TOO_MANY_OTP_REQUESTS',
        message: 'Too many OTP requests in a short time. Please wait a few minutes before trying again.',
      });
    }

    // Invalidate previous unconsumed OTPs for this user
    await this.db.query(
      `update email_login_otps set consumed_at = now() where tenant_id = $1 and user_id = $2 and consumed_at is null`,
      [primary.tenantId, primary.userId],
    );

    // Generate cryptographic 6-digit OTP
    const otp = randomInt(100000, 999999).toString();
    const otpHash = createHash('sha256').update(`${otp}:${primary.userId}`).digest('hex');

    await this.db.query(
      `insert into email_login_otps (tenant_id, user_id, email, otp_hash, expires_at)
       values ($1, $2, $3, $4, now() + interval '10 minutes')`,
      [primary.tenantId, primary.userId, primary.email, otpHash],
    );

    const uniqueTenantNames = Array.from(new Set(candidates.map((c) => c.tenantName)));
    const workspaceLabel =
      uniqueTenantNames.length > 1
        ? 'your Aura PMS hotel accounts'
        : primary.tenantName;

    // Send email via Brevo/Resend HTTP API if configured, else log to dev console
    if (isEmailConfigured()) {
      try {
        await sendTransactionalEmail({
          to: primary.email,
          toName: primary.fullName,
          subject: `Your Aura PMS Login Code: ${otp}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
              <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Your One-Time Login Code</h2>
              <p style="color: #475569; font-size: 14px; line-height: 1.5;">Use the verification code below to sign in to <strong>${escapeHtml(workspaceLabel)}</strong> on Aura PMS:</p>
              <div style="margin: 24px 0; text-align: center; padding: 18px; background: #f8fafc; border-radius: 12px; border: 1px dashed #cbd5e1;">
                <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0f172a;">${otp}</span>
              </div>
              <p style="color: #64748b; font-size: 12px; line-height: 1.4;">This code is valid for 10 minutes. If you did not request this login code, you can safely ignore this email.</p>
            </div>
          `,
        });
      } catch (err) {
        console.error('[AuthService] Failed to dispatch OTP email:', err);
      }
    }

    console.log(`[AuthService] [LOGIN OTP] User ${primary.email}: ${otp}`);

    return {
      ok: true,
      message: `A 6-digit login code has been sent to ${primary.email}`,
      devOtp: env.isProd ? undefined : otp,
    };
  }

  async verifyEmailOtp(email: string, otp: string, optionalTenantSlug?: string) {
    const cleanEmail = email.toLowerCase().trim();
    const candidates = await this.resolveIdentitiesByEmail(cleanEmail, optionalTenantSlug);
    if (candidates.length === 0) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'No active account found with that email address.',
      });
    }

    const activeOtp = (
      await this.db.query(
        `select id, user_id, otp_hash, attempts, expires_at
         from email_login_otps
         where lower(trim(email)) = $1 and consumed_at is null
         order by created_at desc limit 1`,
        [cleanEmail],
      )
    ).rows[0];

    if (!activeOtp || new Date(activeOtp.expires_at) < new Date()) {
      throw new UnauthorizedException({
        code: 'OTP_EXPIRED',
        message: 'The OTP code has expired or is invalid. Please request a new code.',
      });
    }

    if (activeOtp.attempts >= 5) {
      await this.db.query(`update email_login_otps set consumed_at = now() where id = $1`, [activeOtp.id]);
      throw new UnauthorizedException({
        code: 'TOO_MANY_FAILED_ATTEMPTS',
        message: 'Too many incorrect attempts. For security, this code was invalidated. Request a new code.',
      });
    }

    const inputHash = createHash('sha256').update(`${otp.trim()}:${activeOtp.user_id}`).digest('hex');
    if (inputHash !== activeOtp.otp_hash) {
      await this.db.query(`update email_login_otps set attempts = attempts + 1 where id = $1`, [activeOtp.id]);
      const remaining = 4 - activeOtp.attempts;
      throw new UnauthorizedException({
        code: 'INVALID_OTP',
        message: `Incorrect code. ${remaining > 0 ? `${remaining} attempt(s) remaining.` : 'Code invalidated.'}`,
      });
    }

    await this.db.query(`update email_login_otps set consumed_at = now() where id = $1`, [activeOtp.id]);

    return this.issueLoginOrSelection(candidates, 'user.login_otp');
  }

  getGoogleConfig() {
    return {
      enabled: Boolean(env.googleClientId),
      clientId: env.googleClientId || null,
    };
  }

  async getPublicHotels() {
    const { rows } = await this.db.query(
      `select id, slug, name
       from tenants
       where status = 'active' and slug != 'platform-hq'
       order by name asc
       limit 200`,
    );
    return rows;
  }

  async googleLogin(idToken: string, optionalTenantSlug?: string) {
    if (!env.googleClientId) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
        message: 'Google 1-Click Sign-In is not configured yet. Set GOOGLE_CLIENT_ID on the API server.',
      });
    }

    const claims = await verifyGoogleIdToken(idToken, env.googleClientId);
    const activeMatches = await this.resolveIdentitiesByEmail(claims.email, optionalTenantSlug);

    // Also detect newly self-registered owners awaiting first-time activation / password creation
    const cleanSlug = optionalTenantSlug?.toLowerCase().trim() || undefined;
    let pendingSetupTarget: {
      userId: string;
      authVersion: number;
      isActive: boolean;
      tenantId: string;
      tenantSlug: string;
      propertyId: string;
      role: string;
      roles: string[];
    } | null = null;

    if (activeMatches.length <= 1) {
      const checkTenants = activeMatches.length === 1
        ? [{ id: activeMatches[0].tenantId, slug: activeMatches[0].tenantSlug }]
        : cleanSlug
        ? (await this.db.query(`select id, slug from tenants where slug = $1 and status = 'active'`, [cleanSlug])).rows
        : (await this.db.query(`select id, slug from tenants where status = 'active' order by created_at desc`)).rows;

      for (const t of checkTenants) {
        const row = await this.db.withTenant(t.id, null, async (c) => (
          await c.query(
            `select u.id, u.auth_version, u.is_active, pu.role, p.id as property_id
             from users u
             join property_users pu on pu.tenant_id = u.tenant_id and pu.user_id = u.id
             join properties p on p.tenant_id = pu.tenant_id and p.id = pu.property_id
             where lower(trim(u.email)) = $1 and p.status = 'active'
               and exists (
                 select 1 from user_password_reset_tokens rt
                 where rt.tenant_id = u.tenant_id and rt.user_id = u.id and rt.consumed_at is null
               )
             order by u.is_active asc, p.is_default desc, p.created_at asc
             limit 1`,
            [claims.email],
          )
        ).rows[0]);
        if (row) {
          pendingSetupTarget = {
            userId: row.id,
            authVersion: row.auth_version,
            isActive: Boolean(row.is_active),
            tenantId: t.id,
            tenantSlug: t.slug,
            propertyId: row.property_id,
            role: row.role,
            roles: [row.role],
          };
          break;
        }
      }
    }

    if (activeMatches.length === 0 && !pendingSetupTarget) {
      throw new UnauthorizedException({
        code: 'GOOGLE_ACCOUNT_NOT_LINKED',
        message: `No active hotel account is registered for ${claims.email}. Request staff access below or ask your hotel owner to add this email.`,
      });
    }

    if (activeMatches.length > 1) {
      return this.issueLoginOrSelection(activeMatches, 'user.login_google');
    }

    if (pendingSetupTarget) {
      let passwordSetupToken = '';
      await this.db.withTenant(pendingSetupTarget.tenantId, pendingSetupTarget.propertyId, async (c) => {
        if (!pendingSetupTarget!.isActive) {
          await c.query(
            `update users set is_active = true where tenant_id = $1 and id = $2`,
            [pendingSetupTarget!.tenantId, pendingSetupTarget!.userId],
          );
        }
        await c.query('select pg_advisory_xact_lock(hashtext($1))', [`activation-user:${pendingSetupTarget!.tenantId}:${pendingSetupTarget!.userId}`]);
        await c.query(`delete from user_password_reset_tokens where tenant_id = $1 and user_id = $2`, [pendingSetupTarget!.tenantId, pendingSetupTarget!.userId]);
        const { token: setupToken, tokenHash } = createEmailChangeToken();
        await c.query(
          `insert into user_password_reset_tokens (token_hash, tenant_id, user_id, expires_at)
           values ($1, $2, $3, now() + interval '24 hours')`,
          [tokenHash, pendingSetupTarget!.tenantId, pendingSetupTarget!.userId],
        );
        passwordSetupToken = setupToken;
        await this.audit.log(c, {
          tenantId: pendingSetupTarget!.tenantId,
          userId: pendingSetupTarget!.userId,
          action: !pendingSetupTarget!.isActive ? 'user.account.activated_google' : 'user.login_google',
          entity: 'user',
          entityId: pendingSetupTarget!.userId,
          meta: { method: 'google_one_tap', email: claims.email, needsPasswordSetup: true },
        }).catch(() => undefined);
      });

      return {
        token: await this.issueToken(
          pendingSetupTarget.userId,
          pendingSetupTarget.tenantId,
          pendingSetupTarget.propertyId,
          pendingSetupTarget.authVersion,
        ),
        tenantSlug: pendingSetupTarget.tenantSlug,
        email: claims.email,
        fullName: claims.fullName,
        role: pendingSetupTarget.role,
        roles: pendingSetupTarget.roles,
        needsPasswordSetup: true,
        passwordSetupToken,
      };
    }

    return this.issueLoginOrSelection(activeMatches, 'user.login_google');
  }

  async requestGoogleStaffAccess(idToken: string, tenantIdentifier: string, note?: string) {
    if (!env.googleClientId) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
        message: 'Google 1-Click Sign-In is not configured on this server.',
      });
    }

    const claims = await verifyGoogleIdToken(idToken, env.googleClientId);
    const cleanTarget = tenantIdentifier.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTarget);
    const tenant = (
      await this.db.query(
        isUuid
          ? `select id, slug, name, status from tenants where id = $1`
          : `select id, slug, name, status from tenants where slug = $1`,
        [isUuid ? cleanTarget : cleanTarget.toLowerCase()],
      )
    ).rows[0];

    if (!tenant || tenant.status !== 'active') {
      throw new BadRequestException({
        code: 'HOTEL_NOT_FOUND',
        message: 'No active hotel found matching your selection. Please pick a hotel from the list.',
      });
    }

    return this.db.withTenant(tenant.id, null, async (c) => {
      const prop = (
        await c.query(
          `select id, name from properties where tenant_id = $1 and status = 'active' order by is_default desc, created_at asc limit 1`,
          [tenant.id],
        )
      ).rows[0];

      if (!prop) {
        throw new BadRequestException({
          code: 'NO_ACTIVE_PROPERTY',
          message: `Hotel "${tenant.name}" has no active property accepting staff requests right now.`,
        });
      }

      await c.query(`select set_config('app.property_id', $1, true)`, [prop.id]);

      const alreadyMember = (
        await c.query(
          `select u.id, u.is_active
           from users u
           join property_users pu on pu.tenant_id = u.tenant_id and pu.user_id = u.id and pu.property_id = $2
           where lower(trim(u.email)) = $1`,
          [claims.email, prop.id],
        )
      ).rows[0];

      if (alreadyMember) {
        if (!alreadyMember.is_active) {
          throw new BadRequestException({
            code: 'ACCOUNT_SUSPENDED',
            message: `Your account for ${claims.email} at ${tenant.name} is currently suspended. Contact the Property Owner or Manager.`,
          });
        }
        throw new BadRequestException({
          code: 'ALREADY_STAFF',
          message: `${claims.email} is already linked to ${tenant.name}. Click "Continue with Google" to sign in.`,
        });
      }

      const reqRow = (
        await c.query(
          `insert into staff_access_requests (tenant_id, property_id, email, full_name, google_sub, requested_note, status)
           values ($1, $2, $3, $4, $5, $6, 'pending')
           on conflict (tenant_id, property_id, lower(email)) where status = 'pending'
           do update set full_name = excluded.full_name,
                         google_sub = excluded.google_sub,
                         requested_note = coalesce(excluded.requested_note, staff_access_requests.requested_note),
                         created_at = now()
           returning id, created_at as "createdAt"`,
          [tenant.id, prop.id, claims.email, claims.fullName, claims.sub, note?.trim() || null],
        )
      ).rows[0];

      return {
        success: true,
        requestId: reqRow.id,
        hotelName: tenant.name,
        email: claims.email,
        message: `Access request sent to ${tenant.name}. An Owner or Manager will assign your role and approve you shortly.`,
      };
    });
  }

  private issueToken(userId: string, tenantId: string, propertyId: string, authVersion: number) {
    return this.jwt.signAsync({ sub: userId, tid: tenantId, pid: propertyId, ver: authVersion });
  }
}

function invalidEmailToken() {
  return new BadRequestException({ code: 'EMAIL_LINK_INVALID', message: 'This verification link is invalid, expired, or already used. Request a new one.' });
}

function invalidPasswordToken() {
  return new BadRequestException({ code: 'PASSWORD_RESET_LINK_INVALID', message: 'This password reset link is invalid, expired, or already used. Request a new one.' });
}

function invalidActivationToken() {
  return new BadRequestException({ code: 'ACTIVATION_LINK_INVALID', message: 'This activation link is invalid, expired, or already used. Request a fresh link below.' });
}

export function buildActivationEmailHtml(input: {
  fullName: string;
  hotelName: string;
  tenantSlug: string;
  activateLink: string;
}): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
      <h2 style="color: #0f172a; margin-top: 0; font-size: 22px;">Activate Your ${escapeHtml(input.hotelName)} Account</h2>
      <p style="color: #475569; font-size: 14px; line-height: 1.6;">Hello ${escapeHtml(input.fullName)},</p>
      <p style="color: #475569; font-size: 14px; line-height: 1.6;">
        Your Aura PMS workspace <strong>${escapeHtml(input.hotelName)}</strong> (organization code: <code>${escapeHtml(input.tenantSlug)}</code>) is ready!
        Click the button below to confirm activation and create your password for email &amp; password sign-in.
      </p>
      <div style="margin: 26px 0; text-align: center;">
        <a href="${escapeHtml(input.activateLink)}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 12px 28px; border-radius: 10px;">
          Activate Account &amp; Create Password
        </a>
      </div>
      <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
        Prefer passwordless login? You can also sign in anytime with <strong>Continue with Google</strong> using this email address.
      </p>
      <p style="color: #94a3b8; font-size: 11px; line-height: 1.4;">
        This link expires in 24 hours. If the button doesn't work, copy this URL into your browser:<br />
        <a href="${escapeHtml(input.activateLink)}" style="color: #4f46e5;">${escapeHtml(input.activateLink)}</a>
      </p>
    </div>
  `;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

function passwordResetUrl(baseUrl: string, token: string) {
  const url = new URL('/reset-password', baseUrl);
  url.searchParams.set('token', token);
  return url.toString();
}
