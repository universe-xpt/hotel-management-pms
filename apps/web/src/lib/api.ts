import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { EntitlementsDto, FeatureKey, MeDto, PlanKey, PlanTierConfig } from '@erp/shared';
import { describeApiRoute, formatTelemetryLog } from '@/lib/telemetry';

const rawApiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000';
// On Windows, 'localhost' resolves to IPv6 [::1] first. If API listens on IPv4 0.0.0.0,
// this causes a 30s TCP timeout or ECONNREFUSED. Normalize localhost -> 127.0.0.1.
export const API_URL = rawApiUrl.replace('://localhost:', '://127.0.0.1:');
export const TOKEN_COOKIE = 'erp_token';

const INTERNAL_ERROR_RE =
  /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNRESET|fetch failed|socket|database|postgres|neon|prisma|sql|port\s*4000|:4000|stack|exception/i;

export const FRIENDLY_SERVICE_ERROR =
  'Sorry for the inconvenience — our service is temporarily unavailable. Please try again in a moment.';

export const FRIENDLY_GENERIC_ERROR =
  'Sorry for the inconvenience — something went wrong on our side. Please try again in a moment.';

export function sanitizeUserFacingError(raw: unknown, fallback = FRIENDLY_GENERIC_ERROR): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || INTERNAL_ERROR_RE.test(trimmed)) return fallback;
  return trimmed;
}

function extractApiErrorMessage(body: any): string {
  if (!body) return FRIENDLY_GENERIC_ERROR;
  if (typeof body.message === 'string' && body.message.trim()) {
    return sanitizeUserFacingError(body.message);
  }
  if (Array.isArray(body.message) && typeof body.message[0] === 'string') {
    return sanitizeUserFacingError(body.message[0]);
  }
  if (typeof body.error === 'string' && body.error.trim()) {
    return sanitizeUserFacingError(body.error);
  }
  if (body.error && typeof body.error.message === 'string' && body.error.message.trim()) {
    return sanitizeUserFacingError(body.error.message);
  }
  if (body.error && Array.isArray(body.error.message) && typeof body.error.message[0] === 'string') {
    return sanitizeUserFacingError(body.error.message[0]);
  }
  return FRIENDLY_GENERIC_ERROR;
}

export class ApiError extends Error {
  constructor(public status: number, public body: any) {
    super(extractApiErrorMessage(body));
  }
}

/** Server-side only. The JWT lives in an httpOnly cookie and never reaches browser JavaScript. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token && !path.startsWith('/public') && path !== '/auth/login') {
    redirect('/login');
  }

  const method = (init.method ?? 'GET').toUpperCase();
  const desc = describeApiRoute(path, method);
  const start = performance.now();

  const headers = {
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...init.headers,
  };

  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      ...init,
      cache: 'no-store',
      keepalive: true,
      headers,
    });
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    const duration = performance.now() - start;
    console.error(`[API Network Error] ${formatTelemetryLog(desc, duration)}:`, err?.message ?? err);
    if (path === '/auth/me' || path === '/entitlements/me') {
      redirect('/login?error=' + encodeURIComponent('Your session has ended. Please sign in again.'));
    }
    throw new ApiError(503, {
      message: FRIENDLY_SERVICE_ERROR,
    });
  }

  const duration = performance.now() - start;
  const dbTimeHeader = res.headers.get('x-db-time');
  const dbDuration = dbTimeHeader ? parseFloat(dbTimeHeader) : undefined;
  console.log(formatTelemetryLog(desc, duration, dbDuration));

  const body = await res.json().catch(() => null);
  if (res.status === 401) {
    if (token) clearSessionCache(token);
    redirect('/login?error=' + encodeURIComponent('Your session has ended. Sign in again'));
  }
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

// In-memory short-lived session cache (15 seconds TTL) to eliminate redundant JWT database queries across tab switches
const meCache = new Map<string, { me: MeDto; timestamp: number }>();
const entCache = new Map<string, { ent: EntitlementsDto; timestamp: number }>();
const CACHE_TTL_MS = 15_000;

export function clearSessionCache(token?: string) {
  if (token) {
    meCache.delete(token);
    entCache.delete(token);
  } else {
    meCache.clear();
    entCache.clear();
  }
}

export const getMe = cache(async (): Promise<MeDto> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOKEN_COOKIE)?.value;
  if (!token) return api<MeDto>('/auth/me');

  const cached = meCache.get(token);
  const now = Date.now();
  let me: MeDto;
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    me = cached.me;
  } else {
    me = await api<MeDto>('/auth/me');
    meCache.set(token, { me, timestamp: now });
  }

  return me;
});

export const getEntitlements = cache(async (): Promise<EntitlementsDto> => {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return api<EntitlementsDto>('/entitlements/me');

  const cached = entCache.get(token);
  const now = Date.now();
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.ent;
  }

  const ent = await api<EntitlementsDto>('/entitlements/me');
  entCache.set(token, { ent, timestamp: now });
  return ent;
});

let plansCache: { data: { currentPlan: PlanKey; tiers: PlanTierConfig[] }; timestamp: number } | null = null;
const PLANS_CACHE_TTL_MS = 300_000; // 5 minutes reference data cache

export const getPlans = cache(async () => {
  const now = Date.now();
  if (plansCache && now - plansCache.timestamp < PLANS_CACHE_TTL_MS) {
    return plansCache.data;
  }
  const data = await api<{ currentPlan: PlanKey; tiers: PlanTierConfig[] }>('/entitlements/plans');
  plansCache = { data, timestamp: now };
  return data;
});

export const getSubscriptionDetails = cache(async () => {
  return api<{
    subscription: {
      planKey: string;
      status: string;
      trialEndsAt: string | null;
      currentPeriodEnd: string | null;
      createdAt: string;
    };
    tenant: {
      name: string;
      slug: string;
      contactEmail: string | null;
      contactPhone: string | null;
      billingCycle: string | null;
    };
    invoices: Array<{
      id: string;
      invoiceNumber: string;
      planKey: string;
      amount: number;
      currency: string;
      status: string;
      billingPeriodStart: string;
      billingPeriodEnd: string;
      paidAt?: string | null;
      paymentMethod?: string | null;
      createdAt: string;
    }>;
    usage: {
      roomsCount: number;
      staffCount: number;
      maxRooms: number | null;
      maxStaff: number | null;
    };
    currentTier: PlanTierConfig;
    razorpayKeyId: string;
  }>('/entitlements/subscription-details');
});

/** Page-level gate. The API enforces the same rule; this just sends people somewhere helpful. */
export async function requireFeature(feature: FeatureKey) {
  const ent = await getEntitlements();
  if (!ent.features[feature]) redirect(`/upgrade?feature=${encodeURIComponent(feature)}`);
  return ent;
}

/** One readable sentence from an API error. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const fieldErrors = e.body?.issues?.fieldErrors as Record<string, string[]> | undefined;
    if (fieldErrors) {
      const [field, msgs] = Object.entries(fieldErrors)[0] ?? [];
      if (field && msgs?.[0]) return `${field}: ${msgs[0]}`;
    }
    const cf = e.body?.errors as Record<string, string> | undefined;
    if (cf) return Object.values(cf)[0] ?? e.message;
    return e.message;
  }
  if (e instanceof Error) return e.message;
  return 'Could not reach the server. Try again in a moment';
}

export function money(amount: number | null | undefined, currency = 'INR') {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', maximumFractionDigits: 0 }).format(safe);
}
