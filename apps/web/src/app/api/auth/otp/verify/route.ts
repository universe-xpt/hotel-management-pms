import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import {
  fetchAuthUpstream,
  formatAuthUpstreamError,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
  storePendingHotelChoices,
} from '../../_helpers';

export async function POST(req: Request) {
  try {
    const { tenant, email, otp } = await req.json();
    const cleanTenant = tenant ? String(tenant).trim() : '';
    const cleanEmail = String(email || '').trim();
    const cleanOtp = String(otp || '').trim();

    if (!cleanEmail || !cleanOtp) {
      return NextResponse.json(
        { ok: false, error: 'Email address and 6-digit OTP code are required.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...(cleanTenant ? { tenant: cleanTenant } : {}),
        email: cleanEmail,
        otp: cleanOtp,
      }),
    });

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: formatAuthUpstreamError(res.status, body, 'Invalid or expired code.'),
        },
        { status: res.status || 401 },
      );
    }

    if (body?.requiresHotelSelection && body?.selectionToken && Array.isArray(body?.hotels)) {
      await storePendingHotelChoices({
        selectionToken: body.selectionToken,
        email: body.email || cleanEmail,
        fullName: body.fullName || cleanEmail,
        hotels: body.hotels,
      });
      return NextResponse.json({
        ok: true,
        requiresHotelSelection: true,
        redirectUrl: '/select-hotel',
      });
    }

    if (!body?.token) {
      return NextResponse.json(
        { ok: false, error: 'Incomplete session response from authentication server.' },
        { status: 502 },
      );
    }

    await storeAuthSessionCookie(body.token);
    const redirectUrl = resolvePostLoginRedirect(
      body.tenantSlug || cleanTenant || '',
      body.email || cleanEmail,
      body.roles ?? body.role,
    );

    return NextResponse.json({ ok: true, redirectUrl });
  } catch (err) {
    console.error('[/api/auth/otp/verify] Error:', err);
    return NextResponse.json(
      {
        ok: false,
        error:
          'Sorry for the inconvenience — we are having trouble connecting right now. Please try again in a moment.',
      },
      { status: 502 },
    );
  }
}
