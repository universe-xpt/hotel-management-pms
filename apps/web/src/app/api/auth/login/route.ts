import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import {
  fetchAuthUpstream,
  formatAuthUpstreamError,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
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

    if (!tenant || !email || !password) {
      return NextResponse.json(
        { ok: false, error: 'Please enter your property organization code, email, and password.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tenant, email, password }),
    });

    const body = await res.json().catch(() => null);

    if (!res.ok || !body?.token) {
      const errorMsg = formatAuthUpstreamError(
        res.status,
        body,
        'Invalid organization code, email, or password.',
      );
      if (!contentType.includes('application/json')) {
        return NextResponse.redirect(
          new URL(`/login?error=${encodeURIComponent(errorMsg)}`, req.url),
          303,
        );
      }
      return NextResponse.json({ ok: false, error: errorMsg }, { status: res.status || 401 });
    }

    await storeAuthSessionCookie(body.token);
    const redirectUrl = resolvePostLoginRedirect(tenant, email);

    // Handle standard browser form submit redirection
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
