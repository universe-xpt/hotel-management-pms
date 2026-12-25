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

export async function storeAuthSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.delete('erp_role_preview');
  cookieStore.set(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 8,
  });
}

export function resolvePostLoginRedirect(tenant: string, email: string): string {
  const tenantSlug = tenant.toLowerCase();
  const emailVal = email.toLowerCase();
  return tenantSlug === 'platform-hq' ||
    emailVal === 'founder@antigravity-erp.com' ||
    emailVal === 'ops@antigravity-erp.com'
    ? '/platform-admin'
    : '/dashboard';
}
