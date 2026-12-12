
'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';
import { formatDocumentFileName } from '@erp/shared';

export async function searchGuestProfiles(q: string) {
  const term = q.trim();

  if (term.length < 2) {
    return [];
  }

  return api<
    {
      id: string;
      fullName: string;
      phone: string | null;
      email: string | null;
      vip: boolean;
      hasIdentityDocument: boolean;
    }[]
  >(`/hotel/guests?q=${encodeURIComponent(term)}`);
}

export async function createReservation(fd: FormData) {
  let error: string | null = null;
  let reservationCreated = false;

  try {
    const existingGuestId = String(fd.get('guestId') ?? '').trim();

    const guestIds = [
      ...new Set(
        fd
          .getAll('guestIds')
          .map(String)
          .map((id) => id.trim())
          .filter((id) => id && id !== existingGuestId),
      ),
    ];

    const savedCompanionsRaw = String(fd.get('newCompanions') ?? '[]');
    const draftCompanionRaw = String(fd.get('newCompanionDraft') ?? '');
    let newCompanions: unknown[];
    try {
      const saved = JSON.parse(savedCompanionsRaw);
      const draft = draftCompanionRaw ? JSON.parse(draftCompanionRaw) : null;
      if (!Array.isArray(saved) || (draft !== null && typeof draft !== 'object')) {
        throw new Error();
      }
      newCompanions = [...saved, ...(draft ? [draft] : [])];
    } catch {
      throw new Error('Companion details could not be read. Please check them and try again.');
    }

    // Enrich/sync companion details from individual form fields if present (e.g. browser autofill)
    newCompanions = (newCompanions as Array<Record<string, unknown>>).map((c) => {
      const key = typeof c.clientKey === 'string' ? c.clientKey : '';
      if (!key) return c;
      return {
        ...c,
        fullName: String(fd.get(`companion_${key}_fullName`) ?? c.fullName ?? '').trim(),
        phone: String(fd.get(`companion_${key}_phone`) ?? c.phone ?? '').trim(),
        email: String(fd.get(`companion_${key}_email`) ?? c.email ?? '').trim() || undefined,
        nationality: String(fd.get(`companion_${key}_nationality`) ?? c.nationality ?? '').trim() || undefined,
        idType: String(fd.get(`companion_${key}_idType`) ?? c.idType ?? '').trim() || undefined,
        idNumber: String(fd.get(`companion_${key}_idNumber`) ?? c.idNumber ?? '').trim() || undefined,
      };
    });

    // Filter out completely untouched companion cards so an accidentally opened card without data doesn't block submission
    newCompanions = (newCompanions as Array<Record<string, unknown>>).filter((c) => {
      const name = typeof c.fullName === 'string' ? c.fullName.trim() : '';
      const phone = typeof c.phone === 'string' ? c.phone.trim() : '';
      const idNum = typeof c.idNumber === 'string' ? c.idNumber.trim() : '';
      const fileVal = typeof c.clientKey === 'string' ? fd.get(`companion_${c.clientKey}Documents`) : null;
      const hasFile = fileVal instanceof File && fileVal.size > 0;
      return Boolean(name || phone || idNum || hasFile);
    });

    if (newCompanions.length > 19) {
      throw new Error('A reservation can include up to 20 guests.');
    }

    const roomId = String(fd.get('roomId') ?? '').trim();
    const checkIn = String(fd.get('checkIn') ?? '').trim();
    const checkOut = String(fd.get('checkOut') ?? '').trim();
    const rateMode = String(fd.get('rateMode') ?? 'nightly');

    const checkInTime = String(
      fd.get('checkInTime') ?? '12:00',
    ).trim();

    const checkOutTime = String(
      fd.get('checkOutTime') ?? '11:00',
    ).trim();

    const unitRateOverrideRaw = String(
      fd.get('unitRateOverride') ?? '',
    ).trim();

    const overrideReason = String(
      fd.get('overrideReason') ?? '',
    ).trim();

    const adultsRaw = Number(fd.get('adults') ?? 1);
    const childrenRaw = Number(fd.get('children') ?? 0);
    const adults = Number.isFinite(adultsRaw) && adultsRaw >= 1 ? Math.min(20, Math.round(adultsRaw)) : 1;
    const children = Number.isFinite(childrenRaw) && childrenRaw >= 0 ? Math.min(20, Math.round(childrenRaw)) : 0;
    const specialRequests = String(fd.get('specialRequests') ?? '').trim() || undefined;

    if (!roomId || !checkIn || !checkOut) {
      throw new Error('Select a room and both stay dates.');
    }

    if (!['nightly', 'hourly'].includes(rateMode)) {
      throw new Error('Select a valid rate mode.');
    }

    if (
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(checkInTime) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(checkOutTime)
    ) {
      throw new Error('Enter valid check-in and check-out times.');
    }

    if (
      checkOut < checkIn ||
      (checkOut === checkIn &&
        (rateMode !== 'hourly' || checkOutTime <= checkInTime))
    ) {
      throw new Error(
        rateMode === 'hourly'
          ? 'Hourly check-out must be after check-in.'
          : 'Check-out date must be after check-in date.',
      );
    }

    const unitRateOverride = unitRateOverrideRaw === ''
      ? undefined
      : Number(unitRateOverrideRaw);

    if (unitRateOverride !== undefined &&
      (!Number.isFinite(unitRateOverride) || unitRateOverride < 0 || unitRateOverride > 10_000_000)) {
      throw new Error('Manual rate must be a valid amount between 0 and 10,000,000.');
    }

    if (unitRateOverride !== undefined && !overrideReason) {
      throw new Error(
        'Enter a reason for the manual rate, such as manager approval.',
      );
    }

    const newGuest = existingGuestId
      ? undefined
      : {
          fullName: String(
            fd.get('guestName') ?? '',
          ).trim(),
          phone: String(fd.get('guestPhone') ?? '').trim(),
          email:
            String(fd.get('guestEmail') ?? '').trim() ||
            undefined,
          nationality:
            String(fd.get('guestNationality') ?? '').trim() ||
            undefined,
          idType: String(fd.get('guestIdType') ?? '').trim() || undefined,
          idNumber: String(fd.get('guestIdNumber') ?? '').trim() || undefined,
        };

    if (!existingGuestId && !newGuest?.fullName) {
      throw new Error(
        'Select an existing guest or enter a new guest name.',
      );
    }

    if (newGuest && !isValidPhone(newGuest.phone)) {
      throw new Error('Enter a valid phone number with 7 to 15 digits.');
    }
    const validIdentityTypes = ['aadhaar', 'passport', 'driving_license', 'voter_id', 'other'];
    if (newGuest && (!newGuest.idType || !validIdentityTypes.includes(newGuest.idType) || !newGuest.idNumber?.trim())) {
      throw new Error('Enter the primary guest’s identity type and ID number.');
    }
    if (newGuest?.idType?.toLowerCase() === 'aadhaar' && newGuest.idNumber && !/^\d{4}$/.test(newGuest.idNumber)) {
      throw new Error('For Aadhaar, enter only the last four digits.');
    }
    for (const companion of newCompanions) {
      const guest = companion as { fullName?: unknown; phone?: unknown; email?: unknown; idType?: unknown; idNumber?: unknown };
      if (typeof guest.fullName !== 'string' || !guest.fullName.trim()) throw new Error('Every new companion needs a full name.');
      if (typeof guest.phone !== 'string' || !isValidPhone(guest.phone)) throw new Error(`Enter a valid phone number for ${guest.fullName} (7 to 15 digits).`);
      if (typeof guest.idType !== 'string' || !validIdentityTypes.includes(guest.idType) || typeof guest.idNumber !== 'string' || !guest.idNumber.trim()) throw new Error(`Enter the identity type and ID number for ${guest.fullName}.`);
      if (typeof guest.email === 'string' && guest.email && !isValidEmail(guest.email)) throw new Error(`Enter a valid email address for ${guest.fullName}, or leave it blank.`);
      if (guest.idType === 'aadhaar' && typeof guest.idNumber === 'string' && guest.idNumber && !/^\d{4}$/.test(guest.idNumber.trim())) throw new Error(`For Aadhaar, enter only the last four digits for ${guest.fullName}.`);
    }
    if (newGuest?.email && !isValidEmail(newGuest.email)) throw new Error('Enter a valid email address or leave it blank.');

    const primaryUpload = existingGuestId ? null : await prepareReservationIdentityUpload(fd, 'guest', true, newGuest?.fullName);
    const companionUploads = await Promise.all(newCompanions.map((companion, index) => {
      const c = companion as { clientKey?: unknown; fullName?: unknown };
      const clientKey = c.clientKey;
      const prefix = typeof clientKey === 'string' && /^[0-9a-f-]{36}$/i.test(clientKey) ? `companion_${clientKey}` : `draftCompanion`;
      const companionName = typeof c.fullName === 'string' ? c.fullName : undefined;
      return prepareReservationIdentityUpload(fd, prefix, true, companionName).then((upload) => ({ index, upload }));
    }));
    const existingIds = [...new Set([...(existingGuestId ? [existingGuestId] : []), ...guestIds])];
    const existingUploads = await Promise.all(existingIds.map(async (guestId) => ({
      guestId,
      upload: await prepareReservationIdentityUpload(fd, `existing_${guestId}`),
    })));
    const totalIdentityBytes = [primaryUpload, ...companionUploads.map(({ upload }) => upload), ...existingUploads.map(({ upload }) => upload)].reduce((sum, upload) => sum + (upload?.byteLength ?? 0), 0);
    if (totalIdentityBytes > 40 * 1024 * 1024) throw new Error('Identity images in one reservation submission cannot exceed 40 MB total.');

    if (newGuest) {
      if (!primaryUpload?.attachment) {
        throw new Error('Upload an identity document for the primary guest. Document upload is mandatory for statutory KYC compliance.');
      }
      Object.assign(newGuest, { identityDocument: primaryUpload.attachment });
    }
    const preparedCompanions = newCompanions.map((companion, index) => ({
      ...(companion as Record<string, unknown>),
      identityDocument: companionUploads[index]?.upload?.attachment,
    }));
    if (preparedCompanions.some((guest) => !guest.identityDocument)) throw new Error('Upload an ID image for every new guest sharing this room.');
    const existingGuestDocuments = existingUploads.flatMap(({ guestId, upload }) => upload ? [{ guestId, attachment: upload.attachment }] : []);

    await api<{ id: string }>('/hotel/reservations', {
      method: 'POST',
      body: JSON.stringify({
        ...(existingGuestId
          ? { guestId: existingGuestId }
          : { newGuest }),

        guestIds,
        newCompanions: preparedCompanions,
        existingGuestDocuments,
        roomId,
        checkIn,
        checkOut,
        rateMode,
        checkInTime,
        checkOutTime,
        adults,
        children,
        ...(specialRequests ? { specialRequests } : {}),

        ...(unitRateOverride !== undefined
          ? { unitRateOverride }
          : {}),

        ...(overrideReason
          ? { overrideReason }
          : {}),
      }),
    });
    reservationCreated = true;
  } catch (e) {
    error = `${reservationCreated ? 'Reservation was created, but a related step failed. ' : ''}${errorMessage(e)}`;
  }

  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/room-calendar');
  revalidatePath('/dashboard');
  revalidatePath('/rooms');
  revalidatePath('/keycards');

  redirect(
    '/reservations?' +
      (error
        ? `error=${encodeURIComponent(error)}`
        : `ok=${encodeURIComponent(
            'Reservation and consolidated folio created',
          )}`),
  );
}

function isValidPhone(value: string) {
  const digits = value.replace(/\D/g, '');
  return /^\+?[0-9 ().-]{7,30}$/.test(value.trim()) && digits.length >= 7 && digits.length <= 15;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

async function prepareReservationIdentityUpload(fd: FormData, prefix: string, required = false, guestName?: string) {
  const value = fd.get(`${prefix}Documents`);
  if (!(value instanceof File) || value.size === 0) {
    if (required) throw new Error('Upload an identity document for every guest.');
    return null;
  }
  if (value.size > 5 * 1024 * 1024) throw new Error('Identity documents must be no larger than 5 MB each.');
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(value.type)) throw new Error('Identity documents must be PDF, JPEG, PNG or WebP.');
  const consentMethod = String(fd.get(`${prefix}ConsentMethod`) ?? '');
  if (fd.get(`${prefix}ConsentGiven`) !== 'on' || !['written', 'verbal', 'digital'].includes(consentMethod)) {
    throw new Error('Record the guest’s informed consent method before uploading an identity document.');
  }
  const documentType = String(fd.get(`${prefix}DocumentType`) ?? 'other');
  const aadhaarMasked = fd.get(`${prefix}AadhaarMasked`) === 'on';
  if (documentType === 'aadhaar_masked' && !aadhaarMasked) throw new Error('Confirm the Aadhaar document has the first eight digits masked.');
  const cleanFileName = formatDocumentFileName(guestName, documentType, value.type, false);
  return {
    consentMethod,
    aadhaarMasked,
    byteLength: value.size,
    attachment: {
      fileName: cleanFileName,
      mimeType: value.type,
      base64: Buffer.from(await value.arrayBuffer()).toString('base64'),
      documentType,
      consentGiven: true as const,
      consentMethod,
      aadhaarMasked,
    },
  };
}

export async function changeReservation(fd: FormData) {
  let error: string | null = null;
  const action = String(fd.get('action') ?? '');
  const id = String(fd.get('id') ?? '');

  try {
    if (!id) {
      throw new Error('Reservation ID is missing.');
    }

    if (!['check-in', 'check-out', 'cancel'].includes(action)) {
      throw new Error('Invalid reservation action.');
    }

    await api(`/hotel/reservations/${id}/${action}`, {
      method: 'POST',
    });
  } catch (e) {
    console.error('Reservation status change failed:', e);
    error = errorMessage(e);
  }

  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/dashboard');
  revalidatePath('/rooms');
  revalidatePath('/keycards');
  revalidatePath('/housekeeping');
  revalidatePath('/billing');
  revalidatePath('/guests');
  revalidatePath('/income');
  revalidatePath('/marketing');

  const done: Record<string, string> = {
    'check-in': 'Guest checked in',
    'check-out': 'Guest checked out',
    cancel: 'Reservation cancelled',
  };

  redirect(
    '/reservations?' +
      (error
        ? `error=${encodeURIComponent(error)}`
        : `ok=${encodeURIComponent(
            done[action] ?? 'Reservation updated',
          )}`),
  );
}

export async function shiftReservationRoomAction(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const targetRoomId = String(fd.get('targetRoomId') ?? '');
  const tariffAdjustment = Number(fd.get('tariffAdjustment') ?? 0);
  const shiftReason = String(fd.get('shiftReason') ?? '').trim();

  try {
    if (!id || !targetRoomId) throw new Error('Reservation and target room are required.');
    await api(`/hotel/reservations/${id}/shift-room`, {
      method: 'POST',
      body: JSON.stringify({ targetRoomId, tariffAdjustment, shiftReason }),
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/room-calendar');
  revalidatePath('/billing');
  revalidatePath('/dashboard');
  revalidatePath('/rooms');
  revalidatePath('/housekeeping');
  redirect(`/reservations?${error ? `error=${encodeURIComponent(error)}` : 'ok=Room+successfully+shifted+and+updated'}`);
}

export async function markReservationNoShowAction(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const retainDeposit = fd.get('retainDeposit') === 'true';

  try {
    if (!id) throw new Error('Reservation ID is required.');
    await api(`/hotel/reservations/${id}/no-show`, {
      method: 'POST',
      body: JSON.stringify({ retainDeposit }),
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/room-calendar');
  revalidatePath('/billing');
  revalidatePath('/dashboard');
  revalidatePath('/rooms');
  redirect(`/reservations?${error ? `error=${encodeURIComponent(error)}` : 'ok=Reservation+marked+as+No-Show+and+room+released'}`);
}

export async function postPolicyChargeAction(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const type = String(fd.get('type') ?? 'early_checkin');
  const amount = Number(fd.get('amount') ?? 0);
  const notes = String(fd.get('notes') ?? '').trim();

  try {
    if (!id || !amount) throw new Error('Reservation ID and charge amount are required.');
    await api(`/hotel/reservations/${id}/policy-charge`, {
      method: 'POST',
      body: JSON.stringify({ type, amount, notes }),
    });
  } catch (e) {
    error = errorMessage(e);
  }

  revalidatePath('/reservations');
  revalidatePath('/billing');
  revalidatePath('/room-calendar');
  redirect(`/reservations?${error ? `error=${encodeURIComponent(error)}` : 'ok=Policy+surcharge+posted+to+guest+folio'}`);
}

export interface StayRoomOption {
  id: string;
  number: string;
  floor: number;
  status: string;
  roomType: string;
  baseRate: number;
  hourlyRate?: number | null;
}

export interface ReservationStayDetail {
  id: string;
  status: 'reserved' | 'checked_in' | 'checked_out' | 'cancelled';
  roomId: string;
  roomNumber: string;
  roomFloor: number;
  roomStatus: string;
  roomTypeName: string;
  roomBaseRate: number;
  roomHourlyRate: number;
  guestId: string;
  guestName: string;
  guestPhone: string | null;
  guestEmail: string | null;
  guestNationality: string | null;
  guestIdType: string | null;
  guestVip: boolean;
  guestNotes: string | null;
  checkIn: string;
  checkOut: string;
  checkInTime: string;
  checkOutTime: string;
  rateMode: 'nightly' | 'hourly';
  unitRate: number;
  priceOverride: number | null;
  overrideReason: string | null;
  totalAmount: number;
  bookingSource: string;
  adults: number;
  children: number;
  specialRequests: string | null;
  guests: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    vip: boolean;
    idType: string | null;
    notes: string | null;
    isPrimary: boolean;
  }[];
  folio: {
    id: string;
    status: string;
    currency: string;
    subtotal: number;
    taxTotal: number;
    total: number;
    paidTotal: number;
    balance: number;
    hasIssuedInvoice: boolean;
  } | null;
}

function revalidateStayViews() {
  revalidatePath('/reservations');
  revalidatePath('/room-calendar');
  revalidatePath('/billing');
  revalidatePath('/dashboard');
  revalidatePath('/rooms');
  revalidatePath('/keycards');
  revalidatePath('/housekeeping');
  revalidatePath('/guests');
  revalidatePath('/income');
  revalidatePath('/marketing');
  revalidatePath('/corporate');
  revalidatePath('/expenses');
}

export async function fetchReservationStayDetailsAction(id: string): Promise<
  | { ok: true; reservation: ReservationStayDetail; rooms: StayRoomOption[] }
  | { ok: false; error: string }
> {
  try {
    const [reservation, rooms] = await Promise.all([
      api<ReservationStayDetail>(`/hotel/reservations/${id}`),
      api<StayRoomOption[]>('/hotel/rooms'),
    ]);
    return { ok: true, reservation, rooms };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function updateReservationStayAction(
  id: string,
  payload: {
    checkIn?: string;
    checkOut?: string;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    rateMode?: 'nightly' | 'hourly';
    unitRateOverride?: number | null;
    overrideReason?: string | null;
    bookingSource?: string;
    adults?: number;
    children?: number;
    specialRequests?: string | null;
  },
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  try {
    const data = await api(`/hotel/reservations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    revalidateStayViews();
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function updateStayGuestProfileAction(
  guestId: string,
  payload: {
    fullName?: string;
    phone?: string;
    email?: string;
    nationality?: string;
    vip?: boolean;
    notes?: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/hotel/guests/${guestId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    revalidateStayViews();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function transitionReservationStatusAction(
  id: string,
  action: 'check-in' | 'check-out' | 'cancel',
  forceCheckout = false,
): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  try {
    const data = await api<{ id: string; status: string }>(`/hotel/reservations/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify(action === 'check-out' ? { forceCheckout } : {}),
    });
    revalidateStayViews();
    return { ok: true, status: data.status };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function shiftReservationRoomInlineAction(
  id: string,
  targetRoomId: string,
  tariffAdjustment = 0,
  shiftReason = '',
): Promise<{ ok: true; shiftedToRoom: string } | { ok: false; error: string }> {
  try {
    const data = await api<{ success: boolean; shiftedToRoom: string }>(
      `/hotel/reservations/${id}/shift-room`,
      {
        method: 'POST',
        body: JSON.stringify({ targetRoomId, tariffAdjustment, shiftReason }),
      },
    );
    revalidateStayViews();
    return { ok: true, shiftedToRoom: data.shiftedToRoom };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function postPolicyChargeInlineAction(
  id: string,
  type: 'early_checkin' | 'late_checkout',
  amount: number,
  notes = '',
): Promise<{ ok: true; chargeAdded: number } | { ok: false; error: string }> {
  try {
    const data = await api<{ success: boolean; chargeAdded: number }>(
      `/hotel/reservations/${id}/policy-charge`,
      {
        method: 'POST',
        body: JSON.stringify({ type, amount, notes }),
      },
    );
    revalidateStayViews();
    return { ok: true, chargeAdded: data.chargeAdded };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function markNoShowInlineAction(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/hotel/reservations/${id}/no-show`, {
      method: 'POST',
      body: JSON.stringify({ retainDeposit: false }),
    });
    revalidateStayViews();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function addCompanionInlineAction(
  id: string,
  payload: {
    guestId?: string;
    newGuest?: {
      fullName: string;
      phone: string;
      email?: string;
      nationality?: string;
      idType: string;
      idNumber: string;
      vip?: boolean;
      notes?: string;
    };
  },
): Promise<{ ok: true; guestId: string } | { ok: false; error: string }> {
  try {
    const data = await api<{ success: boolean; guestId: string }>(
      `/hotel/reservations/${id}/companions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    revalidateStayViews();
    return { ok: true, guestId: data.guestId };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function removeCompanionInlineAction(
  id: string,
  guestId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/hotel/reservations/${id}/companions/${guestId}`, {
      method: 'DELETE',
    });
    revalidateStayViews();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}
