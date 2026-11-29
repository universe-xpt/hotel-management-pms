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

export function SubscriptionReminderPopup() {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadAnnouncements() {
      try {
        const res = await fetch('/api/announcements', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const items: AnnouncementItem[] = data?.items || data?.announcements || [];

        // Filter out snoozed items unless they are marked 'urgent'
        const now = Date.now();
        const activeItems = items.filter((item) => {
          if (item.priority === 'urgent') return true;
          const snoozedUntil = localStorage.getItem(`pms_snooze_${item.id}`);
          if (snoozedUntil && parseInt(snoozedUntil, 10) > now) {
            return false;
          }
          return true;
        });

        if (isMounted && activeItems.length > 0) {
          setAnnouncements(activeItems);
          setIsOpen(true);
        }
      } catch (err) {
        // Silently tolerate network/fetch errors
      }
    }

    // Delay 1.2s after page load for smooth initial rendering
    const timer = setTimeout(loadAnnouncements, 1200);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  if (!isOpen || announcements.length === 0) return null;

  const current = announcements[currentIndex] || announcements[0];
  const isUrgent = current.priority === 'urgent';
  const isWarning = current.priority === 'warning';
  const isSubscription = current.category === 'subscription_reminder';

  const handleSnooze = () => {
    // Snooze for 24 hours
    const snoozeUntil = Date.now() + 24 * 60 * 60 * 1000;
    try {
      localStorage.setItem(`pms_snooze_${current.id}`, snoozeUntil.toString());
    } catch {}

    if (currentIndex < announcements.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setIsOpen(false);
    }
  };

  const handleDismiss = () => {
    if (currentIndex < announcements.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setIsOpen(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-card border border-border shadow-2xl p-6 sm:p-7 overflow-hidden text-card-foreground animate-in zoom-in-95 duration-200">
        {/* Glow Header Accent Line */}
        <div
          className={`absolute top-0 inset-x-0 h-1.5 ${
            isUrgent
              ? 'bg-gradient-to-r from-rose-500 via-amber-500 to-rose-600'
              : isWarning
              ? 'bg-gradient-to-r from-amber-500 via-orange-400 to-amber-600'
              : 'bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400'
          }`}
        />

        {/* Carousel indicators if multiple updates exist */}
        {announcements.length > 1 && (
          <div className="flex items-center justify-between mb-3 text-xs text-muted-foreground font-semibold">
            <span>Notice {currentIndex + 1} of {announcements.length}</span>
            <div className="flex items-center gap-1.5">
              {announcements.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCurrentIndex(i)}
                  className={`h-1.5 rounded-full transition-all ${
                    i === currentIndex ? 'w-5 bg-primary' : 'w-2 bg-muted hover:bg-muted-foreground/40'
                  }`}
                  aria-label={`Go to announcement ${i + 1}`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Badge & Urgency Pill */}
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider ${
              isUrgent
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                : isWarning
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                : 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30'
            }`}
          >
            {isSubscription ? '⏳ ' : '📢 '}
            {current.badge || (isSubscription ? 'Subscription Alert' : 'System Notice')}
          </span>

          {current.daysRemaining !== null && current.daysRemaining !== undefined && (
            <span className="rounded-lg bg-rose-500/10 dark:bg-rose-500/20 px-2.5 py-1 text-xs font-black text-rose-600 dark:text-rose-400 border border-rose-500/30">
              {current.daysRemaining <= 0
                ? 'Expired'
                : `${current.daysRemaining} ${current.daysRemaining === 1 ? 'Day Left' : 'Days Left'}`}
            </span>
          )}
        </div>

        {/* Title */}
        <h3 className="font-display text-lg sm:text-xl font-black text-foreground tracking-tight leading-snug">
          {current.title}
        </h3>

        {/* Message */}
        <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300 font-medium whitespace-pre-line">
          {current.message}
        </p>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
          {current.dismissible && (
            <button
              type="button"
              onClick={handleSnooze}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-border bg-secondary/60 hover:bg-secondary text-secondary-foreground text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              Remind Me Tomorrow
            </button>
          )}

          {current.actionUrl ? (
            <Link
              href={current.actionUrl}
              onClick={() => setIsOpen(false)}
              className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-center text-xs sm:text-sm font-black transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 ${
                isUrgent
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-500/25'
                  : 'bg-primary hover:bg-primary/90 text-primary-foreground shadow-primary/25'
              }`}
            >
              <span>{current.actionLabel || 'View Details'}</span>
              <span aria-hidden>→</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleDismiss}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs sm:text-sm font-black transition-all shadow-md"
            >
              Acknowledge
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
