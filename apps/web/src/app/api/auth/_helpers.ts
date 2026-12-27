import { cookies } from 'next/headers';
import { TOKEN_COOKIE } from '@/lib/api';

const TRANSIENT_UPSTREAM_STATUSES = new Set([502, 503, 504]);

export async function fetchAuthUpstream(url: string, init: RequestInit): Promise<Response> {
  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35_000);
    try {
      const res = await fetch(url, {
        ...init,
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      // Do not retry 429 (e.g. Render hibernate-rate-limited) immediately, as extra requests extend the limit.
      if (!TRANSIENT_UPSTREAM_STATUSES.has(res.status) || attempt === maxAttempts) {
        return res;
      }
    } catch (err) {
      clearTimeout(timeout);
      lastError = err;
      if (attempt === maxAttempts) throw err;
    }

    await new Promise((resolve) => setTimeout(resolve, 4000));
  }

  throw lastError ?? new Error('Authentication service unreachable');
}

export function formatAuthUpstreamError(
  status: number,
  body: { message?: string; error?: string } | null,
  fallbackAuthMessage: string,
): string {
  const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';

  if (status === 429) {
    return 'Sorry for the inconvenience — our sign-in service is busy waking up right now. Please wait 15–30 seconds and try again.';
  }

  if (status >= 500) {
    if (
      TRANSIENT_UPSTREAM_STATUSES.has(status) ||
      !rawMessage ||
      /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket|database|neon|postgres|sql|internal server error|something went wrong/i.test(
        rawMessage,
      )
    ) {
      return 'Sorry for the inconvenience — our sign-in service is temporarily unavailable. Please try again in a few seconds.';
    }
    return rawMessage;
  }

  return rawMessage || fallbackAuthMessage;
}

export const HOTEL_CHOICES_COOKIE = 'erp_hotel_choices';

export interface PendingHotelChoice {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  propertyId: string;
  propertyName: string;
  role: string;
}

export interface PendingHotelChoicesPayload {
  selectionToken: string;
  email: string;
  fullName: string;
  hotels: PendingHotelChoice[];
}

export async function storePendingHotelChoices(payload: PendingHotelChoicesPayload) {
  const cookieStore = await cookies();
  cookieStore.set(HOTEL_CHOICES_COOKIE, JSON.stringify(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 10,
  });
}

export async function readPendingHotelChoices(): Promise<PendingHotelChoicesPayload | null> {
  const raw = (await cookies()).get(HOTEL_CHOICES_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed?.selectionToken || !Array.isArray(parsed?.hotels)) return null;
    return parsed as PendingHotelChoicesPayload;
  } catch {
    return null;
  }
}

export async function clearPendingHotelChoices() {
  (await cookies()).delete(HOTEL_CHOICES_COOKIE);
}

export async function storeAuthSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.delete('erp_role_preview');
  cookieStore.delete(HOTEL_CHOICES_COOKIE);
  cookieStore.set(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 8,
  });
}

export function resolvePostLoginRedirect(tenant: string, email: string, role?: string | null): string {
  const tenantSlug = tenant.toLowerCase();
  const emailVal = email.toLowerCase();
  if (
    tenantSlug === 'platform-hq' ||
    emailVal === 'founder@antigravity-erp.com' ||
    emailVal === 'ops@antigravity-erp.com'
  ) {
    return '/platform-admin';
  }
  const cleanRole = (role || '').toLowerCase();
  if (cleanRole === 'housekeeping') return '/housekeeping';
  if (cleanRole === 'accountant') return '/income';
  return '/dashboard';
}
