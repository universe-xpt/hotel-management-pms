'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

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

const DISMISS_PREFIX = 'pms_sub_dismissed_';

/**
 * Non-blocking top banner shown only when the property's subscription is
 * expiring soon or past due. Supports permanent dismissal per billing alert.
 */
export function SubscriptionReminderPopup() {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadSubscriptionAlerts() {
      try {
        const res = await fetch('/api/announcements', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const items: AnnouncementItem[] = data?.items || data?.announcements || [];

        const activeItems = items.filter((item) => {
          if (item.category !== 'subscription_reminder') return false;
          if (item.dismissible) {
            try {
              if (localStorage.getItem(`${DISMISS_PREFIX}${item.id}`) === '1') {
                return false;
              }
            } catch {}
          }
          return true;
        });

        if (isMounted && activeItems.length > 0) {
          setAnnouncements(activeItems);
          setVisible(true);
        }
      } catch {
        // Silently ignore transient fetch errors
      }
    }

    loadSubscriptionAlerts();
    return () => {
      isMounted = false;
    };
  }, []);

  if (!visible || announcements.length === 0) return null;

  const current = announcements[currentIndex] || announcements[0];
  const isUrgent = current.priority === 'urgent';

  const handlePermanentDismiss = () => {
    if (current.dismissible) {
      try {
        localStorage.setItem(`${DISMISS_PREFIX}${current.id}`, '1');
      } catch {}
    }

    if (currentIndex < announcements.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setVisible(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-xs ${
        isUrgent
          ? 'border-rose-500/35 bg-rose-500/10 text-ink'
          : 'border-amber-500/35 bg-amber-500/10 text-ink'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={`mt-0.5 inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
            isUrgent
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
          }`}
        >
          ⏳ {current.badge || 'Subscription'}
        </span>

        <div className="min-w-0 space-y-0.5">
          <p className="font-bold text-foreground leading-snug">{current.title}</p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">{current.message}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        {current.actionUrl && (
          <Link
            href={current.actionUrl}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-2xs ${
              isUrgent
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-primary hover:bg-primary/90 text-primary-foreground'
            }`}
          >
            <span>{current.actionLabel || 'Renew Plan'}</span>
            <span aria-hidden>→</span>
          </Link>
        )}

        {current.dismissible && (
          <button
            type="button"
            onClick={handlePermanentDismiss}
            aria-label="Dismiss subscription notice permanently"
            title="Dismiss permanently"
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/50 transition cursor-pointer"
          >
            ✕ Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
