'use server';

import { revalidatePath } from 'next/cache';
import { api, errorMessage } from '@/lib/api';

export type ActionState = { error?: string; success?: string } | null;

export async function createStaff(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const email = formData.get('email')?.toString().trim();
  const fullName = formData.get('fullName')?.toString().trim();
  const role = formData.get('role')?.toString().trim();
  const department = formData.get('department')?.toString().trim();
  const shift = formData.get('shift')?.toString().trim();
  const rawPassword = formData.get('password')?.toString().trim();

  if (!email || !fullName || !role) {
    return { error: 'Email, Full Name, and Role are mandatory.' };
  }

  if (rawPassword && rawPassword.length < 8) {
    return { error: 'Optional password must be at least 8 characters if provided.' };
  }

  try {
    await api('/users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        fullName,
        role,
        department: department || 'Front Office',
        shift: shift || 'General',
        ...(rawPassword ? { password: rawPassword } : {}),
      }),
    });
    revalidatePath('/staff');
    revalidatePath('/settings');
    return {
      success: `Successfully onboarded ${fullName} as ${role.toUpperCase()}. They can now sign in with Google 1-Click or Email OTP.`,
    };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function approveStaffRequestAction(
  requestId: string,
  input: { role: string; department: string; shift: string },
) {
  try {
    const res = await api<any>(`/users/requests/${requestId}/approve`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/staff');
    revalidatePath('/settings');
    return { ok: true, message: res?.message || 'Staff access request approved.' };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function rejectStaffRequestAction(requestId: string) {
  try {
    const res = await api<any>(`/users/requests/${requestId}/reject`, {
      method: 'POST',
    });
    revalidatePath('/staff');
    revalidatePath('/settings');
    return { ok: true, message: res?.message || 'Staff access request rejected.' };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function toggleStaffStatus(userId: string): Promise<ActionState> {
  try {
    await api(`/users/${userId}/status`, { method: 'PATCH' });
    revalidatePath('/staff');
    return { success: 'Staff status updated successfully.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function removeStaff(userId: string): Promise<ActionState> {
  try {
    await api(`/users/${userId}`, { method: 'DELETE' });
    revalidatePath('/staff');
    return { success: 'Staff member removed from this property.' };
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function updateStaffAction(
  userId: string,
  input: { fullName?: string; role?: string; department?: string; shift?: string },
) {
  try {
    const res = await api<any>(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/staff');
    revalidatePath('/settings');
    return { ok: true, staff: res.staff, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
