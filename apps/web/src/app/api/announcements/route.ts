import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { API_URL, TOKEN_COOKIE } from '@/lib/api';

export async function GET() {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.json({ announcements: [] }, { status: 401 });

  try {
    const upstream = await fetch(`${API_URL}/announcements`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

    const data = await upstream.json().catch(() => null);
    const list = data?.items || data?.announcements || [];
    return NextResponse.json({ items: list, announcements: list }, { status: upstream.status });
  } catch (err: any) {
    return NextResponse.json({ announcements: [], error: err?.message }, { status: 200 });
  }
}
