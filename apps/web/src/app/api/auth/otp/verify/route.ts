import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import {
  fetchAuthUpstream,
  formatAuthUpstreamError,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
} from '../../_helpers';

export async function POST(req: Request) {
  try {
    const { tenant, email, otp } = await req.json();
    const cleanTenant = String(tenant || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanOtp = String(otp || '').trim();

    if (!cleanTenant || !cleanEmail || !cleanOtp) {
      return NextResponse.json(
        { ok: false, error: 'Organization code, email, and OTP code are required.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/email-otp/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tenant: cleanTenant, email: cleanEmail, otp: cleanOtp }),
    });

    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.token) {
      return NextResponse.json(
        {
          ok: false,
          error: formatAuthUpstreamError(res.status, body, 'Invalid or expired code.'),
        },
        { status: res.status || 401 },
      );
    }

    await storeAuthSessionCookie(body.token);
    const redirectUrl = resolvePostLoginRedirect(cleanTenant, cleanEmail);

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
