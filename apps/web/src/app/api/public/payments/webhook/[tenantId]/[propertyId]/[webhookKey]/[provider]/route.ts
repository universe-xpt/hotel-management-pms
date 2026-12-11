import { NextRequest, NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';

export async function POST(
  req: NextRequest,
  {
    params,
  }: {
    params: Promise<{ tenantId: string; propertyId: string; webhookKey: string; provider: string }>;
  },
) {
  const { tenantId, propertyId, webhookKey, provider } = await params;
  const payload = await req.text();

  try {
    const upstream = await fetch(
      `${API_URL}/public/payments/webhook/${encodeURIComponent(tenantId)}/${encodeURIComponent(propertyId)}/${encodeURIComponent(webhookKey)}/${encodeURIComponent(provider)}`,
      {
        method: 'POST',
        headers: { 'content-type': req.headers.get('content-type') || 'application/json' },
        body: payload,
      },
    );
    const body = await upstream.text();
    return new NextResponse(body, {
      status: upstream.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Webhook forward failed' },
      { status: 502 },
    );
  }
}
