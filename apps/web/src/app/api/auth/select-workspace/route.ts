import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import {
  clearPendingHotelChoices,
  fetchAuthUpstream,
  formatAuthUpstreamError,
  readPendingHotelChoices,
  resolvePostLoginRedirect,
  storeAuthSessionCookie,
} from '../_helpers';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const tenantId = String(body.tenantId || '').trim();
    const propertyId = String(body.propertyId || '').trim();
    const pending = await readPendingHotelChoices();
    const selectionToken = String(body.selectionToken || pending?.selectionToken || '').trim();

    if (!selectionToken || !tenantId || !propertyId) {
      return NextResponse.json(
        { ok: false, error: 'Your hotel selection session expired. Please sign in again.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/select-workspace`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ selectionToken, tenantId, propertyId }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.token) {
      return NextResponse.json(
        {
          ok: false,
          error: formatAuthUpstreamError(
            res.status,
            data,
            'Could not open selected hotel dashboard. Please sign in again.',
          ),
        },
        { status: res.status || 401 },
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
    console.error('[/api/auth/select-workspace] Error:', err);
    return NextResponse.json(
      { ok: false, error: 'Could not reach authentication server. Please try again.' },
      { status: 502 },
    );
  }
}
