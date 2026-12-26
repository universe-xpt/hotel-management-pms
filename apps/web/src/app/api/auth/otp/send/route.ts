import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import { fetchAuthUpstream, formatAuthUpstreamError } from '../../_helpers';

export async function POST(req: Request) {
  try {
    const { tenant, email } = await req.json();
    const cleanTenant = tenant ? String(tenant).trim() : '';
    const cleanEmail = String(email || '').trim();

    if (!cleanEmail) {
      return NextResponse.json(
        { ok: false, error: 'Work email address is required.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...(cleanTenant ? { tenant: cleanTenant } : {}),
        email: cleanEmail,
      }),
    });

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: formatAuthUpstreamError(res.status, body, 'Could not send verification code.'),
        },
        { status: res.status || 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: body.message || 'Verification code sent.',
      devOtp: body.devOtp as string | undefined,
    });
  } catch (err) {
    console.error('[/api/auth/otp/send] Error:', err);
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
