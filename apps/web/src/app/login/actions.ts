'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { API_URL, api, errorMessage, TOKEN_COOKIE, clearSessionCache } from '@/lib/api';

async function storeToken(token: string) {
  (await cookies()).set(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 8,
  });
}

function resolveWorkspacePath(tenantSlug?: string, role?: string) {
  if (tenantSlug === 'platform-hq') return '/platform-admin';
  if (role === 'housekeeping') return '/housekeeping';
  if (role === 'accountant') return '/income';
  return '/dashboard';
}

export async function selectProperty(fd: FormData) {
  const rawValue = String(fd.get('propertyId') ?? '').trim();
  if (!rawValue) redirect('/dashboard');

  if (rawValue.includes(':')) {
    const [tenantId, propertyId] = rawValue.split(':');
    if (!tenantId || !propertyId) redirect('/dashboard');
    const result = await api<{ token: string; tenantSlug?: string; role?: string }>('/auth/switch-workspace', {
      method: 'POST',
      body: JSON.stringify({ tenantId, propertyId }),
    });
    clearSessionCache();
    await storeToken(result.token);
    revalidatePath('/', 'layout');
    redirect(resolveWorkspacePath(result.tenantSlug, result.role));
  }

  const result = await api<{ token: string; tenantSlug?: string; role?: string }>('/auth/select-property', {
    method: 'POST',
    body: JSON.stringify({ propertyId: rawValue }),
  });
  clearSessionCache();
  await storeToken(result.token);
  revalidatePath('/', 'layout');
  redirect(resolveWorkspacePath(result.tenantSlug, result.role));
}

export async function createProperty(fd: FormData) {
  const name = String(fd.get('name') ?? '').trim();
  const property = await api<{ id: string }>('/properties', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  const result = await api<{ token: string }>('/auth/select-property', {
    method: 'POST',
    body: JSON.stringify({ propertyId: property.id }),
  });
  clearSessionCache();
  await storeToken(result.token);
  revalidatePath('/', 'layout');
  redirect('/dashboard');
}

export async function logout() {
  clearSessionCache();
  const cookieStore = await cookies();
  cookieStore.delete(TOKEN_COOKIE);
  cookieStore.delete('erp_role_preview');
  redirect('/login');
}

export async function saveMyProfile(fd: FormData) {
  let error: string | null = null;
  try {
    await api('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({
        fullName: String(fd.get('fullName') ?? '').trim(),
        phone: String(fd.get('phone') ?? '').trim(),
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/', 'layout');
  revalidatePath('/profile');
  redirect('/profile?' + (error ? `error=${encodeURIComponent(error)}` : `ok=${encodeURIComponent('Profile updated')}`));
}

export async function requestEmailChange(fd: FormData) {
  let error: string | null = null;
  try {
    await api('/auth/me/email-change', {
      method: 'POST',
      body: JSON.stringify({
        newEmail: String(fd.get('newEmail') ?? '').trim(),
        currentPassword: String(fd.get('currentPassword') ?? ''),
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/profile');
  redirect('/profile?' + (error ? `error=${encodeURIComponent(error)}` : `ok=${encodeURIComponent('Verification email sent. Your current sign-in email remains active until you verify the new address.')}`));
}

export async function changeMyPassword(fd: FormData) {
  let error: string | null = null;
  try {
    await api('/auth/me/password', {
      method: 'PATCH',
      body: JSON.stringify({
        currentPassword: String(fd.get('currentPassword') ?? ''),
        newPassword: String(fd.get('newPassword') ?? ''),
        confirmPassword: String(fd.get('confirmPassword') ?? ''),
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  if (error) redirect('/profile?' + `error=${encodeURIComponent(error)}`);
  (await cookies()).delete(TOKEN_COOKIE);
  redirect('/login?ok=' + encodeURIComponent('Password changed. Sign in again with your new password.'));
}
