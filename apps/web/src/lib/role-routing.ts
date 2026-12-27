import { ROLE_LABELS, type Role } from '@erp/shared';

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
  role?: string | null,
  tenantSlug?: string | null,
  email?: string | null,
): string {
  const cleanSlug = (tenantSlug || '').toLowerCase();
  const cleanEmail = (email || '').toLowerCase();
  if (cleanSlug === 'platform-hq' || FOUNDER_EMAILS.has(cleanEmail)) {
    return '/platform-admin';
  }
  const key = (role || '').toLowerCase() as Role;
  return ROLE_HOME_PATHS[key] ?? '/dashboard';
}

export function getRoleLabel(role?: string | null): string {
  const key = (role || '').toLowerCase() as Role;
  return ROLE_LABELS[key] || (role || '').replaceAll('_', ' ');
}
