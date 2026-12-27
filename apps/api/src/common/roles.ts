import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasAnyRole, type Role } from '@erp/shared';

const ROLES_KEY = 'roles';
/** Restrict a route to specific roles. Combine with @RequireFeature for plan gating. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest().user;
    if (!user || !hasAnyRole(user.roles ?? user.role, roles)) {
      throw new ForbiddenException({ code: 'ROLE_NOT_ALLOWED', message: 'Your role cannot do this' });
    }
    return true;
  }
}
