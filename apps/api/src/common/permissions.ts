import type { Permission, Role } from '@erp/shared';
import { ROLE_PERMISSIONS, roleHasPermission } from '@erp/shared';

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

export function hasPermission(role: Role, permission: Permission) {
  return roleHasPermission(role, permission);
}

export function canAssignRole(actorRole: Role, targetRole: Role) {
  if (actorRole === 'owner') return true;
  return actorRole === 'manager' && MANAGER_DELEGATABLE_ROLES.includes(targetRole);
}

export function canRemoveOrDemoteOwner(targetRole: Role, activeOwnerCount: number) {
  return targetRole !== 'owner' || activeOwnerCount > 1;
}

export function isSameProperty(activePropertyId: string, targetPropertyId: string) {
  return activePropertyId === targetPropertyId;
}

