import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/api';

export async function GET() {
  try {
    const res = await fetch(`${API_URL}/auth/public-hotels`, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return NextResponse.json({ hotels: [] });
    const hotels = await res.json().catch(() => []);
    return NextResponse.json({ hotels: Array.isArray(hotels) ? hotels : [] });
  } catch {
    return NextResponse.json({ hotels: [] });
  }
}
