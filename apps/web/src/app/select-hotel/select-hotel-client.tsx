'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getRoleLabel } from '@/lib/role-routing';

export interface HotelChoiceCard {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  propertyId: string;
  propertyName: string;
  role: string;
  roles?: string[];
  isCurrent?: boolean;
}

const ROLE_ACTIONS: Record<string, string> = {
  owner: 'Open Owner Dashboard',
  manager: 'Open Manager Dashboard',
  accountant: 'Open Finance & Accounts',
  night_auditor: 'Open Night Audit Desk',
  frontdesk: 'Open Front Desk',
  fb_captain: 'Open Restaurant POS',
  kitchen: 'Open Kitchen Display',
  storekeeper: 'Open Stores & Inventory',
  banquet_sales: 'Open Banquets & Events',
  housekeeping: 'Open Housekeeping',
  maintenance: 'Open Maintenance Board',
};

export function SelectHotelClient({
  mode,
  email,
  fullName,
  hotels,
}: {
  mode: 'pending' | 'switch';
  email: string;
  fullName: string;
  hotels: HotelChoiceCard[];
}) {
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSelect(hotel: HotelChoiceCard) {
    const key = `${hotel.tenantId}:${hotel.propertyId}`;
    setError(null);
    setLoadingKey(key);
    try {
      const endpoint =
        mode === 'pending' ? '/api/auth/select-workspace' : '/api/auth/switch-workspace';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tenantId: hotel.tenantId,
          propertyId: hotel.propertyId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Could not open this hotel dashboard. Please try again.');
        setLoadingKey(null);
        return;
      }
      window.location.href = data.redirectUrl || '/dashboard';
    } catch {
      setError('Could not connect to server. Please check your connection and try again.');
      setLoadingKey(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f6f8] px-4 py-10 sm:py-14 flex items-center justify-center">
      <div className="w-full max-w-3xl rounded-[28px] border border-slate-200/90 bg-white shadow-[0_24px_70px_-16px_rgba(15,23,42,0.12)] overflow-hidden">
        {/* Header Band */}
        <div className="bg-linear-to-br from-[#0f172a] via-[#131d33] to-[#1e293b] px-7 py-7 sm:px-9 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 border border-white/15">
                <svg className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M4 21V7a1 1 0 011-1h5a1 1 0 011 1v14m4 0V11a1 1 0 011-1h4a1 1 0 011 1v10M7 10h1m-1 4h1m7-1h1m-1 4h1" />
                </svg>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                  Aura PMS · Multi-Hotel Access
                </p>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">
                  Select a Hotel Dashboard
                </h1>
              </div>
            </div>

            <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 text-right">
              <p className="text-xs font-semibold text-white truncate max-w-[220px]">
                {fullName || email}
              </p>
              <p className="text-[11px] text-slate-300 truncate max-w-[220px]">
                {email}
              </p>
            </div>
          </div>

          <p className="mt-3 text-sm text-slate-300">
            Your account has access to <strong className="text-white">{hotels.length} hotel workspaces</strong>. Choose which property dashboard you want to open right now.
          </p>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {hotels.map((hotel) => {
              const key = `${hotel.tenantId}:${hotel.propertyId}`;
              const isBusy = loadingKey === key;
              const isDisabled = loadingKey !== null;
              const showPropertySub =
                hotel.propertyName &&
                hotel.propertyName.trim().toLowerCase() !== hotel.tenantName.trim().toLowerCase();
              const isHq = hotel.tenantSlug === 'platform-hq';

              return (
                <button
                  key={key}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleSelect(hotel)}
                  className={`group text-left rounded-2xl border p-5 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-crimson/40 ${
                    hotel.isCurrent
                      ? 'border-crimson/50 bg-rose-50/40 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-400 hover:shadow-md'
                  } ${isDisabled && !isBusy ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(hotel.roles && hotel.roles.length > 0 ? hotel.roles : [hotel.role]).map((r) => (
                          <span
                            key={r}
                            className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-700"
                          >
                            {getRoleLabel(r)}
                          </span>
                        ))}
                        {isHq && (
                          <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                            Platform HQ
                          </span>
                        )}
                        {hotel.isCurrent && (
                          <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                            Current
                          </span>
                        )}
                      </div>

                      <h2 className="mt-2.5 text-base font-bold text-slate-900 group-hover:text-crimson transition-colors truncate">
                        {hotel.tenantName}
                      </h2>
                      {showPropertySub ? (
                        <p className="mt-0.5 text-xs font-medium text-slate-600 truncate">
                          Branch: {hotel.propertyName}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-slate-500 truncate">
                          {isHq ? 'SaaS Operations & Client Onboarding' : 'Hotel Operations Dashboard'}
                        </p>
                      )}
                    </div>

                    <span className="shrink-0 mt-1 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 group-hover:border-crimson group-hover:bg-crimson group-hover:text-white transition-colors">
                      {isBusy ? (
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      )}
                    </span>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-600 group-hover:text-crimson">
                    <span>
                      {isBusy
                        ? 'Opening dashboard...'
                        : isHq
                        ? 'Open HQ Portal'
                        : ROLE_ACTIONS[hotel.role] || 'Open Dashboard'}
                    </span>
                    <span>→</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>You can switch between hotels anytime from the top-left sidebar menu.</span>
            {mode === 'switch' ? (
              <Link href="/dashboard" className="font-semibold text-slate-700 hover:text-slate-950 underline">
                ← Back to current dashboard
              </Link>
            ) : (
              <Link href="/login" className="font-semibold text-slate-700 hover:text-slate-950 underline">
                Use a different account
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
