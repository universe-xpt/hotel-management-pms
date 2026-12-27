import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { normalizeRolesList, type Role } from '@erp/shared';
import { DbService } from '../db/db.service';
import { IS_PUBLIC } from './public';

interface CachedMembership {
  role: Role;
  roles: Role[];
  authVersion: number;
  at: number;
}

const MEMBERSHIP_TTL_MS = 10_000; // 10-second fast cache for parallel requests
const MAX_CACHE_ENTRIES = 5_000;
const membershipCache = new Map<string, CachedMembership>();
let multiRoleColSupported: boolean | null = null;
let multiRoleColCheckedAt = 0;

export function clearMembershipCache(userId?: string) {
  if (userId) {
    for (const key of membershipCache.keys()) {
      if (key.startsWith(`${userId}:`)) membershipCache.delete(key);
    }
  } else {
    membershipCache.clear();
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector, private readonly db: DbService) {}

  private async supportsRolesArrayColumn(): Promise<boolean> {
    if (multiRoleColSupported === true) return true;
    if (multiRoleColSupported === false && Date.now() - multiRoleColCheckedAt < 60_000) return false;
    try {
      const res = await this.db.query(
        `select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'property_users' and column_name = 'roles' limit 1`,
      );
      multiRoleColSupported = Number(res.rowCount ?? 0) > 0;
      multiRoleColCheckedAt = Date.now();
      return multiRoleColSupported;
    } catch {
      return false;
    }
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException({ code: 'NO_TOKEN', message: 'Sign in to continue' });
    try {
      const p = await this.jwt.verifyAsync<{ sub: string; tid: string; pid: string; ver?: number }>(token);
      if (!p.sub || !p.tid || !p.pid) throw new Error('Token is missing its property scope');

      const cacheKey = `${p.sub}:${p.pid}:${p.ver ?? 0}`;
      const cached = membershipCache.get(cacheKey);
      let role: Role | undefined = cached?.role;
      let roles: Role[] | undefined = cached?.roles;
      let authVersion = cached?.authVersion;

      if (!cached || Date.now() - cached.at > MEMBERSHIP_TTL_MS) {
        const hasRolesCol = await this.supportsRolesArrayColumn();
        const row = await this.db.withTenant(p.tid, p.pid, async (c) => (
          await c.query(
            `select pu.role, ${hasRolesCol ? 'pu.roles,' : ''} u.auth_version
             from property_users pu join users u on u.id = pu.user_id and u.tenant_id = pu.tenant_id
             join properties p on p.id = pu.property_id and p.tenant_id = pu.tenant_id
             join tenants t on t.id = pu.tenant_id
             where pu.user_id = $1 and pu.property_id = $2 and u.is_active and p.status = 'active' and t.status = 'active'`,
            [p.sub, p.pid],
          )
        ).rows[0]);

        if (!row) throw new Error('Property access has been revoked');
        const normalizedRoles = normalizeRolesList(row.role, row.roles);
        role = normalizedRoles[0];
        roles = normalizedRoles;
        authVersion = row.auth_version;

        if (membershipCache.size >= MAX_CACHE_ENTRIES) {
          const firstKey = membershipCache.keys().next().value;
          if (firstKey) membershipCache.delete(firstKey);
        }
        membershipCache.set(cacheKey, { role, roles, authVersion: row.auth_version, at: Date.now() });
      }

      // Tokens issued before auth_version was introduced count as version zero.
      if (Number(p.ver ?? 0) !== authVersion) throw new Error('Session was revoked after a password change');
      req.user = { id: p.sub, tenantId: p.tid, propertyId: p.pid, role, roles: roles ?? [role] };
      return true;
    } catch {
      throw new UnauthorizedException({ code: 'BAD_TOKEN', message: 'Your session has expired. Sign in again' });
    }
  }
}
