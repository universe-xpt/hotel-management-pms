'use server';

import { redirect } from 'next/navigation';
import { API_URL } from '@/lib/api';

export async function selfOnboardAction(fd: FormData) {
  let error = '';
  let okMsg = '';

  const name = String(fd.get('name') ?? '').trim();
  const slug = String(fd.get('slug') ?? '').trim().toLowerCase();
  const contactEmail = String(fd.get('contactEmail') ?? '').trim().toLowerCase();
  const contactPhone = String(fd.get('contactPhone') ?? '').trim();
  const city = String(fd.get('city') ?? '').trim();
  const planKey = String(fd.get('planKey') ?? 'growth').trim();
  const billingCycle = String(fd.get('billingCycle') ?? 'monthly').trim();
  const ownerName = String(fd.get('ownerName') ?? '').trim();
  const notes = String(fd.get('notes') ?? '').trim();

  try {
    const res = await fetch(`${API_URL}/platform/onboard-request`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify({
        name,
        slug,
        contactEmail,
        contactPhone,
        ...(city ? { city } : {}),
        planKey,
        billingCycle,
        ownerName,
        ...(notes ? { notes } : {}),
      }),
    });

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      error = body?.message || 'Could not submit onboarding request. Please check your hotel code and details.';
    } else {
      okMsg =
        body?.message ||
        `Setup request submitted for '${name}'. Once activated after subscription payment verification, sign in anytime with Google 1-Click using ${contactEmail}.`;
    }
  } catch (err) {
    console.error('Onboarding request failed:', err);
    error = 'Our onboarding service is temporarily unavailable. Please try again in a moment.';
  }

  if (error) {
    redirect('/onboard?error=' + encodeURIComponent(error));
  }

  redirect('/onboard?ok=' + encodeURIComponent(okMsg));
}
