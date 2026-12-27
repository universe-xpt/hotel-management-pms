import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import {
  fetchAuthUpstream,
  formatAuthUpstreamError,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
  storePendingHotelChoices,
} from '../_helpers';

function normalizeGoogleClientId(raw?: string | null): string {
  return (raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

export async function GET() {
  const localClientId =
    normalizeGoogleClientId(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) ||
    normalizeGoogleClientId(process.env.GOOGLE_CLIENT_ID);
  if (localClientId) {
    return NextResponse.json({ enabled: true, clientId: localClientId });
  }

  try {
    const res = await fetch(`${API_URL}/auth/google/config`, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      const clientId = normalizeGoogleClientId(data?.clientId);
      if (clientId) {
        return NextResponse.json({ enabled: true, clientId });
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return NextResponse.json({ enabled: false, clientId: null });
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const idToken = String(body.idToken || '').trim();
    const tenant = body.tenant ? String(body.tenant).trim() : undefined;

    if (!idToken) {
      return NextResponse.json(
        { ok: false, error: 'Google ID token is required.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/google`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken, ...(tenant ? { tenant } : {}) }),
    });

    const data = await res.json().catch(() => null);

    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: data?.code || null,
          error: formatAuthUpstreamError(
            res.status,
            data,
            'Could not complete Google 1-Click Sign-In.',
          ),
        },
        { status: res.status || 401 },
      );
    }

    if (data?.requiresHotelSelection && data?.selectionToken && Array.isArray(data?.hotels)) {
      await storePendingHotelChoices({
        selectionToken: data.selectionToken,
        email: data.email || '',
        fullName: data.fullName || '',
        hotels: data.hotels,
      });
      return NextResponse.json({
        ok: true,
        requiresHotelSelection: true,
        redirectUrl: '/select-hotel',
      });
    }

    if (!data?.token || !data?.tenantSlug || !data?.email) {
      return NextResponse.json(
        { ok: false, error: 'Incomplete session response from authentication server.' },
        { status: 502 },
      );
    }

    await storeAuthSessionCookie(data.token);
    if (data.needsPasswordSetup && data.passwordSetupToken) {
      const qs = new URLSearchParams({
        token: String(data.passwordSetupToken),
        from: 'google',
        email: String(data.email),
        tenant: String(data.tenantSlug),
      });
      return NextResponse.json({
        ok: true,
        redirectUrl: `/activate?${qs.toString()}`,
      });
    }
    return NextResponse.json({
      ok: true,
      redirectUrl: resolvePostLoginRedirect(data.tenantSlug, data.email, data.roles ?? data.role),
    });
  } catch (err) {
    console.error('[/api/auth/google] Error:', err);
    return NextResponse.json(
      {
        ok: false,
        error:
          'Sorry for the inconvenience — Google sign-in could not connect right now. Please try again in a moment.',
      },
      { status: 502 },
    );
  }
}
