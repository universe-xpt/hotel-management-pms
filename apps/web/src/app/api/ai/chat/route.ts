import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { API_URL, TOKEN_COOKIE } from '@/lib/api';

export async function POST(req: Request) {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.json({ answer: 'Please log in to use the AI Assistant.' }, { status: 401 });

  try {
    const body = await req.json().catch(() => ({}));
    const upstream = await fetch(`${API_URL}/ai/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    const data = await upstream.json().catch(() => null);
    return NextResponse.json(data, { status: upstream.status });
  } catch (err: any) {
    return NextResponse.json(
      { answer: 'An error occurred while connecting to the AI Assistant service. Please try again.' },
      { status: 500 },
    );
  }
}
