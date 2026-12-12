import { Controller, Get, Query, OnModuleInit, Logger } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/current-user';
import { DbService } from '../db/db.service';
import { EntitlementsService } from '../entitlements/entitlements.service';

export interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  category: 'subscription_reminder' | 'system_update' | 'maintenance' | 'feature_release' | 'billing';
  badge?: string | null;
  actionLabel?: string | null;
  actionUrl?: string | null;
  priority: 'urgent' | 'warning' | 'info';
  daysRemaining?: number | null;
  dismissible: boolean;
  createdAt: string;
}

@Controller('announcements')
export class AnnouncementsController implements OnModuleInit {
  private readonly logger = new Logger('AnnouncementsController');

  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async onModuleInit() {
    try {
      const check = await this.db.query<{ reg: string | null }>(
        `select to_regclass('public.announcements') as reg`,
      );
      if (check.rows[0]?.reg) return;

      await this.db.query(`
        create table if not exists announcements (
          id uuid primary key default gen_random_uuid(),
          tenant_id uuid references tenants(id) on delete cascade,
          title text not null,
          message text not null,
          category text not null default 'update',
          badge text,
          action_label text,
          action_url text,
          starts_at timestamptz not null default now(),
          expires_at timestamptz,
          target_roles text[] default array['owner', 'manager', 'frontdesk', 'housekeeping'],
          is_active boolean not null default true,
          created_at timestamptz not null default now()
        );
      `);
    } catch (e: any) {
      this.logger.warn(`Announcements table init check: ${e?.message || e}`);
    }
  }

  @Get()
  async getActive(
    @CurrentUser() user: AuthUser,
  ): Promise<{ items: AnnouncementItem[]; announcements: AnnouncementItem[] }> {
    const items: AnnouncementItem[] = [];

    // 1. Subscription Expiration / Renewal Check
    try {
      const ent = await this.entitlements.resolve(user.tenantId, user.propertyId);
      if (ent.isExpiringSoon || ent.readOnly) {
        const days = ent.daysRemaining;
        const isPastDue = ent.readOnly || (typeof days === 'number' && days <= 0);

        items.push({
          id: `sub-reminder-${user.propertyId}-${isPastDue ? 'expired' : 'expiring'}`,
          title: isPastDue
            ? 'Subscription Expired — Workspace in Read-Only Mode'
            : typeof days === 'number' && days <= 1
            ? 'Action Required: Subscription Expires in 24 Hours'
            : `Subscription Renewal Reminder (${days ?? 0} Days Remaining)`,
          message: isPastDue
            ? 'Your property subscription period has ended. New bookings, folios, and inventory modifications are paused until renewed.'
            : `Your ${ent.plan ? ent.plan.toUpperCase() : 'hotel'} plan renews in ${days} ${days === 1 ? 'day' : 'days'}. Renew now to keep front desk operations uninterrupted.`,
          category: 'subscription_reminder',
          badge: isPastDue ? 'Expired' : typeof days === 'number' && days <= 3 ? 'Urgent' : 'Renewal Due',
          actionLabel: isPastDue ? 'Unlock Workspace & Renew' : 'Renew Plan',
          actionUrl: '/upgrade',
          priority: isPastDue ? 'urgent' : typeof days === 'number' && days <= 3 ? 'urgent' : 'warning',
          daysRemaining: days,
          dismissible: !isPastDue, // past due accounts cannot permanently hide renewal notice
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      this.logger.warn('Error resolving subscription state for announcements:', err);
    }

    // 2. Only surface explicit subscription_reminder alerts (no static promo/feature popups)
    try {
      const res = await this.db.query(
        `select id, title, message, category, badge, action_label, action_url, created_at
         from announcements
         where is_active = true
           and category = 'subscription_reminder'
           and starts_at <= now()
           and (expires_at is null or expires_at > now())
           and (tenant_id is null or tenant_id = $1)
           and $2 = any(target_roles)
         order by created_at desc
         limit 3`,
        [user.tenantId, user.role],
      );

      for (const row of res.rows) {
        items.push({
          id: row.id,
          title: row.title,
          message: row.message,
          category: row.category,
          badge: row.badge,
          actionLabel: row.action_label,
          actionUrl: row.action_url,
          priority: 'info',
          dismissible: true,
          createdAt: row.created_at,
        });
      }
    } catch (err) {
      this.logger.warn('Error querying announcements table:', err);
    }

    return { items, announcements: items };
  }
}
