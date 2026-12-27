import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { API_URL, TOKEN_COOKIE } from '@/lib/api';
import {
  clearPendingHotelChoices,
  fetchAuthUpstream,
  formatAuthUpstreamError,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
} from '../_helpers';

export async function POST(req: Request) {
  try {
    const token = (await cookies()).get(TOKEN_COOKIE)?.value;
    if (!token) {
      return NextResponse.json(
        { ok: false, error: 'Your session expired. Please sign in again.' },
        { status: 401 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const tenantId = String(body.tenantId || '').trim();
    const propertyId = String(body.propertyId || '').trim();
    if (!tenantId || !propertyId) {
      return NextResponse.json(
        { ok: false, error: 'Please select a valid hotel and property.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/switch-workspace`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ tenantId, propertyId }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.token) {
      return NextResponse.json(
        {
          ok: false,
          error: formatAuthUpstreamError(
            res.status,
            data,
            'Could not switch to the selected hotel dashboard.',
          ),
        },
        { status: res.status || 400 },
      );
    }

    await storeAuthSessionCookie(data.token);
    await clearPendingHotelChoices();

    return NextResponse.json({
      ok: true,
      redirectUrl: resolvePostLoginRedirect(
        data.tenantSlug || '',
        data.email || '',
        data.roles ?? data.role,
      ),
    });
  } catch (err) {
    console.error('[/api/auth/switch-workspace] Error:', err);
    return NextResponse.json(
      { ok: false, error: 'Could not reach authentication server. Please try again.' },
      { status: 502 },
    );
  }
}
