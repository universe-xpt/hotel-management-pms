'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';

export async function turnaroundRoomAction(fd: FormData) {
  let error: string | null = null;
  let amenitiesDeducted = 0;
  const roomId = String(fd.get('roomId') ?? '');
  const toStatus = String(fd.get('toStatus') ?? '');
  const attendantName = String(fd.get('attendantName') ?? '').trim();
  const inspectionNotes = String(fd.get('inspectionNotes') ?? '').trim();
  const maintenanceIssue = String(fd.get('maintenanceIssue') ?? '').trim();

  try {
    const res = await api<{ amenitiesDeducted?: number }>('/hotel/housekeeping/turnaround', {
      method: 'POST',
      body: JSON.stringify({ roomId, toStatus, attendantName, inspectionNotes, maintenanceIssue }),
    });
    amenitiesDeducted = Number(res?.amenitiesDeducted ?? 0);
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/housekeeping');
  revalidatePath('/rooms');
  revalidatePath('/inventory');
  revalidatePath('/settings');
  if (error) {
    redirect(`/housekeeping?error=${encodeURIComponent(error)}`);
  }
  redirect(`/housekeeping?ok=${encodeURIComponent(
    toStatus === 'available'
      ? `Room inspected and marked clean & ready${amenitiesDeducted > 0 ? ` (${amenitiesDeducted} room amenity SKU(s) auto-deducted)` : ''}`
      : toStatus === 'maintenance'
      ? 'Room flagged for maintenance repair'
      : 'Housekeeping status updated'
  )}`);
}

export async function postMinibarChargeHousekeepingAction(fd: FormData) {
  let error: string | null = null;
  const roomId = String(fd.get('roomId') ?? '');
  const minibarItemId = String(fd.get('minibarItemId') ?? '');
  const quantity = Number(fd.get('quantity') ?? 1);

  try {
    await api('/hotel/minibar/post-charge', {
      method: 'POST',
      body: JSON.stringify({ roomId, minibarItemId, quantity }),
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/housekeeping');
  revalidatePath('/billing');
  revalidatePath('/inventory');
  if (error) {
    redirect(`/housekeeping?error=${encodeURIComponent(error)}`);
  }
  redirect('/housekeeping?ok=Minibar+consumption+posted+directly+to+guest+folio');
}

export async function createLostAndFoundAction(fd: FormData) {
  let error: string | null = null;
  const roomNumber = String(fd.get('roomNumber') ?? '').trim();
  const itemName = String(fd.get('itemName') ?? '').trim();
  const category = String(fd.get('category') ?? 'electronics');
  const description = String(fd.get('description') ?? '').trim();
  const storageLocation = String(fd.get('storageLocation') ?? 'Housekeeping Locker A').trim();
  const finderName = String(fd.get('finderName') ?? 'Floor Attendant').trim();

  try {
    await api('/hotel/housekeeping/lost-and-found', {
      method: 'POST',
      body: JSON.stringify({ roomNumber, itemName, category, description, storageLocation, finderName }),
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/housekeeping');
  redirect(`/housekeeping?tab=lost_found&${error ? `error=${encodeURIComponent(error)}` : 'ok=Lost+item+logged+in+register'}`);
}

export async function claimLostAndFoundAction(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const guestName = String(fd.get('guestName') ?? '').trim();
  const guestContact = String(fd.get('guestContact') ?? '').trim();

  try {
    await api(`/hotel/housekeeping/lost-and-found/${id}/claim`, {
      method: 'POST',
      body: JSON.stringify({ guestName, guestContact }),
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/housekeeping');
  redirect(`/housekeeping?tab=lost_found&${error ? `error=${encodeURIComponent(error)}` : 'ok=Item+marked+as+claimed'}`);
}

export async function toggleRoomDndAction(fd: FormData) {
  let error: string | null = null;
  const roomId = String(fd.get('roomId') ?? '');

  try {
    await api(`/hotel/${roomId}/toggle-dnd`, {
      method: 'POST',
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/housekeeping');
  revalidatePath('/rooms');
  revalidatePath('/dashboard');
  redirect(`/housekeeping?${error ? `error=${encodeURIComponent(error)}` : 'ok=Room+DND+status+toggled'}`);
}

export async function updateLostAndFoundAction(
  id: string,
  input: {
    roomNumber?: string;
    itemName?: string;
    category?: string;
    description?: string;
    storageLocation?: string;
    finderName?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/housekeeping/lost-and-found/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/housekeeping');
    return { ok: true, item: res.item };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteLostAndFoundAction(id: string) {
  try {
    const res = await api<any>(`/hotel/housekeeping/lost-and-found/${id}`, { method: 'DELETE' });
    revalidatePath('/housekeeping');
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateGuestRequestStatusAction(
  id: string,
  status: 'pending' | 'in_progress' | 'completed',
  assignedTo?: string,
) {
  try {
    const res = await api<any>(`/hotel/config/guest-requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, assignedTo }),
    });
    revalidatePath('/housekeeping');
    revalidatePath('/dashboard');
    return { ok: true, request: res.request };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function saveRoomAmenityStandardsAction(input: {
  roomTypeId?: string | null;
  items: Array<{ rawMaterialId: string; quantityPerTurnaround: number; recipeUnit?: string }>;
}) {
  try {
    const res = await api<any>('/hotel/housekeeping/amenity-standards', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/housekeeping');
    revalidatePath('/inventory');
    return { ok: true, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteGuestRequestAction(id: string) {
  try {
    await api<any>(`/hotel/config/guest-requests/${id}`, { method: 'DELETE' });
    revalidatePath('/housekeeping');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
