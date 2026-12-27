import { hasAnyRole, normalizeRolesList, ROLE_LABELS, type Role } from '@erp/shared';

const FOUNDER_EMAILS = new Set(['founder@antigravity-erp.com', 'ops@antigravity-erp.com']);

const ROLE_HOME_PATHS: Record<Role, string> = {
  owner: '/dashboard',
  manager: '/dashboard',
  accountant: '/income',
  night_auditor: '/night-audit',
  frontdesk: '/dashboard',
  fb_captain: '/restaurant',
  kitchen: '/restaurant',
  storekeeper: '/inventory',
  banquet_sales: '/banquets',
  housekeeping: '/housekeeping',
  maintenance: '/housekeeping',
};

export function getRoleHomePath(
  roleOrRoles?: string | readonly string[] | null,
  tenantSlug?: string | null,
  email?: string | null,
): string {
  const cleanSlug = (tenantSlug || '').toLowerCase();
  const cleanEmail = (email || '').toLowerCase();
  if (cleanSlug === 'platform-hq' || FOUNDER_EMAILS.has(cleanEmail)) {
    return '/platform-admin';
  }
  const list = Array.isArray(roleOrRoles)
    ? normalizeRolesList(roleOrRoles[0], roleOrRoles)
    : roleOrRoles
    ? normalizeRolesList(roleOrRoles as string)
    : (['frontdesk'] as Role[]);

  // Priority order when user holds multiple roles simultaneously
  for (const r of ['owner', 'manager', 'frontdesk'] as const) {
    if (list.includes(r)) return '/dashboard';
  }
  if (list.includes('night_auditor')) return '/night-audit';
  if (list.includes('accountant')) return '/income';
  if (list.includes('fb_captain')) return '/restaurant';
  if (list.includes('kitchen')) return '/restaurant';
  if (list.includes('storekeeper')) return '/inventory';
  if (list.includes('banquet_sales')) return '/banquets';
  if (list.includes('housekeeping') || list.includes('maintenance')) return '/housekeeping';
  return ROLE_HOME_PATHS[list[0]] ?? '/dashboard';
}

export function getRoleLabel(role?: string | null): string {
  const key = (role || '').toLowerCase() as Role;
  return ROLE_LABELS[key] || (role || '').replaceAll('_', ' ');
}

export function formatRoleSummary(primary?: string | null, roles?: readonly string[] | null): string {
  const list = Array.isArray(roles) && roles.length > 0 ? roles : primary ? [primary] : [];
  if (list.length <= 1) return getRoleLabel(list[0] || primary);
  return `${getRoleLabel(list[0])} +${list.length - 1}`;
}

export function userHasAnyRole(
  meOrRoles: { role?: Role; roles?: Role[] } | Role | readonly Role[] | undefined | null,
  allowed: readonly Role[],
): boolean {
  if (!meOrRoles) return false;
  if (typeof meOrRoles === 'string' || Array.isArray(meOrRoles)) {
    return hasAnyRole(meOrRoles as Role | readonly Role[], allowed);
  }
  const obj = meOrRoles as { role?: Role; roles?: Role[] };
  return hasAnyRole(obj.roles ?? obj.role, allowed);
}
