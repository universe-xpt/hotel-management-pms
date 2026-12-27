import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import {
  fetchAuthUpstream,
  formatAuthUpstreamError,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
  storePendingHotelChoices,
} from '../_helpers';

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let tenant = '';
    let email = '';
    let password = '';

    if (contentType.includes('application/json')) {
      const body = await req.json();
      tenant = String(body.tenant || '').trim();
      email = String(body.email || '').trim();
      password = String(body.password || '');
    } else {
      const formData = await req.formData();
      tenant = String(formData.get('tenant') || '').trim();
      email = String(formData.get('email') || '').trim();
      password = String(formData.get('password') || '');
    }

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: 'Please enter your email address and password.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...(tenant ? { tenant } : {}),
        email,
        password,
      }),
    });

    const body = await res.json().catch(() => null);

    if (!res.ok) {
      const errorMsg = formatAuthUpstreamError(
        res.status,
        body,
        'Invalid email address or password.',
      );
      if (!contentType.includes('application/json')) {
        return NextResponse.redirect(
          new URL(`/login?error=${encodeURIComponent(errorMsg)}`, req.url),
          303,
        );
      }
      return NextResponse.json({ ok: false, error: errorMsg }, { status: res.status || 401 });
    }

    if (body?.requiresHotelSelection && body?.selectionToken && Array.isArray(body?.hotels)) {
      await storePendingHotelChoices({
        selectionToken: body.selectionToken,
        email: body.email || email,
        fullName: body.fullName || email,
        hotels: body.hotels,
      });
      if (!contentType.includes('application/json')) {
        return NextResponse.redirect(new URL('/select-hotel', req.url), 303);
      }
      return NextResponse.json({ ok: true, requiresHotelSelection: true, redirectUrl: '/select-hotel' });
    }

    if (!body?.token) {
      return NextResponse.json(
        { ok: false, error: 'Incomplete session response from authentication server.' },
        { status: 502 },
      );
    }

    await storeAuthSessionCookie(body.token);
    const redirectUrl = resolvePostLoginRedirect(
      body.tenantSlug || tenant || '',
      body.email || email,
      body.roles ?? body.role,
    );

    if (!contentType.includes('application/json')) {
      return NextResponse.redirect(new URL(redirectUrl, req.url), 303);
    }

    return NextResponse.json({ ok: true, redirectUrl });
  } catch (err: unknown) {
    console.error('[API Auth Login Error]:', err);
    const errorMsg =
      'Sorry for the inconvenience — we are having trouble connecting right now. Please try again in a moment.';
    const contentType = req.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent(errorMsg)}`, req.url),
        303,
      );
    }
    return NextResponse.json({ ok: false, error: errorMsg }, { status: 503 });
  }
}
