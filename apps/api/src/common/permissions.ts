import type { Permission, Role } from '@erp/shared';
import { ROLE_PERMISSIONS, hasAnyRole, roleHasPermission } from '@erp/shared';

export const MANAGER_DELEGATABLE_ROLES: readonly Role[] = [
  'night_auditor',
  'frontdesk',
  'fb_captain',
  'kitchen',
  'storekeeper',
  'banquet_sales',
  'housekeeping',
  'maintenance',
];

export function hasPermission(roleOrRoles: Role | readonly Role[], permission: Permission) {
  return roleHasPermission(roleOrRoles, permission);
}

export function canAssignRole(
  actorRoleOrRoles: Role | readonly Role[],
  targetRoleOrRoles: Role | readonly Role[],
) {
  if (hasAnyRole(actorRoleOrRoles, ['owner'])) return true;
  if (!hasAnyRole(actorRoleOrRoles, ['manager'])) return false;
  const targets = Array.isArray(targetRoleOrRoles) ? targetRoleOrRoles : [targetRoleOrRoles];
  return targets.length > 0 && targets.every((r) => MANAGER_DELEGATABLE_ROLES.includes(r));
}

export function canRemoveOrDemoteOwner(targetRole: Role, activeOwnerCount: number) {
  return targetRole !== 'owner' || activeOwnerCount > 1;
}

export function isSameProperty(activePropertyId: string, targetPropertyId: string) {
  return activePropertyId === targetPropertyId;
}

