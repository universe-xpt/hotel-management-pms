'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { API_URL, TOKEN_COOKIE } from '@/lib/api';
import { resolvePostLoginRedirect, storeAuthSessionCookie } from '@/app/api/auth/_helpers';

export async function completeAccountActivation(fd: FormData) {
  const token = String(fd.get('token') ?? '');
  const newPassword = String(fd.get('newPassword') ?? '');
  const confirmPassword = String(fd.get('confirmPassword') ?? '');
  const from = String(fd.get('from') ?? '');
  const email = String(fd.get('email') ?? '');
  const tenant = String(fd.get('tenant') ?? '');

  let error: string | null = null;
  let sessionToken: string | undefined;
  let resolvedEmail = email;
  let resolvedTenant = tenant;
  let resolvedRole: string | undefined;

  try {
    const response = await fetch(`${API_URL}/auth/activate-account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ token, newPassword, confirmPassword }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      error = typeof body?.message === 'string' ? body.message : 'This activation link could not be used.';
    } else {
      sessionToken = typeof body?.token === 'string' ? body.token : undefined;
      if (typeof body?.email === 'string') resolvedEmail = body.email;
      if (typeof body?.tenantSlug === 'string') resolvedTenant = body.tenantSlug;
      if (typeof body?.role === 'string') resolvedRole = body.role;
    }
  } catch {
    error = 'Could not reach the server. Try again in a moment.';
  }

  if (error) {
    const qs = new URLSearchParams({ token, error });
    if (from) qs.set('from', from);
    if (email) qs.set('email', email);
    if (tenant) qs.set('tenant', tenant);
    redirect(`/activate?${qs.toString()}`);
  }

  if (from === 'google' && sessionToken && resolvedTenant && resolvedEmail) {
    await storeAuthSessionCookie(sessionToken);
    redirect(resolvePostLoginRedirect(resolvedTenant, resolvedEmail, resolvedRole));
  }

  const loginParams = new URLSearchParams({
    ok: 'Account activated and password created! Sign in with your email & password or Google 1-Click.',
  });
  if (resolvedEmail) loginParams.set('email', resolvedEmail);
  if (resolvedTenant) loginParams.set('tenant', resolvedTenant);
  redirect(`/login?${loginParams.toString()}`);
}

export async function resendActivationEmailAction(fd: FormData) {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const tenant = String(fd.get('tenant') ?? '').trim().toLowerCase();

  let error: string | null = null;
  let okMsg = 'If an account awaiting activation or password setup matches that email, a fresh link has been sent.';

  try {
    const response = await fetch(`${API_URL}/auth/activation-email-resend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        email,
        ...(tenant ? { tenant } : {}),
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      error = typeof body?.message === 'string' ? body.message : 'Could not send activation email right now.';
    } else if (typeof body?.message === 'string') {
      okMsg = body.message;
    }
  } catch {
    error = 'Could not reach the server. Try again in a moment.';
  }

  if (error) {
    redirect(`/activate?error=${encodeURIComponent(error)}${email ? `&email=${encodeURIComponent(email)}` : ''}`);
  }
  redirect(`/activate?ok=${encodeURIComponent(okMsg)}${email ? `&email=${encodeURIComponent(email)}` : ''}`);
}

export async function skipPasswordSetupAction() {
  const cookieStore = await cookies();
  const jwt = cookieStore.get(TOKEN_COOKIE)?.value;
  if (jwt) {
    await fetch(`${API_URL}/auth/password-setup/skip`, {
      method: 'POST',
      headers: { authorization: `Bearer ${jwt}` },
      cache: 'no-store',
    }).catch(() => undefined);
  }
  redirect('/dashboard');
}
