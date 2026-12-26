import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';
import { fetchAuthUpstream, formatAuthUpstreamError } from '../../_helpers';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const idToken = String(body.idToken || '').trim();
    const tenantId = body.tenantId ? String(body.tenantId).trim() : undefined;
    const tenant = body.tenant ? String(body.tenant).trim().toLowerCase() : undefined;
    const note = body.note ? String(body.note).trim() : undefined;

    if (!idToken || (!tenantId && !tenant)) {
      return NextResponse.json(
        { ok: false, error: 'Google verification and hotel selection are required.' },
        { status: 400 },
      );
    }

    const res = await fetchAuthUpstream(`${API_URL}/auth/google/request-access`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        idToken,
        ...(tenantId ? { tenantId } : {}),
        ...(tenant ? { tenant } : {}),
        ...(note ? { note } : {}),
      }),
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
            'Could not send staff access request. Please select a valid hotel and try again.',
          ),
        },
        { status: res.status || 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      hotelName: data?.hotelName || '',
      email: data?.email || '',
      message: data?.message || 'Access request sent to hotel management.',
    });
  } catch (err) {
    console.error('[/api/auth/google/request-access] Error:', err);
    return NextResponse.json(
      { ok: false, error: 'Could not reach authentication server. Please try again.' },
      { status: 502 },
    );
  }
}
