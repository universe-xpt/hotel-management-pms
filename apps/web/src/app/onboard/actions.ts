'use server';

import { API_URL } from '@/lib/api';

export interface SelfOnboardResult {
  ok: boolean;
  message: string;
  email?: string;
  tenantSlug?: string;
  emailSent?: boolean;
}

export async function sendOnboardEmailOtpAction(
  email: string,
  hotelName?: string,
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  try {
    const res = await fetch(`${API_URL}/platform/onboard-email/send-otp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        email: cleanEmail,
        ...(hotelName?.trim() ? { hotelName: hotelName.trim() } : {}),
      }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        message: body?.message || 'Could not send verification code. Please check the email and try again.',
      };
    }
    return {
      ok: true,
      message: body?.message || `A 6-digit verification code has been sent to ${cleanEmail}.`,
    };
  } catch (err) {
    console.error('Send onboard OTP failed:', err);
    return {
      ok: false,
      message: 'Our verification service is temporarily unavailable. Please try again in a moment.',
    };
  }
}

export async function verifyOnboardEmailOtpAction(
  email: string,
  otp: string,
): Promise<{ ok: boolean; message: string; verificationToken?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  try {
    const res = await fetch(`${API_URL}/platform/onboard-email/verify-otp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ email: cleanEmail, otp: otp.trim() }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.verificationToken) {
      return {
        ok: false,
        message: body?.message || 'Invalid or expired verification code. Please try again.',
      };
    }
    return {
      ok: true,
      message: 'Email verified successfully!',
      verificationToken: String(body.verificationToken),
    };
  } catch (err) {
    console.error('Verify onboard OTP failed:', err);
    return {
      ok: false,
      message: 'Our verification service is temporarily unavailable. Please try again in a moment.',
    };
  }
}

export async function selfOnboardAction(fd: FormData): Promise<SelfOnboardResult> {
  const name = String(fd.get('name') ?? '').trim();
  const slug = String(fd.get('slug') ?? '').trim().toLowerCase();
  const contactEmail = String(fd.get('contactEmail') ?? '').trim().toLowerCase();
  const contactPhone = String(fd.get('contactPhone') ?? '').trim();
  const city = String(fd.get('city') ?? '').trim();
  const planKey = String(fd.get('planKey') ?? 'growth').trim();
  const billingCycle = String(fd.get('billingCycle') ?? 'monthly').trim();
  const ownerName = String(fd.get('ownerName') ?? '').trim();
  const notes = String(fd.get('notes') ?? '').trim();
  const seedInitialRooms = String(fd.get('seedInitialRooms') ?? 'false') === 'true';
  const initialFloors = Math.min(6, Math.max(1, Number(fd.get('initialFloors') ?? 3) || 3));
  const roomsPerFloor = Math.min(10, Math.max(2, Number(fd.get('roomsPerFloor') ?? 4) || 4));
  const emailVerificationToken = String(fd.get('emailVerificationToken') ?? '').trim();

  try {
    const res = await fetch(`${API_URL}/platform/onboard-request`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify({
        name,
        ...(slug ? { slug } : {}),
        contactEmail,
        contactPhone,
        ...(city ? { city } : {}),
        planKey,
        billingCycle,
        ownerName,
        ...(notes ? { notes } : {}),
        seedInitialRooms,
        initialFloors,
        roomsPerFloor,
        emailVerificationToken,
      }),
    });

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        message: body?.message || 'Could not create hotel workspace. Please check your hotel details.',
      };
    }

    return {
      ok: true,
      email: body?.email || contactEmail,
      tenantSlug: body?.tenantSlug || slug,
      emailSent: Boolean(body?.emailSent),
      message:
        body?.message ||
        `Hotel '${name}' created! Check ${contactEmail} for your activation & password setup link, or sign in with Google 1-Click.`,
    };
  } catch (err) {
    console.error('Onboarding request failed:', err);
    return {
      ok: false,
      message: 'Our onboarding service is temporarily unavailable. Please try again in a moment.',
    };
  }
}
